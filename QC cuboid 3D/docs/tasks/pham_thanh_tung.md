# Tài liệu Nhiệm vụ — Phạm Thanh Tùng (Pilot & Rework Evaluator trên nuScenes)

> **Dành cho thành viên & AI Agent:** Đọc file này cùng `AGENTS.md`.  
> **Vai trò:** Thiết kế và thực hiện thí nghiệm **Baseline → Pilot** trên dữ liệu nuScenes để đo lường 2 chỉ số đầu ra quan trọng nhất của đề tài `N2-04C`: **Số vòng trả lại (Rework rounds)** và **Thời gian / Chất lượng QC thực tế**.

---

## 1. Mục tiêu & Đầu ra cần đạt (Deliverables)
1. **Bảng số liệu thực nghiệm Baseline vs Pilot** trên cùng tập job nuScenes (tối thiểu 2–4 job, mỗi job **≥ 50 cuboid**):
   - **Baseline (Không dùng tool):** Người QC kiểm tra thủ công bằng mắt thường trên CVAT.
   - **Pilot (Có Extension QC Cuboid 3D):** Người QC dùng Extension hỗ trợ soi lỗi.
2. **Các chỉ số bắt buộc phải ghi nhận:**
   - **Số vòng trả lại (Rework rounds):** Cần bao nhiêu lượt sửa–kiểm tra lại để job sạch hết lỗi?
   - **Thời gian QC trung bình / job (phút).**
   - **Số lỗi phát hiện được vs Số lỗi bị sót** (đặc biệt là các lỗi ẩn như `heading` 180°, `floating_box`, `size_consistency` ±5%).
3. **Báo cáo tổng kết Pilot** (file Markdown hoặc CSV) để đưa trực tiếp vào slide báo cáo cuối kỳ cho Mentor.

---

## 2. Tại sao phần việc này quyết định giá trị đề tài?
Mentor không chỉ hỏi *"Tool có chạy được không?"*, mà sẽ hỏi: **"Dùng tool vào quy trình thật thì giảm được bao nhiêu công sức và bao nhiêu vòng trả bài?"**. Số liệu A/B của bạn chính là bằng chứng thuyết phục nhất cho câu hỏi này.

---

## 3. Hướng dẫn thực hiện từng bước

### Bước 1: Chuẩn bị 2 bộ Job nuScenes tương đương (hoặc chia chéo người kiểm)
1. Nhận các job nuScenes (đã có một lượng lỗi tự nhiên hoặc lỗi do **Phạm Lâm Anh** tạo sẵn nhưng **không báo trước vị trí lỗi** cho người kiểm).
2. Chia thành 2 luồng kiểm tra công bằng:
   - **Luồng A — Baseline (Thủ công):** Tắt Extension QC 3D. Người kiểm mở CVAT, tự lướt từng frame bằng mắt, ghi chú lỗi ra sheet/note, gửi người sửa, rồi kiểm tra lại cho đến khi đạt chuẩn.
   - **Luồng B — Pilot (Có Tool):** Bật Extension QC 3D, chạy QC với LiDAR PCD, dùng tính năng lọc lỗi + **Soi 3D** để tìm và hướng dẫn sửa lỗi cho đến khi tool báo sạch (0 lỗi hoặc chỉ còn ngoại lệ hợp lệ đã bấm *Bỏ qua lỗi*).

### Bước 2: Mẫu bảng ghi chép số liệu trong quá trình chạy Pilot
Tạo file `reports/pilot_evaluation.csv` (hoặc bảng trong `reports/pilot_report.md`) theo mẫu sau:

| Job ID | Chế độ | Tổng Cuboid | Thời gian QC (phút) | Số lỗi tìm thấy | Số lỗi sót (kiểm chéo lại) | Số vòng Rework | Ghi chú lỗi khó |
|---|---|---:|---:|---:|---:|---:|---|
| Job X | Baseline (Thủ công) | 65 | ... | ... | ... | ... | Sót 2 box lơ lửng, 1 ngược heading |
| Job Y | Pilot (Có QC 3D) | 68 | ... | ... | ... | ... | Bắt ngay từ vòng 1 |

### Bước 3: Tính toán mức cải thiện (Delta Baseline → Pilot)
Sau khi có đủ dữ liệu của ít nhất 2–4 job mỗi luồng, tính:
- **Tỷ lệ giảm thời gian QC (%):** `(T_baseline - T_pilot) / T_baseline * 100%`
- **Mức giảm Rework rounds:** So sánh trung bình số vòng trả lại giữa Baseline và Pilot.
- **Tỷ lệ phát hiện lỗi khó (`heading`, `floating_box`, `size_consistency`):** So sánh giữa kiểm bằng mắt vs dùng Extension.

### Bước 4: Phối hợp với Lâm Trung Hiếu & Cập nhật Google Sheet nhóm
1. Gửi kết quả đo thời gian & rework rounds cho **Lâm Trung Hiếu** ghép cùng chỉ số **IoU 3D & Heading Accuracy** từ Python benchmark.
2. Điền trực tiếp số liệu Baseline vs Pilot vào sheet **`Bang_Do_Pilot_Baseline`** và cập nhật trạng thái các task (`T1.5`, `T3.2`, `T3.3`) sang **`Hoàn thành`** trong bảng tiến độ chung:
   - **Link Google Sheet tiến độ:** https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing

---

## 4. Hướng dẫn dùng AI Agent cho file này
Bạn có thể dùng AI Agent để tổng hợp bảng số liệu thô, tính % cải thiện và vẽ biểu đồ/bảng báo cáo:
> "Đọc `AGENTS.md` và `docs/tasks/pham_thanh_tung.md`. Đây là bảng số liệu tôi ghi nhận được từ thử nghiệm Baseline vs Pilot: `[dán bảng CSV/Markdown]`. Hãy tính trung bình thời gian QC, trung bình số vòng rework, phần trăm cải thiện và viết thành một báo cáo ngắn gọn để trình bày cho mentor."
