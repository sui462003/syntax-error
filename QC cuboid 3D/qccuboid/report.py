"""Xuất báo cáo lỗi: JSON, CSV và tóm tắt trên console."""
from __future__ import annotations

import csv
import json
from collections import Counter
from dataclasses import asdict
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
