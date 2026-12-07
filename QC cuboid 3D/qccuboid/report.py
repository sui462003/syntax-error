"""Xuất báo cáo lỗi: JSON, CSV, Markdown và tóm tắt trên console."""
from __future__ import annotations

import csv
import json
from collections import Counter
from dataclasses import asdict
from datetime import datetime
from pathlib import Path


def summarize(issues) -> dict:
    return {
        "total": len(issues),
        "by_type": dict(Counter(i.type for i in issues)),
        "by_severity": dict(Counter(i.severity for i in issues)),
        "by_class": dict(Counter(i.label for i in issues)),
        "by_frame": dict(sorted(Counter(i.frame for i in issues).items())),
    }


def write_report(issues, out_dir, name: str, meta: dict | None = None) -> tuple[Path, Path]:
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    jp, cp = out / f"{name}.json", out / f"{name}.csv"
    jp.write_text(json.dumps({"meta": meta or {}, "summary": summarize(issues), "issues": [asdict(i) for i in issues]},
                             ensure_ascii=False, indent=2), encoding="utf-8")
    with cp.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["frame", "shape_id", "track_id", "class", "type", "severity", "message", "other_id"])
        for i in issues:
            w.writerow([i.frame, i.shape_id, i.track_id, i.label, i.type, i.severity, i.message, i.other_id])
    return jp, cp


def print_summary(issues):
    s = summarize(issues)
    print(f"Tổng số lỗi: {s['total']}")
    if s["total"] == 0:
        return
    for k, title in (("by_type", "Theo loại"), ("by_severity", "Theo mức độ"), ("by_class", "Theo class")):
        print(f"  {title}: {s[k]}")
    by_frame = {}
    for i in issues:
        by_frame.setdefault(i.frame, []).append(i)
    shown = 0
    for f in sorted(by_frame):
        if shown >= 20:
            break
        print(f"  --- Frame {f} ({len(by_frame[f])} lỗi) ---")
        for i in by_frame[f]:
            if shown >= 20:
                break
            tr = f" track#{i.track_id}" if i.track_id is not None else ""
            print(f"    [{i.severity:6}] #{i.shape_id}{tr} ({i.label}) [{i.type}]: {i.message}")
            shown += 1
    if len(issues) > shown:
        print(f"  ... và {len(issues) - shown} lỗi nữa (xem file báo cáo)")


def _fmt_num(val, digits: int = 3) -> str:
    return "n/a" if val is None else f"{val:.{digits}f}"


def _fmt_pct(val) -> str:
    return "n/a" if val is None else f"{val * 100:.1f}%"


def _f1(p, r):
    if p is None or r is None or (p + r) == 0:
        return None
    return 2.0 * p * r / (p + r)


def write_check_markdown(issues, out_dir, name: str, meta: dict | None = None, max_rows: int = 50) -> Path:
    """Xuất báo cáo Markdown tóm tắt kết quả lệnh `check`."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    mp = out / f"{name}_report.md"
    m = meta or {}
    s = summarize(issues)
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    lines = [
        f"# Báo cáo QC Cuboid 3D — `{name}`",
        "",
        f"- **Thời gian xuất:** `{now}`",
        f"- **Nguồn dữ liệu:** `{m.get('source', 'n/a')}`",
        f"- **Profile:** `{m.get('profile', 'n/a')}`",
        f"- **Tổng cuboid kiểm tra:** `{m.get('n_cuboids', 'n/a')}`",
        f"- **Đếm điểm LiDAR (PCD):** `{'Có' if m.get('points_checked') else 'Không'}`",
        f"- **Dùng Pose JSON:** `{'Có' if m.get('pose_used') else 'Không'}`",
    ]
    if "filter_frame" in m:
        lines.append(f"- **Lọc riêng frame:** `{m['filter_frame']}`")
    lines += [
        f"- **Tổng số cảnh báo:** **`{s['total']}`**",
        "",
        "---",
        "",
        "## 1. Tóm tắt theo loại lỗi",
        "",
        "| Loại lỗi | Số lượng |",
        "|---|---:|",
    ]
    if s["by_type"]:
        for k, v in sorted(s["by_type"].items(), key=lambda kv: (-kv[1], kv[0])):
            lines.append(f"| `{k}` | {v} |")
    else:
        lines.append("| *(Không có lỗi)* | 0 |")

    lines += [
        "",
        "## 2. Phân bổ theo mức độ & class",
        "",
        f"- **Theo mức độ:** " + (", ".join(f"`{k}`: {v}" for k, v in s["by_severity"].items()) or "Không có"),
        f"- **Theo class:** " + (", ".join(f"`{k}`: {v}" for k, v in sorted(s["by_class"].items(), key=lambda kv: (-kv[1], kv[0]))) or "Không có"),
        "",
        f"## 3. Chi tiết cảnh báo (tối đa {max_rows} dòng đầu)",
        "",
    ]
    if issues:
        lines += [
            "| Frame | Shape / Track | Class | Loại | Mức độ | Mô tả |",
            "|---:|---|---|---|---|---|",
        ]
        for i in issues[:max_rows]:
            ident = f"#{i.shape_id}" + (f" (track #{i.track_id})" if i.track_id is not None else "")
            msg = str(i.message).replace("|", "\\|")
            lines.append(f"| {i.frame} | {ident} | `{i.label}` | `{i.type}` | `{i.severity}` | {msg} |")
        if len(issues) > max_rows:
            lines.append("")
            lines.append(f"> *Còn {len(issues) - max_rows} cảnh báo khác — xem đầy đủ tại `{name}.csv` hoặc `{name}.json`.*")
    else:
        lines.append("Không phát hiện lỗi nào.")

    mp.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return mp


def write_benchmark_markdown(res: dict, out_dir, name: str = "benchmark_report") -> Path:
    """Xuất báo cáo Markdown cho kết quả lệnh `benchmark` (sẵn copy vào báo cáo Mentor)."""
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    mp = out / f"{name}.md"
    m = res.get("meta", {})
    d = res["detection"]
    iou = res["iou3d"]
    hdg = res["heading_accuracy"]
    rw = res["rework_simulation"]
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    lines = [
        "# Báo cáo Benchmark — QC Cuboid 3D (N2-04C)",
        "",
        f"- **Thời gian chạy:** `{now}`",
        f"- **Nguồn dữ liệu:** `{m.get('source', 'n/a')}`",
        f"- **Profile:** `{m.get('profile', 'n/a')}`",
        f"- **Số cuboid GT:** `{m.get('n_gt_cuboids', 'n/a')}`",
        f"- **Cấu hình:** `{res.get('seeds', 'n/a')}` seeds, tỷ lệ tiêm lỗi `{_fmt_pct(res.get('injection_rate'))}`, dùng Pose: `{'Có' if m.get('pose_used') else 'Không'}`",
        f"- **Cảnh báo sẵn có trên GT (`gt_preexisting_issues`):** `{res.get('gt_preexisting_issues', 0)}`",
        "",
        "---",
        "",
        "## 1. Độ chính xác phát hiện lỗi (Precision / Recall / F1)",
        "",
        "| Loại lỗi | Đã tiêm | Precision (strict) | Recall | F1-Score |",
        "|---|---:|---:|---:|---:|",
    ]
    for t in ("few_points", "bad_size", "overlap", "heading"):
        row = d[t]
        p, r = row.get("precision_strict"), row.get("recall")
        lines.append(f"| `{t}` | {row.get('injected_total', 0)} | {_fmt_num(p)} | {_fmt_num(r)} | {_fmt_num(_f1(p, r))} |")

    ov = d["overall"]
    op, or_ = ov.get("precision_any"), ov.get("recall_any")
    lines.append(f"| **Tổng hợp (overall)** | — | **{_fmt_num(op)}** | **{_fmt_num(or_)}** | **{_fmt_num(_f1(op, or_))}** |")

    iou_before = iou.get("before")
    iou_auto = iou.get("after_auto_fix")
    iou_delta = (iou_auto - iou_before) if (iou_before is not None and iou_auto is not None) else None
    aff_before = iou.get("affected_before")
    aff_auto = iou.get("affected_after_auto_fix")
    aff_delta = (aff_auto - aff_before) if (aff_before is not None and aff_auto is not None) else None
    h_before = hdg.get("before")
    h_auto = hdg.get("after_auto_fix")
    h_delta = (h_auto - h_before) if (h_before is not None and h_auto is not None) else None

    lines += [
        "",
        "## 2. Chất lượng hình học trước và sau khi sửa (N2-04C)",
        "",
        "| Chỉ số | Trước sửa (Corrupted) | Sau tự sửa (Auto-fix) | Cận trên sửa tay | Mức cải thiện (Auto-fix) |",
        "|---|---:|---:|---:|---:|",
        f"| **IoU 3D trung bình (toàn bộ)** | {_fmt_num(iou_before)} | {_fmt_num(iou_auto)} | {_fmt_num(iou.get('after_manual_fix_upper_bound'))} | {('+' if iou_delta and iou_delta >= 0 else '') + _fmt_num(iou_delta)} |",
        f"| **IoU 3D trên hộp bị lỗi** | {_fmt_num(aff_before)} | {_fmt_num(aff_auto)} | {_fmt_num(iou.get('affected_after_manual_fix_upper_bound'))} | {('+' if aff_delta and aff_delta >= 0 else '') + _fmt_num(aff_delta)} |",
        f"| **Heading Accuracy (%)** | {_fmt_pct(h_before)} | {_fmt_pct(h_auto)} | {_fmt_pct(hdg.get('after_manual_fix_upper_bound'))} | {('+' if h_delta and h_delta >= 0 else '') + _fmt_pct(h_delta)} |",
        "",
        "## 3. Mô phỏng số vòng bị trả lại (Rework Simulation)",
        "",
    ]
    b_rw = rw["baseline"]["mean_returned_rounds"]
    t_rw = rw["with_tool"]["mean_returned_rounds"]
    rw_pct = ((b_rw - t_rw) / b_rw * 100.0) if b_rw > 0 else 0.0
    lines += [
        "| Chế độ | Số vòng trả lại trung bình | Mức giảm |",
        "|---|---:|---:|",
        f"| Baseline (thủ công) | {b_rw:.2f} | — |",
        f"| Có tool QC Cuboid 3D | {t_rw:.2f} | **-{rw_pct:.1f}%** |",
    ]

    mp.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return mp
