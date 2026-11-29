const assert = require('node:assert/strict');
const { test } = require('node:test');
const { runJobQc } = require('./qc_job.js');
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

function mockJob(t, { meta = {}, fetchLidar, annotationsError } = {}) {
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
        return Response.json({ shapes, tracks: [] });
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

test('includes the failing CVAT endpoint and preserves the original fetch error', async (t) => {
  const annotationsError = new TypeError('network unavailable');
  mockJob(t, { annotationsError });

  await assert.rejects(runJobQc(jobOptions), (error) => {
    assert.match(error.message, /GET \/api\/jobs\/33\/annotations/);
    assert.equal(error.cause, annotationsError);
    return true;
  });
});
