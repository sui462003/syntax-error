"""CLI:  python -m qccuboid <check|benchmark|profiles> ..."""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

from .benchmark import make_demo_scene, run_benchmark
from .checkers import parse_frame_poses, run_checks
from .cvat_client import CvatClient
from .loader import load_annotations
from .report import print_summary, write_benchmark_markdown, write_check_markdown, write_report
from .rules import RULES_DIR, Rules, list_profiles

DEFAULT_RULES = RULES_DIR / "default(nuscene).json"


def _auto_find_pose(meta: dict) -> Path | None:
    """Tự động tìm file `<scene>_pose.json` trong `data/cvat_ready/` theo tên task CVAT."""
    text = f"{meta.get('task_name', '')} {meta.get('source', '')}"
    m = re.search(r"(scene-\d{4})", text, flags=re.IGNORECASE)
    if not m:
        return None
    scene = m.group(1).lower()
    for base in (Path.cwd(), RULES_DIR.parent):
        cand = base / "data" / "cvat_ready" / scene / f"{scene}_pose.json"
        if cand.is_file():
            return cand
    return None


def _resolve_poses(a, meta: dict):
    if getattr(a, "no_pose", False):
        return None, None
    pose_path = Path(a.pose) if a.pose else _auto_find_pose(meta)
    if not pose_path:
        return None, None
    if not a.pose:
        print(f"[Auto-pose] Tự động nạp: {pose_path}")
    return parse_frame_poses(json.loads(pose_path.read_text(encoding="utf-8"))), str(pose_path)


def _load_input(a):
    """Trả về (boxes, points_by_frame|None, raw_ann, labels, meta)."""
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
        return boxes, pts, ann, labels, meta
    if a.annotations:
        ann = json.loads(Path(a.annotations).read_text(encoding="utf-8"))
        labels = json.loads(Path(a.labels).read_text(encoding="utf-8")) if a.labels else {}
        return load_annotations(ann, labels, a.stop_frame), None, ann, labels, {"source": a.annotations}
    sys.exit("Cần --job hoặc --annotations")


def cmd_check(a):
    rules = Rules.load(a.rules)
    boxes, pts, ann, labels, meta = _load_input(a)
    if not boxes:
        print(f"Không có cuboid nào trong {meta['source']} (0 lỗi).")
        return
    frame_poses, pose_file = _resolve_poses(a, meta)
    issues = run_checks(boxes, rules, pts, raw_ann=ann, labels=labels, frame_poses=frame_poses)
    if a.frame is not None:
        issues = [i for i in issues if i.frame == a.frame]
        meta["filter_frame"] = a.frame
    meta |= {"profile": rules["profile"], "n_cuboids": len(boxes), "points_checked": pts is not None, "pose_used": frame_poses is not None}
    if pose_file:
        meta["pose_file"] = pose_file
    frame_note = f", lọc frame {a.frame}" if a.frame is not None else ""
    print(f"Đã kiểm tra {len(boxes)} cuboid (profile '{rules['profile']}', đếm điểm LiDAR: {'có' if pts else 'không'}{frame_note})")
    print_summary(issues)
    name = a.name or (f"job{a.job}" if a.job else Path(a.annotations).stem)
    jp, cp = write_report(issues, a.out, name, meta)
    mp = write_check_markdown(issues, a.out, name, meta)
    print(f"Báo cáo: {jp}\n         {cp}\n         {mp}")


def cmd_benchmark(a):
    rules = Rules.load(a.rules)
    if a.demo:
        gt, pts = make_demo_scene(seed=a.seed)
        meta = {"source": "demo tổng hợp"}
    else:
        gt, pts, _, _, meta = _load_input(a)
        gt = [b for b in gt if not b.interpolated]
    if not gt:
        sys.exit(f"Job ({meta['source']}) chưa có cuboid nào nên không thể chạy benchmark. Hãy chọn job đã gán nhãn hoặc dùng --demo.")
    if len(gt) < 20:
        print(f"[Cảnh báo] Chỉ có {len(gt)} cuboid trong GT: số liệu benchmark có thể không ổn định (nên dùng job ≥ 50 cuboid).")
    frame_poses, pose_file = _resolve_poses(a, meta)
    res = run_benchmark(gt, pts, rules, seeds=a.seeds, rate=a.rate, p_review=a.p_review, errors_per_job=a.errors_per_job, frame_poses=frame_poses)
    res["meta"] = meta | {"profile": rules["profile"], "n_gt_cuboids": len(gt), "pose_used": frame_poses is not None}
    if pose_file:
        res["meta"]["pose_file"] = pose_file
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    p = out / "benchmark.json"
    p.write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
    mp = write_benchmark_markdown(res, out, name="benchmark_report")
    d, i, h, r = res["detection"], res["iou3d"], res["heading_accuracy"], res["rework_simulation"]
    f = lambda x: "n/a" if x is None else f"{x:.3f}"
    print(f"Benchmark ({a.seeds} lần, tỉ lệ chèn lỗi {a.rate:.0%}, {len(gt)} cuboid, profile '{rules['profile']}')")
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
