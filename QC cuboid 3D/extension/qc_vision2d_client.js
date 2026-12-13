// Điều phối xác minh lỗi `few_points` bằng ảnh Camera 2D dùng model ONNX chung (`models/yolo11n.onnx`).
(function (root) {
  const HOST_PATH = 'qc_vision2d_host.html';
  const START_TIMEOUT_MS = 15000;
  const CALL_TIMEOUT_MS = 90000;

  let clientPromise = null;

  function connectWorker() {
    if (clientPromise) return clientPromise;
    clientPromise = new Promise((resolve, reject) => {
      if (typeof document === 'undefined' || !chrome?.runtime?.getURL) {
        reject(new Error('Không hỗ trợ khởi tạo worker 2D ngoài trình duyệt'));
        return;
      }
      const hostUrl = chrome.runtime.getURL(HOST_PATH);
      const origin = new URL(hostUrl).origin;
      const iframe = document.createElement('iframe');
      iframe.hidden = true;
      iframe.setAttribute('aria-hidden', 'true');
      iframe.src = hostUrl;

      const { port1, port2 } = new MessageChannel();
      const pending = new Map();
      let seq = 1;
      let settled = false;

      const failStart = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        port1.close();
        iframe.remove();
        clientPromise = null;
        reject(err);
      };

      const timer = setTimeout(() => failStart(new Error('Quá thời gian khởi tạo worker ONNX 2D')), START_TIMEOUT_MS);

      port1.onmessage = ({ data }) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          if (data?.ready) {
            resolve({
              call(payload, transfer = []) {
                return new Promise((res, rej) => {
                  const reqId = seq++;
                  const t = setTimeout(() => {
                    pending.delete(reqId);
                    rej(new Error('Quá thời gian xử lý ảnh 2D'));
                  }, CALL_TIMEOUT_MS);
                  pending.set(reqId, { res, rej, t });
                  port1.postMessage({ ...payload, reqId }, transfer);
                });
              },
            });
          } else {
            failStart(new Error(data?.error || 'Không khởi động được worker ONNX 2D'));
          }
          return;
        }
        const entry = pending.get(data?.reqId);
        if (!entry) return;
        pending.delete(data.reqId);
        clearTimeout(entry.t);
        if (data.ok) entry.res(data.result);
        else entry.rej(new Error(data.error || 'Lỗi chạy ONNX 2D'));
      };

      iframe.onload = () => {
        try {
          iframe.contentWindow.postMessage({ type: 'QC_VISION2D_CONNECT' }, origin, [port2]);
        } catch (err) {
          failStart(err);
        }
      };
      iframe.onerror = () => failStart(new Error('Không nạp được trang host ONNX 2D'));
      (document.documentElement || document.body).append(iframe);
    });
    return clientPromise;
  }

  async function verifyFewPoints({
    issues,
    boxes,
    rules,
    calib,
    getContextImages,
    lidarPatches = null,
    settingsOverride,
    onProgress = () => {},
  }) {
    const QC = root.QC;
    const V2D = root.QCVision2DCore;
    const baseCfg = QC.camera2dSettings(rules.data);
    const cfg = settingsOverride ? { ...baseCfg, ...settingsOverride } : baseCfg;
    const stats = {
      enabled: Boolean(cfg.enabled),
      checkedIssues: 0,
      suppressed: 0,
      imagesInferred: 0,
      missingImages: 0,
    };
    if (!cfg.enabled || !calib) return { issues: issues.slice(), suppressed: [], stats };

    const boxByKey = new Map();
    for (const b of boxes) boxByKey.set(`${b.id}|${b.frame}`, b);
    const verifyClasses = Array.isArray(cfg.verify_classes) ? new Set(cfg.verify_classes) : null;

    const candidates = [];
    for (let idx = 0; idx < issues.length; idx++) {
      const iss = issues[idx];
      if (iss.type !== 'few_points') continue;
      // Lỗi nghiêm trọng (0 điểm LiDAR) luôn giữ nguyên, không bỏ qua bằng ảnh 2D
      if (iss.severity === 'high' || iss.details?.points === 0) continue;
      const box = boxByKey.get(`${iss.shape_id}|${iss.frame}`);
      if (!box) continue;
      const canon = rules.canonical(box.label);
      if (verifyClasses && (!canon || !verifyClasses.has(canon.toLowerCase()))) continue;
      const allowedCoco = V2D.compatibleCocoIds(canon || box.label, rules.isVehicle(box.label));
      if (!allowedCoco.size) continue;
      const projs = V2D.projectCuboidToCameras(box, calib, cfg.min_box_px);
      if (!projs.length) continue;
      candidates.push({ idx, iss, allowedCoco, projs });
    }

    stats.checkedIssues = candidates.length;
    if (!candidates.length) return { issues: issues.slice(), suppressed: [], stats };

    onProgress(`Đang nạp model ONNX 2D để xác minh ${candidates.length} lỗi ít điểm…`);
    const worker = await connectWorker();

    const frameImages = new Map();
    const detCache = new Map();

    async function getFrameImages(frame) {
      if (frameImages.has(frame)) return frameImages.get(frame);
      try {
        const rawBuf = await getContextImages(frame);
        const parsed = await V2D.parseContextImagePayload(rawBuf, QC.readZip);
        frameImages.set(frame, parsed);
        return parsed;
      } catch (_) {
        frameImages.set(frame, {});
        return {};
      }
    }

    async function getDetections(frame, camera) {
      const key = `${frame}|${camera}`;
      if (detCache.has(key)) return detCache.get(key);
      const imgs = await getFrameImages(frame);
      const imgBuf = imgs[camera];
      if (!imgBuf) {
        stats.missingImages++;
        detCache.set(key, []);
        return [];
      }
      onProgress(`Đang quét ảnh 2D Frame ${frame} (${camera}) · ${stats.imagesInferred + 1} ảnh…`);
      // Sao chép buffer để giữ lại cho bước cắt thumbnail minh chứng nếu khớp
      const copy = imgBuf.slice(0);
      const res = await worker.call(
        { action: 'DETECT', imageBytes: copy, minConf: cfg.min_conf, nmsIou: V2D.DEFAULT_NMS_IOU },
        [copy],
      );
      stats.imagesInferred++;
      const dets = res?.detections || [];
      detCache.set(key, dets);
      return dets;
    }

    const suppressedIdx = new Set();
    const suppressed = [];
    const cropsByFrameCam = new Map();

    for (const cand of candidates) {
      let matched = null;
      for (const proj of cand.projs) {
        const dets = await getDetections(cand.iss.frame, proj.camera);
        if (!dets.length) continue;
        matched = V2D.matchProjection(proj, dets, cand.allowedCoco, cfg.min_conf, cfg.min_iou_2d);
        if (matched) break;
      }
      // Vòng 2 (zoom cận cảnh ROI): nếu ảnh toàn cảnh bỏ sót xe ở xa/khuất một phần, cắt zoom quanh khung 3D chiếu
      if (!matched) {
        const imgs = frameImages.get(cand.iss.frame) || {};
        for (const proj of cand.projs) {
          const imgBuf = imgs[proj.camera];
          if (!imgBuf) continue;
          onProgress(`Đang soi cận cảnh ROI Frame ${cand.iss.frame} (${proj.camera})…`);
          const copy = imgBuf.slice(0);
          const roiRes = await worker.call(
            { action: 'DETECT_ROI', imageBytes: copy, bbox: proj.bbox, minConf: cfg.min_conf, nmsIou: V2D.DEFAULT_NMS_IOU },
            [copy],
          );
          if (!roiRes?.skipped) stats.imagesInferred++;
          const roiDets = roiRes?.detections || [];
          if (roiDets.length) {
            matched = V2D.matchProjection(proj, roiDets, cand.allowedCoco, cfg.min_conf, cfg.min_iou_2d);
            if (matched) {
              matched.roi_zoom = true;
              break;
            }
          }
        }
      }
      if (matched) {
        suppressedIdx.add(cand.idx);
        const bKey = `${cand.iss.shape_id}|${cand.iss.frame}`;
        const boxObj = boxByKey.get(bKey);
        const patch = lidarPatches?.get(bKey) || null;
        const rec = {
          ...cand.iss,
          verification_2d: {
            ...matched,
            cuboid_3d: boxObj ? {
              center: boxObj.center.slice(),
              rot: boxObj.rot.slice(),
              size: boxObj.size.slice(),
              label: boxObj.label,
              dist_m: Math.round(Math.hypot(boxObj.center[0], boxObj.center[1]) * 10) / 10,
            } : null,
            lidar_patch: patch,
          },
        };
        suppressed.push(rec);
        const fcKey = `${cand.iss.frame}|${matched.camera}`;
        if (!cropsByFrameCam.has(fcKey)) cropsByFrameCam.set(fcKey, []);
        cropsByFrameCam.get(fcKey).push({
          key: String(suppressed.length - 1),
          rec,
          bboxProj: matched.bbox_proj,
          bboxDet: matched.bbox_det,
          detLabel: `AI 2D: ${matched.coco_class} ${Math.round(matched.conf * 100)}%`,
        });
      }
    }

    // Tạo ảnh crop 2D (thumbnail + bản phóng rộng có nhãn 2 khung) cho màn hình đối chiếu 3D <-> 2D
    for (const [fcKey, reqs] of cropsByFrameCam.entries()) {
      const [frameStr, camera] = fcKey.split('|');
      const imgs = frameImages.get(Number(frameStr));
      const imgBuf = imgs?.[camera];
      if (!imgBuf) continue;
      try {
        const copy = imgBuf.slice(0);
        const cropRes = await worker.call(
          {
            action: 'CROPS',
            imageBytes: copy,
            cropRequests: reqs.map(({ key, bboxProj, bboxDet, detLabel }) => ({ key, bboxProj, bboxDet, detLabel })),
          },
          [copy],
        );
        for (const r of reqs) {
          const item = cropRes?.crops?.[r.key];
          if (item?.thumb) r.rec.verification_2d.crop_data_url = item.thumb;
          if (item?.wide) r.rec.verification_2d.wide_data_url = item.wide;
        }
      } catch (_) {}
    }

    const kept = issues.filter((_, idx) => !suppressedIdx.has(idx));
    stats.suppressed = suppressed.length;
    return { issues: kept, suppressed, stats };
  }

  root.QCVision2D = { verifyFewPoints };
})(typeof self !== 'undefined' ? self : this);
