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

  async function loadPointClouds(getBytes, meta, frames, onProgress) {
    const { start_frame: start, stop_frame: stop, chunk_size: size } = meta;
    const pointsByFrame = {};
    const chunkFailures = new Map();
    for (const [index, requestedFrames] of groupFramesByChunk(meta, frames)) {
      onProgress(`Đang tải dữ liệu LiDAR (chunk ${index + 1})…`);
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
        try {
          pointsByFrame[frame] = parsePointCloud(files[frame - firstFrame].data);
        } catch (error) {
          chunkFailures.set(frame, { index, error });
        }
      }
    }

    const failures = [];
    for (const frame of frames) {
      if (pointsByFrame[frame]) continue;
      onProgress(`Đang tải dữ liệu LiDAR frame ${frame}…`);
      try {
        const bytes = await getBytes({ type: 'frame', quality: 'original', number: frame });
        pointsByFrame[frame] = parsePointCloud(bytes);
      } catch (error) {
        failures.push({ frame, error, chunk: chunkFailures.get(frame) });
      }
    }
    return { pointsByFrame, failures };
  }

  async function runJobQc({ origin, jobId, org, profile, useLidar, readCanvas, onProgress = () => {} }) {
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
    let pointsByFrame = null;
    let failures = [];
    if (useLidar && boxCount > 0) {
      const candidates = snapshot ? boxes.concat(floatingBoxes) : boxes;
      const frames = new Set();
      for (const box of candidates) {
        if (profile.report_interpolated || !box.interpolated) frames.add(box.frame);
      }
      const getBytes = (query) => getCvatData(connection, `${endpoint}/data`, { query, binary: true });
      ({ pointsByFrame, failures } = await loadPointClouds(getBytes, meta, frames, onProgress));
    }

    const floatingStats = { selectedClientId: snapshot?.selectedClientId };
    const issues = QC.runChecks(boxes, QC.makeRules(profile), pointsByFrame, annotations, labels, {
      floating: floatingStats,
      floatingBoxes,
    });
    const report = {
      jobId,
      profile: profile.profile,
      boxCount,
      hasPointCloud: pointsByFrame != null && Object.keys(pointsByFrame).length > 0,
      issues,
    };
    const canvasFrame = canvas?.ok ? canvas.frame : null;
    return { report, snapshot, canvasFrame, floatingStats, pointCloudFailures: failures };
  }

  if (inNode) module.exports = { runJobQc };
  else root.QCJob = { runJobQc };
})(typeof self !== 'undefined' ? self : this);
