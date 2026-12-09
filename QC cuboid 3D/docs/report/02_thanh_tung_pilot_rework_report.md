# Báo cáo 02 — Thực nghiệm A/B Baseline vs Pilot (Rework & Thời gian QC)

- **Người thực hiện:** Phạm Thanh Tùng
- **Ngày chuẩn bị quy trình (GĐ 1 — `T1.5`):** `2026-12-03`
- **Ngày thực nghiệm Pilot (GĐ 3 — `T3.2`, `T3.3`):** `2026-12-09`
- **Phiên bản Extension & Profile:** Chrome/Edge Extension **`v0.3.0`**, profile **`default(nuscene)`**, bật **Dùng dữ liệu LiDAR (tải PCD)**
- **Bộ dữ liệu:** 2 bộ test mù trên CVAT local (`BlindTest1` / `av2_scene01` — Job 35, 48 frame, 436 cuboid, 13 lỗi tiêm; `BlindTest2` / `av2_scene02` — Job 36, 48 frame, 423 cuboid, 13 lỗi tiêm; do Phạm Lâm Anh chuẩn bị)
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
| Job 35 (`BlindTest1` — `av2_scene01`) | Baseline (Thủ công) | 436 | 90 | 11 / 13 | 2 / 13 | 2 | Sót 1 `heading` 180° ở Frame 4 (nhầm sang `pedestrian` #39); nhầm bản chất 1 lỗi phình rộng `1.83→2.67m` ở Frame 7 thành `overlap`. Tốn nhiều thời gian lọc lỗi nền (xe đạp overlap, pedestrian 0–3 điểm, box lún đất). |
| Job 35 (`BlindTest1` — `av2_scene01`) | Pilot (Kiểm chéo bằng QC 3D `v0.3.0`) | 436 | 25 | 7 / 13 *(7/7 đơn frame)* | 6 / 13 *(do `track_id: null`)* | 1* | Bắt **100% lỗi đơn frame** (4 box bay, 1 `few_points`, 2 `bad_size` 8m) ngay vòng 1; 6 lỗi theo track (`heading` F4–6, `size_consistency` F6–8) không chạy được do file export mất `track_id`. |
| Job 36 (`BlindTest2` — `av2_scene02`) | Pilot độc lập (Có QC 3D `v0.3.0`) | 423 | 35 | 8 / 13 *(8/8 đơn frame)* | 5 / 13 *(do `track_id: null`)* | 1* | Bắt **100% lỗi đơn frame** (3 box bay 13–17m, 2 box rác `1×1×1m`, 1 lệch vùng trống, 2 `bad_size` 8m) ngay vòng 1; 5 lỗi theo track (`heading` 180° F0/10/20/21, `trajectory` F31) không chạy được do `track_id: null`. |

> **Lưu ý minh bạch về dữ liệu test mù (`*`):** Toàn bộ 436 cuboid của `BlindTest1.zip` và 423 cuboid của `BlindTest2.zip` bị xuất từ CVAT ở dạng **Shape rời từng frame (`track_id: null`)** thay vì **Track**, khiến 4 bộ kiểm tra theo chuỗi thời gian (`heading`, `size_consistency`, `trajectory`, `attributes`) không có track để chạy. Tính riêng nhóm **lỗi đơn frame** (lỗi mà tool chạy được trên Shape), Extension đạt **15/15 (100%) ngay vòng 1** (không bỏ sót ca nào).

---

## 3. Bảng so sánh tổng hợp (Baseline → Pilot)

| Chỉ số | Trung bình Baseline (Thủ công) | Pilot độc lập (`BlindTest2`) / TB Pilot (`Job 35 & 36`) | Mức cải thiện (Delta / %) |
|---|---:|---:|---:|
| **Thời gian QC / job (phút)** | **90.0** *(20.6 phút / 100 cuboid)* | **35.0** *(độc lập, 8.3 phút / 100 cuboid)* / **30.0** *(TB 2 lượt)* | **`-61.1%`** *(cặp độc lập)* / **`-66.7%`** *(TB)* |
| **Số vòng trả lại (Rework rounds)** | **2.0 vòng** | **1.0 vòng** *(nhóm lỗi đơn frame)* | **`-1.0 vòng` (`-50%`)** |
| **Tỷ lệ bắt trúng lỗi đơn frame ngay vòng 1** | 11 / 13 (`84.6%` tổng thể) | **15 / 15 (`100%` đơn frame)** *(8/13 & 7/13 nếu tính cả lỗi track bị mất `track_id`)* | **Bắt 100% lỗi đơn frame ngay lượt 1** |

---

## 4. Nhận xét thực tế khi sử dụng Extension (Gửi đội Dev — Tiến & Đức)
- **Điểm giúp tiết kiệm thời gian nhất:**
  - Nút **Soi 3D** (ấn đúp thẻ lỗi nhảy thẳng tới đúng frame và highlight cuboid không reload trang) giúp cắt thời gian kiểm tra từ **90 phút** (thủ công 48 frame) xuống còn **35 phút** trên bài mới hoàn toàn (**giảm 61.1%**, tiết kiệm **55 phút/job**) và **25 phút** khi kiểm chéo (**giảm 72.2%**).
- **Loại lỗi nào kiểm bằng mắt rất dễ sót / tốn công nhưng tool bắt ngay:**
  - Các lỗi **`few_points` (`0 điểm LiDAR`)**, **`bad_size`** (box dài `8.0 m`, box rác `1.0 × 1.0 × 1.0 m`), **`overlap`** (cặp `bicycle` chồng nhau suốt Frame 17–47) và **`floating_box`** được liệt kê đầy đủ ngay sau vài giây chạy QC.
  - Ở luồng thủ công, người QC rất dễ mỏi mắt và bỏ sót lỗi ẩn như `heading` 180° ở Frame 4 hoặc nhìn nhầm bản chất lỗi phình rộng `size_consistency` ở Frame 7.
- **4 điểm kỹ thuật & UI/UX thực tế cần đội Dev (Tiến & Đức) và quy trình lưu ý cải thiện:**
  1. **Cảnh báo sớm khi dữ liệu bị mất `track_id` (`track_id: null`):** Khi file import/export dạng Shape rời không có `track_id`, các checker theo track (`heading`, `size_consistency`, `trajectory`, `attributes`) sẽ không chạy và gây bỏ sót toàn bộ lỗi ngược đầu 180° (`Frame 0, 4, 5, 6, 10, 20, 21`). Nên hiển thị **banner cảnh báo rõ trên popup Extension** khi phát hiện `0 track` trong job để người QC không hiểu nhầm là job sạch lỗi `heading`.
  2. **Box bay cao (`floating_box`) bị chuyển sang `few_points` do `noGround`:** Khi box bị nâng rất cao (`4.6–16.9 m` ở `BlindTest1` F7/F20 và `BlindTest2` F0/F10/F20), thuật toán RANSAC mặt đường bỏ qua (`noGround`: `168/436` ở Job 35 và `67/423` ở Job 36) nên không hiện thẻ `floating_box`, mà chỉ hiện thẻ `few_points` (`0 điểm`, `high`). Cần cải thiện cửa sổ lấy điểm mặt đường hoặc gộp/liên kết gợi ý giữa `few_points (0 điểm)` và `floating_box`.
  3. **Báo giả `bad_size` hàng loạt trên `barrier` (`62` cảnh báo ở Job 36, Frame 7–37):** Trong dữ liệu thật có các cột/rào `barrier` nhỏ kích thước `0.13 × 0.17 m` và `0.17 × 0.17 m`, nhỏ hơn ngưỡng min `0.20 m (±10% = 0.18 m)` của `default(nuscene)` đúng `1–5 cm` → nên cân nhắc hạ ngưỡng min `length/width` của `barrier` xuống `0.10–0.12 m` để loại bỏ hoàn toàn chuỗi cảnh báo giả này.
  4. **Báo giả `tilted_box` do độ dốc nền cục bộ:** Xuất hiện **25 cảnh báo `tilted_box`** ở Job 35 và **20 cảnh báo** ở Job 36 (độ nghiêng nền `10°–29.9°`) trên các hộp thẳng đứng bình thường → nên cân nhắc tăng ngưỡng `warning_deg` hoặc siết điều kiện `ground_points` / `ground_cells` tối thiểu khi fit mặt đường.
