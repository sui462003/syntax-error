"""CLI:  python -m qccuboid <check|benchmark|profiles> ..."""
from __future__ import annotations

import argparse
import dataclasses
import json
import re
import sys
from pathlib import Path

from .benchmark import make_demo_scene, run_benchmark
from .checkers import parse_frame_poses, run_checks
from .cvat_client import CvatClient
from .loader import load_annotations
from .report import print_summary, write_benchmark_markdown, write_check_markdown, write_report
from .rules import RULES_DIR, Rules, camera_2d_settings, list_profiles
from .vision2d import (
    DEFAULT_MODEL_PATH,
    YoloOnnxDetector,
    load_context_images_from_data_zip,
    verify_few_points_issues,
)

DEFAULT_RULES = RULES_DIR / "default(nuscene).json"


def _auto_find_scene_file(meta: dict, suffix: str) -> Path | None:
    """Tự động tìm file `<scene>_<suffix>` trong `data/cvat_ready/` theo tên task CVAT."""
    text = f"{meta.get('task_name', '')} {meta.get('source', '')}"
    m = re.search(r"(scene-\d{4})", text, flags=re.IGNORECASE)
    if not m:
        return None
    scene = m.group(1).lower()
    for base in (Path.cwd(), RULES_DIR.parent):
        cand = base / "data" / "cvat_ready" / scene / f"{scene}_{suffix}"
        if cand.is_file():
            return cand
    return None


def _auto_find_pose(meta: dict) -> Path | None:
    return _auto_find_scene_file(meta, "pose.json")


def _resolve_poses(a, meta: dict):
    if getattr(a, "no_pose", False):
        return None, None
    pose_path = Path(a.pose) if a.pose else _auto_find_pose(meta)
    if not pose_path:
        return None, None
    if not a.pose:
        print(f"[Auto-pose] Tự động nạp: {pose_path}")
    return parse_frame_poses(json.loads(pose_path.read_text(encoding="utf-8"))), str(pose_path)


def _resolve_vision2d(a, rules: Rules, meta: dict, client: CvatClient | None):
    """Chuẩn bị hàm xác minh 2D nếu profile bật hoặc truyền `--verify-2d` (mặc định tắt)."""
    cfg = camera_2d_settings(rules)
    enabled = cfg["enabled"]
    if getattr(a, "verify_2d", False):
        enabled = True
    if getattr(a, "no_verify_2d", False):
        enabled = False
    if not enabled:
        return None, None

    calib_path = Path(a.calib) if getattr(a, "calib", None) else _auto_find_scene_file(meta, "calib.json")
    if not calib_path or not calib_path.is_file():
        print("[Cảnh báo 2D] Đã bật xác minh 2D nhưng không tìm thấy file calibration (--calib). Bỏ qua xác minh 2D.")
        return None, None
    if not getattr(a, "calib", None):
        print(f"[Auto-calib] Tự động nạp: {calib_path}")
    calib = json.loads(calib_path.read_text(encoding="utf-8"))

    images_zip = Path(a.images_zip) if getattr(a, "images_zip", None) else (
        None if client is not None else _auto_find_scene_file(meta, "data.zip")
    )
    zip_cache = {}
    if images_zip and images_zip.is_file():
        print(f"[Vision-2D] Đọc ảnh camera từ: {images_zip}")
        zip_cache = load_context_images_from_data_zip(images_zip)

    def image_loader(frame: int) -> dict[str, bytes]:
        if frame in zip_cache:
            return zip_cache[frame]
        if client is not None and getattr(a, "job", None):
            return client.context_images(a.job, frame)
        return {}

    model_path = Path(a.model) if getattr(a, "model", None) else DEFAULT_MODEL_PATH
    detector = YoloOnnxDetector(model_path)
    # Cache detections theo (frame, cam) để benchmark nhiều seed chỉ infer mỗi ảnh 1 lần
    det_cache: dict[tuple[int, str], list[dict]] = {}

    class _CachedDetector:
        def detect_bytes(self, img_bytes: bytes, min_conf: float = 0.30, nms_iou: float = 0.45):
            return detector.detect_bytes(img_bytes, min_conf=min_conf, nms_iou=nms_iou)

    raw_cache_imgs: dict[int, dict[str, bytes]] = {}

    def cached_image_loader(frame: int) -> dict[str, bytes]:
        if frame not in raw_cache_imgs:
            raw_cache_imgs[frame] = image_loader(frame)
        return raw_cache_imgs[frame]

    def verify_fn(issues, boxes):
        # Dùng cache detection theo (frame, cam) xuyên suốt nhiều seed
        from .vision2d import compatible_coco_ids, match_projection, project_cuboid_to_cameras
        from .rules import norm as _norm

        eff_cfg = {**cfg, "enabled": True}
        if getattr(a, "v2d_conf", None) is not None:
            eff_cfg["min_conf"] = float(a.v2d_conf)
        if getattr(a, "v2d_iou", None) is not None:
            eff_cfg["min_iou_2d"] = float(a.v2d_iou)
        box_by_key = {(b.id, b.frame): b for b in boxes}
        vclasses = set(eff_cfg["verify_classes"]) if eff_cfg["verify_classes"] is not None else None
        suppressed_idx = set()
        suppressed_recs = []
        checked = 0
        missing = 0
        roi_runs = 0
        for idx, iss in enumerate(issues):
            if iss.type != "few_points":
                continue
            if iss.severity == "high" or (isinstance(iss.details, dict) and iss.details.get("points") == 0):
                continue
            b = box_by_key.get((iss.shape_id, iss.frame))
            if b is None:
                continue
            canon = rules.canonical(b.label)
            if vclasses is not None and (canon is None or _norm(canon) not in vclasses):
                continue
            allowed = compatible_coco_ids(canon or b.label, rules.is_vehicle(b.label))
            if not allowed:
                continue
            projs = project_cuboid_to_cameras(b, calib, min_box_px=eff_cfg["min_box_px"])
            if not projs:
                continue
            checked += 1
            matched = None
            for proj in projs:
                key = (int(iss.frame), proj["camera"])
                if key not in det_cache:
                    imgs = cached_image_loader(int(iss.frame))
                    raw_img = imgs.get(proj["camera"])
                    if not raw_img:
                        missing += 1
                        det_cache[key] = []
                    else:
                        det_cache[key] = detector.detect_bytes(raw_img, min_conf=eff_cfg["min_conf"])
                dets = det_cache[key]
                if dets:
                    matched = match_projection(proj, dets, allowed, eff_cfg["min_conf"], eff_cfg["min_iou_2d"])
                    if matched:
                        break
            if matched is None:
                for proj in projs:
                    raw_img = cached_image_loader(int(iss.frame)).get(proj["camera"])
                    if not raw_img:
                        continue
                    roi_dets = detector.detect_bytes_roi(raw_img, proj["bbox"], min_conf=eff_cfg["min_conf"])
                    roi_runs += 1
                    if roi_dets:
                        matched = match_projection(proj, roi_dets, allowed, eff_cfg["min_conf"], eff_cfg["min_iou_2d"])
                        if matched:
                            matched["roi_zoom"] = True
                            break
            if matched:
                suppressed_idx.add(idx)
                rec = dataclasses.asdict(iss) if dataclasses.is_dataclass(iss) else dict(iss)
                rec["verification_2d"] = matched
                suppressed_recs.append(rec)
        kept = [iss for i, iss in enumerate(issues) if i not in suppressed_idx]
        stats = {
            "enabled": True,
            "min_conf": eff_cfg["min_conf"],
            "min_iou_2d": eff_cfg["min_iou_2d"],
            "checked_issues": checked,
            "suppressed": len(suppressed_recs),
            "images_inferred": len(det_cache) + roi_runs,
            "missing_images": missing,
        }
        return kept, suppressed_recs, stats

    info = {"calib_file": str(calib_path), "model_file": str(model_path)}
    return verify_fn, info


def _load_input(a):
    """Trả về (boxes, points_by_frame|None, raw_ann, labels, meta, client|None)."""
    if a.job:
        c = CvatClient.from_env(a.host, a.org)
        job = c.job(a.job)
        task_id = job.get("task_id")
        task_name = ""
        if task_id is not None:
            try:
                task_name = c.task(task_id).get("name", "")
            except Exception:
                task_name = ""
        ann, labels = c.annotations(a.job), c.labels(a.job)
        boxes = load_annotations(ann, labels, job.get("stop_frame"))
        pts = c.point_clouds(a.job) if a.pcd else None
        meta = {"source": f"{c.host} job {a.job}", "task": task_id}
        if task_name:
            meta["task_name"] = task_name
        return boxes, pts, ann, labels, meta, c
    if a.annotations:
        ann = json.loads(Path(a.annotations).read_text(encoding="utf-8"))
        labels = json.loads(Path(a.labels).read_text(encoding="utf-8")) if a.labels else {}
        return load_annotations(ann, labels, a.stop_frame), None, ann, labels, {"source": a.annotations}, None
    sys.exit("Cần --job hoặc --annotations")


def cmd_check(a):
    rules = Rules.load(a.rules)
    boxes, pts, ann, labels, meta, client = _load_input(a)
    if not boxes:
        print(f"Không có cuboid nào trong {meta['source']} (0 lỗi).")
        return
    frame_poses, pose_file = _resolve_poses(a, meta)
    issues = run_checks(boxes, rules, pts, raw_ann=ann, labels=labels, frame_poses=frame_poses)
    verify_fn, v2d_info = _resolve_vision2d(a, rules, meta, client)
    v2d_stats = None
    v2d_suppressed = []
    if verify_fn is not None:
        issues, v2d_suppressed, v2d_stats = verify_fn(issues, boxes)
    if a.frame is not None:
        issues = [i for i in issues if i.frame == a.frame]
        meta["filter_frame"] = a.frame
    meta |= {
        "profile": rules["profile"],
        "n_cuboids": len(boxes),
        "points_checked": pts is not None,
        "pose_used": frame_poses is not None,
        "vision_2d_used": verify_fn is not None,
    }
    if pose_file:
        meta["pose_file"] = pose_file
    if v2d_stats is not None:
        meta["vision_2d"] = {**(v2d_info or {}), **v2d_stats}
        meta["suppressed_by_2d"] = v2d_suppressed
    frame_note = f", lọc frame {a.frame}" if a.frame is not None else ""
    v2d_note = f", xác minh Cam 2D: bỏ qua {v2d_stats['suppressed']}/{v2d_stats['checked_issues']} lỗi few_points ({v2d_stats['images_inferred']} ảnh)" if v2d_stats else ""
    print(f"Đã kiểm tra {len(boxes)} cuboid (profile '{rules['profile']}', đếm điểm LiDAR: {'có' if pts else 'không'}{v2d_note}{frame_note})")
    print_summary(issues)
    name = a.name or (f"job{a.job}" if a.job else Path(a.annotations).stem)
    jp, cp = write_report(issues, a.out, name, meta)
    mp = write_check_markdown(issues, a.out, name, meta)
    print(f"Báo cáo: {jp}\n         {cp}\n         {mp}")


def cmd_benchmark(a):
    rules = Rules.load(a.rules)
    client = None
    if a.demo:
        gt, pts = make_demo_scene(seed=a.seed)
        meta = {"source": "demo tổng hợp"}
    else:
        gt, pts, _, _, meta, client = _load_input(a)
        gt = [b for b in gt if not b.interpolated]
    if not gt:
        sys.exit(f"Job ({meta['source']}) chưa có cuboid nào nên không thể chạy benchmark. Hãy chọn job đã gán nhãn hoặc dùng --demo.")
    if len(gt) < 20:
        print(f"[Cảnh báo] Chỉ có {len(gt)} cuboid trong GT: số liệu benchmark có thể không ổn định (nên dùng job ≥ 50 cuboid).")
    frame_poses, pose_file = _resolve_poses(a, meta)
    verify_fn, v2d_info = (None, None) if a.demo else _resolve_vision2d(a, rules, meta, client)
    res = run_benchmark(
        gt, pts, rules, seeds=a.seeds, rate=a.rate, p_review=a.p_review,
        errors_per_job=a.errors_per_job, frame_poses=frame_poses, verify_2d_fn=verify_fn,
    )
    res["meta"] = meta | {
        "profile": rules["profile"],
        "n_gt_cuboids": len(gt),
        "pose_used": frame_poses is not None,
        "vision_2d_used": verify_fn is not None,
    }
    if pose_file:
        res["meta"]["pose_file"] = pose_file
    if v2d_info:
        res["meta"]["vision_2d_files"] = v2d_info
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    p = out / "benchmark.json"
    p.write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
    mp = write_benchmark_markdown(res, out, name="benchmark_report")
    d, i, h, r = res["detection"], res["iou3d"], res["heading_accuracy"], res["rework_simulation"]
    f = lambda x: "n/a" if x is None else f"{x:.3f}"
    print(f"Benchmark ({a.seeds} lần, tỉ lệ chèn lỗi {a.rate:.0%}, {len(gt)} cuboid, profile '{rules['profile']}')")
    if res.get("vision_2d"):
        v2 = res["vision_2d"]
        print(f"  [Cam 2D] GT few_points: {v2['gt_few_points_before']} -> {v2['gt_few_points_after']} (đã xác minh & bỏ qua {v2['gt_suppressed']} cảnh báo giả)")
    if res["gt_preexisting_issues"] > 0:
        print(f"  [Lưu ý] Nhãn GT ban đầu đã có {res['gt_preexisting_issues']} cảnh báo QC theo profile này -> precision_strict có thể thấp hơn thực tế.")
    for t in ("few_points", "bad_size", "overlap", "heading"):
        print(f"  {t:11} recall={f(d[t]['recall'])} precision(strict)={f(d[t]['precision_strict'])} (đã chèn {d[t]['injected_total']})")
    print(f"  Tổng: precision={f(d['overall']['precision_any'])} recall={f(d['overall']['recall_any'])}")
    print(f"  IoU 3D trung bình: trước={f(i['before'])} sau-tự-sửa={f(i['after_auto_fix'])} sau-sửa-tay(cận trên)={f(i['after_manual_fix_upper_bound'])}")
    print(f"  IoU trên hộp bị lỗi: trước={f(i['affected_before'])} sau-tự-sửa={f(i['affected_after_auto_fix'])} sau-sửa-tay={f(i['affected_after_manual_fix_upper_bound'])}")
    print(f"  Độ chính xác hướng: trước={f(h['before'])} sau-tự-sửa={f(h['after_auto_fix'])}")
    print(f"  [Mô phỏng] vòng bị trả lại: baseline={r['baseline']['mean_returned_rounds']:.2f} -> có tool={r['with_tool']['mean_returned_rounds']:.2f}")
    print(f"Kết quả: {p}\n         {mp}")


def cmd_profiles(a):
    if a.validate:
        r = Rules.load(a.validate)
        print(f"OK: profile '{r['profile']}' hợp lệ ({len(r['classes'])} class: {', '.join(r['classes'].keys())})")
        return
    print("Các profile có sẵn trong rules/:")
    for name in list_profiles():
        r = Rules.load(name)
        print(f"  - {name}: {len(r['classes'])} class | {r.get('description', '')[:90]}")


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="qccuboid", description="QC cuboid 3D cho CVAT")
    sub = ap.add_subparsers(dest="cmd", required=True)

    def common(p):
        p.add_argument("--job", type=int, help="id job CVAT (đọc qua API, cần .env)")
        p.add_argument("--host", help="vd http://localhost:8080 (mặc định lấy CVAT_HOST)")
        p.add_argument("--org", help="slug organization nếu có")
        p.add_argument("--pcd", action="store_true", help="tải PCD của job để đếm điểm LiDAR")
        p.add_argument("--annotations", help="file JSON annotation đã lưu thay vì gọi API")
        p.add_argument("--labels", help="file JSON {label_id: tên} đi kèm --annotations")
        p.add_argument("--stop-frame", type=int, help="frame cuối của job (để nội suy track)")
        p.add_argument("--rules", default=str(DEFAULT_RULES), help="file JSON hoặc tên profile trong rules/ (mặc định: default(nuscene))")
        p.add_argument("--pose", help="file JSON pose cảm biến LiDAR theo frame (mặc định tự tìm theo tên scene trong data/cvat_ready/)")
        p.add_argument("--no-pose", action="store_true", help="tắt tự động nạp pose JSON")
        p.add_argument("--verify-2d", action="store_true", help="bật xác minh lỗi few_points bằng ảnh camera 2D (ONNX, mặc định theo profile là tắt)")
        p.add_argument("--no-verify-2d", action="store_true", help="ép tắt xác minh 2D ngay cả khi profile bật")
        p.add_argument("--v2d-conf", type=float, help="ngưỡng độ tự tin AI 2D (0.05..1.0, mặc định theo profile là 0.15)")
        p.add_argument("--v2d-iou", type=float, help="ngưỡng IoU 2D khớp khung 3D chiếu (0.0..1.0, mặc định theo profile là 0.25)")
        p.add_argument("--calib", help="file *_calib.json cho xác minh 2D (mặc định tự tìm trong data/cvat_ready/)")
        p.add_argument("--images-zip", help="file *_data.zip cục bộ chứa related_images (tùy chọn khi chạy offline)")
        p.add_argument("--model", help="đường dẫn file model ONNX 2D (mặc định: extension/models/yolo11n.onnx)")
        p.add_argument("--out", default="reports")

    c = sub.add_parser("check", help="kiểm tra lỗi một job")
    common(c)
    c.add_argument("--frame", type=int, help="chỉ xuất lỗi của một frame cụ thể")
    c.add_argument("--name")
    c.set_defaults(fn=cmd_check)

    b = sub.add_parser("benchmark", help="chèn lỗi giả, đo precision/recall và IoU 3D")
    common(b)
    b.add_argument("--demo", action="store_true", help="dùng cảnh tổng hợp thay vì dữ liệu thật")
    b.add_argument("--seeds", type=int, default=5)
    b.add_argument("--rate", type=float, default=0.08)
    b.add_argument("--seed", type=int, default=0)
    b.add_argument("--p-review", type=float, default=0.5, help="xác suất reviewer thủ công bắt 1 lỗi/vòng (giả định)")
    b.add_argument("--errors-per-job", type=int, default=10, help="số lỗi giả định mỗi job cho mô phỏng vòng trả lại")
    b.set_defaults(fn=cmd_benchmark)

    pr = sub.add_parser("profiles", help="liệt kê hoặc kiểm tra hợp lệ profile")
    pr.add_argument("--validate", help="đường dẫn file JSON hoặc tên profile cần kiểm tra")
    pr.set_defaults(fn=cmd_profiles)

    a = ap.parse_args(argv)
    a.fn(a)


if __name__ == "__main__":
    main()
