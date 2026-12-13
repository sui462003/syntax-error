// Web Worker chạy ONNX Runtime Web (WASM) với chung model `models/yolo11n.onnx` như Python CLI.
/* global importScripts, ort, QCVision2DCore */
importScripts('qc_vision2d_core.js', 'vendor/ort/ort.wasm.min.js');

let sessionPromise = null;
let inputName = 'images';

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      ort.env.wasm.wasmPaths = new URL('vendor/ort/', self.location.href).href;
      // Dùng 1 luồng WASM + SIMD để chạy ổn định trên mọi trang CVAT (kể cả khi chưa crossOriginIsolated).
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
      const modelUrl = new URL('models/yolo11n.onnx', self.location.href).href;
      const resp = await fetch(modelUrl);
      if (!resp.ok) throw new Error(`Không tải được model ONNX (HTTP ${resp.status})`);
      const buf = await resp.arrayBuffer();
      const session = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
      inputName = session.inputNames[0] || 'images';
      return session;
    })().catch((err) => {
      sessionPromise = null;
      throw err;
    });
  }
  return sessionPromise;
}

async function renderAnnotatedCrop(bitmap, bboxProj, bboxDet, { maxOut = 220, padFactor = 0.45, padMin = 28, detLabel = '', drawLabels = false } = {}) {
  try {
    const W = bitmap.width, H = bitmap.height;
    const x1 = Math.min(bboxProj[0], bboxDet[0]);
    const y1 = Math.min(bboxProj[1], bboxDet[1]);
    const x2 = Math.max(bboxProj[2], bboxDet[2]);
    const y2 = Math.max(bboxProj[3], bboxDet[3]);
    const bw = Math.max(24, x2 - x1), bh = Math.max(24, y2 - y1);
    const padX = Math.max(padMin, bw * padFactor), padY = Math.max(padMin, bh * padFactor);
    const sx = Math.max(0, Math.floor(x1 - padX));
    const sy = Math.max(0, Math.floor(y1 - padY));
    const sw = Math.min(W - sx, Math.ceil(x2 + padX) - sx);
    const sh = Math.min(H - sy, Math.ceil(y2 + padY) - sy);
    if (sw < 8 || sh < 8) return null;

    const scale = Math.min(maxOut / sw, (maxOut * 0.68) / sh, drawLabels ? 2.0 : 1.5);
    const outW = Math.max(48, Math.round(sw * scale));
    const outH = Math.max(36, Math.round(sh * scale));
    const canvas = new OffscreenCanvas(outW, outH);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outW, outH);

    const px = (bboxProj[0] - sx) * scale;
    const py = (bboxProj[1] - sy) * scale;
    const pw = (bboxProj[2] - bboxProj[0]) * scale;
    const ph = (bboxProj[3] - bboxProj[1]) * scale;

    const dx = (bboxDet[0] - sx) * scale;
    const dy = (bboxDet[1] - sy) * scale;
    const dw = (bboxDet[2] - bboxDet[0]) * scale;
    const dh = (bboxDet[3] - bboxDet[1]) * scale;

    // Khung chiếu 3D->2D (cam, nét đứt nhẹ để phân biệt rõ khi trùng khung xanh)
    ctx.save();
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = drawLabels ? 2.5 : 2;
    ctx.setLineDash(drawLabels ? [6, 3] : []);
    ctx.strokeRect(px, py, pw, ph);
    ctx.restore();

    // Khung YOLO 2D (xanh lá, nét liền)
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = drawLabels ? 2.5 : 2;
    ctx.strokeRect(dx, dy, dw, dh);

    if (drawLabels) {
      const drawTag = (text, x, y, bg) => {
        ctx.font = 'bold 11px ui-monospace, Consolas, monospace';
        const tw = ctx.measureText(text).width + 10;
        const th = 18;
        const tx = Math.max(4, Math.min(outW - tw - 4, x));
        const ty = Math.max(4, Math.min(outH - th - 4, y));
        ctx.fillStyle = bg;
        ctx.fillRect(tx, ty, tw, th);
        ctx.fillStyle = '#09090b';
        ctx.fillText(text, tx + 5, ty + 13);
      };
      drawTag('3D chiếu', px, py - 20 >= 4 ? py - 20 : py + ph + 3, '#f97316');
      drawTag(detLabel || 'AI 2D', dx, dy + dh + 3 <= outH - 22 ? dy + dh + 3 : dy - 20, '#22c55e');
    }

    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: drawLabels ? 0.86 : 0.78 });
    const ab = await blob.arrayBuffer();
    const bytes = new Uint8Array(ab);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return `data:image/jpeg;base64,${btoa(bin)}`;
  } catch (_) {
    return null;
  }
}

async function detectImage({ imageBytes, minConf = 0.30, nmsIou = 0.45, cropRequests = [] }) {
  const session = await getSession();
  const blob = new Blob([imageBytes]);
  const bitmap = await createImageBitmap(blob);
  try {
    const origW = bitmap.width;
    const origH = bitmap.height;
    const size = QCVision2DCore.INPUT_SIZE;
    const { scale, newW, newH, padX, padY } = QCVision2DCore.letterboxParams(origW, origH, size);

    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = 'rgb(114, 114, 114)';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(bitmap, 0, 0, origW, origH, padX, padY, newW, newH);
    const rgba = ctx.getImageData(0, 0, size, size).data;
    const tensorData = QCVision2DCore.rgbaToNchwFloat32(rgba, size);

    const inputTensor = new ort.Tensor('float32', tensorData, [1, 3, size, size]);
    const results = await session.run({ [inputName]: inputTensor });
    const outTensor = results[session.outputNames[0]];
    const detections = QCVision2DCore.decodeYoloOutput(
      outTensor.data, outTensor.dims, origW, origH, scale, padX, padY, minConf, nmsIou,
    );

    const crops = {};
    for (const req of cropRequests) {
      if (req.bboxProj && req.bboxDet) {
        crops[req.key] = {
          thumb: await renderAnnotatedCrop(bitmap, req.bboxProj, req.bboxDet, { maxOut: 220, padFactor: 0.45, padMin: 28 }),
          wide: await renderAnnotatedCrop(bitmap, req.bboxProj, req.bboxDet, {
            maxOut: 640, padFactor: 1.15, padMin: 80, detLabel: req.detLabel || '', drawLabels: true,
          }),
        };
      }
    }
    return { detections, width: origW, height: origH, crops };
  } finally {
    bitmap.close();
  }
}

async function detectImageRoi({ imageBytes, bbox, minConf = 0.15, nmsIou = 0.45 }) {
  const session = await getSession();
  const blob = new Blob([imageBytes]);
  const bitmap = await createImageBitmap(blob);
  try {
    const origW = bitmap.width;
    const origH = bitmap.height;
    const bounds = QCVision2DCore.roiCropBounds(bbox, origW, origH);
    if (!bounds) return { detections: [], skipped: true };
    const [cx1, cy1, cx2, cy2] = bounds;
    const cw = cx2 - cx1, ch = cy2 - cy1;
    const size = QCVision2DCore.INPUT_SIZE;
    const { scale, newW, newH, padX, padY } = QCVision2DCore.letterboxParams(cw, ch, size);

    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = 'rgb(114, 114, 114)';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';
    ctx.drawImage(bitmap, cx1, cy1, cw, ch, padX, padY, newW, newH);
    const rgba = ctx.getImageData(0, 0, size, size).data;
    const tensorData = QCVision2DCore.rgbaToNchwFloat32(rgba, size);

    const inputTensor = new ort.Tensor('float32', tensorData, [1, 3, size, size]);
    const results = await session.run({ [inputName]: inputTensor });
    const outTensor = results[session.outputNames[0]];
    const detections = QCVision2DCore.decodeYoloOutput(
      outTensor.data, outTensor.dims, cw, ch, scale, padX, padY, minConf, nmsIou,
    ).map((d) => ({
      ...d,
      bbox: [
        Math.round((d.bbox[0] + cx1) * 10) / 10,
        Math.round((d.bbox[1] + cy1) * 10) / 10,
        Math.round((d.bbox[2] + cx1) * 10) / 10,
        Math.round((d.bbox[3] + cy1) * 10) / 10,
      ],
    }));
    return { detections, skipped: false };
  } finally {
    bitmap.close();
  }
}

async function renderCrops({ imageBytes, cropRequests = [] }) {
  const blob = new Blob([imageBytes]);
  const bitmap = await createImageBitmap(blob);
  try {
    const crops = {};
    for (const req of cropRequests) {
      crops[req.key] = {
        thumb: await renderAnnotatedCrop(bitmap, req.bboxProj, req.bboxDet, { maxOut: 220, padFactor: 0.45, padMin: 28 }),
        wide: await renderAnnotatedCrop(bitmap, req.bboxProj, req.bboxDet, {
          maxOut: 640, padFactor: 1.15, padMin: 80, detLabel: req.detLabel || '', drawLabels: true,
        }),
      };
    }
    return { crops };
  } finally {
    bitmap.close();
  }
}

self.onmessage = ({ data: { port } }) => {
  port.onmessage = async ({ data }) => {
    const { reqId, action } = data || {};
    try {
      if (action === 'WARMUP') {
        await getSession();
        port.postMessage({ reqId, ok: true });
      } else if (action === 'DETECT') {
        const res = await detectImage(data);
        port.postMessage({ reqId, ok: true, result: res });
      } else if (action === 'DETECT_ROI') {
        const res = await detectImageRoi(data);
        port.postMessage({ reqId, ok: true, result: res });
      } else if (action === 'CROPS') {
        const res = await renderCrops(data);
        port.postMessage({ reqId, ok: true, result: res });
      } else {
        throw new Error(`Unknown action: ${action}`);
      }
    } catch (error) {
      port.postMessage({ reqId, ok: false, error: error?.message || String(error) });
    }
  };
  port.postMessage({ ready: true });
};
