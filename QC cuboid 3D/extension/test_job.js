const assert = require('node:assert/strict');
const { test } = require('node:test');
const { runJobQc } = require('./qc_job.js');
const QC = require('./qc_core.js');
const profile = require('./rules/guideline_3d_cuboid_v1.json');

const jobOptions = {
  origin: 'https://cvat.example.test',
  jobId: 33,
  org: 'qa',
  profile,
  useLidar: true,
  readCanvas: async () => ({ ok: false }),
};
const pcd = [
  'FIELDS x y z', 'SIZE 4 4 4', 'TYPE F F F', 'POINTS 10', 'DATA ascii',
  ...[-2, -1, 0, 1, 2].flatMap((x) => [`${x} -1 0`, `${x} 1 0`]),
].join('\n');

function mockJob(t, { meta = {}, fetchLidar, annotationsError, annotations } = {}) {
  const shapes = [140, 142].map((frame, index) => ({
    id: 50 + index,
    frame,
    label_id: 1,
    type: 'cuboid',
    points: [0, 0, 1.5, 0, 0, 0, 4.5, 1.9, 1.5],
  }));
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, jobOptions.origin);
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(url.searchParams.get('org'), 'qa');
    switch (url.pathname) {
      case '/api/jobs/33':
        return Response.json({ stop_frame: 142 });
      case '/api/jobs/33/annotations':
        if (annotationsError) throw annotationsError;
        return Response.json(annotations ?? { shapes, tracks: [] });
      case '/api/labels':
        return Response.json({ results: [{ id: 1, name: 'Car' }], next: null });
      case '/api/jobs/33/data/meta':
        return Response.json({ start_frame: 140, stop_frame: 142, chunk_size: 3, ...meta });
      case '/api/jobs/33/data':
        return fetchLidar(url.searchParams);
      default:
        assert.fail(`Unexpected request to ${url.pathname}`);
    }
  });
}

test('retains chunk and frame errors while checking the frame that loaded', async (t) => {
  mockJob(t, {
    fetchLidar: (query) => {
      if (query.get('type') === 'chunk') return new Response('invalid archive');
      if (query.get('number') === '140') return new Response(null, { status: 404 });
      return new Response(pcd);
    },
  });

  const { report, pointCloudFailures, floatingStats } = await runJobQc(jobOptions);
  assert.equal(pointCloudFailures.length, 1);
  const [failure] = pointCloudFailures;
  assert.equal(failure.frame, 140);
  assert.match(failure.error.message, /GET \/api\/jobs\/33\/data: HTTP 404/);
  assert.equal(failure.chunk.index, 0);
  assert.match(failure.chunk.error.message, /file zip/);
  assert.equal(floatingStats.missingPcd, 1);
  assert.deepEqual(report.issues.filter((issue) => issue.type === 'floating_box').map((issue) => issue.frame), [142]);
});

test('requests original frame PCDs when metadata selects noncontiguous frames', async (t) => {
  const requests = [];
  mockJob(t, {
    meta: { included_frames: [140, 142] },
    fetchLidar: (query) => {
      requests.push([query.get('type'), query.get('quality'), query.get('number')]);
      return new Response(pcd);
    },
  });

  const { pointCloudFailures, floatingStats } = await runJobQc(jobOptions);
  assert.deepEqual(requests, [['frame', 'original', '140'], ['frame', 'original', '142']]);
  assert.deepEqual(pointCloudFailures, []);
  assert.equal(floatingStats.checked, 2);
});

test('checks saved cuboids and LiDAR without reading an annotation canvas', async (t) => {
  mockJob(t, {
    meta: { included_frames: [140, 142] },
    fetchLidar: () => new Response(pcd),
  });

  const { report, snapshot, canvasFrame } = await runJobQc({ ...jobOptions, readCanvas: undefined });

  assert.equal(report.jobId, 33);
  assert.equal(report.boxCount, 2);
  assert.equal(snapshot, null);
  assert.equal(canvasFrame, null);
  assert.deepEqual(report.issues.filter((issue) => issue.type === 'floating_box').map((issue) => issue.frame), [140, 142]);
});

test('uses two workers concurrently and preserves the serial QC report', { timeout: 2000 }, async (t) => {
  mockJob(t, {
    meta: { included_frames: [140, 142] },
    fetchLidar: () => new Response(pcd),
  });
  const options = {
    ...jobOptions,
    readCanvas: async () => ({
      ok: true,
      frame: 140,
      selectedClientId: 8,
      cuboids: [{
        objectType: 'shape', clientId: 8, serverId: 50, label: 'Car',
        points: [0, 0, 2, 0, 0, 0, 4.5, 1.9, 1.5],
      }],
    }),
  };
  const expected = await runJobQc(options);
  const rules = QC.makeRules(profile);
  const tasks = [];
  let finishBoth;
  const bothRunning = new Promise((resolve) => { finishBoth = resolve; });
  let closed = false;
  const createLidarPool = async () => ({
    checks: [0, 1].map((worker) => async (task) => {
      tasks.push([worker, task.frame, task.points.length]);
      if (tasks.length === 2) finishBoth();
      await bothRunning;
      return QC.checkLidarFrame(task, rules);
    }),
    close() { closed = true; },
  });

  assert.deepEqual(await runJobQc({ ...options, createLidarPool }), expected);
  assert.deepEqual(tasks, [[0, 140, 30], [1, 142, 30]]);
  assert.equal(closed, true);
});

test('checks a frame locally when its worker fails and reports missing PCD separately', async (t) => {
  mockJob(t, {
    meta: { included_frames: [140, 142] },
    fetchLidar: (query) => query.get('number') === '140' ? new Response(pcd) : new Response(null, { status: 404 }),
  });
  const expected = await runJobQc(jobOptions);
  let workerAttempts = 0;
  let closed = false;
  const createLidarPool = async () => ({
    checks: [0, 1].map(() => async () => {
      workerAttempts++;
      throw new Error('Worker disconnected');
    }),
    close() { closed = true; },
  });
  const actual = await runJobQc({ ...jobOptions, createLidarPool });

  assert.deepEqual(actual.report, expected.report);
  assert.deepEqual(actual.floatingStats, expected.floatingStats);
  assert.deepEqual(actual.pointCloudFailures.map((failure) => failure.frame), [142]);
  assert.equal(workerAttempts, 1);
  assert.equal(closed, true);
});

test('publishes completed LiDAR frames before the rest of the job finishes', async (t) => {
  let releaseSecondFrame;
  const secondFrameReady = new Promise((resolve) => { releaseSecondFrame = resolve; });
  let notifySecondRequest;
  const secondFrameRequested = new Promise((resolve) => { notifySecondRequest = resolve; });
  mockJob(t, {
    meta: { included_frames: [140, 142] },
    fetchLidar: async (query) => {
      if (query.get('number') === '140') return new Response(pcd);
      notifySecondRequest();
      await secondFrameReady;
      return new Response(null, { status: 404 });
    },
  });

  const previews = [];
  const job = runJobQc({ ...jobOptions, onLidarFrame: (preview) => previews.push(preview) });
  try {
    await secondFrameRequested;
    assert.deepEqual(previews.map(({ frame, completed, total }) => [frame, completed, total]), [[140, 1, 2]]);
    assert.equal(previews[0].boxCount, 2);
    assert.ok(previews[0].issues.some((issue) => issue.type === 'floating_box'));
  } finally {
    releaseSecondFrame();
  }
  const { report, pointCloudFailures } = await job;

  assert.deepEqual(previews[1], { frame: 142, completed: 2, total: 2, boxCount: 2, hasPointCloud: false, issues: [] });
  assert.deepEqual(
    previews[0].issues,
    report.issues.filter((issue) => issue.type === 'few_points' || issue.type === 'floating_box'),
  );
  assert.deepEqual(pointCloudFailures.map((failure) => failure.frame), [142]);
});

test('includes the failing CVAT endpoint and preserves the original fetch error', async (t) => {
  const annotationsError = new TypeError('network unavailable');
  mockJob(t, { annotationsError });

  await assert.rejects(runJobQc(jobOptions), (error) => {
    assert.match(error.message, /GET \/api\/jobs\/33\/annotations/);
    assert.equal(error.cause, annotationsError);
    return true;
  });
});

test('uses a job pose file for heading warnings and preserves the other QC checks', async (t) => {
  const frames = [140, 141, 142];
  mockJob(t, {
    annotations: {
      shapes: [],
      tracks: [{
        id: 17, label_id: 1,
        shapes: frames.map((frame, i) => ({
          id: i + 20, frame, type: 'cuboid', points: [-2 * i, 0, 1.5, 0, 0, 0, 8, 1.9, 1.5],
        })),
      }],
    },
  });
  const options = { ...jobOptions, useLidar: false };
  const { report: noPoses } = await runJobQc(options);
  assert.ok(noPoses.issues.some((issue) => issue.type === 'bad_size'));
  assert.ok(!noPoses.issues.some((issue) => issue.type === 'heading'));
  const framePoses = QC.parseFramePoses({
    frames: frames.map((frame, i) => ({ frame, time_s: 0.5 * i, translation: [0, 0, 0], rotation: [1, 0, 0, 0] })),
  });
  const { report } = await runJobQc({ ...options, framePoses });
  assert.deepEqual(report.issues.filter((issue) => issue.type === 'heading').map((issue) => issue.frame), frames);
  assert.deepEqual(report.issues.filter((issue) => issue.type !== 'heading'), noPoses.issues);
});
