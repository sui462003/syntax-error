# Thiết kế: check box nghiêng

## Mục tiêu
Thêm lỗi `tilted_box` để phát hiện cuboid lệch trục đứng so với mặt đường tại vị trí box. Check hoạt động trong Python QC và extension Syntax, giữ cùng công thức và ngưỡng.

## Cách đo
- Tái sử dụng phép ước lượng mặt phẳng LiDAR cục bộ đang dùng cho `floating_box`, loại điểm nằm trong cuboid khác và dùng chung kết quả nền trong một lượt QC để không chạy RANSAC hai lần cho mỗi box.
- Cửa sổ tìm điểm nền phủ hình chiếu XY và toàn bộ khoảng Z của cả 8 góc cuboid; như vậy box lật hoặc nghiêng gần 90° vẫn tìm được vùng đường bên dưới/cạnh bên. Đo khoảng hở `floating_box` vẫn dùng riêng 4 góc đáy hiện tại.
- Mặt đường có dạng `z = a*x + b*y + c`, pháp tuyến chuẩn hóa là `(-a, -b, 1)`. Lấy trục Z cục bộ của cuboid theo đúng quy ước Euler CVAT hiện được dùng trong phép tính góc đáy; chuẩn hóa rồi tính `angle = acos(clamp(dot(box_up, ground_normal), -1, 1))` theo độ. Không lấy trị tuyệt đối tích vô hướng để box lộn ngược 180° vẫn bị phát hiện.
- Góc 0° là thẳng theo nền. Góc 90° và box lộn ngược 180° đều là lỗi nghiêm trọng. Xoay 180° quanh trục đứng không làm thay đổi độ nghiêng nên tiếp tục thuộc check `heading`.

## Ngưỡng và cấu hình
Trong profile thêm `tilt.enabled`, `tilt.warning_deg` (mặc định 10°) và `tilt.high_deg` (mặc định 25°). Góc từ ngưỡng cảnh báo đến dưới ngưỡng nghiêm trọng báo `medium`; từ ngưỡng nghiêm trọng trở lên báo `high`. Cho phép chỉnh ba mục này trong tab Quản lý Profile.

## Thiếu dữ liệu nền
Nếu không tải được PCD hoặc không fit được mặt đường đủ tin cậy, bỏ qua check nghiêng của box đó và ghi nhận là chưa đủ dữ liệu nền; không tự coi box là đúng hay sai. Báo cáo tách riêng nguyên nhân thiếu PCD, không fit được nền và hình học box không hợp lệ. Không thêm lỗi giả chỉ vì thiếu điểm.

## Tích hợp
Thêm `tilted_box` vào metadata loại lỗi, báo cáo/export, profile mặc định và form cấu hình. Cập nhật nguồn `rules/*.json`, sau đó đồng bộ bản extension bằng `scripts/sync_rules.py`. Đồng bộ thuật toán và validation giữa `qccuboid/` và `extension/qc_core.js`.

## Giới hạn
Check đo độ thẳng của cuboid so với nền cục bộ, không khẳng định vật thể thật ngoài đời phải thẳng; vật thể đang đổ/nghiêng có thể được cảnh báo để người QC xem lại. Mặt đường quá dốc hoặc LiDAR quá thưa có thể không đủ điểm để fit, khi đó check sẽ bỏ qua box.
