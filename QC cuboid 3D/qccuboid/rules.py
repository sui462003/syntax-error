"""Nạp profile luật (rules/*.json), tra cứu class, kiểm tra hợp lệ profile."""
from __future__ import annotations

import json
import math
from pathlib import Path

RULES_DIR = Path(__file__).resolve().parent.parent / "rules"
DEFAULT_FLOATING_GAP_M = 0.35
DEFAULT_SUNKEN_DEPTH_M = 0.20
DEFAULT_SUNKEN_CORNERS = 3
DEFAULT_CAM2D_MIN_CONF = 0.30
DEFAULT_CAM2D_MIN_IOU = 0.25
DEFAULT_CAM2D_MIN_BOX_PX = 14


def camera_2d_settings(profile: dict | Rules | None) -> dict:
    data = profile.data if isinstance(profile, Rules) else (profile or {})
    cfg = data.get("camera_2d_verify") or {}
    verify_classes = cfg.get("verify_classes")
    return {
        "enabled": cfg.get("enabled") is True,
        "min_conf": float(cfg.get("min_conf", DEFAULT_CAM2D_MIN_CONF)),
        "min_iou_2d": float(cfg.get("min_iou_2d", DEFAULT_CAM2D_MIN_IOU)),
        "min_box_px": int(cfg.get("min_box_px", DEFAULT_CAM2D_MIN_BOX_PX)),
        "verify_classes": [norm(c) for c in verify_classes] if isinstance(verify_classes, list) else None,
    }


def norm(name: str) -> str:
    return (name or "").strip().lower().replace(" ", "_").replace("-", "_")


class Rules:
    def __init__(self, data: dict):
        self.data = data
        self._alias = {}
        for key, c in data.get("classes", {}).items():
            self._alias[norm(key)] = key
            for a in c.get("aliases", []):
                self._alias[norm(a)] = key

    @classmethod
    def load(cls, path) -> "Rules":
        """path: đường dẫn file, hoặc tên profile trong thư mục rules/ (vd 'guideline_3d_cuboid_v1')."""
        p = Path(path)
        if not p.exists() and (RULES_DIR / f"{path}.json").exists():
            p = RULES_DIR / f"{path}.json"
        data = json.loads(p.read_text(encoding="utf-8"))
        errs = validate_profile(data)
        if errs:
            raise ValueError(f"Profile {p.name} không hợp lệ:\n  - " + "\n  - ".join(errs))
        return cls(data)

    def __getitem__(self, k):
        return self.data[k]

    def get(self, k, d=None):
        return self.data.get(k, d)

    def canonical(self, label: str) -> str | None:
        n = norm(label)
        for cand in (n, n.split(".")[-1], n.split("/")[-1]):
            if cand in self._alias:
                return self._alias[cand]
        return None

    def cls(self, label: str) -> dict | None:
        k = self.canonical(label)
        return self.data["classes"][k] if k else None

    def is_vehicle(self, label: str) -> bool:
        c = self.cls(label)
        return bool(c and c.get("is_vehicle"))

    def group_cfg(self, label: str) -> dict:
        c = self.cls(label)
        return self.data.get("groups", {}).get(c.get("group"), {}) if c else {}


def list_profiles() -> list[str]:
    return sorted(p.stem for p in RULES_DIR.glob("*.json"))


def validate_profile(d: dict) -> list[str]:
    """Trả về danh sách lỗi (rỗng = hợp lệ)."""
    e = []
    if not isinstance(d, dict):
        return ["profile phải là object JSON"]
    if not d.get("profile"):
        e.append("thiếu 'profile' (tên profile)")
    classes = d.get("classes")
    if not isinstance(classes, dict) or not classes:
        e.append("thiếu 'classes'")
        classes = {}
    for k, c in classes.items():
        for dim in ("length", "width", "height"):
            r = c.get("size", {}).get(dim)
            if not (isinstance(r, list) and len(r) == 2 and r[0] <= r[1]):
                e.append(f"classes.{k}.size.{dim} phải là [min, max] với min ≤ max")
        if c.get("group") and c["group"] not in d.get("groups", {}):
            e.append(f"classes.{k}.group '{c['group']}' không có trong 'groups'")
    for sec in ("size", "points", "overlap", "heading"):
        if sec not in d:
            e.append(f"thiếu mục '{sec}'")
    h = d.get("heading", {})
    if h.get("front_axis", "+x") not in ("+x", "-x", "+y", "-y"):
        e.append("heading.front_axis phải là +x, -x, +y hoặc -y")
    if h.get("reference_frame") is not None and h.get("reference_frame") not in ("lidar", "fixed"):
        e.append("heading.reference_frame phải là 'lidar' hoặc 'fixed'")
    if h.get("ego_motion", "median") not in ("median", "none"):
        e.append("heading.ego_motion phải là 'median' hoặc 'none'")
    if not (d.get("dt_seconds", 0.5) > 0):
        e.append("dt_seconds phải > 0")
    if "floating" in d:
        cfg = d["floating"]
        if not isinstance(cfg, dict):
            e.append("floating phải là object JSON")
        else:
            if "enabled" in cfg and not isinstance(cfg["enabled"], bool):
                e.append("floating.enabled phải là true hoặc false")
            gap = cfg.get("max_gap_m", DEFAULT_FLOATING_GAP_M)
            if not isinstance(gap, (int, float)) or isinstance(gap, bool) or not math.isfinite(gap) or gap < 0:
                e.append("Khoảng hở tối đa phải là số không âm")
    if "sunken" in d:
        cfg = d["sunken"]
        if not isinstance(cfg, dict):
            e.append("sunken phải là object JSON")
        else:
            if "enabled" in cfg and not isinstance(cfg["enabled"], bool):
                e.append("sunken.enabled phải là true hoặc false")
            depth = cfg.get("min_depth_m", DEFAULT_SUNKEN_DEPTH_M)
            if not isinstance(depth, (int, float)) or isinstance(depth, bool) or not math.isfinite(depth) or depth < 0:
                e.append("Độ lún tối thiểu phải là số không âm")
            corners = cfg.get("min_corners", DEFAULT_SUNKEN_CORNERS)
            if not isinstance(corners, int) or isinstance(corners, bool) or not 1 <= corners <= 4:
                e.append("sunken.min_corners phải là số nguyên từ 1 đến 4")
    if "camera_2d_verify" in d:
        cfg = d["camera_2d_verify"]
        if not isinstance(cfg, dict):
            e.append("camera_2d_verify phải là object JSON")
        else:
            if "enabled" in cfg and not isinstance(cfg["enabled"], bool):
                e.append("camera_2d_verify.enabled phải là true hoặc false")
            mc = cfg.get("min_conf", DEFAULT_CAM2D_MIN_CONF)
            if not isinstance(mc, (int, float)) or isinstance(mc, bool) or not math.isfinite(mc) or not (0.05 <= mc <= 1.0):
                e.append("camera_2d_verify.min_conf phải nằm trong [0.05, 1.0]")
            mi = cfg.get("min_iou_2d", DEFAULT_CAM2D_MIN_IOU)
            if not isinstance(mi, (int, float)) or isinstance(mi, bool) or not math.isfinite(mi) or not (0.0 <= mi <= 1.0):
                e.append("camera_2d_verify.min_iou_2d phải nằm trong [0.0, 1.0]")
            mp = cfg.get("min_box_px", DEFAULT_CAM2D_MIN_BOX_PX)
            if not isinstance(mp, (int, float)) or isinstance(mp, bool) or not math.isfinite(mp) or mp < 1:
                e.append("camera_2d_verify.min_box_px phải là số ≥ 1")
            vc = cfg.get("verify_classes")
            if vc is not None and not (isinstance(vc, list) and all(isinstance(x, str) for x in vc)):
                e.append("camera_2d_verify.verify_classes phải là mảng tên class")
    return e
