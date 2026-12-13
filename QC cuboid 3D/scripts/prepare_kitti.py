"""Tải gọn mẫu KITTI 3D Object Detection trực tiếp từ AWS S3 chính thức (dùng HTTP Range — chỉ tải ~120 MB thay vì 41 GB!)
và đóng gói sang đúng chuẩn thư mục `data/cvat_ready/kitti_sample/` để import CVAT & chạy QC/Benchmark.

Cách dùng:
    python scripts/prepare_kitti.py --frames 60
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import io
import json
import math
import struct
import zipfile
import zlib
from pathlib import Path

import numpy as np
import requests
from PIL import Image

KITTI_S3 = "https://s3.eu-central-1.amazonaws.com/avg-kitti"
KITTI_LABELS = ["Car", "Van", "Truck", "Pedestrian", "Person_sitting", "Cyclist", "Tram", "Misc"]


class RemoteZipReader:
    """Đọc mục lục Central Directory và giải nén đúng các file cần thiết từ file ZIP khổng lồ qua HTTP Range."""

    def __init__(self, url: str):
        self.url = url
        self.session = requests.Session()
        adapter = requests.adapters.HTTPAdapter(pool_connections=16, pool_maxsize=16)
        self.session.mount("https://", adapter)
        head = self.session.head(url, timeout=60)
        head.raise_for_status()
        self.size = int(head.headers["Content-Length"])
        self.entries = self._read_central_dir()

    def _range(self, start: int, end: int) -> bytes:
        r = self.session.get(self.url, headers={"Range": f"bytes={start}-{end}"}, timeout=120)
        if r.status_code not in (200, 206):
            r.raise_for_status()
        return r.content

    def _read_central_dir(self) -> dict[str, tuple[int, int, int]]:
        tail_size = min(65557, self.size)
        tail = self._range(self.size - tail_size, self.size - 1)
        pos = tail.rfind(b"PK\x05\x06")
        if pos < 0:
            raise RuntimeError(f"Không tìm thấy EOCD trong {self.url}")
        _, _, _, _, total_entries, cd_size, cd_offset, _ = struct.unpack("<4sHHHHIIH", tail[pos:pos + 22])
        # Hỗ trợ ZIP64 nếu cd_offset/cd_size = 0xFFFFFFFF
        if cd_offset == 0xFFFFFFFF or cd_size == 0xFFFFFFFF:
            loc_pos = tail.rfind(b"PK\x06\x07", 0, pos)
            if loc_pos < 0:
                raise RuntimeError("File ZIP64 thiếu Zip64 EOCD locator")
            _, _, z64_offset, _ = struct.unpack("<4sIQI", tail[loc_pos:loc_pos + 20])
            z64 = self._range(z64_offset, z64_offset + 55)
            cd_size, cd_offset = struct.unpack("<QQ", z64[40:56])

        cd = self._range(cd_offset, cd_offset + cd_size - 1)
        out: dict[str, tuple[int, int, int]] = {}
        p = 0
        while p < len(cd):
            if cd[p:p + 4] != b"PK\x01\x02":
                break
            comp_method, _, _, _, comp_size, uncomp_size, name_len, extra_len, comm_len, _, _, _, local_off = (
                struct.unpack("<HHHIIIHHHHHII", cd[p + 10:p + 46])
            )
            name = cd[p + 46:p + 46 + name_len].decode("utf-8", errors="replace")
            extra = cd[p + 46 + name_len:p + 46 + name_len + extra_len]
            if local_off == 0xFFFFFFFF or comp_size == 0xFFFFFFFF or uncomp_size == 0xFFFFFFFF:
                ep = 0
                while ep + 4 <= len(extra):
                    hid, hsz = struct.unpack("<HH", extra[ep:ep + 4])
                    if hid == 0x0001:
                        vals = extra[ep + 4:ep + 4 + hsz]
                        vp = 0
                        if uncomp_size == 0xFFFFFFFF:
                            uncomp_size = struct.unpack("<Q", vals[vp:vp + 8])[0]; vp += 8
                        if comp_size == 0xFFFFFFFF:
                            comp_size = struct.unpack("<Q", vals[vp:vp + 8])[0]; vp += 8
                        if local_off == 0xFFFFFFFF:
                            local_off = struct.unpack("<Q", vals[vp:vp + 8])[0]; vp += 8
                        break
                    ep += 4 + hsz
            out[name] = (comp_method, comp_size, local_off)
            p += 46 + name_len + extra_len + comm_len
        return out

    def read(self, name: str) -> bytes:
        method, comp_size, local_off = self.entries[name]
        lh = self._range(local_off, local_off + 29)
        name_len, extra_len = struct.unpack("<HH", lh[26:30])
        data_start = local_off + 30 + name_len + extra_len
        raw = self._range(data_start, data_start + comp_size - 1)
        if method == 0:
            return raw
        if method == 8:
            return zlib.decompress(raw, -zlib.MAX_WBITS)
        raise ValueError(f"Unsupported zip method {method}")


def _parse_kitti_calib(text: str) -> dict[str, np.ndarray]:
    out = {}
    for line in text.splitlines():
        if ":" not in line:
            continue
        k, v = line.split(":", 1)
        vals = np.fromstring(v.strip(), sep=" ", dtype=np.float64)
        if k.strip() == "P2":
            out["P2"] = vals.reshape(3, 4)
        elif k.strip() == "R0_rect":
            r = np.eye(4, dtype=np.float64)
            r[:3, :3] = vals.reshape(3, 3)
            out["R0_rect"] = r
        elif k.strip() == "Tr_velo_to_cam":
            t = np.eye(4, dtype=np.float64)
            t[:3, :4] = vals.reshape(3, 4)
            out["Tr_velo_to_cam"] = t
    return out


def _wrap_angle(a: float) -> float:
    return (a + math.pi) % (2 * math.pi) - math.pi


def _make_pcd_binary(xyzi: np.ndarray) -> bytes:
    n = len(xyzi)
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
    return header + xyzi.astype("<f4").tobytes()


def _points_in_box(pts: np.ndarray, center: np.ndarray, size: np.ndarray, yaw: float) -> int:
    d = pts - center
    c, s = math.cos(yaw), math.sin(yaw)
    lx = c * d[:, 0] + s * d[:, 1]
    ly = -s * d[:, 0] + c * d[:, 1]
    return int(np.sum((np.abs(lx) <= size[0] / 2) & (np.abs(ly) <= size[1] / 2) & (np.abs(d[:, 2]) <= size[2] / 2)))


def prepare_kitti(max_frames: int = 60, with_images: bool = True) -> Path:
    raw_dir = Path("data/kitti")
    raw_dir.mkdir(parents=True, exist_ok=True)

    # 1. Tải 2 file nhỏ hoàn chỉnh: label_2 (~5 MB) và calib (~16 MB)
    for fname in ("data_object_label_2.zip", "data_object_calib.zip"):
        dst = raw_dir / fname
        if not dst.is_file():
            print(f"[KITTI] Tải {fname}...")
            r = requests.get(f"{KITTI_S3}/{fname}", timeout=120)
            r.raise_for_status()
            dst.write_bytes(r.content)

    # 2. Mở RemoteZipReader cho velodyne (29 GB) & image_2 (12 GB) — chỉ đọc mục lục ~2 MB!
    print("[KITTI] Đọc mục lục từ xa của data_object_velodyne.zip (không tải full 29 GB)...")
    velo_rz = RemoteZipReader(f"{KITTI_S3}/data_object_velodyne.zip")
    img_rz = None
    if with_images:
        print("[KITTI] Đọc mục lục từ xa của data_object_image_2.zip (không tải full 12 GB)...")
        img_rz = RemoteZipReader(f"{KITTI_S3}/data_object_image_2.zip")

    label_zf = zipfile.ZipFile(raw_dir / "data_object_label_2.zip")
    calib_zf = zipfile.ZipFile(raw_dir / "data_object_calib.zip")

    # Chọn các frame có >= 3 đối tượng hợp lệ để cảnh đa dạng & có nhiều loại xe/người
    candidate_ids = []
    for idx in range(500):
        fid = f"{idx:06d}"
        lname = f"training/label_2/{fid}.txt"
        cname = f"training/calib/{fid}.txt"
        vname = f"training/velodyne/{fid}.bin"
        if lname not in label_zf.namelist() or cname not in calib_zf.namelist() or vname not in velo_rz.entries:
            continue
        lines = [ln for ln in label_zf.read(lname).decode("utf-8").splitlines() if ln.strip() and not ln.startswith("DontCare")]
        if len(lines) >= 3:
            candidate_ids.append(fid)
        if len(candidate_ids) >= max_frames:
            break

    scene_name = "kitti_sample"
    out_dir = Path("data/cvat_ready") / scene_name
    out_dir.mkdir(parents=True, exist_ok=True)
    cache_velo = raw_dir / "training" / "velodyne"
    cache_img = raw_dir / "training" / "image_2"
    cache_velo.mkdir(parents=True, exist_ok=True)
    cache_img.mkdir(parents=True, exist_ok=True)

    label_to_id = {n: i for i, n in enumerate(KITTI_LABELS)}
    data_zip_path = out_dir / f"{scene_name}_data.zip"
    items = []
    frames_calib = {}
    fallback_cam = None
    ann_id = 1
    total_cuboids = 0

    print(f"[KITTI] Đang tải song song {len(candidate_ids)} frame (velodyne + image_2)...")
    def _fetch_one(fid: str):
        vfile = cache_velo / f"{fid}.bin"
        if not vfile.is_file():
            vfile.write_bytes(velo_rz.read(f"training/velodyne/{fid}.bin"))
        if img_rz is not None:
            ifile = cache_img / f"{fid}.png"
            if not ifile.is_file():
                ifile.write_bytes(img_rz.read(f"training/image_2/{fid}.png"))

    with ThreadPoolExecutor(max_workers=8) as ex:
        list(ex.map(_fetch_one, candidate_ids))

    print(f"[KITTI] Đang đóng gói {len(candidate_ids)} frame sang chuẩn CVAT 3D...")
    with zipfile.ZipFile(data_zip_path, "w", compression=zipfile.ZIP_STORED) as zf:
        for fi, fid in enumerate(candidate_ids):
            vfile = cache_velo / f"{fid}.bin"
            xyzi = np.frombuffer(vfile.read_bytes(), dtype=np.float32).reshape(-1, 4)
            zf.writestr(f"pointcloud/{fi:06d}.pcd", _make_pcd_binary(xyzi))

            # Image_2 .png -> .jpg (nhẹ hơn cho CVAT)
            img_w, img_h = 1242, 375
            if img_rz is not None:
                ifile = cache_img / f"{fid}.png"
                with Image.open(ifile) as im:
                    img_w, img_h = im.size
                    buf = io.BytesIO()
                    im.convert("RGB").save(buf, format="JPEG", quality=88)
                    zf.writestr(f"related_images/{fi:06d}_pcd/CAM_FRONT.jpg", buf.getvalue())

            # Calib & chuyển đổi nhãn từ Cam2 -> Velodyne LiDAR
            cal = _parse_kitti_calib(calib_zf.read(f"training/calib/{fid}.txt").decode("utf-8"))
            T_velo_to_rect = cal["R0_rect"] @ cal["Tr_velo_to_cam"]
            T_rect_to_velo = np.linalg.inv(T_velo_to_rect)
            P2 = cal["P2"]
            # KITTI P2 có cột t_x dịch chuyển cam2 so với cam0; đưa vào extrinsic để K chuẩn 3x3
            K = P2[:3, :3]
            t_cam2 = np.linalg.inv(K) @ P2[:, 3]
            T_velo_to_cam2 = T_velo_to_rect.copy()
            T_velo_to_cam2[:3, 3] += t_cam2
            cam_entry = {
                "intrinsic": [[round(float(v), 6) for v in row] for row in K],
                "extrinsic": [[round(float(v), 6) for v in row] for row in T_velo_to_cam2],
                "width": int(img_w),
                "height": int(img_h),
            }
            frames_calib[str(fi)] = {"CAM_FRONT": cam_entry}
            if fallback_cam is None:
                fallback_cam = {"CAM_FRONT": cam_entry}

            # Label_2
            frame_anns = []
            pts_xyz = xyzi[:, :3]
            for line in label_zf.read(f"training/label_2/{fid}.txt").decode("utf-8").splitlines():
                parts = line.strip().split()
                if len(parts) < 15:
                    continue
                cls_name = parts[0]
                if cls_name not in label_to_id:
                    continue
                occ = int(parts[2])
                h, w, l = float(parts[8]), float(parts[9]), float(parts[10])
                xc, yc_bot, zc = float(parts[11]), float(parts[12]), float(parts[13])
                ry = float(parts[14])
                # Tâm hộp trong hệ cam0 rect -> hệ Velodyne LiDAR
                p_rect = np.array([xc, yc_bot - h / 2.0, zc, 1.0], dtype=np.float64)
                p_velo = (T_rect_to_velo @ p_rect)[:3]
                yaw = _wrap_angle(-ry - math.pi / 2.0)
                size = np.array([l, w, h], dtype=np.float64)
                if _points_in_box(pts_xyz, p_velo, size, yaw) < 1:
                    continue
                frame_anns.append({
                    "id": ann_id,
                    "type": "cuboid_3d",
                    "attributes": {
                        "occluded": occ >= 2,
                        "outside": False,
                        "keyframe": True,
                    },
                    "group": 0,
                    "label_id": label_to_id[cls_name],
                    "position": [round(float(p_velo[0]), 4), round(float(p_velo[1]), 4), round(float(p_velo[2]), 4)],
                    "rotation": [0.0, 0.0, round(float(yaw), 5)],
                    "scale": [round(float(l), 4), round(float(w), 4), round(float(h), 4)],
                })
                ann_id += 1
                total_cuboids += 1
            items.append({
                "id": f"{fi:06d}",
                "annotations": frame_anns,
                "attr": {"frame": fi},
                "point_cloud": {"path": f"pointcloud/{fi:06d}.pcd"},
                "related_images": [{"path": f"related_images/{fi:06d}_pcd/CAM_FRONT.jpg"}] if img_rz is not None else [],
            })

    datumaro = {
        "info": {},
        "categories": {
            "label": {
                "labels": [{"name": n, "parent": "", "attributes": []} for n in KITTI_LABELS],
                "attributes": ["occluded"],
            },
            "points": {"items": []},
        },
        "items": items,
    }
    dat_zip_path = out_dir / f"{scene_name}_datumaro3d.zip"
    with zipfile.ZipFile(dat_zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("annotations/default.json", json.dumps(datumaro, indent=2))

    calib_payload = {
        "scene": scene_name,
        "source": "KITTI 3D Object Detection (CAM_FRONT = image_2)",
        "cameras": fallback_cam or {},
        "frames": frames_calib,
    }
    (out_dir / f"{scene_name}_calib.json").write_text(json.dumps(calib_payload, indent=2), encoding="utf-8")

    print(f"OK [KITTI]: {out_dir} | {len(candidate_ids)} frames | {total_cuboids} cuboids | data.zip={data_zip_path.stat().st_size/1e6:.1f} MB")
    return out_dir


def main():
    ap = argparse.ArgumentParser(description="Tải gọn mẫu KITTI 3D Object Detection qua HTTP Range và đóng gói chuẩn CVAT 3D")
    ap.add_argument("--frames", type=int, default=60, help="Số frame cần lấy (mặc định 60)")
    ap.add_argument("--no-images", action="store_true", help="Không tải ảnh image_2")
    args = ap.parse_args()
    prepare_kitti(max_frames=args.frames, with_images=not args.no_images)


if __name__ == "__main__":
    main()
