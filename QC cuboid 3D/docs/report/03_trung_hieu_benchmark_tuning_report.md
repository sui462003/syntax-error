# Báo cáo 03 — Benchmark Định lượng & Tinh chỉnh Ngưỡng (nuScenes)

- **Người thực hiện:** Lâm Trung Hiếu
- **Ngày thực hiện:** `2026-12-06` (T2.3)
- **Lệnh đã chạy (T2.3):**
  ```bash
  python -m qccuboid check --job <ID> --pcd --rules default                                   # không pose
  python -m qccuboid check --job <ID> --pcd --rules default --pose data/cvat_ready/<scene>/<scene>_pose.json
  ```
- **Profile đánh giá:** `default` (10 class nuScenes)
- **Dữ liệu (CVAT local):** Job 20 = `scene-0796`, Job 21 = `scene-1077`, Job 22 = `scene-0553` (import từ `data/cvat_ready/`, số cuboid khớp 100% README)

---

## 1. Kiểm tra độ sạch dữ liệu Ground Truth (`gt_preexisting_issues`) — T2.3

| Job ID | Tổng Cuboid | Cảnh báo trên GT (không pose) | Cảnh báo trên GT (có `--pose`) | Loại lỗi xuất hiện nhiều | Nhận định |
|---|---:|---:|---:|---|---|
| Job 20 (scene-0796) | 513 | 27 | 18 | `few_points` 16, `heading` 9 | Báo nhầm: `heading` do thiếu pose; `few_points` ở xe xa ≥ 25 m |
| Job 21 (scene-1077) | 609 | 88 | 14 | `heading` 74, `few_points` 14 | Báo nhầm: `heading` cả track bus/construction_vehicle lệch ~150–180° → mất hết khi có pose |
| Job 22 (scene-0553) | 1288 | 64 | 57 | `overlap` 41, `few_points` 16 | Báo nhầm: `overlap` là 1 cặp trailer #132 – truck (xe đầu kéo + rơ-moóc, IoU 0.107 suốt 41 frame) |
| **Tổng** | **2410** | **179** | **89** | | Không phát hiện lỗi GT thật nào cần sửa (trừ 1 ca `floating_box` chờ soi mắt) |

### 1.1. Phân tích chi tiết

1. **`heading` (90 cảnh báo) — báo nhầm do ước lượng ego-motion, không phải do ngưỡng.** Không có pose, tool bù chuyển động xe ego bằng `ego_motion: "median"`; khi ego đang chạy, xe đứng yên/chạy chậm trông như đang lùi (lệch ~180°). Chạy lại với `--pose` → **0 cảnh báo heading** trên cả 3 job. `front_axis: +x` là đúng, `reverse_angle_deg` / `max_yaw_rate_deg_s` không cần đổi.
2. **`few_points` (46 cảnh báo).** 42/46 là vật ở ≥ 25 m chỉ có 1–2 điểm LiDAR, trong khi tool yêu cầu 2–3. nuScenes vẫn gán nhãn hộp có ≥ 1 điểm nên đây là nhãn hợp lệ → ngưỡng quá gắt ở xa. Công thức: `need = max(min_floor, ceil(min_points × min(1, (ref_distance / d)²)))`, nên **giảm** `ref_distance` mới nới ngưỡng ở xa.
   - **Nghi lỗi đếm điểm:** 4 hộp tool đếm được **0 điểm** (vd bus ở 99 m, job 22 frame 32) dù GT đã lọc `num_lidar_pts ≥ 1` → nhờ Tiến kiểm tra `points_in_box` (hộp ở rìa/xa).
3. **`overlap` (41 cảnh báo)** — toàn bộ là cặp trailer–truck của 1 xe đầu kéo; chồng ở khớp nối là hợp lệ.
4. **`bad_size` (1)** — car width 2.73 m vượt 2.7 m (~1%), khả năng xe van/SUV lớn trong class `car` của nuScenes.
5. **`floating_box` (1)** — pedestrian job 20, frame 1, track 21: khe hở 1.10 m (ngưỡng 0.35 m), dốc nền 4°. Chỉ 1 frame → **cần mở CVAT soi bằng mắt** (bậc thềm / mặt đất ước lượng sai?) trước khi kết luận về `floating.max_gap_m`.

### 1.2. Thử nghiệm profile tinh chỉnh (3 job, có `--pose`)

| Profile thử | Thay đổi so với `default` | Job 20 | Job 21 | Job 22 | Tổng cảnh báo trên GT |
|---|---|---:|---:|---:|---:|
| `default` | — | 18 | 14 | 57 | **89** |
| `tuned_ref15` ✅ | `points.ref_distance` 20→15, thêm `["trailer","truck"]`, car width max 2.7→2.8 | 6 | 2 | 6 | **14** (−84%) |
| `tuned_car3` | car `min_points` 5→3 + 2 thay đổi cuối như trên | 6 | 3 | 8 | 17 |
| `tuned_both` | `ref15` + `car3` | 3 | 1 | 3 | 7 |

Kiểm tra ảnh hưởng đến khả năng bắt lỗi thật (benchmark job 20, 3 seed, không pose):

| Profile | `few_points` recall | `few_points` precision | `bad_size` precision | Tổng precision | Tổng recall |
|---|---:|---:|---:|---:|---:|
| `default` | 0.431 | 0.380 | 0.969 | 0.890 | 0.862 |
| `tuned_ref15` ✅ | **0.431** | **0.491** | **1.000** | **0.924** | **0.860** |
| `tuned_both` | 0.423 | 0.536 | 1.000 | 0.933 | 0.859 |

→ Chọn **`tuned_ref15`**: giữ nguyên recall nhưng tăng precision; `tuned_both` giảm thêm báo nhầm nhưng bắt sót `few_points` nhiều hơn.

---

## 2. Kết quả Benchmark (`reports/benchmark.json`)

### 2.1. Độ chính xác phát hiện lỗi (Precision / Recall / F1)
| Loại lỗi | Precision | Recall | F1-Score | Ghi chú |
|---|---:|---:|---:|---|
| `few_points` | | | | |
| `bad_size` | | | | |
| `overlap` | | | | |
| `heading` | | | | |
| `floating_box` | | | | |
| **Tổng hợp** | | | | |

### 2.2. Chất lượng hình học trước và sau khi sửa (Chỉ số chuẩn N2-04C)
| Chỉ số | Trước khi dùng tool (Corrupted) | Sau khi sửa theo gợi ý tool (Fixed) | Mức cải thiện |
|---|---:|---:|---:|
| **IoU 3D trung bình** | | | `+ ...` |
| **Heading Accuracy (%)** | | | `+ ...%` |

---

## 3. Đề xuất tinh chỉnh ngưỡng cho `rules/default.json` (gửi Tiến — T2.4)

| Tham số | Giá trị hiện tại | Giá trị đề xuất | Lý do dựa trên dữ liệu nuScenes |
|---|---|---|---|
| `heading.front_axis` | `+x` | **Giữ `+x`** | Khi có pose, 0 cảnh báo heading trên 1730 hộp xe → trục đúng |
| `heading.reverse_angle_deg` / `flip_angle_deg` | `135` / `150` | **Giữ** | 90 báo nhầm heading đều do thiếu pose, không do ngưỡng |
| `heading.max_yaw_rate_deg_s` | (không đặt trong `default`) | **Giữ** | Không có cảnh báo `yaw_jump` nào trên 3 job |
| `points.ref_distance` | `20.0` | **`15.0`** | 42/46 báo nhầm `few_points` là vật ≥ 25 m có 1–2 điểm; giảm 46 → 13, recall không đổi |
| `classes.*.min_points` | car 5, truck 8, bus 10, ped 3… | **Giữ** | Hạ car→3 bắt sót nhiều hơn (recall 0.431→0.423) |
| `overlap.allowed_pairs` | 3 cặp ped/bicycle/motorcycle | **Thêm `["trailer","truck"]`** | 41/41 cảnh báo overlap là xe đầu kéo + rơ-moóc |
| `classes.car.size.width` | `[1.4, 2.7]` | **`[1.4, 2.8]`** | Car 2.73 m hợp lệ (van/SUV); precision `bad_size` 0.969→1.000 |
| `floating.max_gap_m` | `0.35` | **Giữ (tạm thời)** | Chỉ 1 ca/2410 hộp, chờ soi mắt job 20 frame 1 track 21 |

### 3.1. Đề xuất sửa code / quy trình (không phải ngưỡng)

1. **Luôn chạy với `--pose` trên nuScenes** (đã có sẵn ở `check`). Trên Extension: bật **Nhập pose JSON** với file `<scene>_pose.json`.
2. **Thêm `--pose` cho lệnh `benchmark`** — hiện chỉ `check` có; thiếu pose làm `heading` precision trong benchmark thấp (0.736 trên job 20) và GT bị tính 14 cảnh báo sẵn có. Cần có trước khi chạy T3.4.
3. **Kiểm tra `points_in_box`**: 4 hộp đếm 0 điểm dù GT đảm bảo ≥ 1 điểm.

### 3.2. Đoạn JSON thay đổi (`rules/default.json`)

```json
"points": {"enabled": true, "ref_distance": 15.0, "min_floor": 1, "skip_occluded": true},
"overlap": {
  "enabled": true, "max_iou": 0.05, "high_iou": 0.5,
  "allowed_pairs": [["pedestrian", "bicycle"], ["pedestrian", "motorcycle"], ["bicycle", "motorcycle"], ["trailer", "truck"]]
},
"car": { "...": "...", "size": {"length": [3.0, 6.5], "width": [1.4, 2.8], "height": [1.0, 2.5]} }
```
Sau khi sửa: chạy `python scripts/sync_rules.py` để đồng bộ sang Extension JS.
