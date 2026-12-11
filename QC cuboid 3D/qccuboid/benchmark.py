"""Benchmark: chèn lỗi giả vào nhãn "chuẩn" (GT), chạy QC, đo precision/recall và IoU 3D trước/sau.

Lưu ý trung thực:
  * IoU 3D của hộp xoay 180° không đổi (hộp đối xứng) nên lỗi hướng được đo riêng bằng "độ chính xác hướng".
  * `rework_simulation` chỉ là MÔ PHỎNG minh hoạ. Số vòng bị trả lại thật phải đo bằng dữ liệu pilot.
"""
from __future__ import annotations

import math
from collections import defaultdict

import numpy as np

from .checkers import BAD_SIZE, FEW_POINTS, HEADING, OVERLAP, run_checks, track_velocities
from .geometry import Cuboid, iou3d, wrap_angle
from .rules import Rules

TYPES = (FEW_POINTS, BAD_SIZE, OVERLAP, HEADING)


# ------------------------------------------------------------------ dữ liệu demo
def make_demo_scene(seed: int = 0, n_frames: int = 20, dt: float = 0.5):
    """Cảnh tổng hợp sạch (khớp cả default lẫn guideline_3d_cuboid_v1):
    xe ego chạy 2 m/s, 6 xe chạy (≤ 46 m), 7 xe đỗ (≤ 45 m), 1 xe tải, 4 người đi bộ (≤ 36 m).
    """
    rng = np.random.default_rng(seed)
    boxes, pid, tid = [], 1, 1
    ego = 2.0

    def add(label, p0, v_world, yaw, size, moving):
        nonlocal pid, tid
        for f in range(n_frames):
            c = np.array([p0[0], p0[1] + (v_world - ego) * dt * f, -1.0 if label != "pedestrian" else -0.9])
            boxes.append(Cuboid(id=pid, frame=f, label=label, center=c, rot=np.array([0, 0, yaw]),
                                size=np.array(size, float), track_id=tid, meta={"moving": moving}))
            pid += 1
        tid += 1

    for x in (-10.5, -7.0, -3.5, 3.5, 7.0, 10.5):
        v = -4.0 if x < 0 else 5.0
        y0 = 36.0 if x < 0 else -30.0
        yaw = (-math.pi / 2 if v < 0 else math.pi / 2) + rng.normal(0, 0.03)
        add("car", (x + rng.normal(0, .15), y0 + rng.normal(0, 1.5)), v, yaw,
            (rng.uniform(4.2, 5.1), rng.uniform(1.8, 2.05), rng.uniform(1.5, 1.7)), True)
    for i, y in enumerate(np.linspace(-10, 38, 7)):
        x = (15 + rng.uniform(0, 1)) * (1 if i % 2 else -1)
        add("car", (x, y + rng.uniform(-0.8, 0.8)), 0.0, rng.choice([0, math.pi / 2, math.pi, -math.pi / 2]) + rng.normal(0, .05),
            (rng.uniform(4.2, 5.1), rng.uniform(1.8, 2.05), rng.uniform(1.5, 1.7)), False)
    add("truck", (-19.0, 12.0), 0.0, math.pi / 2, (9.0, 2.5, 3.2), False)
    for i in range(4):
        x = (20 + 1.5 * i) * (1 if i % 2 else -1)
        y0 = -5 + 8 * i
        add("pedestrian", (x, y0), 1.0 * (1 if i < 2 else -1), 0.0, (0.6, 0.6, 1.7), False)
    pts = {f: synth_points(boxes, f, rng) for f in range(n_frames)}
    return boxes, pts


def synth_points(boxes, frame, rng) -> np.ndarray:
    out = [np.column_stack([rng.uniform(-60, 60, 4000), rng.uniform(-60, 60, 4000), rng.normal(-1.85, 0.03, 4000)])]
    for b in boxes:
        if b.frame != frame:
            continue
        d = max(float(np.hypot(*b.center[:2])), 5.0)
        n = int(np.clip(900 * (b.size.prod() / 12.0) * (15.0 / d) ** 2, 3, 2000))
        loc = (rng.uniform(-.5, .5, (n, 3))) * b.size
        c, s = math.cos(b.yaw), math.sin(b.yaw)
        out.append(np.column_stack([c * loc[:, 0] - s * loc[:, 1], s * loc[:, 0] + c * loc[:, 1], loc[:, 2]]) + b.center)
    return np.vstack(out).astype(np.float32)


# ------------------------------------------------------------------- chèn lỗi
def moving_tracks(boxes, rules: Rules) -> set:
    vel = track_velocities(boxes, rules)
    sp = defaultdict(list)
    for (t, _), v in vel.items():
        sp[t].append(np.linalg.norm(v))
    thr = 2.0 * rules["heading"].get("min_speed_mps", 1.0)
    lab = {b.track_id: b.label for b in boxes}
    return {t for t, s in sp.items() if np.mean(s) >= thr and rules.is_vehicle(lab[t])}


def inject_errors(gt, rules: Rules, rng, rate=0.08, with_points=True):
    """Trả về (danh sách hộp đã bị làm hỏng, truth). truth[type] = tập khoá."""
    boxes = [b.copy() for b in gt if not b.interpolated]
    truth = {t: set() for t in TYPES}
    if not boxes:
        return [], truth
    used = set()
    next_id = max(b.id for b in boxes) + 1
    idx = rng.permutation(len(boxes))

    def take(n):
        picked = []
        for i in idx:
            b = boxes[i]
            if (b.id, b.frame) not in used and rules.canonical(b.label):
                picked.append(b)
                used.add((b.id, b.frame))
            if len(picked) >= n:
                break
        return picked

    n = max(1, int(rate * len(boxes)))
    # heading: lật một đoạn của track đang chạy
    mv = sorted(moving_tracks(boxes, rules))
    for t in rng.permutation(mv)[: max(1, int(0.35 * len(mv)))] if mv else []:
        tb = sorted((b for b in boxes if b.track_id == t), key=lambda b: b.frame)
        a = int(rng.integers(0, max(1, len(tb) - 4)))
        for b in tb[a: a + int(rng.integers(4, 9))]:
            b.rot[2] = wrap_angle(b.rot[2] + math.pi)
            truth[HEADING].add((b.id, b.frame))
            used.add((b.id, b.frame))
    for b in take(n):  # kích thước
        b.size = b.size * float(rng.choice([0.3, 2.6]))
        truth[BAD_SIZE].add((b.id, b.frame))
    if with_points:
        for b in take(n):  # hộp "ma": dời ra chỗ trống
            ang = float(rng.uniform(0, 2 * math.pi))
            shift = math.hypot(b.size[0], b.size[1]) + 1.0
            b.center = b.center + np.array([math.cos(ang) * shift, math.sin(ang) * shift, 0])
            truth[FEW_POINTS].add((b.id, b.frame))
    dups = []
    for b in take(n):  # nhân đôi hộp
        d = b.copy(id=next_id, track_id=None)
        d.center = d.center + rng.normal(0, 0.15, 3) * np.array([1, 1, 0.3])
        d.meta["dup_of"] = b.id
        next_id += 1
        dups.append(d)
        truth[OVERLAP].add((b.frame, frozenset({b.id, d.id})))
    return boxes + dups, truth


# ---------------------------------------------------------------- sửa tự động
def apply_fixes(boxes, issues):
    fixes = defaultdict(dict)
    dele = set()
    for i in issues:
        if not i.fix:
            continue
        if "delete" in i.fix:
            dele.add((i.fix["delete"], i.frame))
        else:
            fixes[i.key()].update(i.fix)
    out = []
    for b in boxes:
        k = (b.id, b.frame)
        if k in dele:
            continue
        b = b.copy()
        if "size" in fixes.get(k, {}):
            b.size = np.array(fixes[k]["size"])
        if "yaw" in fixes.get(k, {}):
            b.rot[2] = fixes[k]["yaw"]
        out.append(b)
    return out


# --------------------------------------------------------------------- chỉ số
def _mean_iou(gt_map, cand_map, keys=None):
    keys = keys if keys is not None else list(gt_map)
    return float(np.mean([iou3d(gt_map[k], cand_map[k]) if k in cand_map else 0.0 for k in keys])) if keys else float("nan")


def _heading_acc(gt_map, cand_map):
    ok = [abs(wrap_angle(cand_map[k].yaw - g.yaw)) < math.pi / 2 for k, g in gt_map.items() if k in cand_map]
    return float(np.mean(ok)) if ok else float("nan")


def evaluate(gt, corrupted, truth, issues) -> dict:
    gt_map = {(b.id, b.frame): b for b in gt if not b.interpolated}
    cur = {(b.id, b.frame): b for b in corrupted}
    core_issues = [i for i in issues if i.type in TYPES]
    flagged = defaultdict(set)
    for i in core_issues:
        flagged[i.type].add((i.frame, frozenset({i.shape_id, i.other_id})) if i.type == OVERLAP else i.key())
    corrupt_keys = set()
    for t in (FEW_POINTS, BAD_SIZE, HEADING):
        corrupt_keys |= truth[t]
    for f, pair in truth[OVERLAP]:
        corrupt_keys |= {(i, f) for i in pair}

    res = {"detection": {}}
    for t in TYPES:
        tp = len(truth[t] & flagged[t])
        res["detection"][t] = {"injected": len(truth[t]), "flagged": len(flagged[t]), "recall": tp / len(truth[t]) if truth[t] else None,
                               "precision_strict": tp / len(flagged[t]) if flagged[t] else None}
    tp_any = sum(1 for i in core_issues if i.key() in corrupt_keys or (i.other_id is not None and (i.other_id, i.frame) in corrupt_keys))
    res["precision_any"] = tp_any / len(core_issues) if core_issues else None
    all_flagged = {i.key() for i in core_issues} | {(i.other_id, i.frame) for i in core_issues if i.other_id is not None}
    res["recall_any"] = len(corrupt_keys & all_flagged) / len(corrupt_keys) if corrupt_keys else None

    fixed = apply_fixes(corrupted, core_issues)
    fix_map = {(b.id, b.frame): b for b in fixed}
    manual = {k: (gt_map[k] if k in all_flagged and k in gt_map else v) for k, v in fix_map.items()}
    affected = [k for k in corrupt_keys if k in gt_map]
    res["iou3d"] = {
        "before": _mean_iou(gt_map, cur), "after_auto_fix": _mean_iou(gt_map, fix_map), "after_manual_fix_upper_bound": _mean_iou(gt_map, manual),
        "affected_before": _mean_iou(gt_map, cur, affected), "affected_after_auto_fix": _mean_iou(gt_map, fix_map, affected),
        "affected_after_manual_fix_upper_bound": _mean_iou(gt_map, manual, affected),
    }
    res["heading_accuracy"] = {"before": _heading_acc(gt_map, cur), "after_auto_fix": _heading_acc(gt_map, fix_map),
                               "after_manual_fix_upper_bound": _heading_acc(gt_map, manual)}
    res["n_corrupted"] = len(corrupt_keys)
    return res


def rework_simulation(n_errors: int, tool_recall: float, p_review=0.5, trials=2000, seed=0, max_rounds=10) -> dict:
    """Mô phỏng số vòng bị trả lại. p_review = xác suất reviewer thủ công bắt được mỗi lỗi trong 1 vòng."""
    rng = np.random.default_rng(seed)

    def run(remaining):
        rounds = 0
        while remaining > 0 and rounds < max_rounds:
            caught = int(rng.binomial(remaining, p_review))
            if caught == 0:
                break  # reviewer duyệt qua dù còn lỗi lọt
            rounds += 1
            remaining -= caught
        return rounds, remaining

    base = [run(n_errors) for _ in range(trials)]
    tool = [run(n_errors - int(rng.binomial(n_errors, tool_recall))) for _ in range(trials)]
    return {"assumptions": {"errors_per_job": n_errors, "reviewer_catch_rate_per_round": p_review, "tool_recall": tool_recall},
            "baseline": {"mean_returned_rounds": float(np.mean([r for r, _ in base])), "mean_escaped_errors": float(np.mean([e for _, e in base]))},
            "with_tool": {"mean_returned_rounds": float(np.mean([r for r, _ in tool])), "mean_escaped_errors": float(np.mean([e for _, e in tool]))},
            "note": "Số liệu mô phỏng. Cần thay bằng số vòng thật đo trong pilot."}


def run_benchmark(
    gt,
    points_by_frame,
    rules: Rules,
    seeds=5,
    rate=0.08,
    p_review=0.5,
    errors_per_job=10,
    frame_poses=None,
    verify_2d_fn=None,
) -> dict:
    gt_kf = [b for b in gt if not b.interpolated]
    if not gt_kf:
        raise ValueError("Không có cuboid nào để chạy benchmark (job rỗng). Hãy gán nhãn trước hoặc chạy với --demo.")
    gt_issues_raw = run_checks(gt_kf, rules, points_by_frame, frame_poses=frame_poses)
    gt_few_before = sum(1 for i in gt_issues_raw if i.type == FEW_POINTS)
    gt_suppressed = 0
    if verify_2d_fn is not None:
        gt_issues_raw, gt_sup, _ = verify_2d_fn(gt_issues_raw, gt_kf)
        gt_suppressed = len(gt_sup)
    preexisting = [i for i in gt_issues_raw if i.type in TYPES]
    runs = []
    seed_suppressed = []
    for s in range(seeds):
        rng = np.random.default_rng(1000 + s)
        corrupted, truth = inject_errors(gt_kf, rules, rng, rate, with_points=points_by_frame is not None)
        issues = run_checks(corrupted, rules, points_by_frame, frame_poses=frame_poses)
        if verify_2d_fn is not None:
            issues, sup, _ = verify_2d_fn(issues, corrupted)
            seed_suppressed.append(len(sup))
        runs.append(evaluate(gt_kf, corrupted, truth, issues))

    def avg(get):
        v = [x for x in (get(r) for r in runs) if x is not None and not (isinstance(x, float) and math.isnan(x))]
        return float(np.mean(v)) if v else None

    summary = {"seeds": seeds, "injection_rate": rate, "gt_preexisting_issues": len(preexisting),
               "detection": {}, "iou3d": {}, "heading_accuracy": {}}
    if verify_2d_fn is not None:
        summary["vision_2d"] = {
            "enabled": True,
            "gt_few_points_before": gt_few_before,
            "gt_few_points_after": gt_few_before - gt_suppressed,
            "gt_suppressed": gt_suppressed,
            "mean_suppressed_per_seed": float(np.mean(seed_suppressed)) if seed_suppressed else 0.0,
        }
    for t in TYPES:
        summary["detection"][t] = {k: avg(lambda r: r["detection"][t][k]) for k in ("recall", "precision_strict")}
        summary["detection"][t]["injected_total"] = sum(r["detection"][t]["injected"] for r in runs)
    summary["detection"]["overall"] = {"precision_any": avg(lambda r: r["precision_any"]), "recall_any": avg(lambda r: r["recall_any"])}
    for k in runs[0]["iou3d"]:
        summary["iou3d"][k] = avg(lambda r: r["iou3d"][k])
    for k in runs[0]["heading_accuracy"]:
        summary["heading_accuracy"][k] = avg(lambda r: r["heading_accuracy"][k])
    summary["rework_simulation"] = rework_simulation(errors_per_job, summary["detection"]["overall"]["recall_any"] or 0.0, p_review)
    return summary
