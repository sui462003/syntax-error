# Tài liệu Thuật toán Kiểm tra Lỗi — QC Cuboid 3D (N2-04C)

Tài liệu này mô tả chi tiết nguyên lý toán học và thuật toán của toàn bộ **11 bộ kiểm tra** đang chạy trong hệ thống (đồng bộ giữa Python `qccuboid/` và JavaScript `extension/qc_core.js`).

> **Quy ước dữ liệu đầu vào (CVAT 3D Cuboid):**
> Mỗi cuboid trong CVAT lưu dưới dạng mảng 16 số thực: tâm $c = (c_x, c_y, c_z)$, góc xoay $(r_x, r_y, \text{yaw})$ (rad), và kích thước cục bộ $(d_x, d_y, d_z)$ trước khi xoay. Với track có nhiều keyframe, hệ thống nội suy tuyến tính vị trí, kích thước và góc xoay (theo góc ngắn nhất `wrap_angle`) cho các frame ở giữa để tính vận tốc và đếm điểm chính xác, nhưng mặc định chỉ báo lỗi trên keyframe.

---

## Phần A — 4 Bộ Kiểm tra Lõi Bắt buộc (Đề bài N2-04C)

### 1. Quá ít điểm LiDAR bên trong cuboid (`few_points`)
- **Mục đích:** Phát hiện hộp rỗng, hộp vẽ trệch khỏi đám mây điểm, hoặc hộp bị trôi ở frame xa.
- **Bước 1 — Đếm điểm nằm trong hộp xoay 3D (`points_in_box`):**
  Với mỗi điểm LiDAR $p = (p_x, p_y, p_z)$ trong frame, tịnh tiến về tâm hộp $d = p - c$ rồi xoay ngược góc $-\text{yaw}$ về hệ tọa độ cục bộ của cuboid:
  $$x' = d_x \cos(\text{yaw}) + d_y \sin(\text{yaw}), \quad y' = -d_x \sin(\text{yaw}) + d_y \cos(\text{yaw}), \quad z' = d_z$$
  Điểm nằm trong cuboid nếu $|x'| \le \frac{d_x}{2}$, $|y'| \le \frac{d_y}{2}$, và $|z'| \le \frac{d_z}{2}$.
- **Bước 2 — Ngưỡng điểm giảm theo khoảng cách (Inverse-Square Falloff):**
  Do mật độ tia LiDAR thưa dần theo bình phương khoảng cách $d = \sqrt{c_x^2 + c_y^2}$, số điểm tối thiểu cần đạt được tính bằng:
  $$N_{\text{need}} = \max\!\left(\text{min\_floor},\; \left\lceil \text{min\_points}_{\text{class}} \cdot \min\!\left(1,\; \left(\frac{d_{\text{ref}}}{\max(d, 10^{-3})}\right)^2\right) \right\rceil\right)$$
  *(Mặc định $d_{\text{ref}} = 20\text{ m}$, $\text{min\_floor} = 1$).*
- **Quyết định báo lỗi:**
  - Bỏ qua nếu hộp đang bật `occluded` và profile bật `skip_occluded = true`.
  - Nếu $N < N_{\text{need}}$: báo **`high`** nếu $N = 0$ (hộp rỗng hoàn toàn, trừ khi đang occluded thì hạ xuống `medium`), ngược lại báo **`medium`**.

---

### 2. Kích thước L × W × H phi lý theo class (`bad_size`)
- **Mục đích:** Phát hiện cuboid quá to/quá nhỏ so với vật thể thực (ví dụ vẽ `Car` dài 9 m hoặc `Pedestrian` rộng 2 m).
- **Thuật toán:**
  1. Nếu bất kỳ chiều nào $< \text{min\_dim}$ (mặc định `0.05 m`) → báo **`high`** ngay lập tức.
  2. Ánh xạ `(dx, dy)` sang `(Length, Width)` theo `front_axis`:
     - Nếu `front_axis` là `+x` hoặc `-x`: $L = d_x,\; W = d_y$.
     - Nếu `front_axis` là `+y` hoặc `-y`: $L = d_y,\; W = d_x$.
     - Riêng class có **`axis_free = true`** (như `Barrier`): $L = \max(d_x, d_y),\; W = \min(d_x, d_y)$ để không phụ thuộc trục xoay.
  3. Lấy khoảng chuẩn $[lo_0, hi_0]$ theo từng chiều từ bảng kích thước của class, mở rộng thêm sai số cho phép $\text{tol}$ theo nhóm (`Vehicle`: ±5%, `VRU`/`Static`: ±10%):
     $$lo = lo_0 (1 - \text{tol}), \quad hi = hi_0 (1 + \text{tol})$$
  4. Nếu giá trị $v$ nằm ngoài $[lo, hi]$, tính độ lệch tương đối:
     $$\text{off} = \begin{cases} \frac{lo - v}{lo} & \text{nếu } v < lo \\ \frac{v - hi}{hi} & \text{nếu } v > hi \end{cases}$$
  5. Báo **`high`** nếu $\max(\text{off}) \ge \text{high\_if\_off\_by}$ (mặc định `0.5`, tức lệch ≥ 50%), ngược lại báo **`medium`**. Đồng thời sinh gợi ý tự sửa `fix.size` bằng cách kẹp về $[lo_0, hi_0]$.

---

### 3. Hai cuboid chồng nhau quá ngưỡng cho phép (`overlap`)
- **Mục đích:** Phát hiện gán trùng 2 hộp lên cùng một vật thể hoặc hai hộp lấn vào nhau vô lý.
- **Thuật toán tính IoU 3D xoay chính xác (`iou3d`):**
  Xét mọi cặp cuboid $(A, B)$ trong cùng một frame có `track_id` khác nhau và không nằm trong danh sách `allowed_pairs`:
  1. **Lọc nhanh bằng đường tròn ngoại tiếp 2D (Bounding Circle Rejection):**
     Tính bán kính $r_A = \frac{1}{2}\sqrt{d_{xA}^2 + d_{yA}^2}$, $r_B = \frac{1}{2}\sqrt{d_{xB}^2 + d_{yB}^2}$. Nếu khoảng cách 2 tâm theo $(x, y)$ lớn hơn $r_A + r_B$ → $\text{IoU} = 0$ (bỏ qua ngay).
  2. **Tính phần giao theo trục cao $Z$:**
     $$z_{\text{inter}} = \min\!\left(c_{zA} + \frac{d_{zA}}{2},\; c_{zB} + \frac{d_{zB}}{2}\right) - \max\!\left(c_{zA} - \frac{d_{zA}}{2},\; c_{zB} - \frac{d_{zB}}{2}\right)$$
     Nếu $z_{\text{inter}} \le 0$ → $\text{IoU} = 0$.
  3. **Tính diện tích giao nhau của 2 hình chữ nhật xoay trên mặt phẳng BEV (Bird's-Eye View):**
     Chiếu 4 đỉnh của $A$ và $B$ lên mặt phẳng $(x, y)$, dùng **thuật toán cắt đa giác Sutherland–Hodgman** để tìm đa giác giao, rồi tính diện tích $S_{\text{inter}}$ bằng **công thức Shoelace**.
  4. **Tính IoU 3D:**
     $$V_{\text{inter}} = S_{\text{inter}} \cdot z_{\text{inter}}, \quad \text{IoU}_{3D} = \frac{V_{\text{inter}}}{V_A + V_B - V_{\text{inter}}}$$
- **Quyết định báo lỗi:** Nếu $\text{IoU}_{3D} > \text{max\_iou}$ (mặc định `0.05`), báo **`high`** khi $\text{IoU}_{3D} \ge \text{high\_iou}$ (`0.50`, gợi ý xóa box dư), ngược lại báo **`medium`**.

---

### 4. Hướng cuboid ngược chiều di chuyển hoặc nhảy góc bất thường (`heading`)
- **Mục đích:** Phát hiện mũi tên đỏ chỉ ngược đuôi xe (lệch ~180°), lật hướng đột ngột ở một frame, hoặc góc yaw xoay nhanh phi vật lý.
- **Bước 1 — Vector hướng đầu xe (`front_vector`):**
  Từ góc `yaw` và quy ước `front_axis` (`+x` mặc định), tính vector đơn vị chỉ hướng đầu xe: $h = (\cos \text{yaw}, \sin \text{yaw})$.
- **Bước 2 — Có 2 chế độ kiểm tra tùy ngữ cảnh:**
  - **Chế độ chuẩn (Python CLI & khi chạy không dùng pose):**
    1. *Ước lượng vận tốc & bù chuyển động xe ego (`track_velocities`):* Với mỗi track, tính vận tốc thô bằng sai phân trung tâm giữa frame trước và frame sau. Khi `ego_motion = "median"` và frame có ≥ 3 xe, lấy **trung vị (median)** vector vận tốc các xe làm ước lượng chuyển động xe ego rồi trừ đi.
    2. *Kiểm ngược chiều di chuyển:* Nếu tốc độ $v \ge \text{min\_speed\_mps}$ (`1.0 m/s`) và góc giữa $h$ và vector vận tốc $v$ vượt `reverse_angle_deg` (`135°`) → báo **`high`** (gợi ý xoay `yaw + π`).
    3. *Kiểm đảo hướng / nhảy yaw giữa 2 keyframe liên tiếp:* Tính độ lệch góc ngắn nhất $\Delta\theta = |\text{wrap}(\text{yaw}_2 - \text{yaw}_1)|$. Nếu $\Delta\theta > \text{flip\_angle\_deg}$ (`150°`) → báo đảo hướng (`medium`); nếu $\Delta\theta > 30°$ và tốc độ xoay $\frac{\Delta\theta}{\Delta t} > \text{max\_yaw\_rate\_deg\_s}$ (`120°/s`) → báo yaw nhảy (`medium`).
  - **Chế độ nâng cao trên Extension khi có Pose JSON (`checkTrackHeading`):**
    1. Biến đổi tâm và vector đầu xe (kể cả độ nghiêng $r_x, r_y$) bằng phép xoay Quaternion và tịnh tiến `translation` từ file Pose JSON sang **hệ tọa độ thế giới cố định**, đồng thời tự ngắt đoạn tại ranh giới `scene`, `outside`, `occluded` hoặc khoảng trống thời gian $> 2\Delta t$.
    2. *Phát hiện khung lật/nhảy góc đơn lẻ (3-keyframe outlier):* Nếu 2 keyframe trước và sau lệch nhau $\le 30°$ (ổn định) nhưng keyframe ở giữa lệch vượt `150°` hoặc tốc độ xoay vượt ngưỡng → báo lỗi chính xác vào đúng keyframe bị lật.
    3. *Phát hiện ngược chiều bền vững:* Chỉ báo ngược chiều khi một xe có **ít nhất 3 keyframe liên tiếp** đều di chuyển $\ge 1.0\text{ m/s}$ và lệch hướng $> 135°$ trong hệ tọa độ cố định, giúp giảm tối đa cảnh báo giả khi xe đứng yên hoặc rẽ chậm.

---

## Phần B — Bộ Kiểm tra Hình học 3D Mở rộng

### 5. Box lơ lửng so với mặt đường (`floating_box`)
- **Mục đích:** Phát hiện cuboid bị đặt cao lơ lửng trên không (không chạm mặt đường LiDAR).
- **Thuật toán 5 bước:**
  1. **Tính 4 góc đáy thực trong 3D** (có tính cả góc nghiêng $r_x, r_y$ và `yaw`).
  2. **Lấy điểm LiDAR vùng lân cận quanh box** (mở rộng thêm `1.4 m` mỗi chiều xung quanh đáy box) và **loại bỏ toàn bộ điểm nằm bên trong các cuboid khác** cùng frame để không nhận nhầm xe khác thành mặt đường.
  3. **Chia lưới mặt đất ô `0.5 m × 0.5 m`:** Trong mỗi ô lưới, sắp xếp các điểm theo độ cao $z$ tăng dần và chọn **phân vị 25%** (`index = (len - 1) // 4`) làm điểm đại diện mặt đường (giúp loại bỏ đồng thời cả điểm thân vật ở trên lẫn điểm nhiễu/ổ gà ở quá sâu bên dưới).
  4. **Khớp mặt phẳng đường bằng RANSAC tất định (`_estimate_ground`):**
     - Chạy tối đa 96 vòng lấy mẫu 3 ô lưới bằng bộ sinh số giả ngẫu nhiên LCG cố định (`seed = 0x9e3779b9` để Python và JS ra kết quả giống nhau 100%).
     - Khớp mặt phẳng $z = a x + b y + c$ bằng bình phương tối thiểu; loại mặt phẳng có độ dốc $\sqrt{a^2 + b^2} > 0.6$.
     - Đếm số ô inlier có sai số $|z - (ax + by + c)| \le 0.1\text{ m}$; yêu cầu đạt tối thiểu $\max(6, \lceil 0.55 \cdot n_{\text{cells}} \rceil)$ và phủ đủ rộng quanh box (`span_x`, `span_y`). Khớp tinh lại mặt phẳng trên toàn bộ ô inlier tốt nhất.
     - Ưu tiên dùng vòng điểm *quanh box*; nếu không đủ điểm mới kết hợp thêm điểm *dưới đáy box*.
  5. **Đo khoảng hở 4 góc đáy:** Tính $\text{gap}_k = z_{\text{corner}, k} - z_{\text{road}}(x_k, y_k)$ cho cả 4 góc đáy. Nếu **khoảng hở nhỏ nhất** $\min_k(\text{gap}_k) > \text{max\_gap\_m}$ (mặc định `0.35 m`) — tức cả 4 góc đều lơ lửng — báo **`medium`**.

### 6. Box nghiêng so với mặt đường (`tilted_box`)
- **Mục đích:** Phát hiện box bị nghiêng hoặc lật so với nền tại vị trí đó, kể cả khi mặt đường dốc.
- **Đo cùng nền với `floating_box`:** Dùng chung kết quả fit mặt đường LiDAR cục bộ, không chạy RANSAC lần thứ hai cho cùng box. Với mặt phẳng $z = ax + by + c$, pháp tuyến đơn vị là $n = (-a, -b, 1) / \sqrt{a^2 + b^2 + 1}$.
- **Đo hướng đứng của box:** Biến đổi trục Z cục bộ của box bằng đầy đủ góc Euler CVAT $(r_x, r_y, yaw)$ theo cùng quy ước với phép tính góc đáy. Sau đó tính $\theta = \cos^{-1}(\operatorname{clamp}(u_{box} \cdot n, -1, 1))$ theo độ. Không lấy trị tuyệt đối tích vô hướng để giữ khả năng phát hiện box lộn ngược.
- **Ngưỡng mặc định:** $\theta \ge 10^\circ$ báo **`medium`**; $\theta \ge 25^\circ$ báo **`high`**. Hai ngưỡng cấu hình riêng trong profile (`tilt.warning_deg`, `tilt.high_deg`).
- **Phân biệt với yaw:** Quay 180° quanh trục đứng không đổi độ nghiêng và tiếp tục thuộc check `heading`; nghiêng 90° hoặc lật ngược 180° quanh trục ngang sẽ có góc lớn và báo `high`.
- **Thiếu nền tin cậy:** Bỏ qua box và không tính là đã qua kiểm tra. Báo cáo tách riêng `tiltStats.missingPcd` (không có PCD), `tiltStats.noGround` (có PCD nhưng không fit được nền đủ tin cậy) và `tiltStats.invalidBox` (hình học box không hợp lệ). Extension đưa số này vào dòng trạng thái QC hiện có và JSON export; Python CLI ghi trong `meta.ground_checks.tilt`.

---

## Phần C — 5 Bộ Kiểm tra theo 3D Cuboid Annotation Guideline V1

| # | Mã lỗi | Thuật toán chi tiết |
|---|---|---|
| 7 | **`taxonomy`** | Chuẩn hóa tên label (`norm()` — chữ thường, đổi khoảng trắng/gạch ngang thành `_`) rồi tra bảng alias trong `rules/*.json`. Nếu không khớp class chuẩn nào → báo **`high`**. |
| 8 | **`out_of_range`** | Tính khoảng cách ngang $d = \sqrt{c_x^2 + c_y^2}$ từ gốc LiDAR đến tâm hộp. So với `max_range_m` của nhóm (`Vehicle` ≤ 50 m, `VRU` ≤ 40 m, `Static` ≤ 30 m). Báo **`medium`** nếu vượt quá 10% ngưỡng, ngược lại **`low`**. |
| 9 | **`size_consistency`** | Gom tất cả keyframe thuộc cùng `track_id` (từ 2 keyframe trở lên), tính kích thước **trung vị (median)** $(\tilde{L}, \tilde{W}, \tilde{H})$ của track. Với mỗi keyframe, nếu bất kỳ chiều nào lệch quá `max_deviation` (±5%) so với trung vị → báo **`medium`** (hoặc **`high`** nếu lệch ≥ 3× ngưỡng, tức ≥ 15%). |
| 10 | **`trajectory`** | Dùng vận tốc đã bù ego từ `track_velocities`. Nếu tốc độ $\|v\| > \text{max\_speed\_mps}$ của class (vd `Car` > 40 m/s, `Pedestrian` > 4 m/s, `Barrier` > 1.5 m/s) → báo **`high`** nếu vượt 1.5× giới hạn, ngược lại **`medium`**. |
| 11 | **`attributes`** | Kiểm tra 3 luật trên dữ liệu thô & track đã nội suy: (1) Bật đồng thời `occluded` và `outside` trên cùng 1 shape → `medium`; (2) Chuỗi frame `occluded` liên tiếp dài hơn `max_occluded_frames` (`6` frame) → `medium`; (3) Cùng `track_id` đã bật `outside` ở frame trước nhưng lại xuất hiện lại ở frame sau (tái sử dụng ID) → **`high`**. |
