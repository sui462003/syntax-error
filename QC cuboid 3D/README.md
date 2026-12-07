# QC cuboid 3D cho CVAT (đề N2-04C)

Phát hiện lỗi cuboid 3D theo **3D Cuboid Annotation Guideline V1** (4 lỗi lõi: ít điểm LiDAR, kích thước phi lý, chồng nhau, hướng ngược chiều; 2 check hình học nền `floating_box`/`tilted_box`; 5 check guideline mở rộng: taxonomy, phạm vi khoảng cách, khóa kích thước track ±5%, quỹ đạo, thuộc tính occluded/outside/track_id).

| Thành phần | Dùng cho | Chạy ở |
|---|---|---|
| `qccuboid/` (Python) | Kiểm tra job (lọc theo frame hoặc toàn bộ), **benchmark** (chèn lỗi giả, precision/recall, IoU 3D trước/sau, mô phỏng vòng trả lại), kiểm tra hợp lệ profile | CVAT local (API), hoặc file JSON đã lưu |
| `extension/` (Chrome) | Kiểm tra ngay trong trang CVAT (**chỉ đọc**), **ấn đúp để inspect cuboid không reload trang**, lọc theo từng frame, **tạo / sửa / nhập / xuất profile ngay trên giao diện** | `localhost:8080` và `cvat.edufun.ai` |
| `rules/*.json` | Profile guideline dùng chung cho cả Python và Extension (`guideline_3d_cuboid_v1.json` là mặc định) | |

## 1. Profile theo Guideline V1 (`rules/guideline_3d_cuboid_v1.json`)
Các quy tắc đã ánh xạ trực tiếp từ **3D Cuboid Annotation Guideline V1**:
- **Taxonomy (mục 1, 2, 6):** chỉ 8 class chuẩn (`Car`, `Truck`, `Trailer`, `Bus`, `Construction_vehicle`, `Pedestrian`, `Two_wheels`, `Barrier`).
- **Phạm vi khoảng cách (mục 2, 7):** Vehicle ≤ 50 m, Vulnerable road user (`Pedestrian`, `Two_wheels`) ≤ 40 m, Static (`Barrier`) ≤ 30 m.
- **Kích thước & sai số (mục 3, 4.3):** khoảng tham chiếu theo bảng 4.3, mở rộng theo sai số cho phép Vehicle ±5%, VRU/Static ±10%. `Barrier` dùng chế độ tự do trục (`axis_free: true`) vì hướng lấy theo bề ngang.
- **Khóa kích thước theo track (mục 4.1, 6, 7):** sai lệch tối đa ±5% mỗi chiều giữa các keyframe cùng `track_id`.
- **Chồng nhau (mục 2.1):** `Two_wheels` đã gồm cả người lái nên `Pedestrian` chồng lên `Two_wheels` bị báo lỗi.
- **Hướng & Yaw (mục 3, 4.1, 7):** mũi tên đỏ (`+x`) theo hướng di chuyển, báo ngược 180°, đảo đột ngột, và nhảy yaw quá tốc độ (`max_yaw_rate_deg_s`).
- **Thuộc tính & Track ID (mục 3.1, 4.2, 6, 7):** cấm bật đồng thời `occluded` và `outside`, báo khi `occluded` liên tiếp > 6 frame, cấm tái sử dụng `track_id` sau khi đã `outside`.

Các ngưỡng ước lượng không có số cụ thể trong guideline (như `min_points`, `max_speed_mps`, `max_yaw_rate_deg_s`) được ghi rõ trong mục `assumptions` của file JSON và hiển thị ở tab **Hướng dẫn** trong extension.

## 2. Chrome Extension (cập nhật 0.3.0)
1. Nếu vừa sửa file trong `rules/`, chạy `python scripts/sync_rules.py` để đồng bộ vào `extension/rules/`.
2. Chrome → `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục `extension` (nếu đã cài bản cũ thì chỉ cần bấm biểu tượng **Reload ↻** trên thẻ extension, rồi tải lại tab CVAT).
3. Mở một job CVAT (`/tasks/X/jobs/Y`), bấm nút **QC 3D** ở góc phải dưới:
   - Kéo góc trên bên trái của popup vào trong để thu nhỏ, hoặc kéo ra ngoài để mở rộng.
   - **Tab Kiểm tra QC:** chọn profile (mặc định `guideline_3d_cuboid_v1`), bấm **▶ Chạy QC**.
     - Lọc theo **Tất cả frame**, **Frame hiện tại** (tự cập nhật khi lướt frame), hoặc chọn riêng 1 frame; bật/tắt **Nhóm theo frame**; lọc theo loại lỗi bằng các chip màu.
     - Bật **Dùng dữ liệu LiDAR (tải PCD)** để kiểm tra **Box lơ lửng** và **Box nghiêng**. QC ước lượng mặt phẳng đường cục bộ từ các điểm LiDAR trải rộng quanh box và lọt bớt nhiễu/điểm bất thường. Box lơ lửng được cảnh báo khi cả bốn góc đáy cách mặt đường quá `0,35 m`; box nghiêng được so với pháp tuyến mặt đường, mặc định báo `medium` từ `10°` và `high` từ `25°`. Thẻ lỗi hiển thị góc tổng cùng góc chiếu trên **Side (X–Z)** và **Front (Y–Z)**; hai góc chiếu giải thích từng hình chiếu, không cộng thành góc tổng. Mức cảnh báo vẫn dựa trên góc tổng. Check nghiêng chỉ chạy khi fit nền đủ tin cậy: ít nhất 8 ô inlier, tỷ lệ hỗ trợ ≥65%, residual trung vị ≤5 cm và phủ ít nhất 3/4 góc phần tư; với nền dốc trên `20°` cần ít nhất 12 ô, ≥75% và đủ 4 góc phần tư. Box thiếu bằng chứng nền sẽ được bỏ qua ở check nghiêng và thống kê trong `tilt_stats`; kết quả box lơ lửng giữ nguyên. Check nghiêng bắt roll/pitch, kể cả `90°` hoặc lật ngược `180°`; quay thuần yaw `180°` vẫn thuộc check hướng.
     - Nếu không đủ PCD hoặc điểm nền để fit mặt đường, box bị bỏ qua chứ không tính là đã qua. Dòng trạng thái QC hiện có và trường `tilt_stats` trong JSON cho biết số box chưa kiểm được do thiếu PCD, nền không tin cậy hoặc hình học không hợp lệ.
     - Chọn box trên canvas rồi chạy QC để xem khoảng hở, góc nghiêng hoặc lý do box bị bỏ qua. Hai phép kiểm dùng cả vị trí chưa lưu ở frame đang mở nếu đọc được trạng thái CVAT.
     - **Ấn đúp vào thẻ lỗi** (hoặc bấm **Soi 3D**) để nhảy tới đúng frame và kích hoạt/inspect cuboid ngay trong CVAT 3D + làm nổi bật ở sidebar Objects **mà không tải lại trang**.
     - Bấm **Bỏ qua lỗi** cạnh **Soi 3D** để ẩn thẻ lỗi trong lượt QC hiện tại. Lượt chạy tiếp theo sẽ kiểm tra lại cuboid.
     - Xuất báo cáo **JSON** / **CSV**.
   - **Tab Quản lý Profile:** tạo mới, nhân bản, chỉnh sửa trực tiếp toàn bộ thông số guideline (nhóm, bảng class L×W×H, ngưỡng điểm/IoU/yaw/độ nghiêng/thuộc tính) bằng form, **Nhập JSON** hoặc **Xuất file JSON** để dùng lại cho Python CLI.
     - Trong **Ngưỡng các bộ kiểm tra**, bật/tắt **Kiểm box lơ lửng** và **Kiểm box nghiêng**, chỉnh **Khoảng hở tối đa (m)** cùng hai ngưỡng nghiêng. Lưu profile để áp dụng cho lần chạy tiếp theo.

Khi cần debug, `extension/content.js` xử lý panel, `extension/qc_job.js` tải dữ liệu và điều phối lượt QC, còn `extension/qc_core.js` chứa các phép kiểm. Nếu thiếu PCD, mở **F12 → Console** và lọc `[QC]` để xem frame, lỗi tải gốc và lỗi đọc chunk nếu có.

### Kiểm hướng bằng track và pose trong extension

Syntax tìm keyframe lệch hướng so với hai keyframe gần bên. Nếu các box đã dùng cùng hệ tọa độ, chọn **Hệ tọa độ kiểm hướng → Đã cố định** trong profile. Với box theo tọa độ LiDAR từng frame, chọn **LiDAR theo frame**, **Nhập pose JSON** trong job rồi bấm **Chạy QC**. Cảnh báo ngược chiều di chuyển cần dấu hiệu liên tiếp ở ít nhất ba keyframe.

File dùng chỉ số frame của CVAT, thời gian theo giây, vị trí theo mét và quaternion theo thứ tự `[w, x, y, z]`. `translation` và `rotation` cùng biểu diễn phép đổi từ tọa độ LiDAR sang hệ tọa độ cố định. Thêm `scene` để phân biệt các đoạn quay.

```json
{"frames":[{"frame":0,"time_s":0,"scene":"scene-1","translation":[0,0,0],"rotation":[1,0,0,0]}]}
```

## 3. Python CLI & Benchmark (CVAT local)
```powershell
pip install -r requirements.txt
copy .env.example .env      # điền CVAT_HOST, CVAT_TOKEN (hoặc CVAT_USER/CVAT_PASSWORD)

python -m qccuboid profiles                              # xem danh sách profile
python -m qccuboid profiles --validate rules/file.json   # kiểm tra hợp lệ profile xuất từ extension
python -m qccuboid check --job 33 --pcd                  # kiểm tra toàn bộ job theo guideline_3d_cuboid_v1
python -m qccuboid check --job 33 --pcd --frame 5        # chỉ lọc riêng frame 5
python -m qccuboid check --job 33 --rules default        # chạy với profile khác

python -m qccuboid benchmark --demo                      # benchmark cảnh tổng hợp
python -m qccuboid benchmark --job 33 --pcd --seeds 10   # benchmark trên nhãn thật (nên dùng job đã review kỹ, ≥50 cuboid)
```
> **Lưu ý về benchmark:** Job rỗng (0 cuboid) sẽ báo dừng rõ ràng thay vì lỗi; job quá ít cuboid hoặc nhãn GT sẵn có lỗi sẽ có cảnh báo cụ thể trên màn hình và trường `gt_preexisting_issues` trong `reports/benchmark.json`.

## 4. Kiểm thử & So khớp Python ↔ JS
```powershell
python -m unittest discover -s tests -v
python scripts/sync_rules.py
python scripts/make_fixture.py
node extension/test_parity.js
node --test extension/test_job.js
```
