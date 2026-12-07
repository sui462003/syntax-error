// Tải dữ liệu job CVAT và chạy bộ kiểm tra. Giao diện cung cấp trạng thái canvas và nhận tiến độ.
(function (root) {
  const inNode = typeof module !== 'undefined' && module.exports;
  const QC = inNode ? require('./qc_core.js') : root.QC;
  const MAX_ATTEMPTS = 30;
  const RETRY_DELAY_MS = 2000;

  async function getCvatData({ origin, org }, path, { query = {}, binary = false } = {}) {
    const url = new URL(path, origin);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    if (org) url.searchParams.set('org', org);

    try {
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const response = await fetch(url, { credentials: 'same-origin' });
        if (response.status === 202) {
          await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
          continue;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        if (binary) return await response.arrayBuffer();
        return await response.json();
      }
      throw new Error('Server chưa chuẩn bị xong dữ liệu');
    } catch (error) {
      throw new Error(`GET ${url.pathname}: ${error.message}`, { cause: error });
    }
  }

  async function loadLabels(connection, jobId) {
    const labels = {};
    for (let page = 1; ; page++) {
      const data = await getCvatData(connection, '/api/labels', {
        query: { job_id: jobId, page, page_size: 100 },
      });
      for (const label of data.results) labels[label.id] = label.name;
      if (!data.next) return labels;
    }
  }

  function groupFramesByChunk(meta, frames) {
    const { start_frame: start, stop_frame: stop, chunk_size: size } = meta;
    const chunks = new Map();
    // Chỉ ghép PCD theo vị trí khi metadata xác nhận các frame liền nhau.
    if (!Number.isInteger(size) || size <= 0 || !Number.isInteger(start) || !Number.isInteger(stop) ||
        meta.included_frames != null || meta.deleted_frames?.length ||
        (meta.frame_filter && !/^step\s*=\s*1$/.test(meta.frame_filter.trim()))) return chunks;

    for (const frame of frames) {
      if (frame < start || frame > stop) continue;
      const chunkIndex = Math.floor((frame - start) / size);
      if (!chunks.has(chunkIndex)) chunks.set(chunkIndex, []);
      chunks.get(chunkIndex).push(frame);
    }
    return chunks;
  }

  function parsePointCloud(bytes) {
    const points = QC.parsePcd(bytes);
    if (!points.length) throw new Error('PCD không có điểm hợp lệ');
    return points;
  }

  async function* loadPointClouds(getBytes, meta, frames, onProgress, failures) {
    const { start_frame: start, stop_frame: stop, chunk_size: size } = meta;
    const remaining = new Set(frames);
    const chunkFailures = new Map();
    for (const [index, requestedFrames] of groupFramesByChunk(meta, frames)) {
      onProgress(`Đang tải và kiểm tra LiDAR (chunk ${index + 1})…`);
      const firstFrame = start + index * size;
      const expectedCount = Math.min(size, stop - firstFrame + 1);
      let files;
      try {
        const bytes = await getBytes({ type: 'chunk', quality: 'compressed', index });
        files = (await QC.readZip(bytes)).filter((file) => /\.pcd$/i.test(file.name));
        if (files.length !== expectedCount) {
          throw new Error(`Chunk chứa ${files.length}/${expectedCount} file PCD`);
        }
      } catch (error) {
        for (const frame of requestedFrames) chunkFailures.set(frame, { index, error });
        continue;
      }

      for (const frame of requestedFrames) {
        let points;
        try {
          points = parsePointCloud(files[frame - firstFrame].data);
        } catch (error) {
          chunkFailures.set(frame, { index, error });
          continue;
        }
        remaining.delete(frame);
        yield { frame, points };
      }
    }

    for (const frame of remaining) {
      onProgress(`Đang tải và kiểm tra LiDAR frame ${frame}…`);
      let points = null;
      try {
        const bytes = await getBytes({ type: 'frame', quality: 'original', number: frame });
        points = parsePointCloud(bytes);
      } catch (error) {
        failures.push({ frame, error, chunk: chunkFailures.get(frame) });
      }
      yield { frame, points };
    }
  }

  async function checkJobLidar({
    getBytes, meta, boxes, floatingBoxes, boxCount, rules, floatingStats, tiltStats,
    createLidarPool, includeIssue, onProgress, onLidarFrame,
  }) {
    const { data: profile } = rules;
    const byFrame = new Map();
    const requested = new Set();
    function groupBoxes(list, field) {
      for (const box of list) {
        if (!byFrame.has(box.frame)) byFrame.set(box.frame, { boxes: [], floatingBoxes: [] });
        byFrame.get(box.frame)[field].push(box);
        if (profile.report_interpolated || !box.interpolated) requested.add(box.frame);
      }
    }
    groupBoxes(boxes, 'boxes');
    groupBoxes(floatingBoxes, 'floatingBoxes');

    let pool = null;
    if (requested.size && createLidarPool) {
      try {
        onProgress('Đang khởi động worker LiDAR…');
        pool = await createLidarPool(profile);
      } catch (_) {
        onProgress('Không khởi động được worker LiDAR, tiếp tục trên một luồng…');
      }
    }
    let activeWorkers = pool?.checks.length ?? 0;
    const failures = [];
    const source = loadPointClouds(getBytes, meta, requested, (message) => {
      onProgress(activeWorkers ? `${message} · ${activeWorkers} worker` : message);
    }, failures);
    const lidar = { pointIssues: [], floatingIssues: [], tiltedIssues: [] };
    let hasPointCloud = false;
    let completed = 0;
    Object.assign(floatingStats, { enabled: QC.floatingSettings(profile).enabled, total: 0, checked: 0, missingPcd: 0 });
    Object.assign(tiltStats, {
      enabled: QC.tiltSettings(profile).enabled, total: 0, checked: 0, missingPcd: 0,
      noGround: 0, invalidBox: 0, lowConfidence: 0,
    });

    const makeTask = ({ frame, points }) => ({
      frame, points, ...byFrame.get(frame), selectedClientId: floatingStats.selectedClientId,
    });
    function addResult(result) {
      for (const issue of result.pointIssues) lidar.pointIssues.push(issue);
      for (const issue of result.floatingIssues) lidar.floatingIssues.push(issue);
      for (const issue of result.tiltedIssues) lidar.tiltedIssues.push(issue);
      const { floating } = result;
      floatingStats.total += floating.total;
      floatingStats.checked += floating.checked;
      floatingStats.missingPcd += floating.missingPcd;
      if (floating.selected) floatingStats.selected = floating.selected;
      tiltStats.total += result.tiltStats.total;
      tiltStats.checked += result.tiltStats.checked;
      tiltStats.missingPcd += result.tiltStats.missingPcd;
      tiltStats.noGround += result.tiltStats.noGround;
      tiltStats.invalidBox += result.tiltStats.invalidBox;
      tiltStats.lowConfidence += result.tiltStats.lowConfidence;
    }

    // Một nguồn PCD và tối đa một frame đang xử lý trên mỗi worker.
    async function consume(check) {
      for await (const frameData of source) {
        const task = makeTask(frameData);
        if (task.points) hasPointCloud = true;
        let result;
        if (check && task.points) {
          try {
            result = await check(task);
          } catch (_) {
            check = null;
            activeWorkers--;
            onProgress('Worker LiDAR bị gián đoạn, đang kiểm tra lại frame…');
          }
        }
        result ??= QC.checkLidarFrame(task, rules);
        addResult(result);
        if (onLidarFrame) {
          const pointIssues = includeIssue ? result.pointIssues.filter(includeIssue) : result.pointIssues;
          onLidarFrame({
            frame: task.frame, completed: ++completed, total: requested.size,
            boxCount, hasPointCloud: Boolean(task.points),
            issues: QC.sortIssues(pointIssues.concat(result.floatingIssues, result.tiltedIssues)),
          });
        }
      }
    }

    try {
      await Promise.all((pool?.checks ?? [null]).map(consume));
      for (const frame of byFrame.keys()) {
        if (!requested.has(frame)) addResult(QC.checkLidarFrame(makeTask({ frame, points: null }), rules));
      }
    } finally {
      pool?.close();
    }
    return { lidar, hasPointCloud, failures };
  }

  async function runJobQc({
    origin, jobId, org, profile, useLidar, readCanvas, framePoses, onProgress = () => {}, onLidarFrame,
    createLidarPool = root.QCLidarWorkers?.createPool,
  }) {
    const connection = { origin, org };
    const endpoint = `/api/jobs/${jobId}`;
    onProgress('Đang tải annotation & nhãn…');
    const [job, annotations, labels, meta, canvas] = await Promise.all([
      getCvatData(connection, endpoint),
      getCvatData(connection, `${endpoint}/annotations`),
      loadLabels(connection, jobId),
      getCvatData(connection, `${endpoint}/data/meta`),
      readCanvas?.() ?? null,
    ]);

    const boxes = QC.loadAnnotations(annotations, labels, job.stop_frame);
    const snapshot = canvas?.ok && Array.isArray(canvas.cuboids) ? canvas : null;
    const floatingBoxes = QC.withLiveFrame(boxes, snapshot);
    const boxCount = Math.max(boxes.length, floatingBoxes.length);
    const floatingStats = { selectedClientId: snapshot?.selectedClientId };
    const tiltStats = {
      enabled: QC.tiltSettings(profile).enabled, total: 0, checked: 0, missingPcd: 0,
      noGround: 0, invalidBox: 0, lowConfidence: 0,
    };
    const rules = QC.makeRules(profile);
    let lidar;
    let includeIssue;
    let hasPointCloud = false;
    let failures = [];
    if (useLidar && boxCount > 0) {
      if (onLidarFrame && !profile.report_interpolated) includeIssue = QC.keyframeIssueFilter(boxes, annotations);
      const getBytes = (query) => getCvatData(connection, `${endpoint}/data`, { query, binary: true });
      ({ lidar, hasPointCloud, failures } = await checkJobLidar({
        getBytes, meta, boxes, floatingBoxes, boxCount, rules, floatingStats, tiltStats,
        createLidarPool, includeIssue, onProgress, onLidarFrame,
      }));
    }

    onProgress('Đang tổng hợp kết quả QC…');
    const issues = QC.runChecks(boxes, rules, null, annotations, labels, {
      floating: floatingStats, floatingBoxes, lidar, includeIssue,
      tiltStats,
      headingIssues: QC.checkTrackHeading(boxes, rules, annotations, framePoses),
    });
    const report = {
      jobId,
      profile: profile.profile,
      boxCount,
      hasPointCloud,
      tiltStats,
      issues,
    };
    const canvasFrame = canvas?.ok ? canvas.frame : null;
    return { report, snapshot, canvasFrame, floatingStats, tiltStats, pointCloudFailures: failures };
  }

  if (inNode) module.exports = { runJobQc };
  else root.QCJob = { runJobQc };
})(typeof self !== 'undefined' ? self : this);
