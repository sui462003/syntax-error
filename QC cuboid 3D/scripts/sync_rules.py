"""Đồng bộ rules/*.json sang extension/rules/ (extension không đọc được file ngoài thư mục của nó)."""
import shutil
from pathlib import Path

root = Path(__file__).resolve().parent.parent
dst = root / "extension" / "rules"
dst.mkdir(exist_ok=True)
for f in (root / "rules").glob("*.json"):
    shutil.copy(f, dst / f.name)
    print("đã chép", f.name)
