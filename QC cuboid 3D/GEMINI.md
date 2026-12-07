# GEMINI.md

> File ngữ cảnh cho **Gemini CLI** và các agent chạy trên mô hình **Gemini**. Toàn bộ bối cảnh dự án, kiến trúc hiện tại (Extension v0.3.0 + Python CLI), 11 bộ kiểm tra, giao thức CVAT 3D và quy ước phát triển được duy trì tập trung tại:

@AGENTS.md

## Nhắc nhanh khi làm việc
- **Nguồn chân lý luật:** `rules/*.json` (mặc định `guideline_3d_cuboid_v1.json`). Không sửa tay `extension/rules/*.json`; sau khi sửa luôn chạy `python scripts/sync_rules.py`.
- **Đồng bộ 1-1 Python ↔ JS:** Mọi thay đổi logic trong `qccuboid/` phải port sang `extension/qc_core.js` và kiểm tra bằng `python scripts/make_fixture.py && node extension/test_parity.js`.
- **Kiểm thử bắt buộc:**
  - `python -m unittest discover -s tests -v` (13 test)
  - `node --check` trên tất cả file `extension/*.js` (`qc_core.js`, `qc_job.js`, `qc_lidar_workers.js`, `qc_lidar_worker.js`, `qc_lidar_host.js`, `cvat_bridge.js`, `content.js`, `jobs_menu.js`)
  - `node extension/test_parity.js` (khớp 100% Python)
  - `node --test extension/test_job.js` (7 test tải dữ liệu & worker pool)
- **An toàn:** Extension tuyệt đối **CHỈ ĐỌC (`GET`)**, không sửa annotation CVAT, không gửi dữ liệu ra ngoài. Không đọc/in/commit `.env`, không commit `data/`, `reports/`, `.agents/`, `design-system/`.
- **UI/UX & Tài liệu nhóm:** Phong cách thiết kế chuẩn (8-bit nhám tối giản cho Slide & Extension) nằm tại `docs/DESIGN_SYSTEM_8BIT.md`. Hướng dẫn nhiệm vụ từng thành viên ở `docs/tasks/`, mẫu báo cáo thử nghiệm nuScenes (profile `default`) ở `docs/report/`, quy trình 4 giai đoạn ở `docs/WORKFLOW_TIMELINE.md`.
