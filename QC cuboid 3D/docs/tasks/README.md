# Bức tranh Tổng thể & Vai trò từng Thành viên — Dự án QC Cuboid 3D (`N2-04C`)

> **Đọc file này trước (2 phút)** để hiểu dự án của nhóm đang làm gì, tại sao cần đúng 5 vị trí này, và mỗi người đóng góp gì vào kết quả cuối cùng. Sau đó mở file mang tên mình trong cùng thư mục `docs/tasks/`.

---

## 1. Bức tranh tổng thể dự án
Trong dự án **QC Cuboid 3D**, nhóm đang xây dựng một **công cụ soi lỗi tự động** giúp người kiểm duyệt (QC) phát hiện nhanh các lỗi vẽ hộp 3D (cuboid) trên CVAT — ví dụ: hộp bay lơ lửng trên mặt đường, xe quay ngược đầu 180°, hộp sai kích thước theo loại xe, hộp chồng lên nhau hoặc hộp rỗng không chứa điểm LiDAR.

Để **Mentor tin rằng công cụ này thực sự hiệu quả** (chứ không phải nhóm tự code rồi tự khen), nhóm bắt buộc phải chứng minh được **3 câu hỏi**:
1. **Tool có chạy đúng, bắt trúng lỗi và dễ dùng không?**
2. **Đưa tool vào thực tế có giúp kiểm nhanh hơn và giảm số vòng phải trả bài sửa lại (Rework) không?**
3. **Độ chính xác đo bằng số liệu máy tính (`IoU 3D`, `Heading Accuracy`) có cải thiện rõ rệt không?**

Vì vậy 5 thành viên được chia thành **2 mảnh ghép ngang hàng nhau**: 2 người chế tạo & hoàn thiện tool (Dev), và 3 người đóng vai "Hội đồng kiểm định độc lập" trên dữ liệu thật **nuScenes** để chứng minh 3 câu hỏi trên.

---

## 2. Vai trò & Công việc dễ hiểu của từng thành viên

### 1. Nguyễn Viết Tiến & Nguyễn Minh Đức — *Đội Chế tạo & Nâng cấp Tool (Core Dev)*
- **Tài liệu chi tiết:** `docs/tasks/nguyen_viet_tien.md` | `docs/tasks/nguyen_minh_duc.md`
- **Làm gì?** Trực tiếp viết và duy trì phần lõi kiểm tra lỗi (Python + Chrome Extension) và giao diện bấm trên CVAT. Khi đội kiểm định báo *"chỗ này tool báo nhầm"* hoặc *"thao tác này chưa tiện"*, hai bạn sẽ sửa và cập nhật.
- **Vai trò trong dự án:** Tạo ra sản phẩm cốt lõi, đảm bảo kết quả Python ↔ JS khớp 100% và Extension chạy an toàn tuyệt đối (chỉ đọc `GET`, không làm hỏng bài trên CVAT).
- **Nếu thiếu 2 bạn:** Không có công cụ để chạy và không khắc phục được lỗi phát sinh khi thử nghiệm.

### 2. Phạm Lâm Anh — *Người "Thử lửa" Tool (Edge-case QA & Data)*
- **Tài liệu chi tiết:** `docs/tasks/pham_lam_anh.md` | **File báo cáo:** `docs/report/01_lam_anh_edge_case_report.md`
- **Làm gì?** Đóng vai người **cố tình tạo đề thi có bẫy** để thử xem máy chấm có thông minh thật không:
  1. Nạp các cảnh mẫu `nuScenes` (đã lọc sẵn ở `data/cvat_ready/`) lên CVAT local.
  2. Tự tay cố tình vẽ sai (kéo hộp bay lên trời, xoay ngược đầu xe 180°, chỉnh sai kích thước...) rồi bật tool lên kiểm tra xem tool có bắt trúng hết không, có bị sót hay báo nhầm không, nút *Soi 3D* có hoạt động mượt không.
  3. Tạo ra 2 bài test "giấu đáp án" để giao cho Phạm Thanh Tùng làm thí nghiệm.
- **Vai trò trong dự án:** Trả lời câu hỏi số 1 cho Mentor (*"Tool bắt lỗi có chuẩn và dễ dùng thật không?"*) và tìm sớm các lỗi ngầm để Tiến & Đức kịp sửa trước buổi Demo.
- **Nếu thiếu Lâm Anh:** Nhóm không biết tool có bắt sót hay báo nhầm trên dữ liệu thật không, rất dễ gặp sự cố khi demo trước Mentor.

### 3. Phạm Thanh Tùng — *Người Chứng minh Hiệu quả Thực tế (Pilot & Rework)*
- **Tài liệu chi tiết:** `docs/tasks/pham_thanh_tung.md` | **File báo cáo:** `docs/report/02_thanh_tung_pilot_rework_report.md`
- **Làm gì?** Thực hiện thí nghiệm so sánh trực tiếp **"Trước và Sau khi dùng Tool"**:
  - Nhận bài test mù từ Lâm Anh, bấm giờ tự kiểm tra **bằng mắt thường** (không bật tool — *Baseline*) xem mất bao nhiêu phút, sót bao nhiêu lỗi, phải sửa đi sửa lại mấy vòng.
  - Làm lại trên bài tương đương **có bật Extension QC 3D** (*Pilot*) để đo mức giảm thời gian và số vòng trả lại (Rework rounds).
- **Vai trò trong dự án:** Trả lời câu hỏi quan trọng nhất của đề tài `N2-04C`: *"Dùng tool này có thực sự giúp giảm số vòng trả bài và tiết kiệm thời gian cho người QC không?"*.
- **Nếu thiếu Thanh Tùng:** Nhóm không có số liệu thực tế chứng minh giá trị của tool trong quy trình làm việc thật.

### 4. Lâm Trung Hiếu — *Người Đo Độ chính xác Máy & Tinh chỉnh Ngưỡng (Benchmark & Tuning)*
- **Tài liệu chi tiết:** `docs/tasks/lam_trung_hieu.md` | **File báo cáo:** `docs/report/03_trung_hieu_benchmark_tuning_report.md`
- **Làm gì?** Chạy lệnh Python có sẵn (`python -m qccuboid benchmark --rules default --pcd --seeds 10`) trên các cảnh mẫu `nuScenes` để máy tính tự đo các chỉ số định lượng: **Precision / Recall**, **IoU 3D** trước–sau khi sửa và **Heading Accuracy** (độ chính xác hướng xe). Đồng thời rà soát xem ngưỡng nào hay báo nhầm để đề xuất Tiến & Đức tinh chỉnh.
- **Vai trò trong dự án:** Trả lời câu hỏi số 3 cho Mentor bằng **số liệu khoa học khách quan** và ghép bảng số liệu cuối cùng của cả 3 bạn QA vào `docs/report/04_final_summary_for_mentor.md`.
- **Nếu thiếu Trung Hiếu:** Báo cáo cuối kỳ chỉ mang tính cảm tính, thiếu hoàn toàn các chỉ số kỹ thuật bắt buộc (`IoU 3D`, `Heading Accuracy`) của đề tài.

---

## 3. Tóm tắt thứ tự phối hợp (Ai làm trước → Ai làm sau)
1. **Lâm Anh** nạp dữ liệu mẫu & cố tình tiêm lỗi thử tool → gửi danh sách lỗi/báo nhầm cho **Tiến & Đức** sửa cho ổn định.
2. Khi tool đã ổn định → **Lâm Anh** tạo bài test mù giao cho **Thanh Tùng** đo *nhanh hơn / giảm mấy vòng Rework*; cùng lúc **Trung Hiếu** chạy máy đo *Precision/Recall, IoU 3D & Heading Accuracy*.
3. Cả 3 bạn điền kết quả vào `docs/report/` và cập nhật trạng thái lên [Google Sheet tiến độ chung](https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing) → **Tiến & Đức** đưa số liệu thật lên Slide và Demo trước Mentor.
