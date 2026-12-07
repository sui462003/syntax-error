# Kịch bản Demo — Tool QC Cuboid 3D (N2-04C)

> **Thời lượng dự kiến:** 5 – 7 phút  
> **Đối tượng:** Mentor, Reviewer, Đội gán nhãn 3D (Annotator & QC)  
> **Môi trường demo:** CVAT (`localhost:8080` hoặc `cvat.edufun.ai`) đã cài Chrome Extension **QC Cuboid 3D (v0.2.8)** và mở sẵn 1 job 3D LiDAR có dữ liệu PCD + một số lỗi điển hình.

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
- **10 bộ kiểm tra đồng bộ:**
  - **4 lỗi lõi (N2-04C):** `few_points`, `bad_size`, `overlap`, `heading`.
  - **1 lỗi hình học LiDAR mở rộng:** `floating_box` (ước lượng mặt phẳng đường từ đám mây điểm).
  - **5 lỗi theo Guideline V1:** `taxonomy`, `out_of_range`, `size_consistency`, `trajectory`, `attributes`.

---

## Phần 3 — Demo trực tiếp trên CVAT (~3.5 phút)

### Cảnh 1: Khởi động nhanh từ danh sách Jobs hoặc trong Workspace 3D
- **Thao tác:**
  - *(Tùy chọn)* Mở trang `/jobs` trên CVAT → bấm menu `⋯` của một job → chỉ vào mục **QC job** để cho thấy có thể quét nhanh cả job mà không cần mở từng frame trước.
  - Mở vào giao diện gán nhãn 3D (`/tasks/X/jobs/Y`) → bấm nút **QC 3D** ở góc phải dưới (hoặc dùng phím tắt đã cấu hình).
- **Lời dẫn:**
  > "Panel QC 3D mở nổi ngay trên màn hình làm việc, có thể kéo góc trên-trái để phóng to/thu nhỏ tùy màn hình."

### Cảnh 2: Chạy QC toàn job với 10 bộ kiểm tra & 4 Web Worker LiDAR
- **Thao tác:**
  - Chọn profile mặc định **`guideline_3d_cuboid_v1`**.
  - Bật tùy chọn **Dùng dữ liệu LiDAR (tải PCD)**.
  - Bấm **▶ Chạy QC**.
- **Điểm nhấn cần chỉ trên màn hình:**
  - Thanh tiến độ hiển thị kết quả từng frame theo thời gian thực (nhờ pool **4 Web Worker** xử lý song song đám mây điểm PCD mà không làm đơ giao diện CVAT).
  - Bảng tổng hợp số lượng lỗi theo từng loại (chip màu lọc nhanh) và dòng thống kê **Box lơ lửng**.
- **Lời dẫn:**
  > "Dữ liệu LiDAR được tải theo chunk và giải mã song song trên 4 Web Worker. Chỉ mất vài giây để quét toàn bộ job theo đủ 10 bộ kiểm tra."

### Cảnh 3: Lọc lỗi & "Soi 3D" không reload trang
- **Thao tác:**
  - Bấm vào một chip loại lỗi (ví dụ `heading` hoặc `bad_size` hoặc `floating_box`) để lọc.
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



3. Lệnh qccuboid benchmark của Trung Hiếu thực chất chạy 4 bước gì?

Để dễ hình dung, máy tính tự động làm một vòng khép kín (và lặp lại 10 lần ngẫu nhiên --seeds 10 để lấy trung bình cho khách quan):

- Lấy đáp án chuẩn (Ground Truth): Dùng job nuScenes sạch (đã kiểm kỹ) làm đáp án đúng 100%.
- Tự động "phá hỏng" (inject_errors): Giả lập một người gán nhãn vẽ lỗi (kéo méo kích thước, xoay ngược 180°, tạo box chồng nhau, dịch ra vùng ít điểm...) → đo IoU 3D & Heading Accuracy TRƯỚC khi dùng tool (lúc này tụt xuống thấp).
- Chạy tool QC quét bản bị lỗi: Đối chiếu danh sách lỗi tool báo với danh sách lỗi máy vừa tiêm ở Bước 2 → tính ra Precision và Recall.
- Sửa theo gợi ý của tool (apply_fixes): Áp dụng gợi ý sửa của tool (kẹp lại kích thước, xoay lại +180°, xóa box chồng dư...) → đo lại IoU 3D & Heading Accuracy SAU khi dùng tool để chứng minh chất lượng hộp 3D phục hồi tăng mạnh trở lại gần mức chuẩn.

Tóm gọn 1 câu để trả lời Mentor về phần của Trung Hiếu:
"Benchmark lấy dữ liệu nuScenes chuẩn, tự động tiêm lỗi ngẫu nhiên qua 10 lần chạy để đo độ tin cậy của tool (Precision/Recall), sau đó áp dụng gợi ý sửa của tool để chứng minh IoU 3D và Heading Accuracy tăng rõ rệt từ lúc bị lỗi lên sau khi sửa."

---

## Phụ lục Kỹ thuật — Giải thích lệnh `qccuboid check` & Báo cáo tự sinh (`<name>_report.md`)

### 1. Lệnh `qccuboid check` làm gì? (Khác gì với `benchmark`?)
- **Khác biệt cốt lõi:**
  - **`check`** quét **dữ liệu thật nguyên trạng** trên CVAT để tìm ra các lỗi đang tồn tại (hoặc kiểm tra độ sạch của Ground Truth và phát hiện ngưỡng báo nhầm — đây là việc Trung Hiếu làm ở Giai đoạn 2).
  - **`benchmark`** tự động **tiêm lỗi giả** vào dữ liệu sạch để chấm điểm chính công cụ (Precision/Recall, IoU 3D, Heading Accuracy).
- **Quy trình 5 bước khi chạy `python -m qccuboid check --job <ID> --pcd --pose <pose.json>`:**
  1. **Nạp bộ luật (`--rules`):** Đọc file JSON cấu hình (mặc định `rules/default(nuscene).json`).
  2. **Tải dữ liệu chỉ đọc (`GET`) từ CVAT:** Lấy toàn bộ annotation (`tracks` + `shapes`), danh sách `labels`, và tải đám mây điểm LiDAR `.pcd` của từng frame (khi bật `--pcd`).
  3. **Nội suy track giữa các keyframe:** Nội suy tuyến tính vị trí/kích thước/góc xoay giữa các keyframe cùng `track_id` để tính vận tốc và đếm điểm chính xác, nhưng mặc định chỉ báo lỗi tại keyframe.
  4. **Quy đổi tọa độ thế giới (nếu có `--pose`):** Dùng `translation` và `rotation` trong `pose.json` để trừ chuyển động của xe ego, giúp kiểm tra `heading` chính xác mà không báo nhầm xe đứng yên/chậm thành đi lùi.
  5. **Chạy toàn bộ bộ kiểm tra & xuất 3 file báo cáo** vào thư mục `--out` (mặc định `reports/`):
     - `reports/<name>.json` — dữ liệu đầy đủ để máy/script đọc.
     - `reports/<name>.csv` — mở bằng Excel/Google Sheets để lọc từng dòng lỗi.
     - `reports/<name>_report.md` — bản tóm tắt Markdown gọn đẹp để đọc nhanh hoặc dán vào báo cáo Mentor.

### 2. Giải thích từng số liệu trong file báo cáo `<name>_report.md` mà `check` tự sinh

#### A. Phần thông tin cấu hình (đầu file)
- **`Nguồn dữ liệu` / `Profile`:** Cho biết đang quét job nào trên CVAT và dùng bộ luật nào (`default(nuscene)` hay `guideline_3d_cuboid_v1`).
- **`Tổng cuboid kiểm tra`:** Tổng số hộp 3D được đưa qua engine (gồm cả hộp nội suy dọc theo track nếu có).
- **`Đếm điểm LiDAR (PCD)` (`Có` / `Không`):** Chỉ khi là `Có` (`--pcd`) thì 2 bộ kiểm tra phụ thuộc đám mây điểm là `few_points` và `floating_box` mới hoạt động.
- **`Dùng Pose JSON` (`Có` / `Không`):** `Có` nghĩa là `heading` đang kiểm trong hệ tọa độ mặt đất cố định (chính xác nhất trên nuScenes); `Không` nghĩa là đang dùng phương án dự phòng bù ego-motion bằng `median`.
- **`Tổng số cảnh báo`:** Tổng số lỗi phát hiện trên toàn job (hoặc trên 1 frame nếu dùng `--frame`). Khi chạy trên job GT sạch để kiểm định ngưỡng, con số này càng nhỏ thì tỷ lệ báo nhầm (False Positive) càng thấp.

#### B. Mục 1 — Bảng tóm tắt theo loại lỗi (`by_type`)
- Thống kê số lượng cảnh báo của từng mã lỗi (`few_points`, `bad_size`, `overlap`, `heading`, `floating_box`, ...), sắp xếp từ nhiều đến ít.
- **Cách đọc khi demo/review:** Nhìn vào dòng nhiều nhất để biết ngay job đang dính nhóm lỗi nào (hoặc khi chạy trên GT sạch thì nhận ra ngay ngưỡng nào đang bị gắt — ví dụ `heading` tăng vọt khi thiếu `--pose`, hay `overlap` tăng do thiếu cặp ngoại lệ `["trailer", "truck"]`).

#### C. Mục 2 — Phân bổ theo mức độ (`by_severity`) & theo class (`by_class`)
- **Theo mức độ nghiêm trọng:**
  - **`high` (Nghiêm trọng — ưu tiên sửa trước):** Hộp rỗng `0 điểm` LiDAR, kích thước lệch ≥ 50%, hai hộp chồng nặng `IoU ≥ 0.50`, ngược hướng 180°, sai `taxonomy`, hoặc tái sử dụng `track_id` sau `outside`.
  - **`medium` (Cảnh báo vừa):** Thiếu điểm LiDAR (> 0 nhưng dưới ngưỡng), kích thước lệch nhẹ, chồng nhẹ (`0.05 < IoU < 0.50`), `floating_box` (> `0.35 m`), đảo hướng / nhảy yaw, `occluded` > 6 frame.
  - **`low` (Nhẹ):** Vượt tầm xa `out_of_range` dưới 10% ngưỡng cho phép.
- **Theo class (`by_class`):** Cho biết loại đối tượng nào bị cảnh báo nhiều nhất (`car`, `truck`, `trailer`, `pedestrian`...) để khoanh vùng nhanh nguyên nhân.

#### D. Mục 3 — Bảng chi tiết cảnh báo (50 dòng đầu; đầy đủ xem `.csv` / `.json`)
- **`Frame`:** Số khung hình trên CVAT để nhảy tới kiểm tra trực tiếp.
- **`Shape / Track`:** Mã hộp (`#shape_id`) và mã chuỗi (`track #track_id`) để định vị đúng đối tượng trong sidebar Objects.
- **`Class` / `Loại` / `Mức độ` / `Mô tả`:** Lý do cụ thể kèm con số đo thực tế từ thuật toán (ví dụ: số điểm đo được vs ngưỡng cần, giá trị `IoU 3D`, khoảng hở đáy `gap_m`, góc lệch `yaw`).

> **Tóm gọn 1 câu để trả lời Mentor về lệnh `check`:**  
> *"Lệnh `check` tải nguyên trạng nhãn 3D và LiDAR từ CVAT theo chế độ chỉ đọc, chạy toàn bộ bộ kiểm tra theo profile (có hỗ trợ `--pose` để chống báo nhầm hướng) rồi tự xuất báo cáo JSON, CSV và Markdown chỉ rõ lỗi gì, mức độ nào, nằm ở frame và track nào."*
