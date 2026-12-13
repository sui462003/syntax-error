# Giải thích các Nút bấm & Thông số trên Tool QC Cuboid 3D

Tài liệu tra cứu nhanh ý nghĩa và cách dùng các nút bấm, tùy chọn và thông số kỹ thuật xuất hiện trong Extension **QC Cuboid 3D**.

---

## 1. Giải thích 6 mục quan trọng thường gây khó hiểu

### 1.1. `Org` (Organization)
- **Là gì?** Mã tên viết tắt (*slug*) của tổ chức (Organization) trên hệ thống CVAT (ví dụ: `cohort-5a` trên `https://cvat.edufun.ai/?org=cohort-5a`).
- **Chức năng:** CVAT online phân quyền dữ liệu theo từng Organization. Khi extension gọi API đọc annotation và LiDAR (`GET /api/jobs/...`), nó phải đính kèm `?org=<slug>` thì server mới cho phép đọc.
- **Khi nào cần điền?**
  - Trên **CVAT online (`cvat.edufun.ai`)**: tool thường tự lấy từ thanh địa chỉ URL; nếu ô trống và báo lỗi `403 / 404`, hãy điền đúng slug tổ chức (ví dụ `cohort-5a`).
  - Trên **CVAT local (`localhost:8080`)**: thường để trống (trừ khi bạn có tạo Organization riêng).

---

### 1.2. `Báo cả frame nội suy` (`report_interpolated`)
- **Là gì?** Trong CVAT 3D, một vật thể di chuyển (`track`) thường chỉ được người gán nhãn chỉnh tay ở một số frame chính gọi là **keyframe**; các frame ở giữa sẽ được CVAT tự động tính tuyến tính — gọi là **frame nội suy (interpolated frame)**.
- **Chức năng:**
  - **Khi TẮT (mặc định — nên dùng):** Tool vẫn dùng các frame nội suy để tính vận tốc và quỹ đạo cho chính xác, nhưng **chỉ hiển thị lỗi tại các keyframe** để danh sách lỗi gọn gàng (tránh việc 1 xe sai kích thước ở 2 keyframe mà bị báo lặp lại 40 lần ở 40 frame giữa).
  - **Khi BẬT:** Tool báo lỗi trên **tất cả mọi frame**, kể cả các frame CVAT tự nội suy. Hữu ích khi bạn muốn soi kỹ xem giữa 2 keyframe có đoạn nào bị trôi khỏi đám mây điểm LiDAR hoặc bị lơ lửng không.

---

### 1.3. `Nhập pose JSON` và `Gỡ pose`
- **Bối cảnh:** Trong CVAT 3D, tọa độ `(x, y, z)` của mọi cuboid đều được đặt trong **hệ tọa độ của cảm biến LiDAR gắn trên xe thu thập dữ liệu (xe ego)** — tức là gốc tọa độ `(0, 0, 0)` luôn di chuyển và xoay theo xe ego.
- **`Nhập pose JSON` là gì?**
  - Là nút cho phép nạp file `.json` chứa **tư thế (pose)** của cảm biến LiDAR ở từng frame (gồm vị trí `translation: [x, y, z]`, góc quay `rotation` dạng quaternion, mốc thời gian `time_s`, và tên `scene`).
  - **Chức năng:** Khi có file pose, tool sẽ chuyển đổi tọa độ cuboid từ hệ LiDAR gắn trên xe sang **hệ tọa độ thế giới cố định (world frame)** trước khi kiểm tra hướng (`heading`).
  - **Lợi ích:** Tính vận tốc và hướng di chuyển **chính xác tuyệt đối** ngay cả khi xe ego đang cua gấp, tăng/giảm tốc hoặc chạy song song với xe khác; đồng thời nhận biết ranh giới giữa các `scene` khác nhau để không tính nhầm vận tốc nối từ cuối scene này sang đầu scene kia.
- **`Gỡ pose` là gì?**
  - Xóa file pose đã nạp cho job hiện tại để tool quay lại chế độ kiểm tra thông thường (không dùng pose). Sau khi bấm **Gỡ pose**, bấm **Chạy QC** để cập nhật lại kết quả.
- **Nếu không có file pose thì sao?** Hoàn toàn bình thường — bạn cứ để *"Chưa có pose"*, tool vẫn kiểm tra hướng và quỹ đạo được bình thường trên tọa độ LiDAR cục bộ.

---

### 1.4. `Bù ego khi kiểm quỹ đạo` (`heading.ego_motion`: `median` | `none`)
- **Là gì?** Là kỹ thuật ước lượng và trừ bớt chuyển động của chính xe thu thập dữ liệu (xe ego) **khi không có file pose JSON**.
- **Ví dụ dễ hiểu:** Giả sử xe ego đang chạy thẳng về phía trước `10 m/s`. Một chiếc xe đang **đứng yên bên lề đường** nếu nhìn từ cảm biến LiDAR gắn trên xe ego sẽ trông như đang *chạy lùi về phía sau `10 m/s`*. Nếu không bù chuyển động ego, tool có thể hiểu nhầm xe đứng yên đó đang đi ngược chiều hoặc chạy sai tốc độ!
- **2 chế độ hoạt động:**
  - **`median` (mặc định — khuyên dùng cho dữ liệu xe chạy ngoài đường như nuScenes):** Tool lấy **trung vị (median)** vận tốc của tất cả các xe trong cùng frame để ước lượng chuyển động của xe ego (khi frame có từ 3 xe trở lên), rồi trừ đi trước khi kiểm tra quỹ đạo (`trajectory`).
  - **`none`:** Không trừ chuyển động ego — dùng vận tốc thô trong hệ LiDAR. Chỉ nên chọn khi cảm biến LiDAR gắn cố định một chỗ (không di chuyển) hoặc cảnh quá ít xe khiến ước lượng trung vị bị lệch.

---

### 1.5. `IoU tối đa` (`overlap.max_iou`)
- **IoU 3D là gì?** Viết tắt của **Intersection over Union 3D** = *(Thể tích phần giao nhau của 2 hộp 3D) / (Thể tích phần hợp của 2 hộp 3D)*. Giá trị nằm trong khoảng `0.0` (không chạm nhau) đến `1.0` (trùng khít 100%).
- **Chức năng của `IoU tối đa`:** Là ngưỡng tối đa cho phép hai cuboid khác `track_id` chồng lên nhau trong cùng một frame. Nếu vượt quá ngưỡng này, tool sẽ báo lỗi **`overlap` (Chồng nhau)**.
  - Mặc định `0.05` (tức phần giao nhau vượt quá **5%** là báo cảnh báo `medium`; nếu vượt `high_iou = 0.50`, tức 50%, sẽ báo nghiêm trọng `high` vì khả năng cao bị vẽ trùng 2 box lên cùng 1 vật).
  - Nếu 2 class được phép chồng nhau (ví dụ `pedestrian` ngồi trên `bicycle` trong profile `default`), hãy khai báo ở ô **`Cặp cho phép chồng`** (`allowed_pairs`).

---

## 2. Tra cứu nhanh các thông số khác trong tab *Quản lý Profile*

| Thông số | Ý nghĩa ngắn gọn |
|---|---|
| **Bước frame (s)** (`dt_seconds`) | Khoảng thời gian giữa 2 frame liên tiếp (nuScenes chuẩn là `0.5 s`, tức 2 Hz). Dùng để quy đổi quãng đường giữa 2 frame thành vận tốc (`m/s`) và tốc độ xoay (`°/s`). |
| **KC tham chiếu (m)** (`ref_distance`) | Khoảng cách chuẩn (mặc định `20 m`) mà tại đó hộp cần đủ `min_points` điểm LiDAR. Vật ở xa hơn `20 m` sẽ tự động giảm ngưỡng điểm theo tỉ lệ bình phương khoảng cách (`(ref / d)²`), nhưng không thấp hơn **Điểm sàn tối thiểu** (`min_floor`). |
| **Bỏ qua khi occluded** (`skip_occluded`) | Không báo lỗi ít điểm LiDAR cho các hộp đang được đánh dấu bị che khuất (`occluded = true`). |
| **Khoảng hở tối đa (m)** (`floating.max_gap_m`) | Khoảng cách tối đa cho phép giữa đáy hộp và mặt đường LiDAR ước lượng (mặc định `0.35 m`). Chỉ báo **`floating_box`** khi **cả 4 góc đáy** đều cao hơn mặt đường vượt ngưỡng này. |
| **Tự do trục** (`axis_free`) | Bật cho vật thể không phân biệt đầu/đuôi hay trục dài/ngắn cố định theo hướng mũi tên (ví dụ `Barrier` — guideline lấy hướng theo bề ngang). |
| **Lệch track tối đa (%)** (`size_consistency.max_deviation`) | Cho phép kích thước L/W/H của cùng một `track_id` dao động tối đa bao nhiêu % so với trung vị của track (Guideline V1 là `5%`). |
| **Trục đầu xe (mũi tên đỏ)** (`front_axis`) | Quy ước mũi tên đỏ chỉ hướng đầu xe trong CVAT nằm dọc trục cục bộ nào (`+x`, `-x`, `+y`, `-y`). Mặc định CVAT 3D là `+x`. |
| **Góc ngược chiều (°)** (`reverse_angle_deg`) | Góc lệch giữa hướng mũi tên đỏ và hướng di chuyển vượt ngưỡng này (mặc định `135°`) sẽ bị báo ngược hướng. |
| **Góc đảo đột ngột (°)** (`flip_angle_deg`) | Góc yaw giữa 2 keyframe liên tiếp nhảy quá ngưỡng này (mặc định `150°`) sẽ bị báo đảo đầu đột ngột. |
| **Yaw nhảy tối đa (°/s)** (`max_yaw_rate_deg_s`) | Tốc độ quay đầu tối đa hợp lý của xe (mặc định `120 °/s`, tức `60°` mỗi frame `0.5 s`). |
| **Occluded tối đa (frame)** (`max_occluded_frames`) | Số frame liên tiếp tối đa được phép bật `occluded` trước khi phải kết thúc track (Guideline V1 là `6` frame). |
| **Tham chiếu ảnh Cam 2D** (`camera_2d_verify.enabled`) | Mặc định **TẮT** (`false`). Khi bật (và đã nạp `*_calib.json`), tool dùng model `yolo11n.onnx` (có vòng zoom cận cảnh ROI) để tự bỏ qua cảnh báo `few_points` mức `medium` nếu ảnh 2D thấy rõ vật thể cùng nhóm class. **Lỗi nghiêm trọng `0` điểm LiDAR (`high`) luôn giữ nguyên.** |
| **Độ tự tin AI 2D** (`camera_2d_verify.min_conf`) | Ngưỡng confidence tối thiểu của YOLO 2D (mặc định `0.15`, chỉnh được `0.05 – 0.80` trên UI hoặc `--v2d-conf` trên CLI). Giảm xuống để bắt thêm xe xa/bị khuất một phần; tăng lên để kiểm chặt hơn. |
| **Khớp IoU 2D** (`camera_2d_verify.min_iou_2d`) | Ngưỡng chồng khớp diện tích 2D giữa khung cuboid 3D chiếu xuống ảnh (khung cam nét đứt) và khung vật thể AI YOLO phát hiện (khung xanh lá). Mặc định `0.25`, chỉnh được trên UI hoặc `--v2d-iou` trên CLI. |
