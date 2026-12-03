# Báo cáo 02 — Thực nghiệm A/B Baseline vs Pilot (Rework & Thời gian QC)

- **Người thực hiện:** Phạm Thanh Tùng
- **Ngày chuẩn bị quy trình (GĐ 1 — `T1.5`):** `2026-12-03`
- **Ngày thực nghiệm Pilot (GĐ 3 — `T3.2`, `T3.3`):** `YYYY-MM-DD`
- **Bộ dữ liệu:** Các job nuScenes test mù (do Phạm Lâm Anh chuẩn bị, mỗi job ≥ 50 cuboid, profile `default` — 10 class)
- **Link đồng bộ số liệu:** [Google Sheet — Sheet `Bang_Do_Pilot_Baseline`](https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing)

---

## 1. Quy trình bấm giờ & Đo A/B Baseline vs Pilot *(Chuẩn bị GĐ 1 — `T1.5`)*

### 1.1. Tiêu chuẩn kiểm tra (3D Cuboid Annotation Guideline V1 & Profile `default`)
Kiểm tra đầy đủ **10 nhóm lỗi**:
- **4 lỗi lõi N2-04C:** `few_points` (ít điểm LiDAR), `bad_size` (kích thước L×W×H phi lý), `overlap` (chồng nhau vượt `IoU 3D > 0.05`), `heading` (ngược chiều di chuyển / lật hướng 180° / nhảy yaw bất thường).
- **6 lỗi mở rộng:** `floating_box` (4 góc đáy lơ lửng > `0.35 m` so với mặt đường LiDAR), `taxonomy`, `out_of_range` (Vehicle > 50m, VRU > 40m, Static > 30m), `size_consistency` (lệch kích thước trong cùng `track_id` > ±5%), `trajectory` (tốc độ bất thường), `attributes` (`occluded + outside` cùng lúc, `occluded` > 6 frame, tái sử dụng `track_id` sau `outside`).

### 1.2. Thiết lập công bằng giữa 2 luồng A/B
- **Dữ liệu:** Tối thiểu **2–4 job** nuScenes test mù (mỗi job **≥ 50 cuboid**, có đủ LiDAR PCD). Người QC **không biết trước** vị trí lỗi đã tiêm; chỉ đối chiếu đáp án **sau khi** chốt xong lượt QC của job.
- **Luồng A — Baseline (Thủ công):** Tắt hoàn toàn Chrome Extension QC 3D. Tự lướt từng frame bằng mắt thường trên CVAT, ghi chú lỗi ra note, sửa và lưu lại.
- **Luồng B — Pilot (Có Extension QC 3D):** Bật Extension QC 3D → chọn profile **`default`** → tích **Dùng dữ liệu LiDAR (tải PCD)** → bấm **▶ Chạy QC** → dùng **Soi 3D** (ấn đúp thẻ lỗi) để kiểm tra, sửa lỗi và bấm **Save** trước khi chạy lại QC xác nhận.

### 1.3. Quy tắc bấm giờ & Ghi nhận chỉ số
- **Thời gian QC / job (phút):**
  - **Bắt đầu bấm giờ (`t_start`):** Ngay khi mở job ở frame đầu tiên và bắt đầu soi lỗi.
  - **Dừng bấm giờ (`t_end`):** Khi hoàn tất rà soát, sửa hết lỗi phát hiện được và bấm **Save** chốt lượt QC.
  - Nếu job phải mở lại sửa thêm vòng rework, **cộng dồn thời gian** các lượt để ra tổng thời gian QC thực tế của job.
- **Số vòng trả lại (Rework rounds):** Đếm tổng số lượt sửa–kiểm tra lại cần thiết để job sạch hết các lỗi đã tiêm (đối chiếu với đáp án test mù).
- **Số lỗi tìm thấy & Số lỗi bị sót:** Đối chiếu danh sách lỗi đã bắt với đáp án sau khi kết thúc lượt QC (ghi chú riêng các lỗi khó: `heading` 180°, `floating_box`, `size_consistency` ±5%).
- **Công thức tính mức cải thiện (Delta Baseline → Pilot):**
  - `% giảm thời gian QC = (T_baseline - T_pilot) / T_baseline × 100%`
  - `Mức giảm Rework rounds = TB_rework_baseline - TB_rework_pilot`
  - `Mức giảm lỗi bị sót = TB_miss_baseline - TB_miss_pilot`

---

## 2. Bảng ghi nhận chi tiết từng Job

| Job ID | Chế độ | Tổng Cuboid | Thời gian QC (phút) | Số lỗi tìm thấy | Số lỗi bị sót (khi đối chiếu đáp án) | Số vòng Rework | Ghi chú lỗi khó (heading 180°, floating, size ±5%) |
|---|---|---:|---:|---:|---:|---:|---|
| Job ... | Baseline (Thủ công) | | | | | | |
| Job ... | Baseline (Thủ công) | | | | | | |
| Job ... | Pilot (Có QC 3D) | | | | | | |
| Job ... | Pilot (Có QC 3D) | | | | | | |

---

## 3. Bảng so sánh tổng hợp (Baseline → Pilot)

| Chỉ số | Trung bình Baseline (Thủ công) | Trung bình Pilot (Có QC 3D) | Mức cải thiện (Delta / %) |
|---|---:|---:|---:|
| **Thời gian QC / job (phút)** | | | `- ...%` |
| **Số vòng trả lại (Rework rounds)** | | | `- ... vòng` |
| **Số lỗi bị sót trung bình / job** | | | `- ... lỗi` |

---

## 4. Nhận xét thực tế khi sử dụng Extension
- **Điểm giúp tiết kiệm thời gian nhất:** ...
- **Loại lỗi nào kiểm bằng mắt rất dễ sót nhưng tool bắt ngay:** ...
- **Điểm UI/UX nào còn bất tiện cần Tiến & Đức cải thiện:** ...
