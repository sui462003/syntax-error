# Kịch bản Tiêm Lỗi Demo trực tiếp — Profile `default(nuscene)`

> **Mục đích:** Kịch bản tiêm lỗi sạch, chuẩn ngưỡng dành riêng cho buổi **Demo trực tiếp trước Mentor** bằng profile mặc định **`default(nuscene)`** (10 class nuScenes) kết hợp file **`*_pose.json`** và **`*_calib.json`**.
> Khác với Báo cáo 01 (chạy `guideline_3d_cuboid_v1` 8 class nên bị nhiễu nền `taxonomy` & `bad_size`), kịch bản này đảm bảo nền GT sạch, mỗi lỗi tiêm đều hiện nổi bật ngay lập tức.

---

## 1. Chuẩn bị trước buổi Demo (1 phút)

1. Mở 1 job nuScenes trên CVAT local (khuyến nghị **`scene-0796`** hoặc **`scene-0757`**, ~40 frame, đủ 6 camera + LiDAR).
2. Mở bảng **QC 3D** → kiểm tra góc trên đang chọn đúng profile **`default(nuscene)`** và đã tích **`Dùng dữ liệu LiDAR (tải PCD)`**.
3. Mở mục **`Tùy chọn nâng cao ▸`** → bấm **`Nhập pose JSON`** → chọn file `data/cvat_ready/<scene>/<scene>_pose.json`.
4. *(Tùy chọn cho phần trình diễn 6 camera)*: Vào **`Cài đặt → Hiển thị CVAT`** → bật **HUD khoảng cách LiDAR** và nạp `data/cvat_ready/<scene>/<scene>_calib.json`.
5. Chạy QC 1 lượt trước khi tiêm để Mentor thấy **trạng thái nền ban đầu sạch** (0 lỗi `heading`, 0 lỗi `overlap`, 0 lỗi `bad_size`).

---

## 2. Danh sách 8 ca tiêm lỗi chuẩn cho `default(nuscene)`

> **Lưu ý ngưỡng của `default(nuscene)`** (để tiêm chắc chắn vượt ngưỡng ngay lần đầu):
> - `overlap.max_iou = 0.20` *(phải chồng rõ > 20% thể tích)*
> - `floating.max_gap_m = 0.30 m` *(nâng cả 4 góc đáy cao hơn mặt đường > 0.35 m)*
> - `groups.max_range_m`: Vehicle `110 m`, VRU `90 m`, Static `70 m`
> - `attributes`: `max_occluded_frames = 30`, `forbid_occluded_and_outside = false`, `forbid_track_reuse = false` *(không tiêm 2 ca attribute bị tắt trong `default(nuscene)`)*

| # | Nhóm lỗi | Cách tiêm trực tiếp trên CVAT (mất ~10–15s/lỗi) | Kết quả Tool bắt được |
|---|---|---|---|
| **1** | **`few_points`** *(Lõi N2-04C)* | Chọn 1 `car` ở Frame 1 → kéo dịch hẳn sang vùng trống không có điểm LiDAR (`0 điểm`). | Báo **`Nghiêm trọng (high)`** — *Chỉ có 0 điểm LiDAR*. |
| **2** | **`bad_size`** *(Lõi N2-04C)* | Chọn 1 `car` ở Frame 0 → kéo chiều dài `L` lên **`8.0 m`** (vượt chuẩn `3.0–6.5 m ±5%`). | Báo **`Cảnh báo / Nghiêm trọng`** — *Kích thước phi lý cho class (`length=8.00m`)*. |
| **3** | **`overlap`** *(Lõi N2-04C)* | Tạo thêm 1 `car` mới (hoặc nhân bản) đè lên quá **50%** thể tích của 1 `car` đang có ở Frame 0 (`IoU > 0.50 > 0.20`). | Báo **`Nghiêm trọng (high)`** — *Chồng nhau với #ID, IoU 3D ≥ 0.50*. |
| **4** | **`heading`** *(Lõi N2-04C)* | Chọn 1 track `car` đang có mặt ở Frame 0, 1, 2 → tại **Frame 1**, xoay mũi tên đỏ ngược **`180°`**. | Báo **`Cảnh báo (medium)`** — *Lật hướng ~180° giữa hai keyframe 0 và 2*. |
| **5** | **`floating_box`** *(Hình học 3D — test cả chưa Save!)* | Chọn 1 `car` ở Frame 1 → ở khung `Side`/`Front`, nâng hộp lên cao cách mặt đường **`~1.0 m`** (> `0.30 m`). **Chạy QC ngay cả khi chưa bấm Save!** | Báo **`Cảnh báo (medium)`** — *Khoảng hở nhỏ nhất ở 4 góc đáy ~1.0 m (ngưỡng 0.3 m)*. |
| **6** | **`size_consistency`** *(Guideline)* | Chính ca #2 ở trên (chỉ kéo dài `car` lên `8.0 m` ở Frame 0, các frame khác của cùng track giữ nguyên `~4.5 m`). | Báo **`Nghiêm trọng (high)`** — *Kích thước không nhất quán trong track (lệch > ±5%)*. |
| **7** | **`out_of_range`** *(Guideline)* | Kéo 1 `car` ở Frame 2 ra xa tâm LiDAR **`> 120 m`** (vượt ngưỡng `110 m` của nhóm Vehicle trong `default(nuscene)`). | Báo **`Cảnh báo (medium)`** — *Ngoài phạm vi cho phép (> 110 m)*. |
| **8** | **`trajectory`** *(Guideline)* | Chính ca #7 (kéo xe nhảy vọt > 100 m chỉ trong 1 frame `0.5 s` → tốc độ > `200 m/s` > `40 m/s`). | Báo **`Nghiêm trọng (high)`** — *Quỹ đạo nhảy bất thường (> 40 m/s)*. |

---

## 3. Luồng Demo trước Mentor (3 phút gọn gàng)

1. **Bấm `Chạy QC`** → bật sẵn **`Hiện tất cả lỗi`** → lọc thử 1 click vào ô **`Nghiêm trọng`** và **`Cảnh báo`** để cho thấy 5 ô số liệu khớp 100% (`Nghiêm trọng + Cảnh báo + Lưu ý = Tổng lỗi`).
2. **Ấn đúp / bấm `Soi 3D`** vào lỗi `heading` 180° và `floating_box` → CVAT nhảy frame và focus ngay vào cuboid **không reload trang**; đối chiếu luôn khung 3D trên ảnh 2D của 6 camera và HUD khoảng cách (m).
3. **Sửa nhanh 1 lỗi ngay trên canvas** (hạ box `floating_box` xuống mặt đường) → bấm **`Chạy QC`** lại → lỗi biến mất ngay lập tức.
4. **Chốt số liệu định lượng bằng Python CLI (Benchmark có `--pose`):**
   ```powershell
   python -m qccuboid benchmark --job <ID> --pcd --rules "default(nuscene)" --pose data/cvat_ready/<scene>/<scene>_pose.json --seeds 10
   ```
   Trình bày bảng **Precision / Recall**, **IoU 3D trước → sau**, **Heading Accuracy**, và **Số vòng bị trả lại (Baseline → Pilot)**.
