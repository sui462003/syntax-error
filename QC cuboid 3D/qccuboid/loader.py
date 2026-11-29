"""Chuyển JSON annotation của CVAT thành danh sách Cuboid (kể cả nội suy track)."""
from __future__ import annotations

import numpy as np

from .geometry import Cuboid, from_points


def _interp(a: Cuboid, b: Cuboid, t: float, frame: int) -> Cuboid:
    c = a.copy(frame=frame, interpolated=True)
    c.center = a.center + (b.center - a.center) * t
    c.rot = a.rot + (b.rot - a.rot) * t
    c.size = a.size + (b.size - a.size) * t
    return c


def load_annotations(ann: dict, labels: dict | None = None, stop_frame: int | None = None) -> list[Cuboid]:
    """ann: JSON từ /api/jobs/<id>/annotations. labels: {label_id: tên}.

    Track chỉ lưu keyframe; CVAT nội suy tuyến tính giữa các keyframe, nên ta cũng nội suy
    để kiểm tra đúng cái mà người dùng nhìn thấy (frame nội suy có interpolated=True).
    """
    labels = {int(k): v for k, v in (labels or {}).items()}
    out: list[Cuboid] = []
    for s in ann.get("shapes", []):
        if s.get("type") != "cuboid" or s.get("outside"):
            continue
        out.append(from_points(s["points"], id=s["id"], frame=s["frame"], occluded=bool(s.get("occluded")),
                               label=labels.get(s["label_id"], f"label_{s['label_id']}"), track_id=None))
    for t in ann.get("tracks", []):
        name = labels.get(t["label_id"], f"label_{t['label_id']}")
        ks = sorted((s for s in t.get("shapes", []) if s.get("type", "cuboid") == "cuboid"), key=lambda s: s["frame"])
        for i, s in enumerate(ks):
            cur = from_points(s["points"], id=s["id"], frame=s["frame"], label=name, track_id=t["id"],
                              occluded=bool(s.get("occluded")))
            nxt = ks[i + 1] if i + 1 < len(ks) else None
            if not s.get("outside"):
                out.append(cur)
            if s.get("outside"):
                continue
            end = nxt["frame"] if nxt else (stop_frame + 1 if stop_frame is not None else s["frame"] + 1)
            nxt_c = from_points(nxt["points"], id=0, frame=nxt["frame"], label=name) if nxt and not nxt.get("outside") else None
            for f in range(s["frame"] + 1, end):
                if nxt_c is not None:
                    out.append(_interp(cur, nxt_c, (f - s["frame"]) / (nxt["frame"] - s["frame"]), f))
                else:
                    out.append(cur.copy(frame=f, interpolated=True))
    return out
