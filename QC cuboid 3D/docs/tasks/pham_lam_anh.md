# Tài liệu Nhiệm vụ — Phạm Lâm Anh (Data & Edge-case QA trên nuScenes)

> **Dành cho thành viên & AI Agent:** Đọc file này cùng `AGENTS.md` và `rules/guideline_3d_cuboid_v1.json`.  
> **Vai trò:** Chuẩn bị dữ liệu nuScenes trên CVAT và thực hiện **tiêm lỗi thủ công có chủ đích (Adversarial / Edge-case QA)** để chứng minh tool bắt đúng đủ 10 bộ kiểm tra cả trên Extension lẫn Python CLI.

---

## 1. Mục tiêu & Đầu ra cần đạt (Deliverables)
1. **Chuẩn bị ít nhất 2–3 job nuScenes sạch trên CVAT local** (mỗi job nên có **≥ 50 cuboid**, có đủ dữ liệu LiDAR PCD).
2. **Tạo bộ dữ liệu "Tiêm lỗi thủ công" (Ground-truth Error Matrix):** Tự tay tạo đầy đủ các tình huống lỗi tinh vi cho cả **10 bộ kiểm tra**, ghi lại chính xác `(job_id, frame, track_id, loại_lỗi_đã_tiêm)`.
3. **Báo cáo kiểm chứng phát hiện lỗi (Detection Verification Report):**
   - Tool có bắt trúng 100% các lỗi đã tiêm không?
   - Có bị **báo nhầm (False Positive)** hoặc **bỏ sót (False Negative)** trường hợp nào không?
   - Kiểm tra các tính năng UX: `Soi 3D` không reload trang, kiểm tra `floating_box` trên box **chưa bấm Save**, nút `QC job` ở trang `/jobs`.

---

## 2. Bộ dữ liệu cần cài & Profile sử dụng (`default` — 10 class)
- **Thư mục dữ liệu đã lọc sẵn:** `data/cvat_ready/` (xem hướng dẫn 3 bước import vào CVAT local tại `data/cvat_ready/README_IMPORT_CVAT.md`).
- **Profile mặc định khi thử nghiệm nuScenes:** **`default`** (`rules/default.json` — 10 class: `car`, `truck`, `bus`, `trailer`, `construction_vehicle`, `motorcycle`, `bicycle`, `pedestrian`, `barrier`, `traffic_cone`).
- **Các file bạn cần import lên CVAT local:**
  1. **Job tiêm lỗi thủ công & test UX:** `data/cvat_ready/scene-0757/` (`scene-0757_data.zip` + `scene-0757_datumaro3d.zip` — 41 frame, 531 cuboid, 29 track).
  2. **2 Job chuẩn bị test mù cho Phạm Thanh Tùng (Giai đoạn 3):** `data/cvat_ready/scene-0796/` (513 cuboid) và `data/cvat_ready/scene-1077/` (609 cuboid).
- *(Lưu ý: Profile `default` kiểm tra 5 bộ lỗi chính gồm `few_points`, `bad_size`, `overlap`, `heading`, `floating_box`. Nếu muốn test thêm 5 bộ của Guideline V1 như `taxonomy`, `out_of_range`, `size_consistency`, `trajectory`, `attributes`, bạn có thể bật thêm trong tab Quản lý Profile hoặc chuyển sang profile `guideline_3d_cuboid_v1` để kiểm chứng riêng).*

---

## 3. Hướng dẫn thực hiện từng bước

### Bước 1: Cài đặt Extension & kiểm tra kết nối CVAT local
1. Mở Chrome → `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục `extension/`.
2. Mở một job nuScenes trên CVAT local, bấm **QC 3D** → chọn profile phù hợp → bật **Dùng dữ liệu LiDAR (tải PCD)** → bấm **▶ Chạy QC** để xem trạng thái ban đầu của job trước khi tiêm lỗi.

### Bước 2: Kịch bản tiêm lỗi thủ công cho đủ 10 bộ kiểm tra
Tạo một bản sao job (hoặc ghi chép kỹ để sửa lại sau khi test) và cố tình tạo các lỗi sau trên giao diện CVAT:

| # | Mã lỗi | Cách tiêm lỗi thủ công trên CVAT | Kỳ vọng tool phải báo |
|---|---|---|---|
| 1 | `few_points` | Kéo 1 cuboid ra vùng trống không có điểm LiDAR hoặc thu nhỏ/lệch hẳn khỏi cụm điểm xe. | Báo `few_points` (`high` nếu 0 điểm, `medium` nếu thiếu điểm). |
| 2 | `bad_size` | Chỉnh `Car` dài `8.0 m` hoặc `Pedestrian` rộng `2.5 m` (vượt bảng kích thước ± sai số). | Báo `bad_size` kèm gợi ý kích thước hợp lệ. |
| 3 | `overlap` | Đặt 2 cuboid (khác `track_id`) chồng vào nhau > 5% thể tích (hoặc đặt `Pedestrian` đè lên `Two_wheels`). | Báo `overlap` (`high` nếu IoU ≥ 0.50). |
| 4 | `heading` | Chọn 1 xe đang chạy thẳng, xoay mũi tên đỏ ngược lại **180°** trong ≥ 3 keyframe, hoặc xoay lật 180° đột ngột ở 1 frame giữa. | Báo `heading` (ngược chiều / đảo hướng / nhảy yaw). |
| 5 | `floating_box` | Kéo 1 cuboid lên cao khỏi mặt đường khoảng **`0.45 m`** (nhớ test cả lúc **chưa bấm Save** và sau khi bấm Save). | Báo `floating_box` (`medium`) với khoảng hở > `0.35 m`. |
| 6 | `taxonomy` | Đổi tên label của 1 cuboid thành tên lạ không có trong guideline (vd: `Animal` hoặc `Unknown_Obj`). | Báo `taxonomy` (`high`). |
| 7 | `out_of_range` | Đặt 1 `Barrier` ở khoảng cách `> 30 m` hoặc `Pedestrian` ở `> 40 m` hoặc `Car` ở `> 50 m`. | Báo `out_of_range`. |
| 8 | `size_consistency` | Trên cùng 1 `track_id`, ở keyframe sau kéo dài box thêm `10%` so với các keyframe trước (vượt ngưỡng ±5%). | Báo `size_consistency`. |
| 9 | `trajectory` | Cho 1 `Pedestrian` dịch chuyển `10 m` chỉ trong `1` frame (`0.5 s` → tốc độ `20 m/s`, vượt ngưỡng `4 m/s`). | Báo `trajectory`. |
| 10 | `attributes` | (a) Bật cùng lúc `occluded` và `outside`; (b) Bật `occluded` liên tiếp **7 frame** (> 6); (c) Bật `outside` ở frame 5 rồi lại cho cùng `track_id` xuất hiện ở frame 8. | Báo `attributes` đúng từng trường hợp. |

### Bước 3: Kiểm tra UX Extension & Xuất kết quả đối chiếu
1. Bấm **▶ Chạy QC** trên Extension, kiểm tra từng lỗi trong danh sách.
2. **Ấn đúp (hoặc bấm Soi 3D)** vào ít nhất 5 thẻ lỗi khác nhau: xác nhận CVAT nhảy đúng frame, kích hoạt đúng cuboid và nháy đỏ ở sidebar **mà không reload trang**.
3. Xuất file **JSON** từ nút xuất báo cáo của Extension và đối chiếu với danh sách lỗi bạn đã tiêm ở Bước 2.
4. Gửi lại bảng đối chiếu (lỗi bắt được / lỗi sót / lỗi báo nhầm / lỗi UI) cho **Nguyễn Viết Tiến** và **Nguyễn Minh Đức** để fix nếu có.

### Bước 4: Điền báo cáo & Cập nhật tiến độ lên Google Sheet nhóm
1. Điền đầy đủ bảng đối chiếu lỗi đã tiêm và kết quả test UX vào file báo cáo: **`docs/report/01_lam_anh_edge_case_report.md`**.
2. Mở bảng tiến độ chung để đổi trạng thái các task (`T1.3`, `T2.1`, `T2.2`, `T3.1`) sang **`Hoàn thành`** (100%) và ghi rõ các Job ID nuScenes đã tạo để Tiến, Đức, Thanh Tùng và Trung Hiếu tiếp nhận ngay:
   - **Link Google Sheet tiến độ:** https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing

---

## 4. Hướng dẫn dùng AI Agent cho file này
Bạn không cần sửa code engine, nhưng có thể dùng AI Agent để tự động hóa việc phân tích file JSON xuất ra từ Extension hoặc viết bảng tổng hợp lỗi:
> "Đọc `AGENTS.md` và `docs/tasks/pham_lam_anh.md`. Hãy đọc file báo cáo JSON tôi vừa xuất từ Extension tại `[đường dẫn file]` và đối chiếu với danh sách lỗi tôi đã tiêm ở `[ghi chú/file]`. Tính xem có bao nhiêu lỗi bắt trúng, bao nhiêu lỗi bị sót hoặc báo nhầm, và tóm tắt thành bảng Markdown."
