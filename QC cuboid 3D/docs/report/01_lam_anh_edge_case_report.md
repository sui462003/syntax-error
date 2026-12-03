# Báo cáo 01 — Tiêm lỗi thủ công & Kiểm thử UX (nuScenes)

- **Người thực hiện:** Phạm Lâm Anh
- **Ngày thực hiện:** `2026-12-03`
- **Phiên bản Extension:** `v0.2.8`
- **Profile sử dụng:** `guideline_3d_cuboid_v1` (chạy trên dữ liệu nuScenes 10 class, tổng 527 cuboid)
- **Các Job ID nuScenes đã dùng trên CVAT local:** `Job 28`
- **File bằng chứng xuất từ Extension:** `qc_job28_guideline_3d_cuboid_v1.json` / `qc_job28_guideline_3d_cuboid_v1.csv` (399 cảnh báo trên 527 cuboid)

---

## 1. Bảng đối chiếu tiêm lỗi thủ công (10/10 bộ kiểm tra)

| # | Mã lỗi | Job / Frame / Track ID | Mô tả lỗi đã cố tình tiêm | Tool có bắt trúng? (Có/Không) | Mức độ tool báo | Ghi chú (False Positive / False Negative nếu có) |
|---|---|---|---|---|---|---|
| 1 | `few_points` | Job 28 / Frame 1 / Track #18 (Shape #526), Track #13 (Shape #365); Frame 19 / Track #28 (Shape #722) | Di chuyển cuboid ra vùng trống không có điểm LiDAR (`0 điểm`) | **Có** | `high` (0 điểm), `medium` (thiếu điểm) | Tổng 46 cảnh báo (43 `medium`, 3 `high`). Các case tiêm `0 điểm` ở 21.7m, 24.2m, 213.7m đều bắt đúng mức `high`. |
| 2 | `bad_size` | Job 28 / Frame 0 / Track #18 (Shape #525) | Chỉnh chiều dài `car` lên `length=8.00m` (vượt chuẩn 3.8–5.3m ±5%) | **Có** | `medium` | Tổng 164 cảnh báo `medium`. Có nhiều **False Positive theo chuẩn nuScenes** do ngưỡng kích thước `guideline_3d_cuboid_v1` chặt hơn xe nuScenes thật (`truck` Track #8 `width=2.75m`, `bus` Track #15 `width=3.13m`, `construction_vehicle` Track #16 `height=2.35m`, `car` Track #18/19/22/29/36). |
| 3 | `overlap` | Job 28 / Frame 0 / Track #14 (Shape #405) chồng `#518` | Đặt 2 cuboid `car` khác `track_id` chồng lên nhau (`IoU 3D = 0.13` > `0.05`) | **Có** | `medium` | Bắt đúng 1 cặp (`IoU 3D = 0.13`), không bị báo nhầm trên các box không chồng. |
| 4 | `heading` | Job 28 / Frame 1 / Track #13 (Shape #365) | Xoay lật hướng `car` ~`180°` giữa 2 keyframe liền kề (frame 0 và frame 2) | **Có** | `medium` | Bắt chính xác: *"Lật hướng 176° giữa hai keyframe 0 và 2"* (`yaw_rate = 351.6`). |
| 5 | `floating_box` | Job 28 / Frame 1 / Track #18 (Shape #526) | Nâng `car` lên cao khỏi mặt đường (khoảng hở đáy nhỏ nhất `1.77 m` > `0.35 m`). **Chưa Save: không bắt được ngay; sau khi Save: bắt được** | **Có** *(sau khi Save)* | `medium` | **False Negative lúc chưa Save:** vừa kéo box chưa bấm Save thì chạy QC chưa bắt lỗi được ngay; sau khi bấm Save mới báo đúng (`gap_m = 1.773 m`). |
| 6 | `taxonomy` | Job 28 / Frame 0–19 / Track #9, #10, #11, #20, #21 (`traffic_cone`), Track #25 (`bicycle`) | Kiểm tra đối chiếu nhãn nuScenes với bộ 8 class của `guideline_3d_cuboid_v1` | **Có** | `high` | Tổng 116 cảnh báo `high` (`traffic_cone`: 100, `bicycle`: 16). Bắt đúng 100% các nhãn ngoài 8 class Guideline V1 (lưu ý đây là khác biệt bộ nhãn khi chạy `guideline_3d_cuboid_v1` trên data nuScenes 10 class). |
| 7 | `out_of_range` | Job 28 / Frame 1 / Track #13 (Shape #365) | Đặt `car` ra xa tâm cảm biến `213.7 m` (> ngưỡng `50 m` nhóm Vehicle) | **Có** | `medium` (tiêm `213.7 m`), `low` (các xe 50.5–53+ m) | Tổng 35 cảnh báo (13 `medium`, 22 `low`). Ngoài case tiêm `213.7 m`, còn báo các xe nuScenes thật ở rìa `> 50 m` (Track #14 `car`, Track #15 `bus`). |
| 8 | `size_consistency` | Job 28 / Frame 0 / Track #18 (Shape #525) | Kéo dài `car` lên `8.00m` ở frame 0 trong khi các frame khác của Track #18 là `5.57m` (lệch `43.6%` > `±5%`) | **Có** | `high` | Bắt chính xác 1/1 case tiêm: *"length=8.00m lệch 43.6% so với chuẩn track 5.57m"*. |
| 9 | `trajectory` | Job 28 / Frame 0, 2 / Track #13 (`car`); Frame 18, 21 / Track #28 (`pedestrian`) | Dịch chuyển đột ngột tạo bước nhảy tốc độ vượt ngưỡng (`car` `400.9 m/s` & `206.8 m/s` > `40 m/s`; `pedestrian` `35.0 m/s` & `10.4 m/s` > `4 m/s`) | **Có** | `high` | Bắt đúng cả 4 điểm nhảy quỹ đạo của `car` và `pedestrian`. |
| 10 | `attributes` | Job 28 / Frame 3 / Track #8 (`occluded`+`outside`), Frame 3 / Track #13 (`occluded` > 6 frame), Frame 4 / Track #8 (`track_reuse`) | Tiêm đủ 3 tình huống: (a) bật đồng thời `occluded` + `outside`; (b) bật `occluded` > 6 frame liên tiếp; (c) bật `outside` rồi xuất hiện lại cùng `track_id` | **Có** | `medium` (`occluded`+`outside`, `long_occluded`), `high` (`track_reuse`) | Tổng 30 cảnh báo (7 `medium`, 23 `high`): bắt đủ cả 3 dạng (`occluded_and_outside`, `long_occluded`, `track_reuse`). Lưu ý trên data nuScenes gốc có nhiều track tự nhiên bị `outside` rồi xuất hiện lại (track #14, #16, #17, #22, #23...) nên sinh nhiều cảnh báo `track_reuse`. |

---

## 2. Kết quả kiểm thử UX trên CVAT

| Hạng mục kiểm thử | Kết quả (Đạt / Lỗi) | Mô tả chi tiết nếu lỗi |
|---|---|---|
| Chạy QC từ menu `⋯` → `QC job` ở trang `/jobs` | **Đạt** | Chạy được QC trực tiếp từ menu ở trang `/jobs`. |
| Ấn đúp / `Soi 3D` nhảy frame & highlight sidebar **không reload trang** | **Đạt** | Nhảy đúng frame, chọn đúng cuboid và highlight ở sidebar mượt mà, không reload trang. |
| Kiểm `floating_box` trên box vừa kéo **chưa bấm Save** | **Lỗi** | Vừa kéo box lên cao nhưng **chưa bấm Save** thì Extension chưa bắt được lỗi ngay; phải bấm Save rồi chạy QC mới báo `floating_box`. |
| Tải LiDAR PCD qua 4 Web Worker (có bị đơ tab không?) | **Đạt** | Tải và xử lý PCD trên 41 frame mượt, **không bị đơ hay treo tab**. |
| Nút `Bỏ qua lỗi` & xuất báo cáo JSON / CSV | **Đạt** | Xuất thành công cả file CSV (400 dòng gồm header + 399 lỗi) và JSON (`qc_job28_guideline_3d_cuboid_v1.json`, 399 issues). |

---

## 3. Tóm tắt & Đề xuất gửi đội Dev (Tiến & Đức)
- **Tỷ lệ bắt trúng lỗi đã tiêm:** **`10 / 10`** (`100%` sau khi Save dữ liệu trên CVAT; `9 / 10` nếu tính case `floating_box` trước khi bấm Save).
- **Các trường hợp báo nhầm / nhiễu nền (False Positive) cần lưu ý:**
  - Khi chạy profile `guideline_3d_cuboid_v1` trên bộ nuScenes 10 class, `taxonomy` báo 116 cảnh báo (`traffic_cone`, `bicycle`) và `bad_size` báo nhiều xe nuScenes thật (`truck` rộng `2.75m`, `bus` rộng `3.13m`, `construction_vehicle` cao `2.35m`, `car` rộng `2.38m` / dài `5.57–5.64m`) do bảng kích thước Guideline V1 hẹp hơn thực tế nuScenes → đội Dev giữ khuyến nghị dùng profile `default` cho nuScenes hoặc cân nhắc nới nhẹ sai số ở `guideline_3d_cuboid_v1`.
  - `attributes` (`track_reuse`) báo nhiều cảnh báo trên các track nuScenes thật do đối tượng bị khuất/ra ngoài khung tạm thời ở một vài frame rồi xuất hiện lại.
- **Các trường hợp bỏ sót (False Negative) / Lỗi UX cần sửa:**
  - **`floating_box` chưa bấm Save (UX mục 3):** Hiện tại khi người gán nhãn vừa kéo box lơ lửng trên canvas CVAT mà **chưa bấm Save**, Extension chưa bắt lỗi được ngay (cần Tiến & Đức kiểm tra lại cơ chế đọc vị trí live từ `cvat_bridge.js` cho `floating_box`).
