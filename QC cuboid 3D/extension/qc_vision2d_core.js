// Lõi toán học & hậu xử lý xác minh ảnh 2D (port 1-1 từ qccuboid/vision2d.py).
// Chạy được trong cả Browser/Web Worker và Node.js (cho test parity).
(function (root) {
  const INPUT_SIZE = 640;
  const NEAR_CLIP = 0.15;
  const DEFAULT_NMS_IOU = 0.45;

  const COCO_RELEVANT = {
    0: 'person',
    1: 'bicycle',
    2: 'car',
    3: 'motorcycle',
    5: 'bus',
    7: 'truck',
  };
  const COCO_RELEVANT_IDS = [0, 1, 2, 3, 5, 7];

  const BOX_EDGES = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];

  const PEDESTRIAN_ALIASES = new Set(['pedestrian', 'person', 'human', 'adult', 'child', 'stroller', 'wheelchair']);
  const TWOWHEEL_ALIASES = new Set(['bicycle', 'bike', 'motorcycle', 'motorbike', 'scooter', 'two_wheels', 'cyclist']);
  const VEHICLE_ALIASES = new Set([
    'car', 'van', 'truck', 'bus', 'trailer', 'construction_vehicle',
    'special_vehicle', 'vehicle', 'pickup', 'sedan', 'suv', 'taxi',
  ]);

  const normName = (s) => (s || '').trim().toLowerCase().replace(/[ -]/g, '_');

  function compatibleCocoIds(canonicalLabel, isVehicle = false) {
    const k = normName(canonicalLabel);
    if (PEDESTRIAN_ALIASES.has(k)) return new Set([0]);
    if (k === 'two_wheels' || k === 'cyclist') return new Set([0, 1, 3]);
    if (TWOWHEEL_ALIASES.has(k)) return new Set([1, 3]);
    if (VEHICLE_ALIASES.has(k) || isVehicle) return new Set([2, 5, 7]);
    return new Set();
  }

  function cuboidCorners3d(center, rot, size) {
    const [cx, cy, cz] = center;
    const [rx, ry, rz] = rot;
    const hx = size[0] / 2, hy = size[1] / 2, hz = size[2] / 2;
    const sx = Math.sin(rx), cxr = Math.cos(rx);
    const sy = Math.sin(ry), cyr = Math.cos(ry);
    const sz = Math.sin(rz), czr = Math.cos(rz);
    // R = Rz @ Ry @ Rx (khớp Three.js Euler XYZ & qccuboid/vision2d.py)
    const r00 = czr * cyr, r01 = czr * sy * sx - sz * cxr, r02 = czr * sy * cxr + sz * sx;
    const r10 = sz * cyr, r11 = sz * sy * sx + czr * cxr, r12 = sz * sy * cxr - czr * sx;
    const r20 = -sy, r21 = cyr * sx, r22 = cyr * cxr;

    const local = [
      [hx, hy, -hz], [-hx, hy, -hz], [-hx, -hy, -hz], [hx, -hy, -hz],
      [hx, hy, hz], [-hx, hy, hz], [-hx, -hy, hz], [hx, -hy, hz],
    ];
    return local.map(([lx, ly, lz]) => [
      r00 * lx + r01 * ly + r02 * lz + cx,
      r10 * lx + r11 * ly + r12 * lz + cy,
      r20 * lx + r21 * ly + r22 * lz + cz,
    ]);
  }

  function camerasForFrame(calib, frame) {
    if (!calib || typeof calib !== 'object') return {};
    if (calib.frames && typeof calib.frames === 'object') {
      const f = calib.frames[String(frame)];
      if (f && typeof f === 'object' && Object.keys(f).length) return f;
    }
    return calib.cameras && typeof calib.cameras === 'object' ? calib.cameras : {};
  }

  function projectCuboidToCameras(box, calib, minBoxPx = 14) {
    const cams = camerasForFrame(calib, box.frame);
    const names = Object.keys(cams);
    if (!names.length) return [];
    const corners = cuboidCorners3d(box.center, box.rot, box.size);
    const out = [];

    for (const camName of names) {
      const cfg = cams[camName];
      const K = cfg?.intrinsic;
      const E = cfg?.extrinsic;
      if (!K || !E) continue;
      const W = Number(cfg.width) || 1600;
      const H = Number(cfg.height) || 900;

      const camPts = corners.map(([x, y, z]) => [
        E[0][0] * x + E[0][1] * y + E[0][2] * z + E[0][3],
        E[1][0] * x + E[1][1] * y + E[1][2] * z + E[1][3],
        E[2][0] * x + E[2][1] * y + E[2][2] * z + E[2][3],
      ]);
      if (camPts.every((p) => p[2] <= NEAR_CLIP)) continue;

      let rawX1 = Infinity, rawY1 = Infinity, rawX2 = -Infinity, rawY2 = -Infinity;
      let count = 0;
      const addPt = (p) => {
        const u = (K[0][0] * p[0] + K[0][2] * p[2]) / p[2];
        const v = (K[1][1] * p[1] + K[1][2] * p[2]) / p[2];
        if (u < rawX1) rawX1 = u;
        if (u > rawX2) rawX2 = u;
        if (v < rawY1) rawY1 = v;
        if (v > rawY2) rawY2 = v;
        count++;
      };

      for (const [i, j] of BOX_EDGES) {
        let a = camPts[i], b = camPts[j];
        if (a[2] < NEAR_CLIP && b[2] < NEAR_CLIP) continue;
        if (a[2] < NEAR_CLIP) {
          const t = (NEAR_CLIP - a[2]) / (b[2] - a[2]);
          a = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), NEAR_CLIP];
        } else if (b[2] < NEAR_CLIP) {
          const t = (NEAR_CLIP - b[2]) / (a[2] - b[2]);
          b = [b[0] + t * (a[0] - b[0]), b[1] + t * (a[1] - b[1]), NEAR_CLIP];
        }
        addPt(a);
        addPt(b);
      }
      if (!count) continue;

      const rawArea = Math.max(0, rawX2 - rawX1) * Math.max(0, rawY2 - rawY1);
      const x1 = Math.max(0, Math.min(W, rawX1));
      const y1 = Math.max(0, Math.min(H, rawY1));
      const x2 = Math.max(0, Math.min(W, rawX2));
      const y2 = Math.max(0, Math.min(H, rawY2));
      const bw = x2 - x1, bh = y2 - y1;
      if (bw < minBoxPx || bh < minBoxPx) continue;
      const visArea = bw * bh;
      if (rawArea > 0 && (visArea / rawArea) < 0.15) continue;

      out.push({
        camera: String(camName).toUpperCase(),
        bbox: [Math.round(x1 * 10) / 10, Math.round(y1 * 10) / 10, Math.round(x2 * 10) / 10, Math.round(y2 * 10) / 10],
        area: visArea,
        width: W,
        height: H,
      });
    }
    out.sort((a, b) => b.area - a.area);
    return out;
  }

  function iou2d(a, b) {
    const ix1 = Math.max(a[0], b[0]), iy1 = Math.max(a[1], b[1]);
    const ix2 = Math.min(a[2], b[2]), iy2 = Math.min(a[3], b[3]);
    const iw = Math.max(0, ix2 - ix1), ih = Math.max(0, iy2 - iy1);
    const inter = iw * ih;
    if (inter <= 0) return 0;
    const ua = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
    const ub = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
    const den = ua + ub - inter;
    return den > 0 ? inter / den : 0;
  }

  function letterboxParams(origW, origH, size = INPUT_SIZE) {
    const scale = Math.min(size / origW, size / origH);
    const newW = Math.max(1, Math.round(origW * scale));
    const newH = Math.max(1, Math.round(origH * scale));
    const padX = Math.floor((size - newW) / 2);
    const padY = Math.floor((size - newH) / 2);
    return { scale, newW, newH, padX, padY };
  }

  function roiCropBounds(bbox, origW, origH) {
    const [x1, y1, x2, y2] = bbox;
    const bw = Math.max(1, x2 - x1), bh = Math.max(1, y2 - y1);
    const padX = Math.max(120, bw * 1.2);
    const padY = Math.max(120, bh * 1.2);
    const cx1 = Math.max(0, Math.floor(x1 - padX));
    const cy1 = Math.max(0, Math.floor(y1 - padY));
    const cx2 = Math.min(origW, Math.ceil(x2 + padX));
    const cy2 = Math.min(origH, Math.ceil(y2 + padY));
    if (cx2 - cx1 < 24 || cy2 - cy1 < 24) return null;
    if ((cx2 - cx1) >= origW * 0.85 && (cy2 - cy1) >= origH * 0.85) return null;
    return [cx1, cy1, cx2, cy2];
  }

  function rgbaToNchwFloat32(rgba, size = INPUT_SIZE) {
    const hw = size * size;
    const out = new Float32Array(3 * hw);
    for (let i = 0; i < hw; i++) {
      const p = i * 4;
      out[i] = rgba[p] / 255;
      out[hw + i] = rgba[p + 1] / 255;
      out[2 * hw + i] = rgba[p + 2] / 255;
    }
    return out;
  }

  // Giải mã đầu ra [1, 84, 8400] của YOLO11n/YOLOv8n (1-1 với Python decode_yolo_output)
  function decodeYoloOutput(data, dims, origW, origH, scale, padX, padY, minConf = 0.30, nmsIou = DEFAULT_NMS_IOU) {
    // dims = [1, 84, 8400] hoặc [84, 8400]
    const nRows = dims.length === 3 ? dims[1] : dims[0];
    const nCols = dims.length === 3 ? dims[2] : dims[1];
    const transposed = nRows === 84; // true: [84, 8400]; false: [8400, 84]
    const nAnchors = transposed ? nCols : nRows;

    const byClass = new Map();
    for (const cid of COCO_RELEVANT_IDS) byClass.set(cid, []);

    const getVal = transposed
      ? (row, anchor) => data[row * nAnchors + anchor]
      : (row, anchor) => data[anchor * 84 + row];

    for (let a = 0; a < nAnchors; a++) {
      let bestCid = -1;
      let bestConf = minConf;
      for (const cid of COCO_RELEVANT_IDS) {
        const score = getVal(4 + cid, a);
        if (score >= bestConf) {
          bestConf = score;
          bestCid = cid;
        }
      }
      if (bestCid < 0) continue;

      const cx = getVal(0, a), cy = getVal(1, a), w = getVal(2, a), h = getVal(3, a);
      const x1 = Math.max(0, Math.min(origW, (cx - w * 0.5 - padX) / scale));
      const y1 = Math.max(0, Math.min(origH, (cy - h * 0.5 - padY) / scale));
      const x2 = Math.max(0, Math.min(origW, (cx + w * 0.5 - padX) / scale));
      const y2 = Math.max(0, Math.min(origH, (cy + h * 0.5 - padY) / scale));
      if (x2 - x1 < 2 || y2 - y1 < 2) continue;

      byClass.get(bestCid).push({
        cls_id: bestCid,
        cls_name: COCO_RELEVANT[bestCid],
        conf: Math.round(bestConf * 10000) / 10000,
        bbox: [Math.round(x1 * 10) / 10, Math.round(y1 * 10) / 10, Math.round(x2 * 10) / 10, Math.round(y2 * 10) / 10],
      });
    }

    const dets = [];
    for (const cid of COCO_RELEVANT_IDS) {
      const list = byClass.get(cid);
      if (!list.length) continue;
      list.sort((a, b) => b.conf - a.conf);
      const chosen = [];
      for (const cand of list) {
        if (chosen.every((c) => iou2d(cand.bbox, c.bbox) <= nmsIou)) {
          chosen.push(cand);
        }
      }
      for (const c of chosen) dets.push(c);
    }
    dets.sort((a, b) => b.conf - a.conf);
    return dets;
  }

  function matchProjection(proj, detections, allowedCoco, minConf, minIou2d) {
    let best = null;
    let bestIou = -1;
    for (const det of detections) {
      if (!allowedCoco.has(det.cls_id) || det.conf < minConf) continue;
      const iou = iou2d(proj.bbox, det.bbox);
      if (iou >= minIou2d && iou > bestIou) {
        bestIou = iou;
        best = {
          camera: proj.camera,
          coco_class: det.cls_name,
          conf: Math.round(det.conf * 1000) / 1000,
          iou_2d: Math.round(iou * 1000) / 1000,
          bbox_proj: proj.bbox,
          bbox_det: det.bbox,
        };
      }
    }
    return best;
  }

  async function parseContextImagePayload(arrayBuffer, readZipFn) {
    const u8 = new Uint8Array(arrayBuffer);
    if (u8.length < 4) return {};
    if (u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04) {
      const files = await readZipFn(arrayBuffer);
      const out = {};
      for (const f of files) {
        if (!/\.(jpe?g|png|webp)$/i.test(f.name)) continue;
        const base = f.name.replace(/\\/g, '/').split('/').pop().replace(/\.[^.]+$/, '').toUpperCase();
        out[base] = f.data;
      }
      return out;
    }
    return { CAM_FRONT: arrayBuffer };
  }

  const api = {
    INPUT_SIZE,
    DEFAULT_NMS_IOU,
    COCO_RELEVANT,
    COCO_RELEVANT_IDS,
    compatibleCocoIds,
    cuboidCorners3d,
    projectCuboidToCameras,
    iou2d,
    letterboxParams,
    roiCropBounds,
    rgbaToNchwFloat32,
    decodeYoloOutput,
    matchProjection,
    parseContextImagePayload,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QCVision2DCore = api;
})(typeof self !== 'undefined' ? self : this);
