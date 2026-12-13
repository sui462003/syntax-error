"""Tải lẻ 1 log mẫu từ Argoverse 2 Sensor Dataset (AWS S3 công khai, không cần tài khoản)
và đóng gói sang đúng chuẩn thư mục `data/cvat_ready/av2_<id>/` để import CVAT & chạy QC/Benchmark.

Cách dùng:
    python scripts/prepare_av2.py --frames 45
    python scripts/prepare_av2.py --log-id <LOG_UUID> --frames 45
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import io
import json
import math
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
import requests

S3_BASE = "https://s3.amazonaws.com/argoverse"
PREFIX_VAL = "datasets/av2/sensor/val/"
RING_CAMS = (
    "ring_front_center",
    "ring_front_left",
    "ring_front_right",
    "ring_rear_left",
    "ring_rear_right",
    "ring_side_left",
    "ring_side_right",
)

# Ánh xạ 30 class của Argoverse 2 về 10 class chính khớp profile `av2.json`
AV2_CANONICAL_LABELS = [
    "car",
    "truck",
    "bus",
    "trailer",
    "construction_vehicle",
    "motorcycle",
    "bicycle",
    "pedestrian",
    "barrier",
    "traffic_cone",
]
AV2_CATEGORY_MAP = {
    "REGULAR_VEHICLE": "car",
    "LARGE_VEHICLE": "truck",
    "BOX_TRUCK": "truck",
    "TRUCK": "truck",
    "TRUCK_CAB": "truck",
    "BUS": "bus",
    "SCHOOL_BUS": "bus",
    "ARTICULATED_BUS": "bus",
    "VEHICULAR_TRAILER": "trailer",
    "MESSAGE_BOARD_TRAILER": "trailer",
    "CONSTRUCTION_VEHICLE": "construction_vehicle",
    "MOTORCYCLE": "motorcycle",
    "MOTORCYCLIST": "motorcycle",
    "BICYCLE": "bicycle",
    "BICYCLIST": "bicycle",
    "WHEELED_RIDER": "bicycle",
    "WHEELED_DEVICE": "bicycle",
    "PEDESTRIAN": "pedestrian",
    "STROLLER": "pedestrian",
    "WHEELCHAIR": "pedestrian",
    "BOLLARD": "barrier",
    "CONSTRUCTION_BARREL": "barrier",
    "CONSTRUCTION_CONE": "traffic_cone",
    "STOP_SIGN": "barrier",
    "SIGN": "barrier",
    "MOBILE_PEDESTRIAN_CROSSING_SIGN": "barrier",
    "TRAFFIC_LIGHT_TRAILER": "trailer",
    "DOG": None,
    "ANIMAL": None,
    "RAILED_VEHICLE": "bus",
}


def _s3_list(prefix: str, delimiter: str | None = None, max_keys: int = 1000) -> tuple[list[str], list[str]]:
    params = {"list-type": "2", "prefix": prefix, "max-keys": str(max_keys)}
    if delimiter:
        params["delimiter"] = delimiter
    r = requests.get(S3_BASE, params=params, timeout=60)
    r.raise_for_status()
    root = ET.fromstring(r.text)
    ns = {"s3": "http://s3.amazonaws.com/doc/2006-03-01/"}
    prefixes = [el.text for el in root.findall("s3:CommonPrefixes/s3:Prefix", ns) if el.text]
    keys = [el.text for el in root.findall("s3:Contents/s3:Key", ns) if el.text]
    return prefixes, keys


_SESSION = requests.Session()
_ADAPTER = requests.adapters.HTTPAdapter(pool_connections=16, pool_maxsize=16)
_SESSION.mount("https://", _ADAPTER)


def _download_key(key: str, dst: Path):
    if dst.is_file() and dst.stat().st_size > 0:
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(4):
        try:
            r = _SESSION.get(f"{S3_BASE}/{key}", timeout=120)
            r.raise_for_status()
            dst.write_bytes(r.content)
            return
        except Exception:
            if attempt == 3:
                raise


def _download_many(pairs: list[tuple[str, Path]], workers: int = 6):
    todo = [(k, d) for k, d in pairs if not (d.is_file() and d.stat().st_size > 0)]
    if not todo:
        return
    with ThreadPoolExecutor(max_workers=workers) as ex:
        list(ex.map(lambda kv: _download_key(kv[0], kv[1]), todo))


def _quat_to_rot(qw: float, qx: float, qy: float, qz: float) -> np.ndarray:
    n = math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz)
    if n > 0:
        qw, qx, qy, qz = qw / n, qx / n, qy / n, qz / n
    return np.array([
        [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
        [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
        [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
    ], dtype=float)


def _quat_to_yaw(qw: float, qx: float, qy: float, qz: float) -> float:
    return math.atan2(2.0 * (qw * qz + qx * qy), 1.0 - 2.0 * (qy * qy + qz * qz))


def _make_pcd_binary(xyz: np.ndarray, intensity: np.ndarray | None = None) -> bytes:
    n = len(xyz)
    inten = intensity.astype(np.float32) if intensity is not None else np.ones(n, dtype=np.float32)
    header = (
        "# .PCD v0.7 - Point Cloud Data file format\n"
        "VERSION 0.7\n"
        "FIELDS x y z intensity\n"
        "SIZE 4 4 4 4\n"
        "TYPE F F F F\n"
        "COUNT 1 1 1 1\n"
        f"WIDTH {n}\n"
        "HEIGHT 1\n"
        "VIEWPOINT 0 0 0 1 0 0 0\n"
        f"POINTS {n}\n"
        "DATA binary\n"
    ).encode("ascii")
    arr = np.column_stack([xyz.astype(np.float32), inten]).astype("<f4")
    return header + arr.tobytes()


def prepare_av2(log_id: str | None = None, max_frames: int = 45, with_cameras: bool = True) -> Path:
    if not log_id:
        prefixes, _ = _s3_list(PREFIX_VAL, delimiter="/", max_keys=20)
        if not prefixes:
            raise RuntimeError("Không liệt kê được danh sách log Argoverse 2 từ S3")
        log_id = prefixes[0].rstrip("/").split("/")[-1]
    print(f"[AV2] Chọn log: {log_id}")

    raw_dir = Path("data/av2") / log_id
    log_prefix = f"{PREFIX_VAL}{log_id}/"

    # Tải metadata bắt buộc
    for rel in (
        "annotations.feather",
        "city_SE3_egovehicle.feather",
        "calibration/egovehicle_SE3_sensor.feather",
        "calibration/intrinsics.feather",
    ):
        print(f"  Tải {rel}...")
        _download_key(log_prefix + rel, raw_dir / rel)

    # Liệt kê danh sách file LiDAR và chọn đúng max_frames đầu tiên
    _, lidar_keys = _s3_list(log_prefix + "sensors/lidar/", max_keys=500)
    lidar_keys = sorted(k for k in lidar_keys if k.endswith(".feather"))[:max_frames]
    if not lidar_keys:
        raise RuntimeError(f"Log {log_id} không có file LiDAR nào")
    lidar_ts = [int(Path(k).stem) for k in lidar_keys]
    print(f"  Tải {len(lidar_keys)} frame LiDAR (song song 10 luồng)...")
    _download_many([(k, raw_dir / k[len(log_prefix):]) for k in lidar_keys])

    # Tải ảnh camera gần timestamp nhất cho từng frame (6-7 camera vòng quanh)
    cam_files_by_frame: dict[int, dict[str, Path]] = {i: {} for i in range(len(lidar_ts))}
    if with_cameras:
        cam_tasks = []
        for cam in RING_CAMS:
            _, ckeys = _s3_list(f"{log_prefix}sensors/cameras/{cam}/", max_keys=1000)
            ckeys = sorted(k for k in ckeys if k.endswith(".jpg"))
            if not ckeys:
                continue
            cts = np.array([int(Path(k).stem) for k in ckeys], dtype=np.int64)
            for fi, ts in enumerate(lidar_ts):
                nearest_idx = int(np.argmin(np.abs(cts - ts)))
                k = ckeys[nearest_idx]
                dst = raw_dir / k[len(log_prefix):]
                cam_files_by_frame[fi][cam.upper()] = dst
                cam_tasks.append((k, dst))
        print(f"  Tải song song {len(cam_tasks)} ảnh camera...")
        _download_many(cam_tasks, workers=12)

    # Đọc bảng feather
    ann_df = pd.read_feather(raw_dir / "annotations.feather")
    pose_df = pd.read_feather(raw_dir / "city_SE3_egovehicle.feather")
    extr_df = pd.read_feather(raw_dir / "calibration/egovehicle_SE3_sensor.feather")
    intr_df = pd.read_feather(raw_dir / "calibration/intrinsics.feather")

    short_id = log_id[:8]
    scene_name = f"av2_{short_id}"
    out_dir = Path("data/cvat_ready") / scene_name
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Đóng gói <scene>_data.zip (pointcloud/*.pcd + related_images/*/*.jpg)
    data_zip_path = out_dir / f"{scene_name}_data.zip"
    with zipfile.ZipFile(data_zip_path, "w", compression=zipfile.ZIP_STORED) as zf:
        for fi, k in enumerate(lidar_keys):
            rel = k[len(log_prefix):]
            ldf = pd.read_feather(raw_dir / rel)
            xyz = ldf[["x", "y", "z"]].to_numpy(dtype=np.float32)
            inten = ldf["intensity"].to_numpy(dtype=np.float32) if "intensity" in ldf.columns else None
            zf.writestr(f"pointcloud/{fi:06d}.pcd", _make_pcd_binary(xyz, inten))
            for cam_name, img_path in cam_files_by_frame[fi].items():
                zf.write(img_path, f"related_images/{fi:06d}_pcd/{cam_name}.jpg")

    # 2. Đóng gói <scene>_datumaro3d.zip (khớp 100% CVAT Datumaro 3D 1.0)
    label_to_id = {name: i for i, name in enumerate(AV2_CANONICAL_LABELS)}
    track_uuid_to_int: dict[str, int] = {}
    items = []
    ann_id = 1
    total_cuboids = 0
    ts_set = {ts: fi for fi, ts in enumerate(lidar_ts)}
    grouped = {fi: [] for fi in range(len(lidar_ts))}
    for row in ann_df.itertuples(index=False):
        ts = int(row.timestamp_ns)
        if ts not in ts_set:
            continue
        if int(getattr(row, "num_interior_pts", 1)) < 1:
            continue
        mapped = AV2_CATEGORY_MAP.get(str(row.category).upper())
        if not mapped:
            continue
        tuuid = str(row.track_uuid)
        if tuuid not in track_uuid_to_int:
            track_uuid_to_int[tuuid] = len(track_uuid_to_int) + 1
        yaw = _quat_to_yaw(float(row.qw), float(row.qx), float(row.qy), float(row.qz))
        grouped[ts_set[ts]].append({
            "id": ann_id,
            "type": "cuboid_3d",
            "attributes": {
                "occluded": False,
                "outside": False,
                "keyframe": True,
                "track_id": track_uuid_to_int[tuuid],
            },
            "group": 0,
            "label_id": label_to_id[mapped],
            "position": [round(float(row.tx_m), 4), round(float(row.ty_m), 4), round(float(row.tz_m), 4)],
            "rotation": [0.0, 0.0, round(float(yaw), 5)],
            "scale": [round(float(row.length_m), 4), round(float(row.width_m), 4), round(float(row.height_m), 4)],
        })
        ann_id += 1
        total_cuboids += 1

    for fi in range(len(lidar_ts)):
        rel_imgs = [
            {"path": f"related_images/{fi:06d}_pcd/{cam_name}.jpg"}
            for cam_name in cam_files_by_frame[fi].keys()
        ]
        items.append({
            "id": f"{fi:06d}",
            "annotations": grouped[fi],
            "attr": {"frame": fi},
            "point_cloud": {"path": f"pointcloud/{fi:06d}.pcd"},
            "related_images": rel_imgs,
        })

    datumaro = {
        "info": {},
        "categories": {
            "label": {
                "labels": [{"name": n, "parent": "", "attributes": []} for n in AV2_CANONICAL_LABELS],
                "attributes": ["occluded"],
            },
            "points": {"items": []},
        },
        "items": items,
    }
    dat_zip_path = out_dir / f"{scene_name}_datumaro3d.zip"
    with zipfile.ZipFile(dat_zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("annotations/default.json", json.dumps(datumaro, indent=2))

    # 3. Xuất <scene>_pose.json (egovehicle -> city world)
    pose_ts = pose_df["timestamp_ns"].to_numpy(dtype=np.int64)
    t0 = lidar_ts[0]
    pose_frames = []
    for fi, ts in enumerate(lidar_ts):
        idx = int(np.argmin(np.abs(pose_ts - ts)))
        pr = pose_df.iloc[idx]
        pose_frames.append({
            "frame": fi,
            "time_s": round((ts - t0) / 1e9, 4),
            "scene": scene_name,
            "translation": [round(float(pr["tx_m"]), 6), round(float(pr["ty_m"]), 6), round(float(pr["tz_m"]), 6)],
            "rotation": [round(float(pr["qw"]), 6), round(float(pr["qx"]), 6), round(float(pr["qy"]), 6), round(float(pr["qz"]), 6)],
        })
    (out_dir / f"{scene_name}_pose.json").write_text(json.dumps({"frames": pose_frames}, indent=2), encoding="utf-8")

    # 4. Xuất <scene>_calib.json (egovehicle -> camera)
    cams_calib = {}
    intr_map = {str(r["sensor_name"]): r for _, r in intr_df.iterrows()}
    for _, er in extr_df.iterrows():
        sname = str(er["sensor_name"])
        if sname not in RING_CAMS or sname not in intr_map:
            continue
        ir = intr_map[sname]
        R_cam_to_ego = _quat_to_rot(float(er["qw"]), float(er["qx"]), float(er["qy"]), float(er["qz"]))
        t_cam_to_ego = np.array([float(er["tx_m"]), float(er["ty_m"]), float(er["tz_m"])], dtype=float)
        # ego -> cam = inv(T_cam_to_ego)
        T_ego_to_cam = np.eye(4, dtype=float)
        T_ego_to_cam[:3, :3] = R_cam_to_ego.T
        T_ego_to_cam[:3, 3] = -R_cam_to_ego.T @ t_cam_to_ego
        K = [
            [round(float(ir["fx_px"]), 6), 0.0, round(float(ir["cx_px"]), 6)],
            [0.0, round(float(ir["fy_px"]), 6), round(float(ir["cy_px"]), 6)],
            [0.0, 0.0, 1.0],
        ]
        cams_calib[sname.upper()] = {
            "intrinsic": K,
            "extrinsic": [[round(float(v), 6) for v in row] for row in T_ego_to_cam],
            "width": int(ir["width_px"]),
            "height": int(ir["height_px"]),
        }
    calib_payload = {"scene": scene_name, "source": f"Argoverse 2 Sensor ({log_id})", "cameras": cams_calib}
    (out_dir / f"{scene_name}_calib.json").write_text(json.dumps(calib_payload, indent=2), encoding="utf-8")

    print(f"OK [AV2]: {out_dir} | {len(lidar_ts)} frames | {total_cuboids} cuboids | {len(track_uuid_to_int)} tracks | data.zip={data_zip_path.stat().st_size/1e6:.1f} MB")
    return out_dir


def main():
    ap = argparse.ArgumentParser(description="Tải 1 log Argoverse 2 Sensor và đóng gói chuẩn CVAT 3D")
    ap.add_argument("--log-id", help="UUID log trong tập val (mặc định chọn log đầu tiên)")
    ap.add_argument("--frames", type=int, default=45, help="Số frame LiDAR (10 Hz, mặc định 45)")
    ap.add_argument("--no-cameras", action="store_true", help="Không tải ảnh camera")
    args = ap.parse_args()
    prepare_av2(log_id=args.log_id, max_frames=args.frames, with_cameras=not args.no_cameras)


if __name__ == "__main__":
    main()
