# Tổng quan Đề bài N2-04C — QC Cuboid 3D

Tài liệu này tóm tắt mục tiêu, đối tượng sử dụng, phạm vi bài toán và cách đánh giá hiệu quả của công cụ **QC Cuboid 3D** dành cho nền tảng **CVAT 3D**.

---

## 1. Thông tin đề bài

- **Khối / Lĩnh vực:** Giữ chất lượng (*04 · Quality control check*)
- **Mã đề tài:** `N2-04C`
- **Tên đề tài:** **QC cuboid 3D**
- **Dữ liệu gốc:** nuScenes (cảm biến LiDAR 32 tia + 6 camera, bước thời gian mặc định `0.5 s`/frame)
- **Mức độ:** Trung bình
- **Mô tả bài toán:** Tự động phát hiện và đánh dấu các lỗi phổ biến khi gán nhãn hộp 3D (cuboid) trên đám mây điểm LiDAR, bao gồm **4 lỗi lõi bắt buộc**:
  1. **Quá ít điểm LiDAR bên trong cuboid** (`few_points`)
  2. **Kích thước L × W × H phi lý theo class** (`bad_size`)
  3. **Hai cuboid chồng nhau quá ngưỡng cho phép** (`overlap`)
  4. **Hướng cuboid (yaw / mũi tên đỏ) ngược chiều di chuyển hoặc nhảy góc bất thường** (`heading`)
- **Chỉ số đầu ra cần đo (`baseline → pilot`):**
  - **Số vòng bị trả lại (Rework rounds)** trước và sau khi dùng tool.
  - **IoU 3D** trước và sau khi dùng tool (kết hợp thêm **Heading Accuracy** vì IoU 3D không phân biệt được xe bị xoay ngược 180°).

---

## 2. Tool này làm cho AI? (Annotator hay Reviewer?)

Câu trả lời chuẩn là: **Tool phục vụ cả 2 vai trò trong cùng một luồng khép kín (Shift-Left QC), trong đó Annotator là người dùng CHÍNH và Reviewer là người dùng PHỤ.**

```text
Annotator gán nhãn ──► [Tự chạy QC 3D & tự sửa] ──► Nộp job ──► Reviewer kiểm duyệt ──► Accept
                                                                        │
                                                            (Nếu còn lỗi → Trả lại = +1 vòng rework)
```

### Vai trò 1 — Người gán nhãn (Annotator) · **Người dùng CHÍNH**
- **Thời điểm dùng:** Chạy **ngay trong trang annotation CVAT** trước khi bấm nộp job (*Pre-submit Self-QC*).
- **Tác động trực tiếp:**
  - Tự phát hiện và sửa ngay các lỗi kỹ thuật rõ ràng (box rỗng điểm, sai kích thước bảng 4.3, box lơ lửng, ngược đầu 180°, trùng ID, sai thuộc tính) **trước khi gửi lên Reviewer**.
  - Đây là yếu tố duy nhất giúp **kéo giảm trực tiếp "Số vòng bị trả lại"** (nếu chỉ Reviewer dùng tool thì Reviewer vẫn phải trả job về cho Annotator sửa → vẫn tính là bị trả lại).
  - Nâng cao **IoU 3D ngay từ bản nộp đầu tiên**.

### Vai trò 2 — Người kiểm duyệt (Reviewer / QA) · **Người dùng PHỤ (Gatekeeping)**
- **Thời điểm dùng:** Chạy nhanh từ **danh sách `/jobs`** (mục `QC job` trong menu `⋯`) hoặc trực tiếp trong job khi nghiệm thu.
- **Tác động trực tiếp:**
  - Quét toàn bộ lỗi hệ thống trong vài giây thay vì dò từng frame bằng mắt thường.
  - Tránh bỏ sót các lỗi mắt thường dễ lướt qua (như ngược hướng 180°, lệch kích thước track ±5%, tái sử dụng `track_id`).
  - Rút ngắn thời gian review và đảm bảo **IoU 3D đầu ra cuối cùng** đạt chuẩn.

---

## 3. Tool này làm về CÁI GÌ?

Công cụ gồm 2 thành phần dùng chung một bộ luật (`rules/*.json`) và đồng bộ logic 1-1:
1. **Chrome Extension (chạy trực tiếp trên CVAT local `localhost:8080` và CVAT online `cvat.edufun.ai`):**
   - **Tuyệt đối CHỈ ĐỌC (`GET`)**, không tự sửa annotation trên server, không gửi dữ liệu ra ngoài.
   - Ấn đúp vào thẻ lỗi (hoặc bấm **Soi 3D**) để nhảy thẳng tới đúng frame và focus cuboid trên CVAT **không reload trang**.
   - Hỗ trợ xử lý LiDAR song song bằng 4 Web Worker, quản lý/tạo/xuất/nhập Profile ngay trên giao diện, và xuất báo cáo `JSON`/`CSV`.
2. **Python CLI (`python -m qccuboid`)**:
   - Dùng cho CVAT local để kiểm tra hàng loạt (`check`), kiểm tra hợp lệ profile (`profiles --validate`), và chạy **benchmark định lượng** (`benchmark`: tự chèn lỗi giả có kiểm soát, đo Precision/Recall, IoU 3D trước/sau, Heading Accuracy và mô phỏng số vòng bị trả lại).

### Danh sách 10 bộ kiểm tra hiện có

| # | Mã lỗi | Nhóm | Kiểm tra điều gì? |
|---|---|---|---|
| 1 | `few_points` | Lõi N2-04C | Đếm điểm LiDAR trong hộp, so với ngưỡng giảm theo khoảng cách (`ref_distance`, `min_floor`). |
| 2 | `bad_size` | Lõi N2-04C | So sánh `L × W × H` với bảng chuẩn từng class (có cộng sai số cho phép theo nhóm và chế độ `axis_free` cho `Barrier`). |
| 3 | `overlap` | Lõi N2-04C | Tính IoU 3D xoay thực giữa các cặp cuboid cùng frame, báo khi vượt `max_iou` (trừ `allowed_pairs`). |
| 4 | `heading` | Lõi N2-04C | Kiểm tra hướng mũi tên đỏ ngược chiều di chuyển, đảo đột ngột 180°, hoặc tốc độ xoay yaw bất thường (hỗ trợ cả tọa độ LiDAR và file Pose thế giới). |
| 5 | `floating_box` | Hình học 3D | Ước lượng mặt phẳng đường từ điểm LiDAR xung quanh box; cảnh báo khi cả 4 góc đáy đều cao hơn mặt đường quá `max_gap_m` (mặc định `0.35 m`). |
| 6 | `taxonomy` | Guideline V1 | Phát hiện class không thuộc danh sách class chuẩn của guideline. |
| 7 | `out_of_range` | Guideline V1 | Kiểm tra khoảng cách tâm box vượt phạm vi gán nhãn (Vehicle ≤ 50 m, VRU ≤ 40 m, Static ≤ 30 m). |
| 8 | `size_consistency` | Guideline V1 | Kiểm tra kích thước của cùng một `track_id` bị thay đổi quá ±5% giữa các keyframe. |
| 9 | `trajectory` | Guideline V1 | Kiểm tra vận tốc ước lượng của track vượt ngưỡng tối đa hợp lý theo class (`max_speed_mps`). |
| 10 | `attributes` | Guideline V1 | Phát hiện bật đồng thời `occluded + outside`, `occluded` kéo dài quá 6 frame liên tiếp, hoặc tái sử dụng `track_id` sau khi đã `outside`. |

---

## 4. Cách đo chỉ số đầu ra (`Baseline → Pilot`)

1. **Giai đoạn Baseline (chưa dùng tool):**
   - Ghi nhận trên một nhóm job thật: tổng số vòng job bị Reviewer trả lại (`rework_rounds`) và độ chính xác hộp 3D (`IoU 3D`, `Heading Accuracy`) so với bản chuẩn sau khi nghiệm thu.
2. **Giai đoạn Pilot (áp dụng tool cho Annotator trước khi nộp + Reviewer kiểm duyệt):**
   - Đo lại đúng 2 chỉ số trên cùng loại dữ liệu và so sánh mức giảm số vòng trả lại + mức tăng IoU 3D.
3. **Bổ trợ bằng Benchmark tự động (CVAT local):**
   - Chạy `python -m qccuboid benchmark --job <id> --pcd --seeds 10` trên job đã review sạch (≥ 50 cuboid) để xuất báo cáo định lượng vào `reports/benchmark.json`.
