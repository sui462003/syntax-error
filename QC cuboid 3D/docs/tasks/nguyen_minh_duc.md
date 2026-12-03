# Tài liệu Nhiệm vụ — Nguyễn Minh Đức (Core Dev: Logic & UI/UX)

> **Dành cho thành viên & AI Agent:** Đọc kỹ file này cùng với `AGENTS.md` trước khi sửa bất kỳ dòng code nào.  
> **Vai trò:** Core Dev — Xử lý logic kiểm tra QC 3D & Cải thiện UI/UX Chrome Extension (cùng nhóm với Nguyễn Viết Tiến).

---

## 1. Mục tiêu & Đầu ra cần đạt (Deliverables)
1. **Ổn định & nâng cấp logic 10 bộ kiểm tra** (đồng bộ 100% giữa Python `qccuboid/` và JS `extension/qc_core.js`).
2. **Đảm bảo độ tin cậy của luồng tải dữ liệu & Web Worker (`extension/qc_job.js`, `qc_lidar_workers.js`):**
   - Tải chunk zip / fallback từng frame ổn định trên cả CVAT local (`2.81.0`) và `cvat.edufun.ai`.
   - Không làm treo tab trình duyệt khi job có nhiều frame LiDAR PCD.
3. **Cải thiện UI/UX Extension (`extension/content.js`, `extension/panel.css`, `extension/jobs_menu.js`):**
   - Thu thập góp ý thao tác từ đội QA (Phạm Lâm Anh, Phạm Thanh Tùng) để tối ưu tốc độ soi lỗi, lọc lỗi, hiển thị thông báo rõ ràng cho người gán nhãn.

---

## 2. Bản đồ File & Quy tắc Phân chia với Nguyễn Viết Tiến
Để tránh xung đột git khi 2 người cùng làm Logic & UI/UX:
- **Luôn tạo branch riêng** theo từng task (ví dụ: `feat/duc-ui-filter`, `fix/duc-worker-fallback`).
- **Quy tắc đồng bộ bắt buộc:**
  - Mọi ngưỡng/luật nằm trong `rules/*.json`. Sau khi sửa phải chạy `python scripts/sync_rules.py` (**không sửa tay** `extension/rules/*.json`).
  - Mọi thay đổi ở thuật toán kiểm tra phải đồng bộ giữa `qccuboid/` và `extension/qc_core.js`, sau đó chạy `python scripts/make_fixture.py` và `node extension/test_parity.js`.
- **Ràng buộc an toàn:**
  - Extension **chỉ đọc (`GET`, `credentials: 'same-origin'`)**, không ghi/sửa annotation trên CVAT, không gửi dữ liệu ra ngoài.
  - Không đọc, in hoặc commit `.env`.

---

## 3. Hướng dẫn thực hiện từng bước

### Bước 1: Kiểm tra môi trường & chạy bộ test chuẩn ban đầu
```powershell
python scripts/sync_rules.py
python scripts/make_fixture.py
python -m unittest discover -s tests -v
node extension/test_parity.js
node --test extension/test_job.js
```
*Giải thích:* Đảm bảo toàn bộ 13 test Python, 102 parity test và 7 job test đều xanh trước khi bắt đầu sửa.

### Bước 2: Cài đặt & kiểm tra Extension trên Chrome
1. Mở `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục `extension/`.
2. Mở một job 3D trên CVAT local (`http://localhost:8080`) hoặc `https://cvat.edufun.ai/?org=<slug>`.
3. Mở **DevTools (`F12`) → Console**, lọc `[QC]` để theo dõi log tải PCD, chunk zip và cầu nối `cvat_bridge.js`.

### Bước 3: Quy trình sửa Logic / Worker / UI/UX
- **Nếu sửa Logic (`qccuboid/` + `extension/qc_core.js`):**
  1. Cập nhật logic trong Python (`qccuboid/checkers.py` hoặc `geometry.py`), chạy `python -m unittest discover -s tests -v`.
  2. Port 1-1 sang `extension/qc_core.js`.
  3. Chạy `python scripts/make_fixture.py && node extension/test_parity.js` để xác minh kết quả khớp 100%.
- **Nếu sửa tải dữ liệu / Worker (`extension/qc_job.js`, `qc_lidar_workers.js`):**
  1. Cập nhật test giả lập trong `extension/test_job.js`.
  2. Chạy `node --test extension/test_job.js` để đảm bảo cả 7+ test đều pass.
- **Nếu sửa UI/UX (`extension/content.js`, `extension/panel.css`, `extension/jobs_menu.js`):**
  1. Mọi rule CSS phải đặt dưới selector `#qc-root` trong `extension/panel.css`.
  2. Kiểm tra các trạng thái: kéo resize popup, thu gọn/mở rộng, lọc *Frame hiện tại*, nút *Soi 3D*, nút *Bỏ qua lỗi*, xuất JSON/CSV.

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
1. Nhận phản hồi lỗi UX/Extension từ `docs/report/01_lam_anh_edge_case_report.md` và `docs/report/02_thanh_tung_pilot_rework_report.md`; dùng bộ `data/cvat_ready/scene-0757/` (profile **`default`**) để chuẩn bị job Demo trực tiếp cho Mentor.
2. Sau khi hoàn thành mỗi task (`T1.2`, `T2.5`, `T4.3`...), mở ngay bảng tiến độ chung để đổi trạng thái sang **`Hoàn thành`** (100%) và ghi chú ngắn đầu ra:
   - **Link Google Sheet tiến độ:** https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing

---

## 4. Hướng dẫn dùng AI Agent cho file này
Khi giao việc cho AI Agent, hãy gửi prompt mẫu sau:
> "Đọc `AGENTS.md` và `docs/tasks/nguyen_minh_duc.md`. Tôi cần thực hiện task: **[mô tả cụ thể]**. Hãy tìm đúng file liên quan, sửa code sạch sẽ (giữ đồng bộ Python ↔ JS nếu là logic, giữ CSS dưới `#qc-root` nếu là UI), và chạy toàn bộ lệnh kiểm thử ở Bước 4."
