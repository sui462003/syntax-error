"""Tạo fixture so khớp Python <-> JS với profile guideline_3d_cuboid_v1 (bao gồm cả các lỗi guideline mở rộng)."""
import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from qccuboid.benchmark import inject_errors, make_demo_scene  # noqa: E402
from qccuboid.checkers import run_checks  # noqa: E402
from qccuboid.loader import load_annotations  # noqa: E402
from qccuboid.rules import Rules  # noqa: E402

rules = Rules.load(ROOT / "rules" / "guideline_3d_cuboid_v1.json")
gt, _ = make_demo_scene(3)
boxes, _ = inject_errors(gt, rules, np.random.default_rng(7), with_points=False)
lid = {"car": 1, "truck": 2, "pedestrian": 3, "weird_class": 4}
tracks, shapes = defaultdict(lambda: {"shapes": []}), []
for b in boxes:
    s = {"id": b.id, "type": "cuboid", "frame": b.frame, "outside": False, "occluded": False, "points": b.to_points()}
    if b.track_id is None:
        shapes.append({**s, "label_id": lid[b.label]})
    else:
        t = tracks[b.track_id]
        t.update(id=b.track_id, label_id=lid[b.label])
        t["shapes"].append(s)

# Thêm các case guideline đặc thù: class lạ, ngoài phạm vi 50m, occluded+outside, track_reuse, occluded > 6 frame
shapes.append({"id": 9001, "type": "cuboid", "frame": 0, "outside": False, "occluded": False, "label_id": 4,
               "points": [10, 10, -1, 0, 0, 0, 4.5, 1.9, 1.5, 0, 0, 0, 0, 0, 0, 0]})
shapes.append({"id": 9002, "type": "cuboid", "frame": 1, "outside": False, "occluded": False, "label_id": 1,
               "points": [45, 45, -1, 0, 0, 0, 4.5, 1.9, 1.5, 0, 0, 0, 0, 0, 0, 0]})
tracks[900] = {"id": 900, "label_id": 1, "shapes": [
    {"id": 9010, "type": "cuboid", "frame": 0, "outside": False, "occluded": True, "points": [5, 5, -1, 0, 0, 0, 4.5, 1.9, 1.5, 0, 0, 0, 0, 0, 0, 0]},
    {"id": 9011, "type": "cuboid", "frame": 8, "outside": True, "occluded": True, "points": [5, 5, -1, 0, 0, 0, 4.5, 1.9, 1.5, 0, 0, 0, 0, 0, 0, 0]},
    {"id": 9012, "type": "cuboid", "frame": 12, "outside": False, "occluded": False, "points": [5, 5, -1, 0, 0, 0, 4.5, 1.9, 1.5, 0, 0, 0, 0, 0, 0, 0]},
]}

ann = {"shapes": shapes, "tracks": list(tracks.values())}
labels = {str(v): k for k, v in lid.items()}
loaded = load_annotations(ann, labels, stop_frame=19)
issues = run_checks(loaded, rules, raw_ann=ann, labels=labels)
fx = {"profile": "guideline_3d_cuboid_v1", "annotations": ann, "labels": labels,
      "stop_frame": 19, "expected": sorted([i.type, i.shape_id, i.frame] for i in issues)}
(ROOT / "tests" / "parity_fixture.json").write_text(json.dumps(fx), encoding="utf-8")
print("fixture:", len(issues), "lỗi dự kiến")
