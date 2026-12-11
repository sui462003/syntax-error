import io
import math
import unittest
import zipfile
from pathlib import Path

import numpy as np

from qccuboid.benchmark import make_demo_scene, run_benchmark
from qccuboid.checkers import run_checks
from qccuboid.geometry import Cuboid, iou3d, points_in_box
from qccuboid.loader import load_annotations
from qccuboid.pcd import parse_pcd, read_chunk_zip
from qccuboid.rules import Rules, validate_profile

ROOT = Path(__file__).resolve().parent.parent
RULES_DEFAULT = Rules.load(ROOT / "rules" / "default.json")
RULES_V1 = Rules.load(ROOT / "rules" / "guideline_3d_cuboid_v1.json")


def box(i=1, c=(0, 0, 0), yaw=0.0, size=(4.5, 1.9, 1.5), label="car", **kw):
    return Cuboid(id=i, frame=kw.pop("frame", 0), label=label, center=np.array(c, float), rot=np.array([0, 0, yaw]),
                  size=np.array(size, float), **kw)


def make_pcd(pts):
    h = ("# .PCD v0.7\nVERSION 0.7\nFIELDS x y z intensity\nSIZE 4 4 4 4\nTYPE F F F F\nCOUNT 1 1 1 1\n"
         f"WIDTH {len(pts)}\nHEIGHT 1\nVIEWPOINT 0 0 0 1 0 0 0\nPOINTS {len(pts)}\nDATA binary\n").encode()
    return h + np.column_stack([pts, np.ones(len(pts))]).astype("<f4").tobytes()


class Geometry(unittest.TestCase):
    def test_iou(self):
        self.assertAlmostEqual(iou3d(box(size=(4, 2, 1.5)), box(size=(4, 2, 1.5))), 1.0)
        self.assertAlmostEqual(iou3d(box(size=(4, 2, 1.5)), box(c=(2, 0, 0), size=(4, 2, 1.5))), 1 / 3, places=5)
        self.assertAlmostEqual(iou3d(box(), box(yaw=math.pi)), 1.0)
        self.assertEqual(iou3d(box(), box(c=(10, 0, 0))), 0.0)
        sq = box(size=(2, 2, 2))
        r = box(size=(2, 2, 2), yaw=math.pi / 4)
        self.assertAlmostEqual(iou3d(sq, r), (8 * (math.sqrt(2) - 1) * 2) / (8 + 8 - 8 * (math.sqrt(2) - 1) * 2), places=5)

    def test_points_in_box(self):
        b = box(c=(10, 0, 0), yaw=math.pi / 2, size=(4, 2, 1.5))
        p = np.array([[10, 1.9, 0], [10, 2.1, 0], [10.9, 0, 0], [11.1, 0, 0]], float)
        self.assertEqual(points_in_box(p, b), 2)


class Pcd(unittest.TestCase):
    def test_roundtrip(self):
        pts = np.random.rand(50, 3).astype("f4")
        np.testing.assert_allclose(parse_pcd(make_pcd(pts)), pts, rtol=1e-6)
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("000001.pcd", make_pcd(pts))
            z.writestr("000000.pcd", make_pcd(pts[:10]))
        out = read_chunk_zip(buf.getvalue())
        self.assertEqual([n for n, _ in out], ["000000.pcd", "000001.pcd"])
        self.assertEqual(len(out[0][1]), 10)


class Checkers(unittest.TestCase):
    def types(self, boxes, pts=None, rules=RULES_DEFAULT, raw_ann=None, labels=None):
        return {i.type for i in run_checks(boxes, rules, pts, raw_ann=raw_ann, labels=labels)}

    def test_size(self):
        self.assertIn("bad_size", self.types([box(size=(15, 2, 1.5))]))
        self.assertIn("bad_size", self.types([box(size=(4, 2, 0))]))
        self.assertNotIn("bad_size", self.types([box()]))

    def test_overlap(self):
        self.assertIn("overlap", self.types([box(1), box(2, c=(0.2, 0, 0))]))
        self.assertNotIn("overlap", self.types([box(1), box(2, c=(8, 0, 0))]))
        ped = box(2, c=(0, 0, 0), size=(.6, .6, 1.7), label="pedestrian")
        bike = box(1, size=(1.8, .6, 1.2), label="bicycle")
        self.assertNotIn("overlap", self.types([ped, bike]))
        # Theo guideline V1: Two_wheels đã gồm người trên xe -> Pedestrian chồng lên Two_wheels là lỗi
        tw = box(1, size=(1.8, .7, 1.6), label="Two_wheels")
        self.assertIn("overlap", self.types([ped, tw], rules=RULES_V1))

    def test_points(self):
        pts = {0: np.zeros((0, 3), "f4")}
        self.assertIn("few_points", self.types([box(c=(5, 0, 0))], pts))
        # Khi occluded=True theo guideline V1 (skip_occluded=True) -> không báo lỗi thiếu điểm
        self.assertNotIn("few_points", self.types([box(c=(5, 0, 0), occluded=True)], pts, rules=RULES_V1))
        full = {0: np.random.uniform(-1, 1, (300, 3)).astype("f4") * np.array([1.5, 0.8, 0.6]) + [5, 0, 0]}
        self.assertNotIn("few_points", self.types([box(c=(5, 0, 0))], full))

    def test_heading(self):
        def track(yaw):
            return [box(100 + f, c=(0, 3 * f, 0), yaw=yaw, frame=f, track_id=1) for f in range(6)] + \
                   [box(200 + f, c=(10, 0, 0), yaw=0, frame=f, track_id=2) for f in range(6)] + \
                   [box(300 + f, c=(-10, 0, 0), yaw=0, frame=f, track_id=3) for f in range(6)] + \
                   [box(400 + f, c=(20, 0, 0), yaw=0, frame=f, track_id=4) for f in range(6)]
        self.assertNotIn("heading", self.types(track(math.pi / 2)))
        self.assertIn("heading", self.types(track(-math.pi / 2)))
        parked = [box(10 + f, c=(10, 0, 0), yaw=math.pi, frame=f, track_id=9) for f in range(6)]
        self.assertNotIn("heading", self.types(parked + track(math.pi / 2)))

    def test_floating_box(self):
        legacy = Rules({k: v for k, v in RULES_V1.data.items() if k != "floating"})
        floor = [[x, y, 0] for x in (-2, -1, 0, 1, 2) for y in (-1, 1)]
        object_points = [[i / 20 - 0.75, 0, 0.7] for i in range(30)]
        clutter = [[x, y, 0.65] for x, y, _ in floor]
        cloud = np.asarray(floor + object_points + clutter, dtype=np.float32)
        elevated = box(51, c=(0, 0, 1.5))
        grounded = box(52, frame=1, c=(0, 0, 0.75))
        missing = box(53, frame=2, c=(0, 0, 1.5))
        sparse = box(54, frame=3, c=(0, 0, 1.5))
        pbf = {0: cloud, 1: cloud, 3: cloud[:4]}
        warnings = [i for i in run_checks([elevated, grounded, missing, sparse], legacy, pbf)
                    if i.type == "floating_box"]
        self.assertEqual([(i.shape_id, i.details["gap_m"]) for i in warnings], [(51, 0.75)])
        disabled = Rules({**legacy.data, "floating": {"enabled": False}})
        self.assertNotIn("floating_box", self.types([elevated], pbf, rules=disabled))

    def test_guideline_v1_rules(self):
        # 1. Taxonomy: class lạ
        self.assertIn("taxonomy", self.types([box(label="UFO")], rules=RULES_V1))
        # 2. Range: Barrier > 30m, Pedestrian > 40m, Car > 50m
        self.assertIn("out_of_range", self.types([box(c=(32, 0, 0), size=(2.0, 0.5, 1.0), label="Barrier")], rules=RULES_V1))
        self.assertNotIn("out_of_range", self.types([box(c=(28, 0, 0), size=(2.0, 0.5, 1.0), label="Barrier")], rules=RULES_V1))
        # 3. Barrier axis_free (hướng lấy theo bề ngang => width/length đổi chỗ vẫn hợp lệ)
        self.assertNotIn("bad_size", self.types([box(c=(10, 0, 0), size=(0.55, 2.0, 0.95), label="Barrier")], rules=RULES_V1))
        # 4. Size tolerance ±5% cho Car: chuẩn 3.8..5.3 => 5.50 nằm trong 5.3*1.05=5.565
        self.assertNotIn("bad_size", self.types([box(c=(10, 0, 0), size=(5.50, 1.9, 1.6), label="Car")], rules=RULES_V1))
        # 5. Size consistency ±5% trong track
        tr = [
            box(1, frame=0, size=(4.5, 1.9, 1.5), track_id=10, label="Car"),
            box(2, frame=1, size=(4.5, 1.9, 1.5), track_id=10, label="Car"),
            box(3, frame=2, size=(5.1, 1.9, 1.5), track_id=10, label="Car"),
        ]
        self.assertIn("size_consistency", self.types(tr, rules=RULES_V1))
        # 6. Attributes: occluded > 6 frame, occluded+outside, track_reuse
        pts = [5, 5, -1, 0, 0, 0, 4.5, 1.9, 1.5, 0, 0, 0, 0, 0, 0, 0]
        ann = {"shapes": [], "tracks": [{"id": 50, "label_id": 1, "shapes": [
            {"id": 1, "type": "cuboid", "frame": 0, "outside": False, "occluded": True, "points": pts},
            {"id": 2, "type": "cuboid", "frame": 8, "outside": True, "occluded": True, "points": pts},
            {"id": 3, "type": "cuboid", "frame": 10, "outside": False, "occluded": False, "points": pts},
        ]}]}
        labels = {1: "Car"}
        loaded = load_annotations(ann, labels, stop_frame=12)
        attr_issues = [i for i in run_checks(loaded, RULES_V1, raw_ann=ann, labels=labels) if i.type == "attributes"]
        kinds = {i.details["kind"] for i in attr_issues}
        self.assertEqual(kinds, {"long_occluded", "occluded_and_outside", "track_reuse"})

    def test_demo_scene_clean(self):
        gt, pts = make_demo_scene(0)
        self.assertEqual(run_checks(gt, RULES_DEFAULT, pts), [])
        self.assertEqual(run_checks(gt, RULES_V1, pts), [])

    def test_empty_benchmark_raises_cleanly(self):
        with self.assertRaises(ValueError):
            run_benchmark([], None, RULES_V1)

    def test_profile_validation(self):
        self.assertEqual(validate_profile(RULES_V1.data), [])
        self.assertTrue(len(validate_profile({"profile": ""})) > 0)

    def test_track_heading_and_poses(self):
        from qccuboid.checkers import check_track_heading, parse_frame_poses
        # 1. Local flip on parked car
        flip_boxes = [
            box(1, (10, 0, 0), yaw=0, frame=0, track_id=1),
            box(2, (10, 0, 0), yaw=math.pi, frame=1, track_id=1),
            box(3, (10, 0, 0), yaw=0, frame=2, track_id=1),
        ]
        res = check_track_heading(flip_boxes, RULES_V1)
        self.assertEqual([(i.frame, i.details["kind"]) for i in res], [(1, "flip")])
        # 2. Pose compensation: parked car vs reversing car
        frames = [
            {"frame": f, "time_s": 100.0 + 0.5 * f, "scene": "s1",
             "translation": [2.0 * f, 0.0, 0.0], "rotation": [math.cos(f * 0.1), 0.0, 0.0, math.sin(f * 0.1)]}
            for f in range(4)
        ]
        poses = parse_frame_poses({"frames": frames})
        def to_sensor(moving):
            out = []
            for item in frames:
                f = item["frame"]
                x = 20.0 - (2.0 * f if moving else 0.0) - item["translation"][0]
                y = 5.0
                ang = f * 0.2
                out.append(box(f + 1, (x * math.cos(ang) + y * math.sin(ang), y * math.cos(ang) - x * math.sin(ang), 0), yaw=-ang, frame=f, track_id=1))
            return out
        self.assertEqual(check_track_heading(to_sensor(False), RULES_V1, frame_poses=poses), [])
        self.assertEqual([i.frame for i in check_track_heading(to_sensor(True), RULES_V1, frame_poses=poses)], [0, 1, 2, 3])
        # 3. Duplicate frame / zero rotation rejected
        with self.assertRaises(ValueError):
            parse_frame_poses({"frames": [frames[0], frames[0]]})
        with self.assertRaises(ValueError):
            parse_frame_poses({"frames": [{**frames[0], "rotation": [0, 0, 0, 0]}]})

    def test_benchmark_with_pose(self):
        from qccuboid.checkers import parse_frame_poses
        gt, pts = make_demo_scene(0)
        n_frames = max(b.frame for b in gt) + 1
        # Trong make_demo_scene, xe ego chạy +2 m/s dọc trục +y (dt = 0.5 s => +1 m/frame)
        poses = parse_frame_poses({
            "frames": [
                {"frame": f, "time_s": 0.5 * f, "scene": "demo", "translation": [0.0, 1.0 * f, 0.0], "rotation": [1.0, 0.0, 0.0, 0.0]}
                for f in range(n_frames)
            ]
        })
        res = run_benchmark(gt, pts, RULES_DEFAULT, seeds=2, rate=0.1, frame_poses=poses)
        self.assertEqual(res["gt_preexisting_issues"], 0)
        self.assertGreater(res["iou3d"]["after_auto_fix"], res["iou3d"]["before"])
        self.assertGreater(res["heading_accuracy"]["after_auto_fix"], res["heading_accuracy"]["before"])


class Loader(unittest.TestCase):
    def test_cvat_json(self):
        pts = [-0.56, 46.17, -1.09, 0, 0, -1.445, 4.84, 2.16, 2.15, 0, 0, 0, 0, 0, 0, 0]
        ann = {"shapes": [], "tracks": [{"id": 7, "label_id": 3, "shapes": [
            {"id": 1, "type": "cuboid", "frame": 0, "outside": False, "occluded": True, "points": pts},
            {"id": 2, "type": "cuboid", "frame": 4, "outside": False, "occluded": False, "points": [p + 4 if i == 1 else p for i, p in enumerate(pts)]}]}]}
        out = load_annotations(ann, {3: "car"}, stop_frame=6)
        self.assertEqual(sorted(b.frame for b in out), [0, 1, 2, 3, 4, 5, 6])
        mid = next(b for b in out if b.frame == 2)
        self.assertTrue(mid.interpolated)
        self.assertTrue(mid.occluded)
        self.assertAlmostEqual(mid.center[1], 46.17 + 2, places=5)
        self.assertAlmostEqual(out[0].yaw, -1.445)
        self.assertEqual(out[0].label, "car")


class Reports(unittest.TestCase):
    def test_markdown_reports(self):
        import tempfile
        from qccuboid.report import write_benchmark_markdown, write_check_markdown

        gt, pts = make_demo_scene(n_frames=6, seed=0)
        issues = run_checks(gt, RULES_DEFAULT, pts)
        res = run_benchmark(gt, pts, RULES_DEFAULT, seeds=2, rate=0.1)
        res["meta"] = {"source": "demo", "profile": "default", "n_gt_cuboids": len(gt), "pose_used": False}
        with tempfile.TemporaryDirectory() as td:
            cmp = write_check_markdown(issues, td, "job_demo", {"source": "demo", "profile": "default", "n_cuboids": len(gt), "points_checked": True, "pose_used": False})
            bmp = write_benchmark_markdown(res, td)
            self.assertTrue(cmp.exists())
            self.assertTrue(bmp.exists())
            self.assertIn("Báo cáo QC Cuboid 3D", cmp.read_text(encoding="utf-8"))
            bm_text = bmp.read_text(encoding="utf-8")
            self.assertIn("IoU 3D trung bình", bm_text)
            self.assertIn("Heading Accuracy", bm_text)


class Vision2DAndProfiles(unittest.TestCase):
    def test_camera_2d_verify_default_off_and_validation(self):
        from qccuboid.rules import camera_2d_settings, list_profiles, validate_profile

        for name in list_profiles():
            r = Rules.load(name)
            self.assertFalse(camera_2d_settings(r)["enabled"], f"Profile {name} phải mặc định tắt camera_2d_verify")

        bad = dict(RULES_DEFAULT.data)
        bad["camera_2d_verify"] = {"enabled": "yes", "min_conf": 2.0, "min_iou_2d": -0.1}
        errs = validate_profile(bad)
        self.assertGreaterEqual(len(errs), 3)

    def test_vision2d_projection_decode_and_verify(self):
        from qccuboid.checkers import Issue
        from qccuboid.vision2d import (
            DEFAULT_MODEL_PATH,
            compatible_coco_ids,
            decode_yolo_output,
            project_cuboid_to_cameras,
            verify_few_points_issues,
        )

        self.assertTrue(DEFAULT_MODEL_PATH.is_file(), "Thiếu file extension/models/yolo11n.onnx dùng chung")
        self.assertEqual(compatible_coco_ids("car", True), {2, 5, 7})
        self.assertEqual(compatible_coco_ids("pedestrian", False), {0})
        self.assertEqual(compatible_coco_ids("traffic_cone", False), set())

        # Camera hướng dọc +x LiDAR (trục z_cam = x_lidar, x_cam = -y_lidar, y_cam = -z_lidar)
        calib = {
            "cameras": {
                "CAM_FRONT": {
                    "width": 1600,
                    "height": 900,
                    "intrinsic": [[1200.0, 0.0, 800.0], [0.0, 1200.0, 450.0], [0.0, 0.0, 1.0]],
                    "extrinsic": [
                        [0.0, -1.0, 0.0, 0.0],
                        [0.0, 0.0, -1.0, 0.0],
                        [1.0, 0.0, 0.0, 0.0],
                        [0.0, 0.0, 0.0, 1.0],
                    ],
                }
            }
        }
        car_box = box(10, (20.0, 0.0, 0.0), size=(4.5, 1.9, 1.6), label="car", frame=0)
        ghost_box = box(11, (20.0, -8.0, 0.0), size=(4.5, 1.9, 1.6), label="car", frame=0)
        cone_box = box(12, (15.0, 0.0, 0.0), size=(0.5, 0.5, 0.8), label="traffic_cone", frame=0)

        projs = project_cuboid_to_cameras(car_box, calib)
        self.assertEqual(len(projs), 1)
        self.assertEqual(projs[0]["camera"], "CAM_FRONT")
        p_bbox = projs[0]["bbox"]

        # Test decode_yolo_output với tensor giả lập [1, 84, 8400]
        raw = np.zeros((1, 84, 8400), dtype=np.float32)
        raw[0, 0, 5] = 320.0
        raw[0, 1, 5] = 320.0
        raw[0, 2, 5] = 100.0
        raw[0, 3, 5] = 80.0
        raw[0, 4 + 2, 5] = 0.88
        dets = decode_yolo_output(raw, 1600, 900, scale=0.4, pad_x=0, pad_y=140, min_conf=0.3)
        self.assertEqual(len(dets), 1)
        self.assertEqual(dets[0]["cls_name"], "car")

        class StubDetector:
            def detect_bytes(self, img_bytes, min_conf=0.3, nms_iou=0.45):
                return [{"cls_id": 2, "cls_name": "car", "conf": 0.82, "bbox": p_bbox}]

        issues = [
            Issue(type="few_points", severity="medium", frame=0, shape_id=10, track_id=None, label="car", message="ít điểm", details={"points": 2, "min_points": 5}),
            Issue(type="few_points", severity="high", frame=0, shape_id=13, track_id=None, label="car", message="0 điểm", details={"points": 0, "min_points": 5}),
            Issue(type="few_points", severity="medium", frame=0, shape_id=11, track_id=None, label="car", message="hộp ma", details={"points": 1, "min_points": 5}),
            Issue(type="few_points", severity="medium", frame=0, shape_id=12, track_id=None, label="traffic_cone", message="cone", details={"points": 1, "min_points": 3}),
        ]
        zero_pt_car = box(13, (20.0, 0.0, 0.0), size=(4.5, 1.9, 1.6), label="car", frame=0)
        all_boxes = [car_box, zero_pt_car, ghost_box, cone_box]
        # Mặc định tắt -> không bỏ qua lỗi nào
        kept_off, sup_off, _ = verify_few_points_issues(
            issues, all_boxes, RULES_DEFAULT, calib,
            lambda f: {"CAM_FRONT": b"fake"}, detector=StubDetector(),
        )
        self.assertEqual(len(kept_off), 4)
        self.assertEqual(len(sup_off), 0)

        # Khi bật -> chỉ bỏ qua car_box (#10, 2 điểm); giữ nguyên zero_pt_car (#13, 0 điểm / high), ghost_box (#11) và traffic_cone (#12)
        kept_on, sup_on, stats = verify_few_points_issues(
            issues, all_boxes, RULES_DEFAULT, calib,
            lambda f: {"CAM_FRONT": b"fake"}, detector=StubDetector(),
            settings_override={"enabled": True},
        )
        self.assertEqual([i.shape_id for i in kept_on], [13, 11, 12])
        self.assertEqual(len(sup_on), 1)
        self.assertEqual(sup_on[0]["shape_id"], 10)
        self.assertEqual(stats["suppressed"], 1)


if __name__ == "__main__":
    unittest.main()
