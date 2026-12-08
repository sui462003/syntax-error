# Báo cáo 03 — Benchmark Định lượng & Tinh chỉnh Ngưỡng (nuScenes)

- **Người thực hiện:** Lâm Trung Hiếu
- **Ngày thực hiện:** `2026-12-06` (T2.3), `2026-12-07` (T3.4), `2026-12-08` (T3.5)
- **Trạng thái:** T2.3 ✅ · T3.4 ✅ · T3.5 ✅ · T4.1 ⏳ chờ số Baseline vs Pilot của Thanh Tùng (T3.3)
- **Lệnh đã chạy:**
  ```bash
  # T2.3 — kiểm tra độ sạch GT
  python -m qccuboid check --job <ID> --pcd --rules default                                   # không pose
  python -m qccuboid check --job <ID> --pcd --rules default --pose data/cvat_ready/<scene>/<scene>_pose.json
  # T3.4 — benchmark chính thức (profile default(nuscene), tự nạp pose)
  python -m qccuboid benchmark --job <ID> --pcd --seeds 10 --out reports/bench_job_<scene>
  # T3.5 — benchmark lại với profile tinh chỉnh
  python -m qccuboid benchmark --job <ID> --pcd --seeds 10 --rules <profile thử>.json --out reports/bench_tuned_job_<scene>
  ```
- **Profile đánh giá:** `default` (T2.3), `default(nuscene)` và các bản tinh chỉnh từ nó (T3.4, T3.5), 10 class nuScenes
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
| `tuned_ref15` | `points.ref_distance` 20→15, thêm `["trailer","truck"]`, car width max 2.7→2.8 | 6 | 2 | 6 | **14** (−84%) |
| `tuned_car3` | car `min_points` 5→3 + 2 thay đổi cuối như trên | 6 | 3 | 8 | 17 |
| `tuned_both` | `ref15` + `car3` | 3 | 1 | 3 | 7 |

Kiểm tra ảnh hưởng đến khả năng bắt lỗi thật (benchmark job 20, 3 seed, không pose):

| Profile | `few_points` recall | `few_points` precision | `bad_size` precision | Tổng precision | Tổng recall |
|---|---:|---:|---:|---:|---:|
| `default` | 0.431 | 0.380 | 0.969 | 0.890 | 0.862 |
| `tuned_ref15` | **0.431** | **0.491** | **1.000** | **0.924** | **0.860** |
| `tuned_both` | 0.423 | 0.536 | 1.000 | 0.933 | 0.859 |

→ Chọn **`tuned_ref15`**: giữ nguyên recall nhưng tăng precision; `tuned_both` giảm thêm báo nhầm nhưng bắt sót `few_points` nhiều hơn.

---

## 2. Kết quả Benchmark (`reports/bench_job_*/benchmark.json`) — T3.4

- **Lệnh:** `python -m qccuboid benchmark --job <ID> --pcd --seeds 10 --out reports/bench_job_<scene>` (chạy ngày `2026-12-07`)
- **Cấu hình:** profile `default(nuscene)` (mặc định mới của CLI), 10 seed, tỷ lệ tiêm lỗi 8%, **có pose** (tự nạp `<scene>_pose.json`, `pose_used = true` trên cả 3 job)
- **Cảnh báo sẵn có trên GT (`gt_preexisting_issues`):** Job 20 = **115**, Job 21 = **82**, Job 22 = **72** → các cảnh báo này bị tính là báo nhầm, nên Precision bên dưới thấp hơn thực tế (xem 2.3).
- `floating_box` không có trong bộ lỗi tiêm của benchmark nên không có số Precision/Recall.

### 2.1. Độ chính xác phát hiện lỗi (Precision / Recall / F1)

Mỗi ô: Precision (strict) / Recall / F1. F1 tính từ Precision và Recall; cột Trung bình là trung bình cộng 3 job.

| Loại lỗi | Job 20 (scene-0796) | Job 21 (scene-1077) | Job 22 (scene-0553) | Trung bình 3 job |
|---|---|---|---|---|
| `few_points` | 0.226 / 0.766 / 0.349 | 0.287 / 0.779 / 0.420 | 0.391 / 0.783 / 0.521 | 0.301 / 0.776 / 0.430 |
| `bad_size` | 0.615 / 1.000 / 0.762 | 0.853 / 1.000 / 0.921 | 1.000 / 1.000 / 1.000 | 0.823 / 1.000 / 0.894 |
| `overlap` | 0.983 / 0.985 / 0.984 | 0.980 / 0.990 / 0.985 | 0.971 / 0.978 / 0.974 | 0.978 / 0.984 / 0.981 |
| `heading` | 0.996 / 0.601 / 0.749 | 1.000 / 0.713 / 0.833 | 1.000 / 0.723 / 0.839 | 0.999 / 0.679 / 0.807 |
| `floating_box` | — | — | — | — |
| **Tổng hợp** | **0.720 / 0.902 / 0.801** | **0.812 / 0.904 / 0.856** | **0.876 / 0.935 / 0.904** | **0.803 / 0.914 / 0.854** |

### 2.2. Chất lượng hình học trước và sau khi sửa (Chỉ số chuẩn N2-04C)

Trung bình 3 job. "Sau khi sửa" = áp gợi ý tự sửa của tool (đổi yaw, xoá hộp trùng); cột "Cận trên sửa tay" = giả định người review sửa đúng mọi hộp tool đã báo.

| Chỉ số | Trước khi dùng tool (Corrupted) | Sau khi sửa theo gợi ý tool (Fixed) | Mức cải thiện | Cận trên sửa tay |
|---|---:|---:|---:|---:|
| **IoU 3D trung bình** (toàn bộ hộp) | 0.844 | 0.860 | `+0.015` | 0.984 |
| **IoU 3D trên hộp bị lỗi** | 0.476 | 0.531 | `+0.054` | 0.945 |
| **Heading Accuracy (%)** | 93.7% | 97.9% | `+4.2%` | 98.4% |

Chi tiết từng job:

| Job | IoU 3D toàn bộ (trước → tự sửa → sửa tay) | IoU 3D hộp lỗi (trước → tự sửa → sửa tay) | Heading Accuracy (trước → tự sửa) | Vòng trả lại mô phỏng (không tool → có tool) |
|---|---|---|---|---|
| Job 20 (scene-0796) | 0.843 → 0.859 → 0.983 | 0.510 → 0.566 → 0.948 | 92.0% → 96.8% | 3.03 → 0.48 |
| Job 21 (scene-1077) | 0.846 → 0.863 → 0.983 | 0.537 → 0.591 → 0.950 | 90.3% → 97.2% | 3.03 → 0.47 |
| Job 22 (scene-0553) | 0.843 → 0.857 → 0.984 | 0.382 → 0.435 → 0.937 | 98.7% → 99.6% | 3.03 → 0.32 |

> Số vòng trả lại là **mô phỏng** (giả định 10 lỗi/job, reviewer bắt 50% mỗi vòng), cần thay bằng số đo thật trong pilot.

### 2.3. Nhận xét

1. **`overlap` tốt trên cả 3 job** (P và R ≈ 0.97–0.99).
2. **Precision `few_points` thấp (0.23–0.39) do báo nhầm trên GT, không phải do tiêm lỗi:** chạy `check` job 20 với `default(nuscene)` ra 90 cảnh báo `few_points` trên GT, 80/90 ở ≥ 25 m và 38/90 đang occluded (profile mới đặt `skip_occluded: false`, `ref_distance: 20`). Đây là căn cứ cho đề xuất `ref_distance` 20→15 và bật lại `skip_occluded` ở Mục 3.
3. **Precision `bad_size` job 20 = 0.615:** cả 25 cảnh báo `bad_size` trên GT job 20 là bus track#48 (cao 4.58 m > 4.3 m, rộng 3.53 m > 3.1 m) → cần soi CVAT để quyết định nới ngưỡng bus hay đó là nhãn sai.
4. **Recall `heading` chỉ 0.60–0.72 dù Precision ≈ 1.0:** kiểm hướng theo pose cần dấu hiệu lệch ở ≥ 3 keyframe liên tiếp, nên đoạn bị lật ngắn hoặc nằm ở đầu/cuối track dễ bị sót. Cần phân tích các ca bỏ sót trước khi kết luận.
5. **Tự sửa chỉ tăng IoU nhẹ** vì tool chỉ sửa được yaw và xoá hộp trùng (không sửa vị trí/kích thước); Heading Accuracy tăng rõ. Phần lớn lợi ích đến từ việc **chỉ đúng hộp lỗi cho người sửa** (cận trên sửa tay ≈ 0.98).
6. Số liệu trên dùng profile `default(nuscene)` hiện tại, **chưa áp đề xuất ngưỡng ở Mục 3**; kết quả chạy lại với profile tinh chỉnh ở Mục 2.4.

### 2.4. Benchmark lại với profile tinh chỉnh (T3.5, `2026-12-08`)

- **Lệnh:** `python -m qccuboid benchmark --job <ID> --pcd --seeds 10 --rules <profile thử>.json --out reports/bench_tuned_job_<scene>` (có pose, cùng 10 seed như Mục 2)
- **Các profile thử** (đều dựa trên `default(nuscene)`, có car width max 2.8):
  - `ref15`: chỉ đổi `points.ref_distance` 20→15
  - `occ`: chỉ đổi `points.skip_occluded` false→true
  - `both`: đổi cả hai (= toàn bộ đề xuất Mục 3 ban đầu)

| Job | Profile | Cảnh báo trên GT | `few_points` P | `few_points` R | Recall tổng | Vòng trả lại mô phỏng (có tool) | IoU 3D cận trên sửa tay |
|---|---|---:|---:|---:|---:|---:|---:|
| Job 20 (scene-0796) | `default(nuscene)` | 115 | 0.226 | 0.766 | 0.902 | 0.48 | 0.983 |
| | `ref15` ✅ | 63 | 0.346 | 0.727 | 0.883 | 0.57 | 0.980 |
| | `occ` | 77 | 0.240 | 0.490 | 0.837 | 0.81 | 0.962 |
| | `both` | 48 | 0.353 | 0.461 | 0.824 | 0.86 | 0.960 |
| Job 21 (scene-1077) | `default(nuscene)` | 82 | 0.287 | 0.779 | 0.904 | 0.47 | 0.983 |
| | `ref15` ✅ | 37 | 0.418 | 0.744 | 0.894 | 0.52 | 0.981 |
| | `occ` | 59 | 0.302 | 0.602 | 0.862 | 0.70 | 0.969 |
| | `both` | 26 | 0.436 | 0.577 | 0.857 | 0.72 | 0.968 |
| Job 22 (scene-0553) | `default(nuscene)` | 72 | 0.391 | 0.783 | 0.935 | 0.32 | 0.984 |
| | `ref15` ✅ | 34 | 0.469 | 0.776 | 0.932 | 0.34 | 0.983 |
| | `occ` | 47 | 0.433 | 0.694 | 0.912 | 0.44 | 0.977 |
| | `both` | 18 | 0.515 | 0.687 | 0.910 | 0.45 | 0.976 |

Các loại lỗi khác (`bad_size`, `overlap`, `heading`), IoU 3D trước/sau tự sửa và Heading Accuracy **không đổi** giữa các profile.

**Nhận xét:**
1. **`ref15` là thay đổi đáng giữ:** cảnh báo trên GT giảm 269 → 134 (−50%), precision `few_points` tăng +0.08 đến +0.13, recall `few_points` chỉ giảm 0.01–0.04.
2. **`skip_occluded: true` làm mất nhiều lỗi thật:** recall `few_points` giảm 0.09–0.28, vòng trả lại mô phỏng tăng rõ (job 20: 0.48 → 0.81). Lý do: hộp bị che vẫn có thể bị vẽ sai, và khi bỏ qua hộp bị che thì tool cũng bỏ qua lỗi tiêm vào những hộp đó. → **Bỏ đề xuất bật `skip_occluded`**, giữ `false` như `default(nuscene)`.
3. **Car width 2.6→2.8 không ảnh hưởng benchmark:** precision `bad_size` không đổi; báo nhầm `bad_size` còn lại đều là bus track#48 (chờ soi CVAT).

---

## 3. Đề xuất tinh chỉnh ngưỡng cho `rules/default(nuscene).json` (gửi Tiến — T2.4)

Từ commit `69446df`, profile mặc định của CLI là `default(nuscene)`. Cột "`default` cũ" là giá trị lúc làm T2.3 (Mục 1); cột "`default(nuscene)` hiện tại" là giá trị dùng cho benchmark ở Mục 2.

| Tham số | `default` cũ | `default(nuscene)` hiện tại | Giá trị đề xuất | Lý do dựa trên dữ liệu nuScenes |
|---|---|---|---|---|
| `heading.front_axis` | `+x` | `+x` | **Giữ `+x`** | Khi có pose, 0 cảnh báo heading trên 1730 hộp xe → trục đúng |
| `heading.reverse_angle_deg` / `flip_angle_deg` | `135` / `150` | `135` / `150` | **Giữ** | 90 báo nhầm heading đều do thiếu pose, không do ngưỡng; benchmark có pose: precision `heading` ≈ 1.0 |
| `heading.max_yaw_rate_deg_s` | (không đặt) | `120` | **Giữ** | Không có cảnh báo `yaw_jump` nào trên GT 3 job |
| `points.ref_distance` | `20.0` | `20` | **`15.0`** | T2.3: 42/46 báo nhầm `few_points` là vật ≥ 25 m có 1–2 điểm; giảm 46 → 13, recall không đổi. Benchmark Mục 2: precision `few_points` chỉ 0.23–0.39; job 20 có 80/90 cảnh báo GT ở ≥ 25 m |
| `points.skip_occluded` | `true` | `false` | **Giữ `false`** | Job 20: 38/90 cảnh báo `few_points` trên GT là hộp đang occluded. Nhưng benchmark Mục 2.4: bật `true` làm recall `few_points` giảm 0.09–0.28 → không đáng đổi |
| `classes.*.min_points` | car 5, truck 8, bus 10, ped 3… | như cũ | **Giữ** | Hạ car→3 bắt sót nhiều hơn (recall 0.431→0.423) |
| `overlap.max_iou` / `allowed_pairs` | `0.05` / 3 cặp ped/bicycle/motorcycle | `0.2` / như cũ | **Giữ `max_iou` 0.2; chỉ thêm `["trailer","truck"]` nếu hạ `max_iou` về 0.05** | 41/41 cảnh báo overlap job 22 (profile cũ) là xe đầu kéo + rơ-moóc, IoU ≈ 0.107 < 0.2 → profile mới đã hết báo nhầm này; benchmark Mục 2 vẫn giữ precision/recall `overlap` ≈ 0.97–0.99 |
| `classes.car.size.width` | `[1.4, 2.7]` | `[1.4, 2.6]` | **`[1.4, 2.8]`** | Car 2.73 m hợp lệ (van/SUV); precision `bad_size` 0.969→1.000. Bản mới 2.6 còn chặt hơn bản cũ |
| `classes.bus.size` | — | width `[2.2, 3.1]`, height `[2.5, 4.3]` | **Chờ soi CVAT** (nếu hợp lệ: width max ≈ 3.6, height max ≈ 4.7) | Cả 25 cảnh báo `bad_size` trên GT job 20 là bus track#48 (rộng 3.53 m, cao 4.58 m) → precision `bad_size` job 20 chỉ 0.615. Cần xác nhận là xe buýt lớn thật hay nhãn sai trước khi nới |
| `floating.max_gap_m` | `0.35` | `0.3` | **Giữ (tạm thời)** | Chỉ 1 ca trên GT job 20, chờ soi mắt job 20 frame 1 track 21 |

### 3.1. Đề xuất sửa code / quy trình (không phải ngưỡng)

1. **Luôn chạy với pose trên nuScenes.** ✅ Đã có: từ commit `69446df`, `check` và `benchmark` tự nạp `<scene>_pose.json` (dùng `--no-pose` nếu muốn tắt để so sánh). Trên Extension: bật **Nhập pose JSON** với file `<scene>_pose.json`.
2. **Thêm pose cho lệnh `benchmark`.** ✅ Đã có (commit `dd7432c`, `69446df` của Tiến); benchmark Mục 2 đã chạy có pose.
3. **Kiểm tra `points_in_box`**: 4 hộp đếm 0 điểm dù GT đảm bảo ≥ 1 điểm (job 20 với profile mới: 2 hộp).
4. **Phân tích recall `heading` (0.60–0.72):** kiểm hướng theo pose cần dấu hiệu lệch ở ≥ 3 keyframe liên tiếp; cần xem các đoạn lật bị bỏ sót có phải đoạn ngắn / ở đầu-cuối track không.
5. **Chạy lại benchmark với profile đã áp đề xuất.** ✅ Đã chạy (Mục 2.4): giữ `ref_distance` 15, bỏ `skip_occluded: true`.

### 3.2. Đoạn JSON thay đổi (`rules/default(nuscene).json`)

```json
"points": {"enabled": true, "ref_distance": 15.0, "min_floor": 1, "skip_occluded": false},
"car": { "...": "...", "size": {"length": [3.0, 6.5], "width": [1.4, 2.8], "height": [1.0, 2.4]} }
```
(`overlap` giữ nguyên như `default(nuscene)`; `classes.bus.size` chưa đưa vào JSON, chờ kết quả soi CVAT track#48.)

Sau khi sửa: chạy `python scripts/sync_rules.py` để đồng bộ sang Extension JS.

---

## 4. Tổng kết & Số liệu chốt cho `04_final_summary_for_mentor.md`

### 4.1. Số liệu chốt (trung bình 3 job nuScenes, 2410 cuboid, 10 seed, có pose)

| Chỉ số | `default(nuscene)` (hiện tại) | Đề xuất `ref_distance` 15 |
|---|---:|---:|
| Precision / Recall / F1 tổng hợp | 0.803 / 0.914 / 0.855 | 0.880 / 0.903 / 0.891 |
| Cảnh báo sẵn có trên GT (tổng 3 job) | 269 | 134 |
| **IoU 3D trung bình** (trước → tự sửa → cận trên sửa tay) | 0.844 → 0.860 → 0.984 | 0.844 → 0.860 → 0.981 |
| **IoU 3D trên hộp bị lỗi** (trước → tự sửa → cận trên sửa tay) | 0.476 → 0.531 → 0.945 | không đổi đáng kể |
| **Heading Accuracy** (trước → tự sửa) | 93.7% → 97.9% | 93.7% → 97.9% |
| Vòng trả lại **mô phỏng** (không tool → có tool) | 3.03 → 0.43 | 3.03 → 0.48 |

Hai dòng cần đưa vào bảng Mục 2 của báo cáo 04 (cột nguồn `03_trung_hieu`):
- **IoU 3D trung bình:** 0.844 → 0.860 khi áp gợi ý tự sửa; lên 0.984 nếu reviewer sửa đúng mọi hộp tool báo.
- **Heading Accuracy:** 93.7% → 97.9% (+4.2 điểm %), đo riêng vì IoU 3D không phân biệt được hộp bị xoay 180°.

> Số vòng trả lại ở đây là mô phỏng. Số vòng rework chính thức trong báo cáo 04 lấy từ đo thật Baseline vs Pilot của Thanh Tùng (`02_thanh_tung`).

### 4.2. Kết luận

1. **Tool bắt tốt 4 lỗi lõi N2-04C** trên dữ liệu nuScenes thật: recall tổng hợp 0.91; `overlap` và `bad_size` gần như tuyệt đối (recall ≈ 0.98–1.00); `heading` không báo nhầm (precision ≈ 1.0) khi có pose.
2. **Pose là bắt buộc trên nuScenes:** không có pose, 90 cảnh báo `heading` trên GT đều là báo nhầm; có pose thì về 0.
3. **Nguồn báo nhầm chính còn lại là `few_points` ở vật xa ≥ 25 m.** Đề xuất duy nhất đã kiểm chứng bằng benchmark: `points.ref_distance` 20 → 15 (giảm 50% cảnh báo trên GT, precision tổng 0.80 → 0.88, recall chỉ giảm 0.01).
4. **Không bật `skip_occluded`:** giảm báo nhầm nhưng làm recall `few_points` giảm tới 0.28.
5. **Giá trị chính của tool là chỉ đúng hộp lỗi cho người sửa** (cận trên IoU 0.98); tự sửa hiện chỉ sửa được yaw và hộp trùng nên IoU tăng ít, nhưng Heading Accuracy tăng rõ.

### 4.3. Việc còn mở

| Việc | Người làm | Ghi chú |
|---|---|---|
| Áp `ref_distance` 15 vào `rules/default(nuscene).json` + `sync_rules.py` | Nguyễn Viết Tiến | Đề xuất Mục 3.2 |
| Soi CVAT bus track#48 (job 20) và hộp `floating_box` job 20 frame 1 track 21 | Lâm Trung Hiếu | Quyết định ngưỡng `bus.size` và `floating.max_gap_m` |
| Phân tích các ca bị sót của `heading` (recall 0.60–0.72) | Lâm Trung Hiếu + Tiến | Mục 3.1 ý 4 |
| Kiểm tra `points_in_box` với hộp đếm 0 điểm | Nguyễn Viết Tiến | Mục 3.1 ý 3 |
| Điền IoU 3D / Heading Accuracy cho các job Pilot ở sheet `Bang_Do_Pilot_Baseline` | Lâm Trung Hiếu | Chờ job test mù (T3.1) và luồng Pilot (T3.3) |
| Gộp số liệu vào `04_final_summary_for_mentor.md` (T4.1) | Hiếu + Tùng + Lâm Anh | Chờ T3.3 |
