"""Nhập nhanh file Profile JSON xuất từ Extension (hoặc AI) vào thư mục `rules/` cho Python CLI và đồng bộ sang `extension/rules/`.

Cách dùng:
    python scripts/import_profile.py path/to/my_guideline.json
    python scripts/import_profile.py path/to/my_guideline.json --name custom_v2
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from qccuboid.rules import RULES_DIR, validate_profile  # noqa: E402


def sanitize_stem(name: str) -> str:
    stem = re.sub(r"[^a-zA-Z0-9_()\-]+", "_", name.strip()).strip("_")
    return stem or "custom_profile"


def import_profile(src_path: Path, name_override: str | None = None, sync: bool = True) -> Path:
    if not src_path.is_file():
        raise FileNotFoundError(f"Không tìm thấy file profile: {src_path}")
    data = json.loads(src_path.read_text(encoding="utf-8"))
    if name_override:
        data["profile"] = name_override
    errs = validate_profile(data)
    if errs:
        raise ValueError("Profile không hợp lệ:\n  - " + "\n  - ".join(errs))

    stem = sanitize_stem(name_override or data["profile"])
    dst = RULES_DIR / f"{stem}.json"
    dst.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if sync:
        ext_dir = ROOT / "extension" / "rules"
        ext_dir.mkdir(parents=True, exist_ok=True)
        (ext_dir / dst.name).write_text(dst.read_text(encoding="utf-8"), encoding="utf-8")
    return dst


def main():
    ap = argparse.ArgumentParser(description="Kiểm duyệt và chép file Profile JSON từ Extension vào rules/ cho Python CLI")
    ap.add_argument("file", help="Đường dẫn tới file .json vừa xuất từ Extension")
    ap.add_argument("--name", help="Đặt lại tên profile (tùy chọn)")
    ap.add_argument("--no-sync", action="store_true", help="Không đồng bộ sang extension/rules/")
    args = ap.parse_args()

    try:
        dst = import_profile(Path(args.file), name_override=args.name, sync=not args.no_sync)
    except Exception as exc:
        sys.exit(f"Lỗi: {exc}")

    print(f"OK: Đã nhập & kiểm duyệt profile hợp lệ -> {dst}")
    print(f"Dùng ngay trên Python CLI:")
    print(f"  python -m qccuboid check --job <ID> --pcd --rules \"{dst.stem}\"")
    print(f"  python -m qccuboid benchmark --job <ID> --pcd --rules \"{dst.stem}\"")


if __name__ == "__main__":
    main()
