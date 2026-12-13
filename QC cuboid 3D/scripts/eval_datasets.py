"""Đánh giá khách quan QC Cuboid 3D trên nhiều bộ dữ liệu khác nhau (nuScenes, Argoverse 2, KITTI 3D)
từ thư mục `data/cvat_ready/<scene>/` (chạy hoàn toàn không bật xác minh Cam 2D để so sánh công bằng).

Cách dùng:
    python scripts/eval_datasets.py --seeds 5
"""
from __future__ import annotations

import argparse
import json
import sys
import zipfile
from collections import Counter
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from qccuboid.benchmark import TYPES, run_benchmark  # noqa: E402
from qccuboid.checkers import parse_frame_poses, run_checks  # noqa: E402
from qccuboid.geometry import Cuboid  # noqa: E402
from qccuboid.pcd import parse_pcd  # noqa: E402
from qccuboid.rules import Rules  # noqa: E402


def load_cvat_ready_scene(scene_dir: Path):
    name = scene_dir.name
    dat_zip = scene_dir / f"{name}_datumaro3d.zip"
    data_zip = scene_dir / f"{name}_data.zip"
    pose_path = scene_dir / f"{name}_pose.json"
    if not dat_zip.is_file() or not data_zip.is_file():
        raise FileNotFoundError(f"Thiếu {dat_zip.name} hoặc {data_zip.name} trong {scene_dir}")

    with zipfile.ZipFile(dat_zip) as zf:
        ann_name = [n for n in zf.namelist() if n.endswith(".json")][0]
        dat = json.loads(zf.read(ann_name).decode("utf-8"))
    cats = [c["name"] for c in dat["categories"]["label"]["labels"]]

    boxes: list[Cuboid] = []
    pid = 1
    frames = set()
    for item in dat["items"]:
        f = int(item["id"])
        frames.add(f)
        for a in item.get("annotations", []):
            if a.get("type") != "cuboid_3d":
                continue
            attrs = a.get("attributes") or {}
            if attrs.get("outside"):
                continue
            tid = attrs.get("track_id")
            boxes.append(Cuboid(
                id=pid,
                frame=f,
                label=cats[a["label_id"]],
                center=np.array(a["position"], dtype=float),
                rot=np.array(a["rotation"], dtype=float),
                size=np.array(a["scale"], dtype=float),
                track_id=int(tid) if tid is not None else None,
                occluded=bool(attrs.get("occluded", False)),
                interpolated=False,
            ))
            pid += 1

    pts_by_frame = {}
    with zipfile.ZipFile(data_zip) as zf:
        for f in sorted(frames):
            pname = f"pointcloud/{f:06d}.pcd"
            if pname in zf.namelist():
                pts_by_frame[f] = parse_pcd(zf.read(pname))

    frame_poses = None
    if pose_path.is_file():
        frame_poses = parse_frame_poses(json.loads(pose_path.read_text(encoding="utf-8")))

    return boxes, pts_by_frame, frame_poses, len(frames)


def infer_profile_name(scene_name: str) -> str:
    low = scene_name.lower()
    if low.startswith("av2"):
        return "av2"
    if low.startswith("kitti"):
        return "kitti"
    return "default(nuscene)"


def eval_scene(scene_dir: Path, profile_name: str | None = None, seeds: int = 5, rate: float = 0.08) -> dict:
    prof_name = profile_name or infer_profile_name(scene_dir.name)
    rules = Rules.load(prof_name)
    boxes, pts, poses, n_frames = load_cvat_ready_scene(scene_dir)
    gt_issues = run_checks(boxes, rules, pts, frame_poses=poses)
    by_type = dict(Counter(i.type for i in gt_issues))
    by_sev = dict(Counter(i.severity for i in gt_issues))
    bench = run_benchmark(boxes, pts, rules, seeds=seeds, rate=rate, frame_poses=poses)
    return {
        "scene": scene_dir.name,
        "profile": prof_name,
        "frames": n_frames,
        "cuboids": len(boxes),
        "tracks": len({b.track_id for b in boxes if b.track_id is not None}),
        "pose_used": poses is not None,
        "gt_total_issues": len(gt_issues),
        "gt_issues_by_type": by_type,
        "gt_issues_by_severity": by_sev,
        "benchmark": bench,
    }


def main():
    ap = argparse.ArgumentParser(description="Chạy QC & Benchmark khách quan trên các scene trong data/cvat_ready/")
    ap.add_argument("--scenes", nargs="*", help="Danh sách tên thư mục trong data/cvat_ready/ (mặc định chạy tất cả)")
    ap.add_argument("--seeds", type=int, default=5)
    ap.add_argument("--rate", type=float, default=0.08)
    ap.add_argument("--out", default="reports/cross_dataset_eval")
    args = ap.parse_args()

    ready = ROOT / "data" / "cvat_ready"
    dirs = [ready / s for s in args.scenes] if args.scenes else sorted(p for p in ready.iterdir() if p.is_dir())
    results = []
    for d in dirs:
        if not (d / f"{d.name}_datumaro3d.zip").is_file():
            continue
        print(f"Đang đánh giá {d.name} (profile: {infer_profile_name(d.name)})...")
        res = eval_scene(d, seeds=args.seeds, rate=args.rate)
        results.append(res)
        b = res["benchmark"]
        det = b["detection"]
        iou = b["iou3d"]
        hd = b["heading_accuracy"]
        rw = b["rework_simulation"]
        fmt = lambda x: "n/a" if x is None else f"{x:.3f}"
        print(
            f"  {res['scene']:16s} | {res['frames']:2d}f | {res['cuboids']:4d} box | GT warns={res['gt_total_issues']:3d} {res['gt_issues_by_type']}\n"
            f"    Recall(any)={fmt(det['overall']['recall_any'])} | Prec(any)={fmt(det['overall']['precision_any'])} | "
            f"few={fmt(det['few_points']['recall'])} size={fmt(det['bad_size']['recall'])} ov={fmt(det['overlap']['recall'])} hd={fmt(det['heading']['recall'])}\n"
            f"    IoU3D: {fmt(iou['before'])} -> {fmt(iou['after_auto_fix'])} (manual≤{fmt(iou['after_manual_fix_upper_bound'])}) | "
            f"HeadingAcc: {fmt(hd['before'])} -> {fmt(hd['after_auto_fix'])} | Rework: {rw['baseline']['mean_returned_rounds']:.2f} -> {rw['with_tool']['mean_returned_rounds']:.2f}"
        )

    out_dir = ROOT / args.out
    out_dir.mkdir(parents=True, exist_ok=True)
    out_json = out_dir / "summary.json"
    out_json.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nĐã lưu kết quả đầy đủ tại: {out_json}")


if __name__ == "__main__":
    main()
