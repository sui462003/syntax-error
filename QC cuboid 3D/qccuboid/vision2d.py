"""Xác minh lỗi `few_points` bằng ảnh Camera 2D dùng chung model ONNX (YOLO11n) giữa Python CLI và Extension.

Thuật toán 1-1 với `extension/qc_vision2d_core.js`:
  1. Chiếu 8 đỉnh cuboid 3D bị báo `few_points` lên các camera theo ma trận `calib.json`.
  2. Gom theo từng cặp `(frame, camera)` để mỗi ảnh chỉ tải & chạy ONNX tối đa 1 lần.
  3. Letterbox 640x640 (nền RGB 114, bilinear) -> chạy `yolo11n.onnx` -> decode [1, 84, 8400] -> NMS (0.45).
  4. So khớp `IoU 2D >= min_iou_2d` với các class COCO tương thích -> bỏ qua lỗi `few_points` và lưu minh chứng.
"""
from __future__ import annotations

import dataclasses
import io
import math
import re
import zipfile
from collections import defaultdict
from pathlib import Path
from typing import Callable

import numpy as np

from .rules import Rules, camera_2d_settings, norm

DEFAULT_MODEL_PATH = Path(__file__).resolve().parent.parent / "extension" / "models" / "yolo11n.onnx"
INPUT_SIZE = 640
NEAR_CLIP = 0.15
DEFAULT_NMS_IOU = 0.45

COCO_RELEVANT = {
    0: "person",
    1: "bicycle",
    2: "car",
    3: "motorcycle",
    5: "bus",
    7: "truck",
}
COCO_RELEVANT_IDS = tuple(COCO_RELEVANT.keys())

BOX_EDGES = (
    (0, 1), (1, 2), (2, 3), (3, 0),
    (4, 5), (5, 6), (6, 7), (7, 4),
    (0, 4), (1, 5), (2, 6), (3, 7),
)

_PEDESTRIAN_ALIASES = {"pedestrian", "person", "human", "adult", "child", "stroller", "wheelchair"}
_TWOWHEEL_ALIASES = {"bicycle", "bike", "motorcycle", "motorbike", "scooter", "two_wheels", "cyclist"}
_VEHICLE_ALIASES = {
    "car", "van", "truck", "bus", "trailer", "construction_vehicle",
    "special_vehicle", "vehicle", "pickup", "sedan", "suv", "taxi",
}


def compatible_coco_ids(canonical_label: str | None, is_vehicle: bool = False) -> set[int]:
    """Trả về tập class ID COCO có thể xác minh class 3D tương ứng (1-1 với JS)."""
    k = norm(canonical_label or "")
    if k in _PEDESTRIAN_ALIASES:
        return {0}
    if k == "two_wheels" or k == "cyclist":
        return {0, 1, 3}
    if k in _TWOWHEEL_ALIASES:
        return {1, 3}
    if k in _VEHICLE_ALIASES or is_vehicle:
        return {2, 5, 7}
    return set()


def cuboid_corners_3d(center, rot, size) -> np.ndarray:
    """8 đỉnh của cuboid trong hệ LiDAR (xoay Euler XYZ = Rz @ Ry @ Rx, khớp Three.js & cvat_bridge.js)."""
    cx, cy, cz = float(center[0]), float(center[1]), float(center[2])
    rx, ry, rz = float(rot[0]), float(rot[1]), float(rot[2])
    hx, hy, hz = float(size[0]) / 2.0, float(size[1]) / 2.0, float(size[2]) / 2.0
    local = np.array([
        [ hx,  hy, -hz],
        [-hx,  hy, -hz],
        [-hx, -hy, -hz],
        [ hx, -hy, -hz],
        [ hx,  hy,  hz],
        [-hx,  hy,  hz],
        [-hx, -hy,  hz],
        [ hx, -hy,  hz],
    ], dtype=np.float64)
    sx, cxr = math.sin(rx), math.cos(rx)
    sy, cyr = math.sin(ry), math.cos(ry)
    sz, czr = math.sin(rz), math.cos(rz)
    Rx = np.array([[1, 0, 0], [0, cxr, -sx], [0, sx, cxr]], dtype=np.float64)
    Ry = np.array([[cyr, 0, sy], [0, 1, 0], [-sy, 0, cyr]], dtype=np.float64)
    Rz = np.array([[czr, -sz, 0], [sz, czr, 0], [0, 0, 1]], dtype=np.float64)
    R = Rz @ Ry @ Rx
    return (local @ R.T) + np.array([cx, cy, cz], dtype=np.float64)


def _cameras_for_frame(calib: dict, frame: int) -> dict[str, dict]:
    frames = calib.get("frames")
    if isinstance(frames, dict):
        f = frames.get(str(frame))
        if isinstance(f, dict) and f:
            return f
    cams = calib.get("cameras")
    return cams if isinstance(cams, dict) else {}


def project_cuboid_to_cameras(box, calib: dict, min_box_px: int = 14) -> list[dict]:
    """Chiếu 1 cuboid lên tất cả camera có calibration, trả về danh sách chiếu hợp lệ sắp giảm dần theo diện tích."""
    cams = _cameras_for_frame(calib, int(box.frame))
    if not cams:
        return []
    corners = cuboid_corners_3d(box.center, box.rot, box.size)
    out = []
    for cam_name, cam_cfg in cams.items():
        intr = cam_cfg.get("intrinsic")
        extr = cam_cfg.get("extrinsic")
        if not intr or not extr:
            continue
        W = float(cam_cfg.get("width", 1600))
        H = float(cam_cfg.get("height", 900))
        E = np.asarray(extr, dtype=np.float64)
        K = np.asarray(intr, dtype=np.float64)
        # Transform 8 corners -> camera frame
        cam_pts = corners @ E[:3, :3].T + E[:3, 3]
        if np.all(cam_pts[:, 2] <= NEAR_CLIP):
            continue
        us, vs = [], []
        for i, j in BOX_EDGES:
            a, b = cam_pts[i], cam_pts[j]
            if a[2] < NEAR_CLIP and b[2] < NEAR_CLIP:
                continue
            pa, pb = a, b
            if pa[2] < NEAR_CLIP:
                t = (NEAR_CLIP - pa[2]) / (pb[2] - pa[2])
                pa = pa + t * (pb - pa)
            elif pb[2] < NEAR_CLIP:
                t = (NEAR_CLIP - pb[2]) / (pa[2] - pb[2])
                pb = pb + t * (pa - pb)
            for p in (pa, pb):
                us.append((K[0, 0] * p[0] + K[0, 2] * p[2]) / p[2])
                vs.append((K[1, 1] * p[1] + K[1, 2] * p[2]) / p[2])
        if not us:
            continue
        raw_x1, raw_x2 = min(us), max(us)
        raw_y1, raw_y2 = min(vs), max(vs)
        raw_area = max(0.0, raw_x2 - raw_x1) * max(0.0, raw_y2 - raw_y1)
        x1 = max(0.0, min(W, raw_x1))
        y1 = max(0.0, min(H, raw_y1))
        x2 = max(0.0, min(W, raw_x2))
        y2 = max(0.0, min(H, raw_y2))
        bw, bh = x2 - x1, y2 - y1
        if bw < min_box_px or bh < min_box_px:
            continue
        vis_area = bw * bh
        if raw_area > 0 and (vis_area / raw_area) < 0.15:
            continue
        out.append({
            "camera": str(cam_name).upper(),
            "bbox": [round(float(x1), 1), round(float(y1), 1), round(float(x2), 1), round(float(y2), 1)],
            "area": float(vis_area),
            "width": int(W),
            "height": int(H),
        })
    out.sort(key=lambda r: r["area"], reverse=True)
    return out


def iou_2d(a: list[float], b: list[float]) -> float:
    ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
    ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
    iw, ih = max(0.0, ix2 - ix1), max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0:
        return 0.0
    ua = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    ub = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
    den = ua + ub - inter
    return inter / den if den > 0 else 0.0


def letterbox_rgb(img_rgb: np.ndarray, size: int = INPUT_SIZE) -> tuple[np.ndarray, float, int, int]:
    """Resize giữ tỉ lệ vào khung size x size nền (114, 114, 114), trả về tensor NCHW float32 [0,1]."""
    from PIL import Image

    H, W = img_rgb.shape[:2]
    scale = min(size / W, size / H)
    new_w = max(1, int(round(W * scale)))
    new_h = max(1, int(round(H * scale)))
    pad_x = (size - new_w) // 2
    pad_y = (size - new_h) // 2

    pil_img = Image.fromarray(img_rgb, mode="RGB").resize((new_w, new_h), Image.Resampling.BILINEAR)
    canvas = np.full((size, size, 3), 114, dtype=np.uint8)
    canvas[pad_y:pad_y + new_h, pad_x:pad_x + new_w] = np.asarray(pil_img, dtype=np.uint8)
    tensor = np.ascontiguousarray(canvas.transpose(2, 0, 1), dtype=np.float32) / 255.0
    return tensor[None, ...], scale, pad_x, pad_y


def decode_yolo_output(
    output: np.ndarray,
    orig_w: int,
    orig_h: int,
    scale: float,
    pad_x: int,
    pad_y: int,
    min_conf: float = 0.30,
    nms_iou: float = DEFAULT_NMS_IOU,
) -> list[dict]:
    """Giải mã tensor đầu ra [1, 84, 8400] của YOLO11/YOLOv8 + NMS theo từng class (1-1 với JS)."""
    arr = np.asarray(output, dtype=np.float32)
    if arr.ndim == 3:
        arr = arr[0]
    if arr.shape[0] == 84:
        # [84, 8400] -> [8400, 84]
        arr = arr.T
    # Chỉ lọc 6 class COCO liên quan đến giao thông
    cls_scores = arr[:, [4 + cid for cid in COCO_RELEVANT_IDS]]
    best_idx = np.argmax(cls_scores, axis=1)
    best_conf = cls_scores[np.arange(len(arr)), best_idx]
    mask = best_conf >= min_conf
    if not np.any(mask):
        return []

    kept = arr[mask]
    confs = best_conf[mask]
    cids = np.array([COCO_RELEVANT_IDS[i] for i in best_idx[mask]], dtype=np.int32)

    cx, cy, w, h = kept[:, 0], kept[:, 1], kept[:, 2], kept[:, 3]
    x1 = np.clip((cx - w * 0.5 - pad_x) / scale, 0.0, float(orig_w))
    y1 = np.clip((cy - h * 0.5 - pad_y) / scale, 0.0, float(orig_h))
    x2 = np.clip((cx + w * 0.5 - pad_x) / scale, 0.0, float(orig_w))
    y2 = np.clip((cy + h * 0.5 - pad_y) / scale, 0.0, float(orig_h))

    dets = []
    for cid in COCO_RELEVANT_IDS:
        cm = np.where(cids == cid)[0]
        if not len(cm):
            continue
        order = cm[np.argsort(-confs[cm])]
        chosen = []
        for idx in order:
            box = [float(x1[idx]), float(y1[idx]), float(x2[idx]), float(y2[idx])]
            if box[2] - box[0] < 2.0 or box[3] - box[1] < 2.0:
                continue
            if all(iou_2d(box, c["bbox"]) <= nms_iou for c in chosen):
                chosen.append({
                    "cls_id": int(cid),
                    "cls_name": COCO_RELEVANT[int(cid)],
                    "conf": round(float(confs[idx]), 4),
                    "bbox": [round(v, 1) for v in box],
                })
        dets.extend(chosen)
    dets.sort(key=lambda d: d["conf"], reverse=True)
    return dets


def roi_crop_bounds(bbox: list[float], orig_w: int, orig_h: int) -> tuple[int, int, int, int] | None:
    """Tính khung cắt cận cảnh (ROI) quanh khung chiếu 3D (1-1 với JS) để detect vật ở xa rõ hơn."""
    x1, y1, x2, y2 = bbox
    bw, bh = max(1.0, x2 - x1), max(1.0, y2 - y1)
    pad_x = max(120.0, bw * 1.2)
    pad_y = max(120.0, bh * 1.2)
    cx1 = max(0, int(math.floor(x1 - pad_x)))
    cy1 = max(0, int(math.floor(y1 - pad_y)))
    cx2 = min(orig_w, int(math.ceil(x2 + pad_x)))
    cy2 = min(orig_h, int(math.ceil(y2 + pad_y)))
    if cx2 - cx1 < 24 or cy2 - cy1 < 24:
        return None
    # Nếu khung cắt gần bằng toàn bộ ảnh thì không cần chạy lại vòng 2
    if (cx2 - cx1) >= orig_w * 0.85 and (cy2 - cy1) >= orig_h * 0.85:
        return None
    return cx1, cy1, cx2, cy2


class YoloOnnxDetector:
    """Chạy đúng file `extension/models/yolo11n.onnx` dùng chung với Chrome Extension."""

    def __init__(self, model_path: str | Path = DEFAULT_MODEL_PATH):
        self.model_path = Path(model_path)
        if not self.model_path.is_file():
            raise FileNotFoundError(f"Không tìm thấy model ONNX 2D tại: {self.model_path}")
        self._ort_session = None
        self._ort_input_name = None
        self._cv2_net = None
        try:
            import onnxruntime as ort
            opts = ort.SessionOptions()
            opts.log_severity_level = 3
            self._ort_session = ort.InferenceSession(
                str(self.model_path), sess_options=opts, providers=["CPUExecutionProvider"]
            )
            self._ort_input_name = self._ort_session.get_inputs()[0].name
        except ImportError:
            import cv2
            self._cv2_net = cv2.dnn.readNetFromONNX(str(self.model_path))

    def detect_rgb(self, img_rgb: np.ndarray, min_conf: float = 0.30, nms_iou: float = DEFAULT_NMS_IOU) -> list[dict]:
        orig_h, orig_w = img_rgb.shape[:2]
        tensor, scale, pad_x, pad_y = letterbox_rgb(img_rgb, INPUT_SIZE)
        if self._ort_session is not None:
            raw = self._ort_session.run(None, {self._ort_input_name: tensor})[0]
        else:
            self._cv2_net.setInput(tensor)
            raw = self._cv2_net.forward()
        return decode_yolo_output(raw, orig_w, orig_h, scale, pad_x, pad_y, min_conf=min_conf, nms_iou=nms_iou)

    def detect_bytes(self, img_bytes: bytes, min_conf: float = 0.15, nms_iou: float = DEFAULT_NMS_IOU) -> list[dict]:
        from PIL import Image
        with Image.open(io.BytesIO(img_bytes)) as im:
            rgb = np.asarray(im.convert("RGB"), dtype=np.uint8)
        return self.detect_rgb(rgb, min_conf=min_conf, nms_iou=nms_iou)

    def detect_bytes_roi(
        self, img_bytes: bytes, bbox: list[float], min_conf: float = 0.15, nms_iou: float = DEFAULT_NMS_IOU
    ) -> list[dict]:
        """Vòng 2 (zoom cận cảnh): cắt ROI quanh khung chiếu 3D rồi chạy YOLO ở độ phân giải gốc."""
        from PIL import Image
        with Image.open(io.BytesIO(img_bytes)) as im:
            W, H = im.size
            bounds = roi_crop_bounds(bbox, W, H)
            if bounds is None:
                return []
            cx1, cy1, cx2, cy2 = bounds
            rgb = np.asarray(im.crop((cx1, cy1, cx2, cy2)).convert("RGB"), dtype=np.uint8)
        dets = self.detect_rgb(rgb, min_conf=min_conf, nms_iou=nms_iou)
        for d in dets:
            bx1, by1, bx2, by2 = d["bbox"]
            d["bbox"] = [round(bx1 + cx1, 1), round(by1 + cy1, 1), round(bx2 + cx1, 1), round(by2 + cy1, 1)]
        return dets


def parse_context_image_payload(raw_bytes: bytes) -> dict[str, bytes]:
    """Đọc payload trả về từ CVAT `/api/jobs/<id>/data?type=context_image&number=<f>` (hỗ trợ cả ZIP 6 cam và ảnh đơn)."""
    if not raw_bytes:
        return {}
    if raw_bytes[:4] == b"PK\x03\x04":
        out = {}
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                low = info.filename.lower()
                if not low.endswith((".jpg", ".jpeg", ".png", ".webp")):
                    continue
                cam = Path(info.filename).stem.upper()
                out[cam] = zf.read(info)
        return out
    return {"CAM_FRONT": raw_bytes}


def load_context_images_from_data_zip(zip_path: str | Path, frames: set[int] | None = None) -> dict[int, dict[str, bytes]]:
    """Đọc ảnh `related_images/<frame:06d>_pcd/<CAM>.jpg` trực tiếp từ file `*_data.zip` cục bộ."""
    out: dict[int, dict[str, bytes]] = defaultdict(dict)
    pat = re.compile(r"related_images/(\d+)[^/]*/([^/]+)\.(?:jpe?g|png|webp)$", re.IGNORECASE)
    with zipfile.ZipFile(zip_path) as zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            m = pat.search(info.filename.replace("\\", "/"))
            if not m:
                continue
            frame_idx = int(m.group(1))
            if frames is not None and frame_idx not in frames:
                continue
            cam = m.group(2).upper()
            out[frame_idx][cam] = zf.read(info)
    return dict(out)


def match_projection(
    proj: dict,
    detections: list[dict],
    allowed_coco: set[int],
    min_conf: float,
    min_iou_2d: float,
) -> dict | None:
    """Tìm detection 2D khớp tốt nhất với khung chiếu 3D->2D."""
    best = None
    best_iou = -1.0
    for det in detections:
        if det["cls_id"] not in allowed_coco or det["conf"] < min_conf:
            continue
        iou = iou_2d(proj["bbox"], det["bbox"])
        if iou >= min_iou_2d and iou > best_iou:
            best_iou = iou
            best = {
                "camera": proj["camera"],
                "coco_class": det["cls_name"],
                "conf": round(float(det["conf"]), 3),
                "iou_2d": round(float(iou), 3),
                "bbox_proj": proj["bbox"],
                "bbox_det": det["bbox"],
            }
    return best


def verify_few_points_issues(
    issues: list,
    boxes: list,
    rules: Rules,
    calib: dict,
    image_loader: Callable[[int], dict[str, bytes]],
    detector: YoloOnnxDetector | None = None,
    settings_override: dict | None = None,
) -> tuple[list, list[dict], dict]:
    """Tham chiếu ảnh 2D để bỏ qua lỗi `few_points` khi thấy rõ vật thể trên camera.

    Trả về `(kept_issues, suppressed_records, stats)`.
    """
    cfg = camera_2d_settings(rules)
    if settings_override:
        cfg = {**cfg, **settings_override}
    stats = {
        "enabled": bool(cfg["enabled"]),
        "checked_issues": 0,
        "suppressed": 0,
        "images_inferred": 0,
        "missing_images": 0,
    }
    if not cfg["enabled"] or not calib:
        return list(issues), [], stats

    box_by_key = {(b.id, b.frame): b for b in boxes}
    verify_classes = set(cfg["verify_classes"]) if cfg["verify_classes"] is not None else None

    # Bước 1: Lọc ứng viên few_points & chiếu lên các camera
    candidates = []  # list of (issue_idx, issue, allowed_coco, projections)
    needed_by_frame: dict[int, set[str]] = defaultdict(set)
    for idx, iss in enumerate(issues):
        if iss.type != "few_points":
            continue
        # Lỗi nghiêm trọng (0 điểm LiDAR) luôn giữ nguyên, không bỏ qua bằng ảnh 2D
        if iss.severity == "high" or (isinstance(iss.details, dict) and iss.details.get("points") == 0):
            continue
        b = box_by_key.get((iss.shape_id, iss.frame))
        if b is None:
            continue
        canon = rules.canonical(b.label)
        if verify_classes is not None and (canon is None or norm(canon) not in verify_classes):
            continue
        allowed_coco = compatible_coco_ids(canon or b.label, rules.is_vehicle(b.label))
        if not allowed_coco:
            continue
        projs = project_cuboid_to_cameras(b, calib, min_box_px=cfg["min_box_px"])
        if not projs:
            continue
        candidates.append((idx, iss, allowed_coco, projs))
        for p in projs:
            needed_by_frame[int(iss.frame)].add(p["camera"])

    stats["checked_issues"] = len(candidates)
    if not candidates:
        return list(issues), [], stats

    det_engine = detector or YoloOnnxDetector()
    frame_images_cache: dict[int, dict[str, bytes]] = {}
    det_cache: dict[tuple[int, str], list[dict]] = {}

    def get_dets(frame: int, cam: str) -> list[dict] | None:
        key = (frame, cam)
        if key in det_cache:
            return det_cache[key]
        if frame not in frame_images_cache:
            try:
                imgs = image_loader(frame) or {}
                frame_images_cache[frame] = {str(k).upper(): v for k, v in imgs.items()}
            except Exception:
                frame_images_cache[frame] = {}
        img_bytes = frame_images_cache[frame].get(cam)
        if not img_bytes:
            stats["missing_images"] += 1
            det_cache[key] = []
            return None
        dets = det_engine.detect_bytes(img_bytes, min_conf=cfg["min_conf"])
        stats["images_inferred"] += 1
        det_cache[key] = dets
        return dets

    suppressed_indices = set()
    suppressed_records = []
    for idx, iss, allowed_coco, projs in candidates:
        matched = None
        for proj in projs:
            dets = get_dets(int(iss.frame), proj["camera"])
            if dets:
                matched = match_projection(proj, dets, allowed_coco, cfg["min_conf"], cfg["min_iou_2d"])
                if matched:
                    break
        # Vòng 2 (zoom cận cảnh ROI): nếu ảnh toàn cảnh bỏ sót xe ở xa/khuất một phần, cắt zoom quanh khung chiếu 3D
        if matched is None and hasattr(det_engine, "detect_bytes_roi"):
            for proj in projs:
                img_bytes = frame_images_cache.get(int(iss.frame), {}).get(proj["camera"])
                if not img_bytes:
                    continue
                roi_dets = det_engine.detect_bytes_roi(img_bytes, proj["bbox"], min_conf=cfg["min_conf"])
                if roi_dets:
                    stats["images_inferred"] += 1
                    matched = match_projection(proj, roi_dets, allowed_coco, cfg["min_conf"], cfg["min_iou_2d"])
                    if matched:
                        matched["roi_zoom"] = True
                        break
        if matched:
            suppressed_indices.add(idx)
            rec = dataclasses.asdict(iss) if dataclasses.is_dataclass(iss) else dict(iss)
            rec["verification_2d"] = matched
            suppressed_records.append(rec)

    kept = [iss for i, iss in enumerate(issues) if i not in suppressed_indices]
    stats["suppressed"] = len(suppressed_records)
    return kept, suppressed_records, stats
