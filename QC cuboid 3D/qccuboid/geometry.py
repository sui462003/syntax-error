"""Hình học cuboid CVAT 3D.

Cấu trúc `points` của cuboid CVAT 2.81 (16 số), đã giải mã từ dữ liệu thật:
  [0:3]  tâm (x, y, z)
  [3:6]  góc xoay (rx, ry, rz) - rad; rz là yaw
  [6:9]  kích thước theo trục x, y, z của hộp (trước khi xoay)
  [9:16] dự phòng (= 0)
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field, replace

import numpy as np


@dataclass
class Cuboid:
    id: int
    frame: int
    label: str
    center: np.ndarray
    rot: np.ndarray
    size: np.ndarray
    track_id: int | None = None
    interpolated: bool = False
    occluded: bool = False
    meta: dict = field(default_factory=dict)

    @property
    def yaw(self) -> float:
        return float(self.rot[2])

    def copy(self, **kw) -> "Cuboid":
        base = replace(self)
        base.center = self.center.copy()
        base.rot = self.rot.copy()
        base.size = self.size.copy()
        base.meta = dict(self.meta)
        for k, v in kw.items():
            setattr(base, k, v)
        return base

    def to_points(self) -> list[float]:
        return [*map(float, self.center), *map(float, self.rot), *map(float, self.size), *([0.0] * 7)]


def from_points(points, **kw) -> Cuboid:
    p = np.asarray(points, dtype=float)
    return Cuboid(center=p[0:3].copy(), rot=p[3:6].copy(), size=p[6:9].copy(), **kw)


def wrap_angle(a: float) -> float:
    return (a + math.pi) % (2 * math.pi) - math.pi


def bev_corners(b: Cuboid) -> np.ndarray:
    """4 góc nhìn từ trên xuống (ngược chiều kim đồng hồ). Bỏ qua rx, ry (rất nhỏ)."""
    hx, hy = b.size[0] / 2, b.size[1] / 2
    local = np.array([[hx, hy], [-hx, hy], [-hx, -hy], [hx, -hy]])
    c, s = math.cos(b.yaw), math.sin(b.yaw)
    rot = np.array([[c, -s], [s, c]])
    return local @ rot.T + b.center[:2]


def _poly_area(poly) -> float:
    if len(poly) < 3:
        return 0.0
    x = [p[0] for p in poly]
    y = [p[1] for p in poly]
    return 0.5 * abs(sum(x[i] * y[(i + 1) % len(poly)] - x[(i + 1) % len(poly)] * y[i] for i in range(len(poly))))


def _clip(subject, clip):
    out = [tuple(p) for p in subject]
    n = len(clip)
    for i in range(n):
        a, b = clip[i], clip[(i + 1) % n]
        inp, out = out, []
        if not inp:
            break

        def inside(p):
            return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= -1e-12

        def inter(p, q):
            x1, y1, x2, y2 = p[0], p[1], q[0], q[1]
            x3, y3, x4, y4 = a[0], a[1], b[0], b[1]
            den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
            if abs(den) < 1e-15:
                return q
            t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den
            return (x1 + t * (x2 - x1), y1 + t * (y2 - y1))

        s = inp[-1]
        for e in inp:
            if inside(e):
                if not inside(s):
                    out.append(inter(s, e))
                out.append(e)
            elif inside(s):
                out.append(inter(s, e))
            s = e
    return out


def volume(b: Cuboid) -> float:
    return float(abs(b.size[0] * b.size[1] * b.size[2]))


def intersection_volume(a: Cuboid, b: Cuboid) -> float:
    ra = 0.5 * math.hypot(a.size[0], a.size[1])
    rb = 0.5 * math.hypot(b.size[0], b.size[1])
    if np.hypot(*(a.center[:2] - b.center[:2])) > ra + rb:
        return 0.0
    z = min(a.center[2] + a.size[2] / 2, b.center[2] + b.size[2] / 2) - max(
        a.center[2] - a.size[2] / 2, b.center[2] - b.size[2] / 2
    )
    if z <= 0:
        return 0.0
    area = _poly_area(_clip(bev_corners(a), bev_corners(b)))
    return float(area * z)


def iou3d(a: Cuboid, b: Cuboid) -> float:
    inter = intersection_volume(a, b)
    if inter <= 0:
        return 0.0
    union = volume(a) + volume(b) - inter
    return float(inter / union) if union > 0 else 0.0


def points_in_box(points: np.ndarray, b: Cuboid) -> int:
    """Đếm điểm LiDAR nằm trong hộp (đưa điểm về hệ toạ độ của hộp)."""
    if points is None or len(points) == 0:
        return 0
    d = points[:, :3] - b.center
    c, s = math.cos(b.yaw), math.sin(b.yaw)
    x = c * d[:, 0] + s * d[:, 1]
    y = -s * d[:, 0] + c * d[:, 1]
    z = d[:, 2]
    m = (np.abs(x) <= b.size[0] / 2) & (np.abs(y) <= b.size[1] / 2) & (np.abs(z) <= b.size[2] / 2)
    return int(m.sum())
