# Kế hoạch Trình bày Mentor — Dự án QC Cuboid 3D (`N2-04C`)

## 1. Lý do chọn đề tài & Bối cảnh bài toán

- **Bối cảnh:** Trong quy trình xây dựng dữ liệu cho xe tự hành (dữ liệu LiDAR 32 tia + 6 camera, chu kỳ `0.5 s`/frame dạng nuScenes), gán nhãn cuboid 3D đòi hỏi độ chính xác hình học cao.
- **Bài toán thực tế cần giải quyết:**
  1. **Lỗi khó phát hiện bằng mắt thường:** Box lơ lửng trên không (`floating_box`), box quay ngược 180° (`heading` — IoU 3D vẫn cao nhưng sai hướng chuyển động), hộp rỗng/ít điểm LiDAR ở khoảng xa (`few_points`), kích thước lệch nhẹ giữa các keyframe (`size_consistency`).
  2. **Guideline phức tạp:** *3D Cuboid Annotation Guideline V1* có nhiều ràng buộc đồng thời (8 class, 3 nhóm khoảng cách, sai số ±5% / ±10%, quy tắc `occluded` và `track_id`). Kiểm tra thủ công dễ sót và tốn thời gian.
  3. **Hạn chế môi trường gán nhãn online:** Trên `cvat.edufun.ai`, tài khoản gán nhãn bị giới hạn quyền (không export/import được dữ liệu, không dùng được script ngoài), nên cần một công cụ **chạy ngay trên trình duyệt theo chế độ chỉ đọc (`GET`)**.

---

## 2. Mục tiêu & Chỉ số đánh giá (KPIs)

- **Mục tiêu chức năng:**
  - Tự động phát hiện **4 lỗi lõi bắt buộc (`N2-04C`)**: `few_points`, `bad_size`, `overlap`, `heading`.
  - Mở rộng đầy đủ theo **3D Cuboid Annotation Guideline V1** + hình học mặt đường: `floating_box`, `taxonomy`, `out_of_range`, `size_consistency`, `trajectory`, `attributes` (tổng cộng **10 bộ kiểm tra**).
- **Chỉ số đo lường hiệu quả (Baseline → Pilot):**
  1. **Số vòng bị trả lại (Rework rounds):** So sánh số vòng trả bài giữa giai đoạn QC thủ công (baseline) và giai đoạn có tool hỗ trợ (pilot).
  2. **Chất lượng hình học (IoU 3D & Heading Accuracy):** Đo IoU 3D trước/sau khi sửa theo gợi ý của tool, kết hợp đo riêng `heading_accuracy` (vì IoU 3D không nhạy với lỗi xoay ngược 180°).

---

## 3. Cách tiếp cận & Phương pháp làm việc

### Phân công nhân sự (5 thành viên)

| Thành viên | Nhóm vai trò | Nhiệm vụ trọng tâm |
|---|---|---|
| **Nguyễn Viết Tiến** | Core Dev (Logic & UI/UX) | Phát triển thuật toán kiểm tra QC 3D (`qccuboid/`, `qc_core.js`), đồng bộ Python ↔ JS, tối ưu hiệu năng LiDAR/bridge và cải thiện UI/UX Extension. |
| **Nguyễn Minh Đức** | Core Dev (Logic & UI/UX) | Phát triển thuật toán kiểm tra QC 3D (`qccuboid/`, `qc_core.js`), đồng bộ Python ↔ JS, tối ưu hiệu năng LiDAR/bridge và cải thiện UI/UX Extension. |
| **Phạm Lâm Anh** | Data & Edge-case QA | Chuẩn bị dữ liệu nuScenes trên CVAT, thiết kế kịch bản **tiêm lỗi thủ công có chủ đích** theo 10 bộ kiểm tra, kiểm thử UX Extension (`Soi 3D`, live canvas). |
| **Phạm Thanh Tùng** | Pilot & Rework Evaluator | Tổ chức thử nghiệm **Baseline vs Pilot** (đo thời gian QC, số lỗi sót, **số vòng trả lại / rework rounds** giữa luồng thủ công và luồng có tool). |
| **Lâm Trung Hiếu** | Benchmark & Threshold Tuning | Chạy `qccuboid benchmark` trên dữ liệu nuScenes, đo **Precision / Recall, IoU 3D, Heading Accuracy**, đề xuất tinh chỉnh ngưỡng và tổng hợp báo cáo số liệu. |

### Nguyên tắc kiến trúc
1. **Single Source of Truth (`rules/*.json`):** Toàn bộ luật và ngưỡng kiểm tra nằm trong file JSON (`guideline_3d_cuboid_v1.json` mặc định), không hard-code trong logic.
2. **Đồng bộ 1-1 Python ↔ JavaScript:**
   - **Python (`qccuboid/`):** Đóng vai trò bản tham chiếu chuẩn, chạy CLI kiểm tra job trên CVAT local và chạy **benchmark** (chèn lỗi giả, tính Precision/Recall, IoU 3D, mô phỏng rework).
   - **Chrome Extension (`extension/`):** Port 1-1 sang JS để Annotator/QC dùng trực tiếp trên CVAT local và `cvat.edufun.ai`.
3. **An toàn & Hiệu năng trên trình duyệt:**
   - Chỉ gọi API `GET` (`same-origin`), tuyệt đối không ghi/sửa dữ liệu trên server CVAT.
   - Giải mã và kiểm tra LiDAR PCD song song trên **4 Web Worker** (có cơ chế fallback về main thread nếu lỗi/timeout).
   - Giao tiếp MAIN world qua `cvat_bridge.js` để đọc vị trí box chưa lưu trên canvas và **Soi 3D** không cần tải lại trang.
4. **Kỷ luật kiểm thử (Quality Gate):**
   - Mọi thay đổi đều phải vượt qua: `unittest` Python (13 test), `test_parity.js` (so khớp 100% 102 lỗi giữa Python và JS), `test_job.js` (7 test tải chunk/frame & worker pool), và `node --check` trên toàn bộ file JS.

---

## 4. Kế hoạch triển khai theo giai đoạn

| Giai đoạn | Nội dung công việc chính | Trạng thái | Đầu ra (Deliverables) |
|---|---|---|---|
| **Giai đoạn 1: Nền tảng & 10 bộ kiểm tra** | Xây dựng engine Python (`qccuboid/`), port 1-1 sang Extension v0.2.8 (`qc_core.js`, `qc_job.js`, 4 Web Worker, `cvat_bridge.js`), hoàn thiện profile `guideline_3d_cuboid_v1` và bộ test tự động. | **Đã hoàn thành** | Engine + Extension v0.2.8, 13/13 Python test, 102/102 parity test, 7/7 job test pass. |
| **Giai đoạn 2: Kiểm chứng thực tế & Hiệu chỉnh** | Xác minh `cvat_bridge.js` & menu `/jobs` trên CVAT local `2.81.0` và `cvat.edufun.ai`; kiểm tra dấu `yaw` / `front_axis` (`+x`); hiệu chỉnh ngưỡng ước lượng (`min_points`, `max_speed_mps`, `max_yaw_rate_deg_s`, `floating.max_gap_m`) trên job gán nhãn thật. | **Đang thực hiện** | Bộ ngưỡng tinh chỉnh theo dữ liệu thật, xác nhận tương thích UI CVAT. |
| **Giai đoạn 3: Benchmark & Đo Pilot** | Chạy benchmark trên job thật đã review kỹ ($\ge 50$ cuboid); tổ chức chạy pilot cho team QC/Annotator để ghi nhận số liệu **Baseline → Pilot** (rework rounds, IoU 3D, heading accuracy). | **Kế tiếp** | Báo cáo benchmark (`reports/benchmark.json`), bảng so sánh Baseline vs Pilot đạt chuẩn `N2-04C`. |

---

## 5. Dự định tương lai sau khi hoàn thành bài toán

1. **Tự động sinh Profile JSON từ tài liệu Guideline (`.docx` / `.pdf`):**
   - Cho phép tải lên tài liệu guideline mới → tự động trích xuất danh sách class, phạm vi khoảng cách, bảng kích thước, sai số và luật thuộc tính → xuất file JSON chuẩn để nạp thẳng vào Extension và Python CLI.
2. **Mở rộng kiểm tra hình học 3D nâng cao:**
   - Phát hiện **box bị chìm xuống dưới mặt đường** (sinking box — phần bù cho `floating_box`).
   - Phát hiện **box bao dư quá rộng** so với cụm điểm LiDAR thực tế bên trong (tightness / over-sized bounding check).
3. **Tích hợp ghi Issue ngược về CVAT local (tùy chọn cho Python CLI):**
   - Hỗ trợ tạo issue tự động trên môi trường CVAT local phục vụ pipeline kiểm duyệt nội bộ (vẫn giữ nguyên tắc chỉ đọc tuyệt đối cho Extension / `cvat.edufun.ai`).
