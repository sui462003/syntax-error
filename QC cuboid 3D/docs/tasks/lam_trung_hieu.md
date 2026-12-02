# Tài liệu Nhiệm vụ — Lâm Trung Hiếu (Benchmark & Threshold Tuning trên nuScenes)

> **Dành cho thành viên & AI Agent:** Đọc file này cùng `AGENTS.md` và `docs/PARAMETERS_GLOSSARY.md`.  
> **Vai trò:** Chạy bộ công cụ Python CLI (`qccuboid benchmark`) trên dữ liệu nuScenes, đo **Precision / Recall, IoU 3D trước/sau, Heading Accuracy**, và đề xuất tinh chỉnh ngưỡng cho profile `rules/*.json`.

---

## 1. Mục tiêu & Đầu ra cần đạt (Deliverables)
1. **Kết quả Benchmark định lượng (`reports/benchmark.json`):**
   - Chạy `qccuboid benchmark` trên cả cảnh tổng hợp (`--demo`) và ít nhất **1–2 job nuScenes thật đã review sạch** (**≥ 50 cuboid**, có cờ `--pcd`).
   - Ghi nhận đầy đủ các chỉ số: **Precision**, **Recall**, **F1** cho từng loại lỗi, **IoU 3D trước/sau khi áp dụng gợi ý sửa**, và **Heading Accuracy** (rất quan trọng vì IoU 3D không phân biệt được xe bị xoay ngược 180°).
2. **Báo cáo đề xuất tinh chỉnh ngưỡng (Threshold Tuning Report):**
   - Kiểm tra xem các ngưỡng giả định (`assumptions` trong `rules/guideline_3d_cuboid_v1.json`) như `min_points`, `max_speed_mps`, `max_yaw_rate_deg_s`, `floating.max_gap_m` có gây báo nhầm trên nuScenes hay không, và đề xuất con số tối ưu hơn.

---

## 2. Hiểu nhanh về Benchmark trong repo
- Engine benchmark nằm ở `qccuboid/benchmark.py` và chạy qua `python -m qccuboid benchmark ...`.
- **Cách hoạt động:** Lấy tập nhãn chuẩn (Ground Truth), tự động tiêm lỗi giả qua nhiều seed ngẫu nhiên (`inject_errors`), chạy 10 bộ kiểm tra để đo Precision/Recall, sau đó áp dụng gợi ý sửa tự động (`apply_fixes`) để đo **IoU 3D trước/sau** và **Heading Accuracy**.
- **Lưu ý quan trọng (xem `AGENTS.md`):**
  - Nếu job GT quá ít cuboid (< 50) hoặc bản thân nhãn GT đã có sẵn lỗi, benchmark sẽ in cảnh báo và ghi vào trường `gt_preexisting_issues` trong `reports/benchmark.json`. Bạn cần kiểm tra trường này để đảm bảo đầu vào GT đủ sạch!

---

## 3. Hướng dẫn thực hiện từng bước

### Bước 1: Thiết lập môi trường Python & cấu hình CVAT local
1. Cài đặt thư viện (nếu chưa cài):
   ```powershell
   pip install -r requirements.txt
   ```
2. Đảm bảo đã có file `.env` trỏ tới CVAT local (hỏi Nguyễn Viết Tiến nếu chưa có; **tuyệt đối không đọc/in/commit `.env`**).
3. Kiểm tra danh sách profile hiện có:
   ```powershell
   python -m qccuboid profiles
   ```

### Bước 2: Chạy Benchmark trên cảnh Demo và Job nuScenes thật
1. Chạy thử trên cảnh tổng hợp trước để làm quen với output:
   ```powershell
   python -m qccuboid benchmark --demo
   ```
2. Chạy kiểm tra sơ bộ 1 job nuScenes sạch (ví dụ `--job <ID>`) để xem có lỗi sẵn trong GT không:
   ```powershell
   python -m qccuboid check --job <ID> --pcd --rules guideline_3d_cuboid_v1
   ```
   *(Nếu dữ liệu nuScenes giữ nguyên 10 class gốc, thử thay `--rules default` để so sánh).*
3. Chạy Benchmark chính thức với 10 seed ngẫu nhiên:
   ```powershell
   python -m qccuboid benchmark --job <ID> --pcd --seeds 10
   ```
4. Mở file kết quả `reports/benchmark.json` (và `reports/job*.json` / `.csv`) để đọc chi tiết Precision, Recall, IoU 3D trước/sau, `heading_accuracy` và `gt_preexisting_issues`.

### Bước 3: Phân tích & Đề xuất tinh chỉnh ngưỡng (`Threshold Tuning`)
1. Xem bảng `gt_preexisting_issues` trên job nuScenes sạch: nếu thấy một loại lỗi bị báo quá nhiều dù mắt thường thấy hộp đã vẽ đúng (ví dụ `few_points` ở xe xa hoặc `floating_box` trên đường gồ ghề), ghi lại giá trị thực tế của các hộp đó.
2. Tham khảo ý nghĩa từng tham số trong `docs/PARAMETERS_GLOSSARY.md`.
3. Đề xuất chỉnh sửa thông số trong `rules/guideline_3d_cuboid_v1.json` (hoặc tạo bản thử nghiệm rồi kiểm tra hợp lệ bằng `python -m qccuboid profiles --validate rules/<file>.json`), sau đó gửi đề xuất cho **Nguyễn Viết Tiến** và **Nguyễn Minh Đức** cập nhật vào repo chính.

### Bước 4: Cập nhật tiến độ & số liệu lên Google Sheet nhóm
Sau khi hoàn thành mỗi task (`T1.4`, `T2.3`, `T3.4`, `T3.5`, `T4.1`), cập nhật trạng thái trong sheet **`Checklist_Cong_Viec`** và bổ sung cột `IoU 3D trung bình` / `Heading Accuracy (%)` ở sheet **`Bang_Do_Pilot_Baseline`**:
- **Link Google Sheet tiến độ:** https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing

---

## 4. Hướng dẫn dùng AI Agent cho file này
Khi giao việc cho AI Agent (tuyệt đối nhắc Agent không đọc `.env`):
> "Đọc `AGENTS.md`, `docs/PARAMETERS_GLOSSARY.md` và `docs/tasks/lam_trung_hieu.md`. Tuyệt đối không đọc hoặc in `.env`. Hãy giúp tôi phân tích kết quả trong `reports/benchmark.json`, tóm tắt Precision/Recall theo từng lỗi, so sánh IoU 3D trước/sau và `heading_accuracy`, đồng thời kiểm tra `gt_preexisting_issues` để đề xuất ngưỡng phù hợp hơn cho dữ liệu nuScenes."
