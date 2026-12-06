"""Trích xuất ma trận hiệu chuẩn Camera Calibration (LiDAR -> 6 Camera) từ nuScenes để chiếu box 3D lên ảnh 2D trên Extension.

Cách dùng:
    python scripts/export_nuscenes_calib.py --dataroot data/nuscenes_mini --version v1.0-mini --scene scene-0796 --out data/cvat_ready/scene-0796/scene-0796_calib.json
    python scripts/export_nuscenes_calib.py --all-cvat-ready
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

CAM_CHANNELS = (
    "CAM_FRONT",
    "CAM_FRONT_LEFT",
    "CAM_FRONT_RIGHT",
    "CAM_BACK",
    "CAM_BACK_LEFT",
    "CAM_BACK_RIGHT",
)


def _quat_to_rot(q) -> np.ndarray:
    """Quaternion [w, x, y, z] (chuẩn nuScenes) -> ma trận xoay 3x3."""
    w, x, y, z = map(float, q)
    n = np.sqrt(w * w + x * x + y * y + z * z)
    if n > 0:
        w, x, y, z = w / n, x / n, y / n, z / n
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ], dtype=float)


def _rt_matrix(rotation, translation) -> np.ndarray:
    m = np.eye(4, dtype=float)
    m[:3, :3] = _quat_to_rot(rotation)
    m[:3, 3] = np.asarray(translation, dtype=float)
    return m


def _inv_rt(m: np.ndarray) -> np.ndarray:
    r = m[:3, :3]
    t = m[:3, 3]
    out = np.eye(4, dtype=float)
    out[:3, :3] = r.T
    out[:3, 3] = -r.T @ t
    return out


def export_scene_calib(dataroot: Path, version: str, scene_name: str, out_path: Path) -> int:
    vdir = dataroot / version
    scenes = json.loads((vdir / "scene.json").read_text(encoding="utf-8"))
    samples = {s["token"]: s for s in json.loads((vdir / "sample.json").read_text(encoding="utf-8"))}
    sample_data = json.loads((vdir / "sample_data.json").read_text(encoding="utf-8"))
    calib_sensors = {c["token"]: c for c in json.loads((vdir / "calibrated_sensor.json").read_text(encoding="utf-8"))}
    ego_poses = {e["token"]: e for e in json.loads((vdir / "ego_pose.json").read_text(encoding="utf-8"))}
    sensors = {s["token"]: s for s in json.loads((vdir / "sensor.json").read_text(encoding="utf-8"))}

    scene = next((s for s in scenes if s["name"] == scene_name), None)
    if scene is None:
        raise ValueError(f"Không tìm thấy scene '{scene_name}' trong {vdir}")

    # Gom keyframe sample_data theo (sample_token, channel)
    sd_by_sample: dict[tuple[str, str], dict] = {}
    for sd in sample_data:
        if not sd.get("is_key_frame"):
            continue
        cs = calib_sensors[sd["calibrated_sensor_token"]]
        ch = sensors[cs["sensor_token"]]["channel"]
        if ch == "LIDAR_TOP" or ch in CAM_CHANNELS:
            sd_by_sample[(sd["sample_token"], ch)] = sd

    frames_out: dict[str, dict] = {}
    fallback_cameras: dict[str, dict] = {}
    tok = scene["first_sample_token"]
    frame_idx = 0
    while tok:
        lidar_sd = sd_by_sample.get((tok, "LIDAR_TOP"))
        if lidar_sd:
            cs_lidar = calib_sensors[lidar_sd["calibrated_sensor_token"]]
            ep_lidar = ego_poses[lidar_sd["ego_pose_token"]]
            t_lidar_to_global = _rt_matrix(ep_lidar["rotation"], ep_lidar["translation"]) @ _rt_matrix(
                cs_lidar["rotation"], cs_lidar["translation"]
            )
            frame_cams = {}
            for ch in CAM_CHANNELS:
                cam_sd = sd_by_sample.get((tok, ch))
                if not cam_sd:
                    continue
                cs_cam = calib_sensors[cam_sd["calibrated_sensor_token"]]
                ep_cam = ego_poses[cam_sd["ego_pose_token"]]
                t_global_to_cam = _inv_rt(_rt_matrix(cs_cam["rotation"], cs_cam["translation"])) @ _inv_rt(
                    _rt_matrix(ep_cam["rotation"], ep_cam["translation"])
                )
                t_lidar_to_cam = t_global_to_cam @ t_lidar_to_global
                entry = {
                    "intrinsic": [[round(float(v), 6) for v in row] for row in cs_cam["camera_intrinsic"]],
                    "extrinsic": [[round(float(v), 6) for v in row] for row in t_lidar_to_cam],
                    "width": int(cam_sd.get("width", 1600)),
                    "height": int(cam_sd.get("height", 900)),
                }
                frame_cams[ch] = entry
                if ch not in fallback_cameras:
                    fallback_cameras[ch] = entry
            frames_out[str(frame_idx)] = frame_cams
        frame_idx += 1
        tok = samples[tok]["next"]

    payload = {
        "scene": scene_name,
        "source": f"nuScenes {version}",
        "cameras": fallback_cameras,
        "frames": frames_out,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return len(frames_out)


def main():
    ap = argparse.ArgumentParser(description="Xuất file camera calibration JSON từ nuScenes cho Extension QC Cuboid 3D")
    ap.add_argument("--dataroot", default="data/nuscenes_mini")
    ap.add_argument("--version", default="v1.0-mini")
    ap.add_argument("--scene", help="Tên scene (vd scene-0796)")
    ap.add_argument("--out", help="Đường dẫn file JSON xuất ra")
    ap.add_argument("--all-cvat-ready", action="store_true", help="Tự động xuất cho tất cả scene-* trong data/cvat_ready/")
    args = ap.parse_args()

    dataroot = Path(args.dataroot)
    if args.all_cvat_ready:
        ready_dir = Path("data/cvat_ready")
        for sub in sorted(ready_dir.glob("scene-*")):
            if not sub.is_dir():
                continue
            out = sub / f"{sub.name}_calib.json"
            n = export_scene_calib(dataroot, args.version, sub.name, out)
            print(f"OK: {sub.name} -> {out} ({n} frame x {len(CAM_CHANNELS)} camera)")
        return

    if not args.scene or not args.out:
        ap.error("Cần --scene và --out, hoặc dùng --all-cvat-ready")
    n = export_scene_calib(dataroot, args.version, args.scene, Path(args.out))
    print(f"OK: {args.scene} -> {args.out} ({n} frame x {len(CAM_CHANNELS)} camera)")


if __name__ == "__main__":
    main()
