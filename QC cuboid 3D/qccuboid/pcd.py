"""Đọc file PCD (ascii / binary) và chunk zip của CVAT."""
from __future__ import annotations

import io
import zipfile

import numpy as np

_TYPES = {("F", 4): "f4", ("F", 8): "f8", ("U", 1): "u1", ("U", 2): "u2", ("U", 4): "u4",
          ("I", 1): "i1", ("I", 2): "i2", ("I", 4): "i4"}


def parse_pcd(data: bytes) -> np.ndarray:
    """Trả về mảng (N, 3+) với cột x, y, z (và các trường còn lại)."""
    end = data.find(b"DATA")
    nl = data.find(b"\n", end)
    header = data[:nl].decode("latin1").splitlines()
    kv = {}
    for line in header:
        parts = line.split()
        if parts and not line.startswith("#"):
            kv[parts[0].upper()] = parts[1:]
    fields = kv["FIELDS"]
    sizes = list(map(int, kv["SIZE"]))
    types = kv["TYPE"]
    counts = list(map(int, kv.get("COUNT", ["1"] * len(fields))))
    n = int(kv["POINTS"][0])
    mode = kv["DATA"][0].lower()
    body = data[nl + 1:]
    if mode == "binary":
        dt = []
        for f, s, t, c in zip(fields, sizes, types, counts):
            dt.append((f, "<" + _TYPES[(t, s)], (c,)) if c > 1 else (f, "<" + _TYPES[(t, s)]))
        arr = np.frombuffer(body, dtype=np.dtype(dt), count=n)
    elif mode == "ascii":
        arr = np.loadtxt(io.StringIO(body.decode("latin1")), ndmin=2)
        xyz = arr[:, :3].astype(np.float32)
        return xyz[np.isfinite(xyz).all(axis=1)]
    else:
        raise ValueError(f"DATA {mode} chưa được hỗ trợ (cần binary hoặc ascii)")
    xyz = np.stack([arr["x"], arr["y"], arr["z"]], axis=1).astype(np.float32)
    return xyz[np.isfinite(xyz).all(axis=1)]


def read_chunk_zip(data: bytes) -> list[tuple[str, np.ndarray]]:
    """Đọc chunk zip -> danh sách (tên file, điểm) theo thứ tự tên."""
    out = []
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for name in sorted(z.namelist()):
            if name.lower().endswith(".pcd"):
                out.append((name, parse_pcd(z.read(name))))
    return out
