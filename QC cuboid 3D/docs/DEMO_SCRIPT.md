# Kịch bản Demo — Tool QC Cuboid 3D (N2-04C)

> **Thời lượng dự kiến:** 5 – 7 phút  
> **Đối tượng:** Mentor, Reviewer, Đội gán nhãn 3D (Annotator & QC)  
> **Môi trường demo:** CVAT (`localhost:8080` hoặc `cvat.edufun.ai`) đã cài Chrome Extension **QC Cuboid 3D (v0.3.0)** và mở sẵn 1 job 3D LiDAR có dữ liệu PCD + một số lỗi điển hình.

---

## Phần 1 — Đặt vấn đề: Nỗi đau của người QC & Annotator 3D (~1.5 phút)

### Lời dẫn gợi ý
> "Khi làm việc với dữ liệu gán nhãn 3D LiDAR (dạng nuScenes, 32 tia, chu kỳ `0.5 s`/frame), một job thường có hàng chục frame và hàng trăm cuboid. Dù team đã có bộ **3D Cuboid Annotation Guideline V1** rất chi tiết, quá trình gán nhãn và QC thủ công bằng mắt thường vẫn gặp 4 nỗi đau lớn:"

1. **Lỗi ẩn trong không gian 3D mà mắt thường rất dễ bỏ sót:**
   - **Box lơ lửng (`floating_box`):** Nhìn từ góc Bird's-Eye View (nhìn từ trên xuống) thấy box bao xe rất đẹp, nhưng khi xoay ngang lại mới phát hiện cả đáy box đang hở trên mặt đường vài chục cm.
   - **Ngược hướng (`heading`):** Quên xoay mũi tên đỏ (`+x`) theo chiều xe chạy. Về mặt hình khối, box vẫn khớp xe (IoU 3D vẫn cao), nhưng mô hình AI học sai hoàn toàn hướng di chuyển.
   - **Hộp rỗng / ít điểm (`few_points`):** Ở frame xa hoặc khi track bị nội suy trôi, box không còn chứa đủ điểm LiDAR bên trong.
2. **Quá tải trí nhớ với hàng loạt quy tắc Guideline V1:**
   - Nhớ bảng kích thước `L × W × H` cho 8 class kèm sai số (±5% với `Vehicle`, ±10% với `VRU`/`Static`).
   - Nhớ phạm vi khoảng cách tối đa (`Vehicle ≤ 50 m`, `VRU ≤ 40 m`, `Static ≤ 30 m`).
   - Kiểm tra độ đồng nhất kích thước `±5%` giữa các keyframe trong cùng một `track_id`, hoặc phát hiện `occluded` kéo dài quá 6 frame, tái sử dụng `track_id` sau khi đã `outside`.
3. **Chi phí kiểm tra và vòng trả lại (Rework rounds) cao:**
   - Người QC phải lướt từng frame, đo thủ công từng chiều, rồi ghi chú lỗi gửi lại cho Annotator sửa — dễ dẫn đến sót lỗi, trả đi trả lại nhiều vòng.
4. **Rào cản hạ tầng trên CVAT online:**
   - Trên môi trường thực tế như `cvat.edufun.ai`, người làm nhãn không có quyền export/import XML/JSON để chạy script ngoài. Mọi công cụ hỗ trợ cần chạy **trực tiếp trên trình duyệt** và đảm bảo **chỉ đọc (an toàn tuyệt đối, không tự ý sửa dữ liệu)**.

### Câu chuyển tiếp vào giải pháp
> "Để giải quyết các nỗi đau này, tụi em xây dựng **QC Cuboid 3D** — một Chrome Extension kết hợp engine Python dùng chung bộ luật chuẩn hóa (`rules/*.json`), cho phép kiểm tra tự động **10 loại lỗi** ngay trên giao diện CVAT chỉ với một cú click."

---

## Phần 2 — Giới thiệu nhanh giải pháp (~0.5 phút)

- **Chạy trực tiếp trên CVAT:** Tích hợp nút **QC 3D** ở góc phải dưới và nút **QC job** ngay trong menu `⋯` của trang `/jobs`.
- **An toàn tuyệt đối:** Extension hoạt động ở chế độ **chỉ đọc (`GET`)**, xử lý hoàn toàn trên trình duyệt của người dùng.
- **11 bộ kiểm tra đồng bộ:**
  - **4 lỗi lõi (N2-04C):** `few_points`, `bad_size`, `overlap`, `heading`.
  - **2 lỗi hình học LiDAR mở rộng:** `floating_box` (box lơ lửng) và `tilted_box` (so trục đứng của box với pháp tuyến mặt đường cục bộ).
  - **5 lỗi theo Guideline V1:** `taxonomy`, `out_of_range`, `size_consistency`, `trajectory`, `attributes`.

---

## Phần 3 — Demo trực tiếp trên CVAT (~3.5 phút)

### Cảnh 1: Khởi động nhanh từ danh sách Jobs hoặc trong Workspace 3D
- **Thao tác:**
  - *(Tùy chọn)* Mở trang `/jobs` trên CVAT → bấm menu `⋯` của một job → chỉ vào mục **QC job** để cho thấy có thể quét nhanh cả job mà không cần mở từng frame trước.
  - Mở vào giao diện gán nhãn 3D (`/tasks/X/jobs/Y`) → bấm nút **QC 3D** ở góc phải dưới (hoặc dùng phím tắt đã cấu hình).
- **Lời dẫn:**
  > "Panel QC 3D mở nổi ngay trên màn hình làm việc, có thể kéo góc trên-trái để phóng to/thu nhỏ tùy màn hình."

### Cảnh 2: Chạy QC toàn job với 11 bộ kiểm tra & 4 Web Worker LiDAR
- **Thao tác:**
  - Chọn profile mặc định **`guideline_3d_cuboid_v1`**.
  - Bật tùy chọn **Dùng dữ liệu LiDAR (tải PCD)**.
  - Bấm **▶ Chạy QC**.
- **Điểm nhấn cần chỉ trên màn hình:**
  - Thanh tiến độ hiển thị kết quả từng frame theo thời gian thực (nhờ pool **4 Web Worker** xử lý song song đám mây điểm PCD mà không làm đơ giao diện CVAT).
  - Chip lọc lỗi, gồm **Box nghiêng**; xem dòng trạng thái QC để biết box nào chưa kiểm được do thiếu PCD hoặc nền không tin cậy.
- **Lời dẫn:**
  > "Dữ liệu LiDAR được tải theo chunk và giải mã song song trên 4 Web Worker. QC dùng mặt đường cục bộ để tìm cả box lơ lửng lẫn box nghiêng, bên cạnh các bộ kiểm tra nhãn còn lại."

### Cảnh 3: Lọc lỗi & "Soi 3D" không reload trang
- **Thao tác:**
  - Bấm vào một chip loại lỗi (ví dụ `heading`, `bad_size`, `floating_box` hoặc `tilted_box`) để lọc.
  - **Ấn đúp vào một thẻ lỗi** (hoặc bấm nút **Soi 3D**).
- **Điểm nhấn cần chỉ trên màn hình:**
  - CVAT tự động nhảy tới đúng frame chứa lỗi, kích hoạt cuboid trên canvas 3D, đồng thời cuộn và **nháy đỏ** mục tương ứng ở sidebar Objects — **toàn bộ diễn ra tức thì, không reload trang**.
- **Lời dẫn:**
  > "Thay vì phải tự dò frame và tìm `track_id`, người QC chỉ cần ấn đúp. Cầu nối `cvat_bridge` sẽ đưa thẳng camera và vùng chọn tới đúng cuboid lỗi."

### Cảnh 4: Kiểm tra "Live" vị trí chưa lưu (Highlight kỹ thuật)
- **Thao tác:**
  - Chọn một cuboid đang chạm đất bình thường trên canvas 3D.
  - Kéo trục `Z` nâng cuboid lên cao khoảng `0.5 m` (cố tình **chưa bấm Save**).
  - Bấm **▶ Chạy QC** (hoặc lọc theo **Frame hiện tại**).
- **Điểm nhấn cần chỉ trên màn hình:**
  - Tool đọc trực tiếp trạng thái live từ Redux store của CVAT và báo ngay lỗi **`floating_box`** kèm khoảng hở thực tế ở 4 góc đáy.
  - Hạ cuboid về lại mặt đường → chạy lại → lỗi biến mất.
- **Lời dẫn:**
  > "Điểm rất tiện cho Annotator là tool kiểm tra được ngay cả vị trí box **vừa kéo trên canvas trước khi bấm Save**, giúp sửa dứt điểm ngay tại chỗ."

### Cảnh 5: Bỏ qua ngoại lệ, Xuất báo cáo & Quản lý Profile
- **Thao tác:**
  - Bấm **Bỏ qua lỗi** trên một thẻ cảnh báo để ẩn tạm trong lượt QC hiện tại.
  - Bấm xuất báo cáo **JSON / CSV** để lưu log hoặc gửi lại cho team.
  - Chuyển nhanh sang tab **Quản lý Profile** → mở xem bảng class/ngưỡng hoặc nút **Nhập / Xuất JSON**, và tab **Hướng dẫn** (hiển thị rõ các ngưỡng giả định `assumptions`).
- **Lời dẫn:**
  > "Mọi ngưỡng kiểm tra đều không hard-code. Khi dự án đổi guideline, team chỉ cần chỉnh ngay trên tab Quản lý Profile và xuất ra file JSON dùng chung cho cả Extension lẫn Python CLI."

---

## Phần 4 — Kết thúc & Chốt giá trị (~0.5 phút)

- **Lời dẫn chốt:**
  > "Tóm lại, QC Cuboid 3D giúp tự động hóa các kiểm tra lặp lại, phát hiện sớm các lỗi hình học 3D khó thấy bằng mắt thường, giữ đồng bộ quy chuẩn giữa Annotator và QC, từ đó hướng tới giảm số vòng trả lại (rework) và nâng cao chất lượng dữ liệu đầu ra (IoU 3D & Heading Accuracy)."
- **Sẵn sàng cho phần hỏi đáp / review:** Mời mentor/người xem góp ý thêm về ngưỡng kiểm tra hoặc luồng thao tác thực tế.
