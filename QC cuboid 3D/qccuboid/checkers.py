"""Các bộ kiểm tra QC cuboid 3D (4 lõi N2-04C + bộ mở rộng theo guideline)."""
from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass, field

import numpy as np

from .geometry import Cuboid, iou3d, points_in_box, wrap_angle
from .rules import DEFAULT_FLOATING_GAP_M, DEFAULT_SUNKEN_CORNERS, DEFAULT_SUNKEN_DEPTH_M, Rules

FEW_POINTS = "few_points"
FLOATING_BOX = "floating_box"
SUNKEN_BOX = "sunken_box"
BAD_SIZE = "bad_size"
OVERLAP = "overlap"
HEADING = "heading"
TAXONOMY = "taxonomy"
OUT_OF_RANGE = "out_of_range"
SIZE_CONSISTENCY = "size_consistency"
TRAJECTORY = "trajectory"
ATTRIBUTES = "attributes"

ALL_TYPES = (
    FEW_POINTS, BAD_SIZE, OVERLAP, HEADING, FLOATING_BOX, SUNKEN_BOX,
    TAXONOMY, OUT_OF_RANGE, SIZE_CONSISTENCY, TRAJECTORY, ATTRIBUTES,
)


@dataclass
class Issue:
    type: str
    severity: str  # high | medium | low
    frame: int
    shape_id: int
    track_id: int | None
    label: str
    message: str
    other_id: int | None = None
    details: dict = field(default_factory=dict)
    fix: dict | None = None  # gợi ý sửa tự động: {"size": [...]} | {"yaw": x} | {"delete": id}

    def key(self):
        return (self.shape_id, self.frame)


# --------------------------------------------------------------- 0. taxonomy
def check_taxonomy(boxes, rules: Rules) -> list[Issue]:
    cfg = rules.get("taxonomy") or {}
    if not cfg.get("enabled", False):
        return []
    issues = []
    for b in boxes:
        if rules.canonical(b.label) is None:
            issues.append(Issue(
                TAXONOMY, "high", b.frame, b.id, b.track_id, b.label,
                f"Class '{b.label}' không nằm trong danh sách class của guideline",
                details={"allowed": list(rules["classes"].keys())},
            ))
    return issues


# ---------------------------------------------------------------- 1. ít điểm
def check_points(boxes, points_by_frame, rules: Rules) -> list[Issue]:
    cfg = rules["points"]
    if not cfg.get("enabled", True) or not points_by_frame:
        return []
    skip_occ = cfg.get("skip_occluded", False)
    issues = []
    for b in boxes:
        if skip_occ and b.occluded:
            continue
        pts = points_by_frame.get(b.frame)
        cls = rules.cls(b.label)
        if pts is None or cls is None:
            continue
        d = float(np.hypot(b.center[0], b.center[1]))
        base = cls.get("min_points", 5)
        need = max(cfg.get("min_floor", 1), math.ceil(base * min(1.0, (cfg.get("ref_distance", 20.0) / max(d, 1e-3)) ** 2)))
        n = points_in_box(pts, b)
        if n < need:
            sev = "high" if n == 0 else "medium"
            if b.occluded and sev == "high":
                sev = "medium"
            occ_note = " (đang occluded)" if b.occluded else ""
            issues.append(Issue(
                FEW_POINTS, sev, b.frame, b.id, b.track_id, b.label,
                f"Chỉ có {n} điểm LiDAR (cần ≥ {need} ở khoảng cách {d:.1f} m){occ_note}",
                details={"points": n, "required": need, "distance": round(d, 2), "occluded": b.occluded},
            ))
    return issues


# ---------------------------------------------------------------- box lơ lửng
GROUND_CELL_M = 0.5
GROUND_RESIDUAL_M = 0.1
MAX_GROUND_SLOPE = 0.6


def _fit_road_plane(points):
    mx, my, mz = points.mean(axis=0)
    dx, dy, dz = (points - (mx, my, mz)).T
    xx, yy, xy = dx @ dx, dy @ dy, dx @ dy
    xz, yz = dx @ dz, dy @ dz
    det = xx * yy - xy * xy
    if det <= 1e-6:
        return None
    a, b = (xz * yy - yz * xy) / det, (yz * xx - xz * xy) / det
    if math.hypot(a, b) > MAX_GROUND_SLOPE:
        return None
    return a, b, mz - a * mx - b * my


def _road_z(plane, x, y):
    a, b, c = plane
    return a * x + b * y + c


def _estimate_ground(samples, hx, hy):
    if len(samples) < 8:
        return None
    bins = defaultdict(list)
    for point in samples:
        bins[(math.floor(point[0] / GROUND_CELL_M), math.floor(point[1] / GROUND_CELL_M))].append(point)
    cells = []
    for points in bins.values():
        points.sort(key=lambda p: p[2])
        cells.append(points[(len(points) - 1) // 4])
    cells = np.asarray(cells)
    n = len(cells)
    min_cells = max(6, math.ceil(n * 0.55))
    if n < min_cells:
        return None

    def support(plane):
        if plane is None:
            return None
        residual = np.abs(cells[:, 2] - _road_z(plane, cells[:, 0], cells[:, 1]))
        mask = residual <= GROUND_RESIDUAL_M
        inliers = cells[mask]
        if len(inliers) < min_cells:
            return None
        span_x, span_y = np.ptp(inliers[:, :2], axis=0)
        if span_x < max(0.5, hx) or span_y < max(0.5, hy):
            return None
        return plane, inliers, float(residual[mask].sum())

    seed = 0x9e3779b9

    def index(size):
        nonlocal seed
        seed = (seed * 1664525 + 1013904223) & 0xffffffff
        return (seed * size) // 4294967296

    best = None
    for _ in range(96):
        i, j, k = index(n), index(n - 1), index(n - 2)
        if j >= i:
            j += 1
        if k >= min(i, j):
            k += 1
        if k >= max(i, j):
            k += 1
        candidate = support(_fit_road_plane(cells[[i, j, k]]))
        if candidate is None:
            continue
        if best is None or (len(candidate[1]), -candidate[2]) > (len(best[1]), -best[2]):
            best = candidate
        if len(best[1]) == n:
            break
    if best is None:
        return None
    refined = support(_fit_road_plane(best[1]))
    if refined is not None and len(refined[1]) >= len(best[1]):
        best = refined
    plane, inliers, _ = best
    residual = np.abs(samples[:, 2] - _road_z(plane, samples[:, 0], samples[:, 1]))
    count = int(np.count_nonzero(residual <= GROUND_RESIDUAL_M))
    return (plane, count, len(inliers)) if count >= 8 else None


def _floating_bottom_corners(box: Cuboid, c, s):
    hx, hy, hz = box.size / 2
    rx, ry = box.rot[:2]
    cx, sx, cy, sy = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry)
    corners = []
    for x in (-hx, hx):
        for y in (-hy, hy):
            vx, vy = c * x - s * y, s * x + c * y
            wx, wz = cy * vx - sy * hz, -sy * vx - cy * hz
            wy = cx * vy - sx * wz
            corners.append((c * wx + s * wy, -s * wx + c * wy, box.center[2] + sx * vy + cx * wz))
    return np.asarray(corners)


def _measure_box_ground(b: Cuboid, pts, max_gap, min_depth, frame_boxes, floating_enabled, sunken_enabled):
    min_ground_points = 8
    if pts is None or len(pts) < min_ground_points:
        return None
    cx, cy = map(float, b.center[:2])
    yaw = b.yaw
    if not (np.all(np.isfinite(b.center)) and np.all(np.isfinite(b.rot)) and
            np.all(np.isfinite(b.size) & (b.size > 0))):
        return None

    c, s = math.cos(yaw), math.sin(yaw)
    corners = _floating_bottom_corners(b, c, s)
    hx, hy = np.max(np.abs(corners[:, :2]), axis=0)
    outer_x, outer_y = hx + 1.4, hy + 1.4
    min_bottom, max_bottom = corners[:, 2].min(), corners[:, 2].max()
    z_reach = MAX_GROUND_SLOPE * math.hypot(outer_x, outer_y)
    ground_band = max(
        3,
        max_gap + 1 if floating_enabled else 0,
        min_depth + 1 if sunken_enabled else 0,
    )
    low_z = min_bottom - ground_band - z_reach
    high_z = max_bottom + z_reach
    reach_x = abs(c) * outer_x + abs(s) * outer_y
    reach_y = abs(s) * outer_x + abs(c) * outer_y
    z = pts[:, 2]
    near = (
        (z >= low_z) & (z <= high_z)
        & (pts[:, 0] >= cx - reach_x) & (pts[:, 0] <= cx + reach_x)
        & (pts[:, 1] >= cy - reach_y) & (pts[:, 1] <= cy + reach_y)
    )
    if np.count_nonzero(near) < min_ground_points:
        return None
    local = pts[near, :3].astype(float, copy=False)
    for other in frame_boxes:
        if other is b:
            continue
        ox, oy, oz = other.center
        hw, hd, hh = other.size / 2
        radius = math.hypot(hw, hd)
        if abs(ox - cx) > reach_x + radius or abs(oy - cy) > reach_y + radius or oz + hh < low_z or oz - hh > high_z:
            continue
        dx, dy, dz = (local - other.center).T
        oc, os = math.cos(other.yaw), math.sin(other.yaw)
        inside = (np.abs(dz) <= hh) & (np.abs(oc * dx + os * dy) <= hw) & (np.abs(-os * dx + oc * dy) <= hd)
        local = local[~inside]
    local = local - (cx, cy, 0)
    dx, dy = local[:, 0], local[:, 1]
    x, y = c * dx + s * dy, -s * dx + c * dy
    ax, ay = np.abs(x), np.abs(y)
    samples = np.column_stack([x, y, local[:, 2]])
    around = ((ax > hx) | (ay > hy)) & (ax <= outer_x) & (ay <= outer_y)
    nearby = (ax <= hx + 0.8) & (ay <= hy + 0.8)
    under = (ax <= hx) & (ay <= hy) & (samples[:, 2] <= min_bottom + GROUND_RESIDUAL_M)
    reference = (
        _estimate_ground(samples[around], hx, hy)
        or _estimate_ground(samples[(around & nearby) | under], hx, hy)
    )
    if reference is None:
        return None
    plane, count, cells = reference
    gaps = corners[:, 2] - _road_z(plane, corners[:, 0], corners[:, 1])
    normal_scale = math.sqrt(plane[0] ** 2 + plane[1] ** 2 + 1)
    penetrations = -gaps / normal_scale
    return {
        "corners": corners,
        "plane": plane,
        "gaps": gaps,
        "penetrations": penetrations,
        "ground_points": count,
        "ground_cells": cells,
        "slope_deg": math.degrees(math.atan(math.hypot(*plane[:2]))),
    }


def _check_ground_geometry(boxes, points_by_frame, rules: Rules):
    floating_cfg = rules.get("floating") or {}
    sunken_cfg = rules.get("sunken") or {}
    check_floating_enabled = floating_cfg.get("enabled") is not False
    check_sunken_enabled = sunken_cfg.get("enabled", False) is True
    if (not check_floating_enabled and not check_sunken_enabled) or not points_by_frame:
        return [], []

    max_gap = floating_cfg.get("max_gap_m", DEFAULT_FLOATING_GAP_M)
    min_depth = sunken_cfg.get("min_depth_m", DEFAULT_SUNKEN_DEPTH_M)
    min_corners = sunken_cfg.get("min_corners", DEFAULT_SUNKEN_CORNERS)
    by_frame = defaultdict(list)
    for b in boxes:
        by_frame[b.frame].append(b)

    floating_issues, sunken_issues = [], []
    for b in boxes:
        if b.interpolated and not rules.get("report_interpolated", False):
            continue
        measurement = _measure_box_ground(
            b, points_by_frame.get(b.frame), max_gap, min_depth, by_frame[b.frame],
            check_floating_enabled, check_sunken_enabled,
        )
        if measurement is None:
            continue
        corners = measurement["corners"]
        plane = measurement["plane"]
        gaps = measurement["gaps"]
        if check_floating_enabled:
            closest = int(np.argmin(gaps))
            gap, bottom = float(gaps[closest]), float(corners[closest, 2])
            if gap > max_gap + 1e-6:
                floating_issues.append(Issue(
                    FLOATING_BOX, "medium", b.frame, b.id, b.track_id, b.label,
                    f"Khoảng hở nhỏ nhất ở bốn góc đáy là {gap:.2f} m (ngưỡng {max_gap:g} m).",
                    details={
                        "gap_m": round(gap, 3),
                        "ground_z_m": round(bottom - gap, 3),
                        "bottom_z_m": round(bottom, 3),
                        "ground_points": measurement["ground_points"],
                        "ground_cells": measurement["ground_cells"],
                        "ground_slope_deg": round(measurement["slope_deg"], 1),
                        "corner_gaps_m": [round(float(v), 3) for v in gaps],
                        "max_gap_m": max_gap,
                    },
                ))

        if check_sunken_enabled:
            depths = measurement["penetrations"]
            sunken_corners = [i for i, depth in enumerate(depths) if depth >= min_depth - 1e-6]
            if len(sunken_corners) >= min_corners:
                max_penetration = max(float(depths[i]) for i in sunken_corners)
                sunken_issues.append(Issue(
                    SUNKEN_BOX, "medium", b.frame, b.id, b.track_id, b.label,
                    f"Đáy box nằm thấp hơn mặt đường {max_penetration:.2f} m tại {len(sunken_corners)}/4 góc (ngưỡng {min_depth:g} m).",
                    details={
                        "max_penetration_m": round(max_penetration, 3),
                        "sunken_corners": len(sunken_corners),
                        "min_corners": min_corners,
                        "min_depth_m": min_depth,
                        "corner_penetrations_m": [round(float(v), 3) for v in depths],
                        "ground_points": measurement["ground_points"],
                        "ground_cells": measurement["ground_cells"],
                        "ground_slope_deg": round(measurement["slope_deg"], 1),
                    },
                ))
    return floating_issues, sunken_issues


def check_floating(boxes, points_by_frame, rules: Rules) -> list[Issue]:
    return _check_ground_geometry(boxes, points_by_frame, rules)[0]


def check_sunken(boxes, points_by_frame, rules: Rules) -> list[Issue]:
    return _check_ground_geometry(boxes, points_by_frame, rules)[1]


# --------------------------------------------------------------- 2. kích thước
def _length_width(b: Cuboid, front_axis: str, axis_free: bool = False):
    if axis_free:
        return (max(float(b.size[0]), float(b.size[1])), min(float(b.size[0]), float(b.size[1])))
    return (float(b.size[0]), float(b.size[1])) if front_axis[1] == "x" else (float(b.size[1]), float(b.size[0]))


def check_size(boxes, rules: Rules) -> list[Issue]:
    cfg = rules["size"]
    if not cfg.get("enabled", True):
        return []
    fa = rules["heading"].get("front_axis", "+x")
    issues = []
    for b in boxes:
        if np.any(b.size < cfg.get("min_dim", 0.05)):
            issues.append(Issue(
                BAD_SIZE, "high", b.frame, b.id, b.track_id, b.label,
                f"Kích thước ≤ 0 hoặc quá nhỏ: {np.round(b.size, 2).tolist()}",
            ))
            continue
        cls = rules.cls(b.label)
        if cls is None:
            continue
        axis_free = bool(cls.get("axis_free", False))
        tol = float(rules.group_cfg(b.label).get("size_tolerance", 0.0))
        L, W = _length_width(b, fa, axis_free=axis_free)
        rng = cls["size"]
        bad, worst = [], 0.0
        fixed = {"length": L, "width": W, "height": float(b.size[2])}
        for name, v in (("length", L), ("width", W), ("height", float(b.size[2]))):
            lo0, hi0 = rng[name]
            lo, hi = lo0 * (1.0 - tol), hi0 * (1.0 + tol)
            if v < lo - 1e-9 or v > hi + 1e-9:
                off = (lo - v) / max(lo, 1e-6) if v < lo else (v - hi) / max(hi, 1e-6)
                worst = max(worst, off)
                tol_txt = f" (±{tol*100:.0f}%)" if tol > 0 else ""
                bad.append(f"{name}={v:.2f}m (chuẩn {lo0}–{hi0}m{tol_txt})")
                fixed[name] = min(max(v, lo0), hi0)
        if bad:
            size = b.size.copy()
            if axis_free:
                if b.size[0] >= b.size[1]:
                    size[0], size[1] = fixed["length"], fixed["width"]
                else:
                    size[1], size[0] = fixed["length"], fixed["width"]
            elif fa[1] == "x":
                size[0], size[1] = fixed["length"], fixed["width"]
            else:
                size[1], size[0] = fixed["length"], fixed["width"]
            size[2] = fixed["height"]
            sev = "high" if worst >= cfg.get("high_if_off_by", 0.5) else "medium"
            issues.append(Issue(
                BAD_SIZE, sev, b.frame, b.id, b.track_id, b.label,
                "Kích thước phi lý cho class: " + "; ".join(bad),
                details={"off_ratio": round(worst, 3), "size": np.round(b.size, 2).tolist()},
                fix={"size": size.tolist()},
            ))
    return issues


# --------------------------------------------------------- 2b. phạm vi khoảng cách
def check_range(boxes, rules: Rules) -> list[Issue]:
    cfg = rules.get("range") or {}
    if not cfg.get("enabled", False):
        return []
    issues = []
    for b in boxes:
        g = rules.group_cfg(b.label)
        max_r = g.get("max_range_m")
        if max_r is None:
            continue
        d = float(np.hypot(b.center[0], b.center[1]))
        if d > max_r:
            sev = "medium" if d > max_r * 1.1 else "low"
            issues.append(Issue(
                OUT_OF_RANGE, sev, b.frame, b.id, b.track_id, b.label,
                f"Ngoài phạm vi cho phép: {d:.1f} m > {max_r} m (nhóm {g.get('label', b.label)})",
                details={"distance": round(d, 2), "max_range_m": max_r},
            ))
    return issues


# ---------------------------------------------------- 2c. nhất quán kích thước track
def check_size_consistency(boxes, rules: Rules) -> list[Issue]:
    cfg = rules.get("size_consistency") or {}
    if not cfg.get("enabled", False):
        return []
    max_dev = float(cfg.get("max_deviation", 0.05))
    fa = rules["heading"].get("front_axis", "+x")
    tracks = defaultdict(list)
    for b in boxes:
        if b.track_id is not None and not b.interpolated:
            tracks[b.track_id].append(b)
    issues = []
    for tid, bs in tracks.items():
        if len(bs) < 2:
            continue
        cls = rules.cls(bs[0].label) or {}
        axis_free = bool(cls.get("axis_free", False))
        dims = np.array([[*_length_width(b, fa, axis_free=axis_free), float(b.size[2])] for b in bs])
        med = np.median(dims, axis=0)
        for b, d in zip(bs, dims):
            diffs = []
            worst = 0.0
            for name, v, ref in zip(("length", "width", "height"), d, med):
                if ref <= 1e-6:
                    continue
                ratio = abs(v - ref) / ref
                if ratio > max_dev + 1e-6:
                    worst = max(worst, ratio)
                    diffs.append(f"{name}={v:.2f}m lệch {ratio*100:.1f}% so với chuẩn track {ref:.2f}m")
            if diffs:
                sev = "high" if worst >= max_dev * 3 else "medium"
                issues.append(Issue(
                    SIZE_CONSISTENCY, sev, b.frame, b.id, tid, b.label,
                    f"Kích thước không nhất quán trong track #{tid} (cho phép ±{max_dev*100:.0f}%): " + "; ".join(diffs),
                    details={"max_deviation": round(worst, 3), "median_lwh": np.round(med, 2).tolist()},
                ))
    return issues


# ---------------------------------------------------------------- 3. chồng nhau
def check_overlap(boxes, rules: Rules) -> list[Issue]:
    cfg = rules["overlap"]
    if not cfg.get("enabled", True):
        return []
    allowed = {frozenset(p) for p in cfg.get("allowed_pairs", [])}
    allowed |= {frozenset([p[0]]) for p in cfg.get("allowed_pairs", []) if len(set(p)) == 1}
    by_frame = defaultdict(list)
    for b in boxes:
        by_frame[b.frame].append(b)
    issues = []
    for f, bs in by_frame.items():
        for i in range(len(bs)):
            for j in range(i + 1, len(bs)):
                a, b = bs[i], bs[j]
                if a.id > b.id:
                    a, b = b, a  # thứ tự cố định để kết quả giống bản JS
                if a.track_id is not None and a.track_id == b.track_id:
                    continue
                ca, cb = rules.canonical(a.label), rules.canonical(b.label)
                if ca and cb and frozenset([ca, cb]) in allowed:
                    continue
                iou = iou3d(a, b)
                if iou > cfg["max_iou"]:
                    hi = b if b.id > a.id else a
                    sev = "high" if iou >= cfg.get("high_iou", 0.5) else "medium"
                    issues.append(Issue(
                        OVERLAP, sev, f, a.id, a.track_id, a.label,
                        f"Chồng nhau với #{b.id} ({b.label}), IoU 3D = {iou:.2f}",
                        other_id=b.id, details={"iou": round(iou, 3)},
                        fix={"delete": hi.id} if iou >= cfg.get("high_iou", 0.5) else None,
                    ))
    return issues


# ----------------------------------------------------------------- 4. hướng
def front_vector(yaw: float, front_axis: str) -> np.ndarray:
    v = np.array([math.cos(yaw), math.sin(yaw)]) if front_axis[1] == "x" else np.array([-math.sin(yaw), math.cos(yaw)])
    return v if front_axis[0] == "+" else -v


def track_velocities(boxes, rules: Rules):
    """{(track_id, frame): vận tốc thế giới ước lượng (m/s, vector 2D)} đã bù chuyển động xe ego."""
    dt = rules.get("dt_seconds", 0.5)
    cfg = rules["heading"]
    tracks = defaultdict(list)
    for b in boxes:
        if b.track_id is not None:
            tracks[b.track_id].append(b)
    raw = {}
    for tid, bs in tracks.items():
        bs.sort(key=lambda x: x.frame)
        for i, b in enumerate(bs):
            p = bs[i - 1] if i > 0 else b
            n = bs[i + 1] if i + 1 < len(bs) else b
            if n.frame == p.frame:
                continue
            raw[(tid, b.frame)] = (n.center[:2] - p.center[:2]) / ((n.frame - p.frame) * dt)
    ego = {}
    if cfg.get("ego_motion", "median") == "median":
        per_frame = defaultdict(list)
        for (tid, f), v in raw.items():
            lbl = tracks[tid][0].label
            if rules.is_vehicle(lbl) or not cfg.get("vehicle_only", True):
                per_frame[f].append(v)
        for f, vs in per_frame.items():
            if len(vs) >= 3:
                ego[f] = np.median(np.array(vs), axis=0)
    return {k: v - ego.get(k[1], np.zeros(2)) for k, v in raw.items()}


def check_heading(boxes, rules: Rules) -> list[Issue]:
    cfg = rules["heading"]
    if not cfg.get("enabled", True):
        return []
    fa = cfg.get("front_axis", "+x")
    dt = rules.get("dt_seconds", 0.5)
    issues = []
    vel = track_velocities(boxes, rules)
    for b in boxes:
        cls = rules.cls(b.label) or {}
        if cls.get("axis_free"):
            continue
        if b.track_id is None or (cfg.get("vehicle_only", True) and not rules.is_vehicle(b.label)):
            continue
        v = vel.get((b.track_id, b.frame))
        if v is None:
            continue
        speed = float(np.linalg.norm(v))
        if speed < cfg.get("min_speed_mps", 1.0):
            continue
        h = front_vector(b.yaw, fa)
        ang = math.degrees(math.acos(max(-1.0, min(1.0, float(h @ v) / speed))))
        if ang > cfg.get("reverse_angle_deg", 135):
            issues.append(Issue(
                HEADING, "high", b.frame, b.id, b.track_id, b.label,
                f"Hướng ngược chiều di chuyển: lệch {ang:.0f}° (tốc độ {speed:.1f} m/s)",
                details={"angle_deg": round(ang, 1), "speed": round(speed, 2), "kind": "velocity"},
                fix={"yaw": wrap_angle(b.yaw + math.pi)},
            ))
    # đảo hướng đột ngột / yaw nhảy giữa 2 keyframe liên tiếp của cùng track
    tracks = defaultdict(list)
    for b in boxes:
        cls = rules.cls(b.label) or {}
        if cls.get("axis_free"):
            continue
        if b.track_id is not None and not b.interpolated and (not cfg.get("vehicle_only", True) or rules.is_vehicle(b.label)):
            tracks[b.track_id].append(b)
    flagged = {(i.shape_id, i.frame) for i in issues}
    max_rate = cfg.get("max_yaw_rate_deg_s")
    for tid, bs in tracks.items():
        bs.sort(key=lambda x: x.frame)
        for p, n in zip(bs, bs[1:]):
            if (p.id, p.frame) in flagged or (n.id, n.frame) in flagged:
                continue
            d = abs(math.degrees(wrap_angle(n.yaw - p.yaw)))
            if d > cfg.get("flip_angle_deg", 150):
                issues.append(Issue(
                    HEADING, "medium", n.frame, n.id, tid, n.label,
                    f"Hướng đảo {d:.0f}° so với frame {p.frame} của cùng track",
                    details={"angle_deg": round(d, 1), "kind": "flip"},
                ))
            elif max_rate and d > 30:
                span = max((n.frame - p.frame) * dt, dt)
                rate = d / span
                if rate > max_rate:
                    issues.append(Issue(
                        HEADING, "medium", n.frame, n.id, tid, n.label,
                        f"Yaw nhảy {d:.0f}° trong {span:.1f}s ({rate:.0f}°/s > {max_rate}°/s) so với frame {p.frame}",
                        details={"angle_deg": round(d, 1), "yaw_rate": round(rate, 1), "kind": "yaw_jump"},
                    ))
    return issues


def parse_frame_poses(value: dict) -> dict[int, dict]:
    """Đọc JSON pose cảm biến LiDAR → hệ tọa độ cố định (đồng bộ 1-1 với JS QC.parseFramePoses)."""
    frames = value.get("frames") if isinstance(value, dict) else None
    if not isinstance(frames, list) or not frames:
        raise ValueError("JSON pose cần có mảng frames.")
    poses: dict[int, dict] = {}
    for item in frames:
        if not isinstance(item, dict):
            raise ValueError("Mỗi phần tử trong frames phải là object JSON.")
        frame = item.get("frame")
        if not isinstance(frame, int) or isinstance(frame, bool) or frame < 0:
            raise ValueError("Frame trong JSON pose phải là số nguyên không âm.")
        if frame in poses:
            raise ValueError(f"Frame {frame} bị trùng trong JSON pose.")
        time_s = item.get("time_s")
        if not isinstance(time_s, (int, float)) or isinstance(time_s, bool) or not math.isfinite(time_s):
            raise ValueError(f"time_s ở frame {frame} phải là số giây.")
        translation = item.get("translation")
        if (not isinstance(translation, list) or len(translation) != 3 or
                not all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in translation)):
            raise ValueError(f"translation ở frame {frame} phải có 3 số.")
        rotation = item.get("rotation")
        if (not isinstance(rotation, list) or len(rotation) != 4 or
                not all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in rotation)):
            raise ValueError(f"rotation ở frame {frame} phải là quaternion [w, x, y, z].")
        norm = math.sqrt(sum(float(v) * float(v) for v in rotation))
        if not math.isfinite(norm) or norm <= 1e-12:
            raise ValueError(f"rotation không hợp lệ ở frame {frame}.")
        scene = item.get("scene")
        if scene is not None and not isinstance(scene, str):
            raise ValueError(f"scene ở frame {frame} phải là chuỗi.")
        poses[frame] = {
            "time_s": float(time_s),
            "translation": [float(v) for v in translation],
            "rotation": [float(v) / norm for v in rotation],
            "scene": scene or "",
        }
    return poses


def _rotate_by_quaternion(q, v):
    w, x, y, z = q
    vx, vy, vz = v
    tx = 2.0 * (y * vz - z * vy)
    ty = 2.0 * (z * vx - x * vz)
    tz = 2.0 * (x * vy - y * vx)
    return [
        vx + w * tx + y * tz - z * ty,
        vy + w * ty + z * tx - x * tz,
        vz + w * tz + x * ty - y * tx,
    ]


def _heading_sample(box: Cuboid, cfg: dict, dt: float, pose: dict | None):
    rx, ry, yaw = map(float, box.rot[:3])
    cx, cy, cz = map(float, box.center[:3])
    if not all(math.isfinite(v) for v in (rx, ry, yaw, cx, cy, cz)):
        return None
    fv = front_vector(yaw, cfg.get("front_axis", "+x"))
    fx, fy = float(fv[0]), float(fv[1])
    sin_x, cos_x = math.sin(rx), math.cos(rx)
    pitch = fx * math.sin(ry)
    front = [fx * math.cos(ry), fy * cos_x + pitch * sin_x, fy * sin_x - pitch * cos_x]
    center = [cx, cy, cz]
    fixed = cfg.get("reference_frame") == "fixed"
    if pose and not fixed:
        front = _rotate_by_quaternion(pose["rotation"], front)
        rot_c = _rotate_by_quaternion(pose["rotation"], center)
        center = [rot_c[i] + pose["translation"][i] for i in range(3)]
    if math.hypot(front[0], front[1]) < 1e-6:
        return None
    return {
        "box": box,
        "center": center,
        "yaw": math.atan2(front[1], front[0]),
        "time": pose["time_s"] if pose else box.frame * dt,
        "scene": pose["scene"] if pose else "",
        "has_pose": bool(pose),
        "fixed": fixed or bool(pose),
    }


def _heading_diff_deg(a: float, b: float) -> float:
    return abs(math.degrees(wrap_angle(a - b)))


def _check_heading_segment(samples: list[dict], cfg: dict, out: list[Issue]):
    if len(samples) < 3:
        return
    fixed = samples[0]["fixed"]
    outliers = set()
    max_rate = cfg.get("max_yaw_rate_deg_s") or 0
    flip_deg = cfg.get("flip_angle_deg", 150)
    for i in range(1, len(samples) - 1):
        before, current, after = samples[i - 1], samples[i], samples[i + 1]
        if _heading_diff_deg(before["yaw"], after["yaw"]) > 30:
            continue
        a = _heading_diff_deg(before["yaw"], current["yaw"])
        b = _heading_diff_deg(current["yaw"], after["yaw"])
        angle = min(a, b)
        rate = min(a / (current["time"] - before["time"]), b / (after["time"] - current["time"]))
        flip = angle > flip_deg
        jump = fixed and max_rate > 0 and angle > 30 and rate > max_rate
        if not flip and not jump:
            continue
        outliers.add(i)
        cb = current["box"]
        out.append(Issue(
            HEADING, "medium", cb.frame, cb.id, cb.track_id, cb.label,
            f"{'Lật hướng' if flip else 'Yaw nhảy'} {angle:.0f}° giữa hai keyframe {before['box'].frame} và {after['box'].frame}.",
            details={
                "kind": "flip" if flip else "yaw_jump",
                "angle_deg": round(angle, 1),
                "yaw_rate": round(rate, 1),
                "previous_frame": before["box"].frame,
                "next_frame": after["box"].frame,
            },
            fix={"yaw": wrap_angle(cb.yaw + math.pi)} if flip else None,
        ))
    if not fixed:
        return

    opposite: list[tuple[Cuboid, float, float]] = []

    def report_opposite_run():
        if len(opposite) >= 3:
            for bx, ang, spd in opposite:
                out.append(Issue(
                    HEADING, "medium", bx.frame, bx.id, bx.track_id, bx.label,
                    f"Nghi ngờ ngược chiều di chuyển: lệch {ang:.0f}° (tốc độ {spd:.1f} m/s) trong đoạn {len(opposite)} keyframe.",
                    details={"kind": "velocity", "angle_deg": round(ang, 1), "speed": round(spd, 2), "evidence_frames": len(opposite)},
                    fix={"yaw": wrap_angle(bx.yaw + math.pi)},
                ))
        opposite.clear()

    min_speed = cfg.get("min_speed_mps", 1.0)
    rev_deg = cfg.get("reverse_angle_deg", 135)
    for i, current in enumerate(samples):
        before = samples[max(0, i - 1)]
        after = samples[min(len(samples) - 1, i + 1)]
        dx = after["center"][0] - before["center"][0]
        dy = after["center"][1] - before["center"][1]
        speed = math.hypot(dx, dy) / (after["time"] - before["time"])
        angle = _heading_diff_deg(current["yaw"], math.atan2(dy, dx))
        if i not in outliers and speed >= min_speed and angle > rev_deg:
            opposite.append((current["box"], angle, speed))
        else:
            report_opposite_run()
    report_opposite_run()


def check_track_heading(boxes, rules: Rules, raw_ann: dict | None = None, frame_poses: dict[int, dict] | None = None) -> list[Issue]:
    """Kiểm tra hướng theo track có hỗ trợ Pose JSON & đoạn liên tục (đồng bộ 1-1 với JS QC.checkTrackHeading)."""
    cfg = rules["heading"]
    if cfg.get("enabled") is False:
        return []
    tracks = defaultdict(list)
    for b in boxes:
        cls = rules.cls(b.label) or {}
        if (b.track_id is None or b.interpolated or cls.get("axis_free") or
                (cfg.get("vehicle_only", True) and not rules.is_vehicle(b.label))):
            continue
        tracks[b.track_id].append(b)
    outside: dict[int, list[int]] = {}
    for t in (raw_ann or {}).get("tracks", []):
        frames = sorted(s["frame"] for s in t.get("shapes", []) if s.get("outside"))
        if frames:
            outside[t["id"]] = frames
    dt = rules.get("dt_seconds", 0.5)
    out: list[Issue] = []
    for tid, track in tracks.items():
        exits = outside.get(tid, [])
        exit_idx = 0
        segment: list[dict] = []
        for b in sorted(track, key=lambda x: x.frame):
            crossed_exit = False
            while exit_idx < len(exits) and exits[exit_idx] <= b.frame:
                crossed_exit = True
                exit_idx += 1
            pose = frame_poses.get(b.frame) if frame_poses else None
            sample = None if b.occluded else _heading_sample(b, cfg, dt, pose)
            prev = segment[-1] if segment else None
            if prev and (
                crossed_exit or not sample or prev["has_pose"] != sample["has_pose"] or
                prev["scene"] != sample["scene"] or sample["time"] <= prev["time"] or
                sample["time"] - prev["time"] > dt * 2 + 1e-6
            ):
                _check_heading_segment(segment, cfg, out)
                segment = []
            if sample:
                segment.append(sample)
        _check_heading_segment(segment, cfg, out)
    return out


# ----------------------------------------------------------- 5. quỹ đạo/vận tốc
def check_trajectory(boxes, rules: Rules) -> list[Issue]:
    cfg = rules.get("trajectory") or {}
    if not cfg.get("enabled", False):
        return []
    vel = track_velocities(boxes, rules)
    issues = []
    for b in boxes:
        if b.track_id is None:
            continue
        cls = rules.cls(b.label)
        if not cls or cls.get("max_speed_mps") is None:
            continue
        v = vel.get((b.track_id, b.frame))
        if v is None:
            continue
        speed = float(np.linalg.norm(v))
        lim = float(cls["max_speed_mps"])
        if speed > lim:
            sev = "high" if speed > lim * 1.5 else "medium"
            issues.append(Issue(
                TRAJECTORY, sev, b.frame, b.id, b.track_id, b.label,
                f"Quỹ đạo nhảy bất thường: tốc độ {speed:.1f} m/s > {lim:.1f} m/s ({b.label})",
                details={"speed": round(speed, 2), "max_speed_mps": lim},
            ))
    return issues


# ------------------------------------------------------ 6. thuộc tính & track ID
def check_attributes(boxes, rules: Rules, raw_ann: dict | None = None, labels: dict | None = None) -> list[Issue]:
    cfg = rules.get("attributes") or {}
    if not cfg.get("enabled", False):
        return []
    issues = []
    max_occ = cfg.get("max_occluded_frames")
    if max_occ:
        tracks = defaultdict(list)
        for b in boxes:
            if b.track_id is not None:
                tracks[b.track_id].append(b)
        for tid, bs in tracks.items():
            bs.sort(key=lambda x: x.frame)
            run = 0
            start_b = None
            reported = False
            prev_f = None
            for b in bs:
                if b.occluded and (prev_f is None or b.frame == prev_f + 1):
                    if run == 0:
                        start_b = b
                    run += 1
                    if run > max_occ and not reported:
                        # Báo tại keyframe đầu của chuỗi occluded (hoặc frame vượt ngưỡng)
                        target = start_b if not start_b.interpolated else b
                        issues.append(Issue(
                            ATTRIBUTES, "medium", target.frame, target.id, tid, target.label,
                            f"Track #{tid} bật occluded liên tiếp > {max_occ} frame (từ frame {start_b.frame}): cần kết thúc track",
                            details={"occluded_streak_min": run, "max_occluded_frames": max_occ, "kind": "long_occluded"},
                        ))
                        reported = True
                else:
                    run = 1 if b.occluded else 0
                    start_b = b if b.occluded else None
                    reported = False
                prev_f = b.frame

    if raw_ann:
        lbl_map = {int(k): v for k, v in (labels or {}).items()}
        forbid_both = cfg.get("forbid_occluded_and_outside", True)
        forbid_reuse = cfg.get("forbid_track_reuse", True)
        for s in raw_ann.get("shapes", []):
            if s.get("type") == "cuboid" and forbid_both and s.get("occluded") and s.get("outside"):
                name = lbl_map.get(s["label_id"], f"label_{s['label_id']}")
                issues.append(Issue(
                    ATTRIBUTES, "medium", s["frame"], s["id"], None, name,
                    "Bật đồng thời occluded và outside (vi phạm guideline)",
                    details={"kind": "occluded_and_outside"},
                ))
        for t in raw_ann.get("tracks", []):
            name = lbl_map.get(t["label_id"], f"label_{t['label_id']}")
            ks = sorted((s for s in t.get("shapes", []) if s.get("type", "cuboid") == "cuboid"), key=lambda s: s["frame"])
            outside_frame = None
            for s in ks:
                if forbid_both and s.get("occluded") and s.get("outside"):
                    issues.append(Issue(
                        ATTRIBUTES, "medium", s["frame"], s["id"], t["id"], name,
                        f"Track #{t['id']} bật đồng thời occluded và outside",
                        details={"kind": "occluded_and_outside"},
                    ))
                if s.get("outside"):
                    outside_frame = s["frame"]
                elif outside_frame is not None and forbid_reuse:
                    issues.append(Issue(
                        ATTRIBUTES, "high", s["frame"], s["id"], t["id"], name,
                        f"Tái sử dụng track_id #{t['id']}: đã outside ở frame {outside_frame}, xuất hiện lại ở frame {s['frame']}",
                        details={"outside_frame": outside_frame, "kind": "track_reuse"},
                    ))
                    outside_frame = None
    return issues


# ------------------------------------------------------------------- tổng hợp
def run_checks(boxes, rules: Rules, points_by_frame=None, raw_ann=None, labels=None,
               frame_poses=None, heading_issues=None) -> list[Issue]:
    if heading_issues is None:
        heading_issues = (
            check_track_heading(boxes, rules, raw_ann=raw_ann, frame_poses=frame_poses)
            if frame_poses is not None or (rules.get("heading") or {}).get("reference_frame") in ("fixed", "lidar")
            else check_heading(boxes, rules)
        )
    floating_issues, sunken_issues = _check_ground_geometry(boxes, points_by_frame, rules)
    issues = (
        check_taxonomy(boxes, rules)
        + check_points(boxes, points_by_frame, rules)
        + floating_issues
        + sunken_issues
        + check_size(boxes, rules)
        + check_range(boxes, rules)
        + check_size_consistency(boxes, rules)
        + check_overlap(boxes, rules)
        + heading_issues
        + check_trajectory(boxes, rules)
        + check_attributes(boxes, rules, raw_ann=raw_ann, labels=labels)
    )
    if not rules.get("report_interpolated", False):
        keyframes = {(b.id, b.frame) for b in boxes if not b.interpolated}
        # Giữ các lỗi gắn với keyframe hoặc lỗi từ raw_ann (vd occluded+outside trên keyframe outside)
        raw_keys = set()
        if raw_ann:
            for s in raw_ann.get("shapes", []):
                raw_keys.add((s["id"], s["frame"]))
            for t in raw_ann.get("tracks", []):
                for s in t.get("shapes", []):
                    raw_keys.add((s["id"], s["frame"]))
        valid = keyframes | raw_keys
        issues = [i for i in issues if i.key() in valid]
    order = {"high": 0, "medium": 1, "low": 2}
    return sorted(issues, key=lambda i: (i.frame, order[i.severity], i.type, i.shape_id))
