# Tài liệu Nhiệm vụ — Nguyễn Viết Tiến (Core Dev: Logic & UI/UX)

> **Dành cho thành viên & AI Agent:** Đọc kỹ file này cùng với `AGENTS.md` trước khi sửa bất kỳ dòng code nào.  
> **Vai trò:** Core Dev — Xử lý logic kiểm tra QC 3D & Cải thiện UI/UX Chrome Extension (cùng nhóm với Nguyễn Minh Đức).

---

## 1. Mục tiêu & Đầu ra cần đạt (Deliverables)
1. **Ổn định & nâng cấp logic 10 bộ kiểm tra** (đồng bộ 100% giữa Python `qccuboid/` và JS `extension/qc_core.js`).
2. **Xác minh & xử lý lỗi thực tế trên CVAT** (CVAT local `2.81.0` và `cvat.edufun.ai`), đặc biệt:
   - Cầu nối `extension/cvat_bridge.js` (inspect cuboid không reload trang, đọc vị trí box chưa lưu trên canvas).
   - Xác minh dấu `yaw` / `front_axis` (`+x` vs `-x` / `+y`) trên dữ liệu nuScenes thật do đội QA (Lâm Anh, Thanh Tùng, Trung Hiếu) gửi về.
   - Tinh chỉnh ngưỡng mặc định trong `rules/guideline_3d_cuboid_v1.json` dựa trên báo cáo của Trung Hiếu.
3. **Cải thiện UI/UX Extension (`extension/content.js`, `extension/panel.css`)** dựa trên phản hồi thực tế khi team dùng thử (dễ lọc lỗi, hiển thị thông số rõ ràng, thao tác nhanh cho Annotator/QC).

---

## 2. Bản đồ File & Quy tắc Phân chia với Nguyễn Minh Đức
Để tránh xung đột git khi 2 người cùng làm Logic & UI/UX:
- **Luôn tạo branch riêng** theo từng task (ví dụ: `feat/tien-yaw-fix`, `fix/tien-panel-filter`).
- **Quy tắc đồng bộ bắt buộc:**
  - Nếu sửa luật/ngưỡng → chỉ sửa ở `rules/*.json` rồi chạy `python scripts/sync_rules.py` (**tuyệt đối không sửa tay** `extension/rules/*.json`).
  - Nếu sửa logic checker/hình học → phải sửa **cả** `qccuboid/` (Python) và `extension/qc_core.js` (JS), sau đó sinh lại fixture `python scripts/make_fixture.py` và chạy `node extension/test_parity.js`.
- **Ràng buộc an toàn:**
  - Extension chỉ được gọi API `GET` (`credentials: 'same-origin'`), không thêm bất kỳ lệnh `POST/PUT/PATCH/DELETE` nào lên CVAT.
  - Không đọc, in hoặc commit `.env`.

---

## 3. Hướng dẫn thực hiện từng bước

### Bước 1: Kiểm tra môi trường & chạy bộ test chuẩn ban đầu
Chạy toàn bộ lệnh kiểm thử sau để đảm bảo nền code đang sạch trước khi sửa:
```powershell
python scripts/sync_rules.py
python scripts/make_fixture.py
python -m unittest discover -s tests -v
node extension/test_parity.js
node --test extension/test_job.js
```
*Giải thích:* `test_parity.js` so khớp 102 lỗi giữa Python và JS. Nếu ngay từ đầu đã pass 100%, bạn mới có cơ sở biết thay đổi của mình có làm lệch logic hay không.

### Bước 2: Phối hợp với đội QA nhận phản hồi dữ liệu nuScenes thật
1. Nhận danh sách **False Positive** (báo nhầm) và **False Negative** (bỏ sót) từ Phạm Lâm Anh và Lâm Trung Hiếu.
2. Kiểm tra các nguyên nhân phổ biến:
   - Nếu `heading` báo ngược hàng loạt xe đi thẳng → kiểm tra `front_axis` trong `rules/guideline_3d_cuboid_v1.json` và hàm `front_vector` trong `qccuboid/geometry.py` + `extension/qc_core.js`.
   - Nếu `floating_box` báo nhầm ở mặt đường dốc → kiểm tra ngưỡng `max_gap_m` (`0.35`) và độ dốc tối đa (`0.6`) trong `_estimate_ground`.
   - Nếu `cvat_bridge.js` không highlight được cuboid ở sidebar CVAT → kiểm tra selector `#cvat-objects-sidebar-state-item-<clientID>` trên phiên bản CVAT đang chạy.

### Bước 3: Thực hiện sửa Logic hoặc UI/UX
- **Nếu sửa Logic (`qccuboid/` + `extension/qc_core.js`):**
  1. Sửa bản Python trước (dễ debug bằng `unittest`).
  2. Port chính xác sang `extension/qc_core.js`.
  3. Viết thêm case test vào `tests/test_core.py` (Python) và `extension/test_parity.js` (JS).
- **Nếu sửa UI/UX (`extension/content.js`, `extension/panel.css`, `extension/jobs_menu.js`):**
  1. Giữ toàn bộ CSS cô lập dưới `#qc-root` trong `extension/panel.css` để không làm vỡ giao diện gốc của CVAT.
  2. Kiểm tra lại trên Chrome (`chrome://extensions` → Reload ↻ extension → F5 tab CVAT) và mở Console (`F12`) lọc `[QC]` để chắc chắn không có lỗi runtime.

### Bước 4: Chạy cổng kiểm thử bắt buộc trước khi push/merge
```powershell
python scripts/sync_rules.py
python scripts/make_fixture.py
python -m unittest discover -s tests -v
node --check extension/qc_core.js
node --check extension/qc_job.js
node --check extension/qc_lidar_workers.js
node --check extension/qc_lidar_worker.js
node --check extension/qc_lidar_host.js
node --check extension/cvat_bridge.js
node --check extension/content.js
node --check extension/jobs_menu.js
node extension/test_parity.js
node --test extension/test_job.js
```
Chỉ tạo PR / merge khi tất cả lệnh trên trả về mã thoát `0`.

### Bước 5: Nhận báo cáo QA & Cập nhật tiến độ lên Google Sheet nhóm
1. Nhận phản hồi lỗi/ngưỡng từ `docs/report/01_lam_anh_edge_case_report.md` và `docs/report/03_trung_hieu_benchmark_tuning_report.md` (lưu ý nhóm QA thử nghiệm nuScenes bằng profile **`default`** từ `data/cvat_ready/`), và lấy số liệu chốt từ `docs/report/04_final_summary_for_mentor.md` để cập nhật vào Slide.
2. Sau khi hoàn thành mỗi task (`T1.1`, `T2.4`, `T4.2`...), mở ngay bảng tiến độ chung để đổi trạng thái sang **`Hoàn thành`** (100%) và ghi chú ngắn đầu ra:
   - **Link Google Sheet tiến độ:** https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing

---

## 4. Hướng dẫn dùng AI Agent cho file này
Khi giao việc cho AI Agent (Cursor, Codex, Antigravity, Claude Code...), hãy gửi prompt mẫu sau:
> "Đọc `AGENTS.md` và `docs/tasks/nguyen_viet_tien.md`. Tôi cần xử lý task: **[mô tả lỗi hoặc tính năng UI/UX]**. Hãy kiểm tra code liên quan, sửa đồng bộ Python và JS (nếu có thay đổi logic), giữ nguyên quy tắc chỉ đọc của Extension, và chạy đầy đủ bộ lệnh kiểm thử ở Bước 4 để xác nhận pass 100%."
