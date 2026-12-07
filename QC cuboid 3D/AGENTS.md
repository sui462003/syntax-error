# AGENTS.md — Ngữ cảnh & Quy ước dự án QC Cuboid 3D (N2-04C)

> **File ngữ cảnh chính (Single Source of Truth)** dùng chung cho **OpenAI Codex**, **Antigravity**, **Claude Code** (qua `CLAUDE.md`) và **Gemini CLI / Gemini** (qua `GEMINI.md`).
> Đọc file này trước khi sửa code để nắm toàn bộ bối cảnh, kiến trúc hiện tại, 11 bộ kiểm tra, giao thức Extension ↔ CVAT, quy tắc đồng bộ Python ↔ JS và bộ kiểm thử bắt buộc mà không cần quét lại toàn bộ repo.

---

## 1. Mục tiêu & Nguyên tắc ưu tiên

- **Đề tài:** `N2-04C — QC cuboid 3D` (chủ đề *04 · Quality control check*, dữ liệu gốc dạng nuScenes: LiDAR 32 tia + 6 camera, bước frame `0.5 s`).
- **4 lỗi lõi bắt buộc (chuẩn đầu ra N2-04C):**
  1. `few_points`: Cuboid có quá ít điểm LiDAR bên trong (tính theo khoảng cách & class).
  2. `bad_size`: Kích thước L × W × H phi lý theo class.
  3. `overlap`: Hai cuboid chồng nhau quá ngưỡng IoU 3D (có danh sách cặp ngoại lệ theo profile).
  4. `heading`: Hướng (yaw / mũi tên đỏ) ngược chiều di chuyển hoặc nhảy góc bất thường.
- **Mở rộng:** `floating_box` (box lơ lửng) + `tilted_box` (box nghiêng so với pháp tuyến mặt đường LiDAR cục bộ) + 5 bộ kiểm tra theo *3D Cuboid Annotation Guideline V1* (`taxonomy`, `out_of_range`, `size_consistency`, `trajectory`, `attributes`). Tổng cộng **11 bộ kiểm tra**.
- **Chỉ số đầu ra cần đo (baseline → pilot):**
  - **Số vòng bị trả lại (rework rounds)** trước/sau khi dùng tool.
  - **IoU 3D** trước/sau khi dùng tool (lưu ý: IoU không nhạy với xoay 180° nên đo thêm `heading_accuracy`).
- **Nguyên tắc làm việc:** **Ưu tiên đạt chuẩn đầu ra và độ tin cậy trên CVAT local trước**, sau đó mới mở rộng tính năng nâng cao.

---

## 2. Môi trường & Ràng buộc cứng

| Môi trường | Vai trò | Quyền hạn | Ghi chú kỹ thuật |
|---|---|---|---|
| **CVAT local** (`http://localhost:8080`, v`2.81.0`) | Phát triển, demo, benchmark | Full: export/import, tạo API token | Dùng Python CLI (`qccuboid`) + Extension. Thông tin đăng nhập nằm ở `.env` (**tuyệt đối không đọc/in/commit `.env`**). |
| **CVAT online** (`https://cvat.edufun.ai`) | Nhận job gán nhãn thật | **Giới hạn**: không export/import, `/api/docs` trắng, chỉ làm việc trên web | Cần tham số `?org=<slug>` (ví dụ `cohort-5a`). **Chỉ dùng Extension chế độ CHỈ ĐỌC (`GET`)**. |

**Ràng buộc bảo mật & an toàn bắt buộc cho Extension:**
- **Tuyệt đối chỉ gọi `GET`** tới API của chính origin đang mở (`credentials: 'same-origin'`).
- **Không** gọi `POST/PUT/PATCH/DELETE` sửa annotation trên CVAT, **không** gửi dữ liệu ra máy chủ ngoài.
- Khi cần đọc trạng thái chưa lưu hoặc nhảy frame/inspect cuboid trên CVAT, chỉ thao tác UI/state cục bộ trong trình duyệt qua `extension/cvat_bridge.js`.

---

## 3. Phát hiện kỹ thuật đã xác minh trên CVAT thật

Những chi tiết sau đã được kiểm chứng trên `cvat.edufun.ai` và CVAT local `2.81.0` — **không cần khảo sát lại**:

1. **Cấu trúc annotation (`/api/jobs/<id>/annotations`):**
   - Cuboid 3D chủ yếu nằm trong `tracks[].shapes[]` (không chỉ `shapes[]`).
   - Trường `rotation` ở cấp ngoài luôn là `0.0` (không dùng).
   - Mảng `points` gồm **16 số float**:
     - `[0..2]`: tâm `(x, y, z)` trong hệ LiDAR.
     - `[3..5]`: góc xoay `(rx, ry, rz)` (rad) — **`points[5]` là `yaw`** (xoay quanh trục z).
     - `[6..8]`: kích thước `(dx, dy, dz)` theo trục cục bộ của hộp *trước khi xoay*.
     - `[9..15]`: dự phòng (luôn `0`).
   - Hướng đầu xe theo guideline: **mũi tên đỏ** (CVAT bật *Cuboid orientation*), mặc định `front_axis = "+x"` (cấu hình được: `+x | -x | +y | -y`).
   - Track chỉ lưu keyframe; CVAT nội suy tuyến tính giữa các keyframe (`loader.py` & `qc_core.js` nội suy tương tự để tính vận tốc/đếm điểm chính xác, mặc định chỉ báo lỗi ở keyframe trừ khi bật `report_interpolated`).

2. **Dữ liệu LiDAR (`/api/jobs/<id>/data`):**
   - Mặc định tải theo **chunk zip** (`type=chunk&quality=compressed&index=<k>`), trả về `application/zip` (hỗ trợ cả `store` và `deflate-raw`), bên trong là `000000.pcd`, `000001.pcd`, ... ứng với `frame = start_frame + index * chunk_size + k`.
   - **Cơ chế fallback theo từng frame (`qc_job.js`):** Chỉ ghép chunk theo vị trí khi metadata `/api/jobs/<id>/data/meta` xác nhận các frame liền nhau (không có `included_frames`, `deleted_frames`, hoặc `frame_filter` khác `step=1`). Nếu frame không liền nhau hoặc chunk lỗi, tự động gọi `type=frame&quality=original&number=<frame>`.
   - Hỗ trợ HTTP `202` retry (`MAX_ATTEMPTS = 30`, mỗi `2000 ms`) khi CVAT đang chuẩn bị chunk/frame.
   - Hỗ trợ cả **PCD v0.7 `DATA binary`** (float32, ~34.7k điểm/frame trên edufun) và **`DATA ascii`** (thứ tự cột `FIELDS` bất kỳ).
   - Request `type=context_image` là ảnh camera đi kèm (không phải LiDAR).

3. **Cầu nối MAIN world (`extension/cvat_bridge.js`):**
   - Chạy ở `"world": "MAIN"` trong `manifest.json`, giao tiếp với `content.js` qua `window.postMessage` (`QC_EXT_TO_PAGE` / `QC_PAGE_TO_EXT`).
   - Hỗ trợ 4 action:
     - `GET_STATE`: trả về frame hiện tại & bảng ánh xạ `serverID -> clientID`.
     - `GET_FRAME_CUBOIDS`: đọc trực tiếp danh sách cuboid **chưa lưu (live)** ở frame đang mở + `activatedStateID` từ Redux store để `checkFloating` phản ánh ngay vị trí box vừa kéo trên canvas (`QC.withLiveFrame`).
     - `GO_FRAME`: nhảy frame bằng native React value setter trên `.cvat-player-frame-selector input` + `Enter` (không reload trang).
     - `INSPECT`: nhảy frame, tìm `ObjectState.clientID` (ưu tiên `clientId`, rồi `track_id`, rồi `shape_id`), gọi `canvas.activate(clientID, null)` + dispatch `ACTIVATE_OBJECT` + cuộn & nháy đỏ `#cvat-objects-sidebar-state-item-<clientID>`.

4. **Pool 4 Web Worker xử lý LiDAR (`qc_lidar_workers.js` → `qc_lidar_host.*` → `qc_lidar_worker.js`):**
   - Content script tạo `<iframe>` ẩn trỏ tới `chrome.runtime.getURL('qc_lidar_host.html')` (cùng origin extension để khởi tạo Web Worker), nối **4 `MessageChannel` (`MessagePort`)** tới 4 worker `qc_lidar_worker.js`.
   - Dữ liệu điểm `Float32Array` được chuyển dạng transferable qua `MessagePort`, phát kết quả từng frame theo thời gian thực qua `onLidarFrame` (UI hiển thị tiến độ preview).
   - `manifest.json` khai báo COEP `require-corp` và COOP `same-origin`. Nếu worker lỗi hoặc timeout (`60s`/frame), tự động fallback về main thread (`QC.checkLidarFrame`) mà không mất kết quả.

5. **Tích hợp danh sách Jobs (`/jobs`, `extension/jobs_menu.js`):**
   - Tự động chèn mục **`QC job`** ngay dưới `View analytics` trong menu `⋯` của từng job trên trang `/jobs`, gọi `self.QCPanel.selectListJob(job)` để chạy QC các box đã lưu mà không cần mở trang annotation.
   - Bấm **Soi 3D** từ danh sách Jobs sẽ mở frame đó trong tab mới (hỗ trợ query `?lidar_qc=1` để tự mở panel và chạy QC).

---

## 4. Kiến trúc & Bản đồ thư mục

Nguyên tắc cốt lõi: **Python là bản tham chiếu chuẩn + benchmark; JS là bản port 1-1 chạy trên trình duyệt; `rules/*.json` là nguồn chân lý duy nhất (single source of truth).**

```text
├── rules/
│   ├── guideline_3d_cuboid_v1.json   # Profile MẶC ĐỊNH theo "3D Cuboid Annotation Guideline V1" (8 class)
│   └── default.json                  # Profile nuScenes tổng quát (10 class)
├── qccuboid/                         # Engine Python + Benchmark + CLI
│   ├── __init__.py / __main__.py     # Entrypoint module `python -m qccuboid`
│   ├── geometry.py                   # Cuboid, parse 16-float points, IoU 3D xoay (Sutherland-Hodgman), points_in_box
│   ├── pcd.py                        # Parse PCD binary/ascii & giải nén chunk zip CVAT
│   ├── rules.py                      # Nạp profile (path hoặc tên ngắn), validate_profile(), list_profiles(), default gap 0.35 m và tilt 10°/25°
│   ├── loader.py                     # Đọc JSON CVAT (shapes + tracks + nội suy tuyến tính + giữ occluded)
│   ├── checkers.py                   # 11 checker (4 lõi + 2 hình học nền + 5 guideline), run_checks()
│   ├── cvat_client.py                # Client REST chỉ đọc (Token/Bearer hoặc Basic auth từ .env)
│   ├── benchmark.py                  # Cảnh demo sạch, inject_errors(), apply_fixes(), IoU 3D, rework_simulation()
│   ├── report.py                     # Xuất reports/*.json, reports/*.csv, tóm tắt console nhóm theo frame
│   └── cli.py                        # CLI: python -m qccuboid <check | benchmark | profiles>
├── extension/                        # Chrome Extension Manifest V3 (v0.3.0)
│   ├── manifest.json                 # COEP/COOP, icons, cvat_bridge.js (MAIN), content scripts, web_accessible_resources
│   ├── cvat_bridge.js                # MAIN-world bridge: GET_STATE, GET_FRAME_CUBOIDS, GO_FRAME, INSPECT không reload
│   ├── qc_core.js                    # Port JS 1-1 của qccuboid (11 checker + checkLidarFrame + withLiveFrame + PCD/Zip + validateProfile)
│   ├── qc_job.js                     # Điều phối tải API CVAT (GET only, retry 202, chunk + frame fallback) & chạy worker pool
│   ├── qc_lidar_workers.js           # Quản lý pool 4 Web Worker qua iframe + MessagePort (tuần tự hóa giữa các job cùng tab)
│   ├── qc_lidar_host.html / .js      # Trang host cùng origin extension để tạo 4 Worker `qc_lidar_worker.js`
│   ├── qc_lidar_worker.js            # Web Worker chạy `QC.checkLidarFrame` trên từng frame LiDAR
│   ├── content.js                    # UI 3 tab (Kiểm tra QC / Quản lý Profile / Hướng dẫn), lọc/phân trang, phím tắt, resize, bỏ qua lỗi
│   ├── jobs_menu.js                  # Chèn nút "QC job" vào menu ⋯ của trang CVAT `/jobs`
│   ├── panel.css                     # CSS cô lập hoàn toàn dưới `#qc-root`
│   ├── icons/                        # Biểu tượng extension (16/32/48/128 px)
│   ├── rules/                        # Bản sao tự đồng bộ từ rules/ (KHÔNG sửa tay ở đây)
│   ├── test_parity.js                # Test Node so khớp JS 100% Python + floating_box + live canvas + PCD ASCII/binary
│   ├── test_job.js                   # Test Node (`node --test`) cho `qc_job.js` (7 test: chunk/frame fallback, worker pool, preview, lỗi mạng)
│   └── test_heading.js               # Test Node riêng cho kiểm hướng track / pose
├── docs/                             # Tài liệu kỹ thuật, thiết kế, kế hoạch & báo cáo nhóm (ĐƯỢC track trên Git)
│   ├── ALGORITHMS.md                 # Nguyên lý toán học chi tiết của 11 bộ kiểm tra
│   ├── PARAMETERS_GLOSSARY.md        # Giải thích toàn bộ tham số trong rules/*.json
│   ├── PROBLEM_OVERVIEW.md           # Tổng quan bài toán N2-04C
│   ├── GUIDELINE_TO_PROFILE_ARCHITECTURE.md # Kiến trúc dự kiến sinh profile từ Guideline .docx/.pdf
│   ├── DESIGN_SYSTEM_8BIT.md         # Nguồn chân lý phong cách 8-bit nhám tối giản cho Slide & thiết kế lại Extension
│   ├── DEMO_SCRIPT.md                # Kịch bản demo trực tiếp (5–7 phút)
│   ├── MENTOR_PLAN.md                # Bản kế hoạch trình bày cho Mentor
│   ├── MENTOR_SPEECH_SCRIPT.md       # Kịch bản lời đọc thuyết trình khớp 10 slide
│   ├── mentor_presentation.html      # Slide trình chiếu HTML 16:9 phong cách 8-bit nhám (10 slide)
│   ├── WORKFLOW_TIMELINE.md          # Quy trình 4 giai đoạn (ai làm trước → sau) + link Google Sheet tiến độ
│   ├── tasks/                        # Hướng dẫn nhiệm vụ chi tiết (AI-Agent-Ready) cho từng thành viên (5 file)
│   └── report/                       # Mẫu báo cáo thử nghiệm nuScenes (01..04) & README.md để ghép số liệu Mentor
├── data/                             # Dữ liệu nuScenes cục bộ (ĐÃ .gitignore, KHÔNG commit lên Git)
│   ├── v1.0-mini.tgz / nuscenes_mini/# Dataset nuScenes v1.0-mini gốc
│   └── cvat_ready/                   # 4 scene đã lọc cho profile `default` 10 class (scene-0757, 0796, 1077, 0553) + README_IMPORT_CVAT.md
├── scripts/
│   ├── sync_rules.py                 # Chép rules/*.json -> extension/rules/
│   └── make_fixture.py               # Sinh tests/parity_fixture.json từ kết quả Python
├── tests/
│   ├── test_core.py                  # 13 unit test Python (geometry, loader, pcd, checkers, floating_box, benchmark)
│   └── parity_fixture.json           # Fixture so khớp Python <-> JS (102 lỗi)
├── reports/                          # Output JSON/CSV tạm của Python CLI (ĐÃ .gitignore)
├── AGENTS.md                         # Tài liệu ngữ cảnh chính này (Codex & universal)
├── CLAUDE.md                         # Con trỏ gọn cho Claude Code
├── GEMINI.md                         # Con trỏ gọn cho Gemini CLI / Gemini
└── README.md                         # Hướng dẫn cài đặt & sử dụng cho người dùng
```

### Danh sách 11 bộ kiểm tra hiện có (đồng bộ 1-1 ở Python & JS)

| Mã lỗi (`type`) | Nhóm | Mô tả ngắn |
|---|---|---|
| `few_points` | Lõi N2-04C | Ít điểm LiDAR hơn ngưỡng giảm theo bình phương khoảng cách (`ref_distance`, `min_floor`); có `skip_occluded`. |
| `bad_size` | Lõi N2-04C | Kích thước ngoài khoảng bảng 4.3 ± `size_tolerance` (Vehicle ±5%, VRU/Static ±10%); hỗ trợ `axis_free` (`Barrier`). |
| `overlap` | Lõi N2-04C | Chồng nhau vượt `max_iou`, bỏ qua `allowed_pairs` (`[]` ở Guideline V1 vì `Two_wheels` đã gồm người lái). |
| `heading` | Lõi N2-04C | Ngược chiều vận tốc (có bù ego-motion bằng `median`), đảo 180° giữa keyframe, hoặc yaw nhảy vượt `max_yaw_rate_deg_s`. |
| `floating_box` | Hình học 3D | Ước lượng mặt phẳng đường quanh box bằng ô lưới `0.5 m` (loại điểm trong các box khác và điểm nhiễu/ổ gà, độ dốc ≤ `0.6`); báo `medium` khi cả 4 góc đáy đều cao hơn mặt đường quá `max_gap_m` (mặc định `0.35 m`). Trên Extension hỗ trợ đọc box chưa lưu ở frame hiện tại. |
| `tilted_box` | Hình học 3D | Dùng chung mặt đường LiDAR cục bộ với `floating_box`; chỉ so góc giữa trục Z box và pháp tuyến khi fit nền đủ tin cậy: ≥8 ô inlier, ≥65% hỗ trợ, residual trung vị ≤0,05 m và ≥3/4 góc phần tư. Với nền dốc >20° cần ≥12 ô, ≥75% và đủ 4 góc phần tư. Fit yếu được đếm riêng trong `tilt.lowConfidence`, không tạo lỗi nghiêng; không đổi `floating_box`. Thẻ lỗi ghi góc tổng và hai góc chiếu Side (X–Z)/Front (Y–Z), không dùng các góc chiếu để tính mức độ. Mặc định báo `medium` từ `10°`, `high` từ `25°`; xoay yaw 180° thuộc check `heading`, box lật ngược 180° thuộc check nghiêng. Extension hỗ trợ đọc box chưa lưu ở frame hiện tại. |
| `taxonomy` | Guideline V1 | Class không nằm trong danh sách chuẩn (8 class). |
| `out_of_range` | Guideline V1 | Khoảng cách vượt phạm vi nhóm (Vehicle ≤ 50 m, VRU ≤ 40 m, Static ≤ 30 m). |
| `size_consistency` | Guideline V1 | L/W/H của keyframe trong cùng `track_id` lệch quá `±max_deviation` (±5%) so với trung vị track. |
| `trajectory` | Guideline V1 | Tốc độ ước lượng vượt `max_speed_mps` của class. |
| `attributes` | Guideline V1 | `occluded + outside` bật cùng lúc; `occluded` liên tiếp > 6 frame; tái sử dụng `track_id` sau khi đã `outside`. |

### Tóm tắt Schema Profile (`rules/*.json`)
- **Thông tin chung:** `profile` (bắt buộc), `description`, `source`, `dt_seconds` (> 0, mặc định `0.5`), `report_interpolated` (`false`), `assumptions` (mảng ghi chú hiển thị ở tab Hướng dẫn).
- **Nhóm & Class:**
  - `groups`: `{ <group_id>: { label, max_range_m, size_tolerance } }`
  - `classes` (bắt buộc): `{ <class_id>: { aliases, group, is_vehicle, axis_free?, size: { length:[lo,hi], width:[lo,hi], height:[lo,hi] }, min_points, max_speed_mps? } }`
- **Cấu hình bộ kiểm tra:**
  - Bắt buộc có: `size`, `points`, `overlap`, `heading` (`front_axis` ∈ `+x|-x|+y|-y`, `ego_motion` ∈ `median|none`).
  - Tùy chọn: `floating` (`enabled`, `max_gap_m` ≥ 0, mặc định `0.35`), `tilt` (`enabled`, `warning_deg` mặc định `10`, `high_deg` mặc định `25`, yêu cầu `0 ≤ warning < high ≤ 180`), `taxonomy`, `range`, `size_consistency`, `trajectory`, `attributes`.

### Tính năng UI chính của Extension (`extension/content.js`)
- Lưu `localStorage`: `qc_custom_profiles_v1`, `qc_active_profile_v1`, `qc_panel_shortcut_v1` (phím tắt bật/tắt popup tùy chỉnh trong tab Quản lý Profile).
- Phân trang danh sách lỗi (`FRAME_PAGE_SIZE = 50`, `ISSUE_PAGE_SIZE = 100`), lọc theo frame (`Tất cả frame` / `Frame hiện tại` / chọn 1 frame) & theo loại lỗi (chips).
- Hỗ trợ kéo góc trên-trái để resize popup, nút **Bỏ qua lỗi** (ẩn tạm trong lượt QC hiện tại), hiển thị thông số `floating_box` riêng cho box đang chọn trên canvas, cấu hình ngưỡng nghiêng trong profile và xuất báo cáo JSON / CSV.

---

## 5. Quy tắc bắt buộc khi chỉnh sửa code

1. **Giữ đồng bộ tuyệt đối Python ↔ JS:**
   - Mọi thay đổi về logic checker, công thức hình học, nội suy track hoặc `validate_profile` ở `qccuboid/` **bắt buộc** phải port tương ứng sang `extension/qc_core.js` (và ngược lại).
2. **Không sửa tay `extension/rules/*.json`:**
   - Luôn sửa trong `rules/*.json` rồi chạy `python scripts/sync_rules.py`.
   - Nếu thêm file profile built-in mới, cập nhật `BUILTIN_FILES` trong `extension/content.js` và danh sách kiểm tra trong `extension/test_parity.js`.
3. **Lệnh kiểm thử bắt buộc trước khi kết thúc mỗi thay đổi:**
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
   Tất cả phải thoát với mã `0`, `test_parity.js` phải báo khớp 100%, và toàn bộ unit test Python + Node phải pass.
4. **Không làm vỡ quy ước an toàn:** Không đọc/ghi/in `.env`, không thêm lệnh ghi API CVAT vào extension. Không commit các thư mục nặng đã nằm trong `.gitignore` (`data/`, `reports/`, `.agents/`, `design-system/`).
5. **Quy ước thiết kế UI/UX & Slide:** Mọi chỉnh sửa giao diện lớn cho Extension (`extension/panel.css`) hoặc Slide trình chiếu HTML mới đều tuân thủ phong cách **8-bit nhám tối giản** tại `docs/DESIGN_SYSTEM_8BIT.md` (ít tông màu, không neon, dùng `IBM Plex Mono` cho tiếng Việt và `Silkscreen` cho nhãn HUD).
6. **Tổ chức đội ngũ (5 thành viên) & Profile thử nghiệm nuScenes:**
   - **Core Dev (Logic & UI/UX):** Nguyễn Viết Tiến, Nguyễn Minh Đức (`docs/tasks/nguyen_viet_tien.md`, `nguyen_minh_duc.md`).
   - **QA & Evaluation trên `nuScenes` (dùng profile `default` 10 class với 4 scene trong `data/cvat_ready/`):** Phạm Lâm Anh (tiêm lỗi & UX → `docs/report/01_*`), Phạm Thanh Tùng (Baseline vs Pilot → `docs/report/02_*`), Lâm Trung Hiếu (Benchmark & tuning → `docs/report/03_*`). Tổng hợp cuối ở `docs/report/04_final_summary_for_mentor.md`, tiến độ theo dõi theo `docs/WORKFLOW_TIMELINE.md`.

---

## 6. Trạng thái hiện tại, điểm cần xác minh & Lộ trình

### Trạng thái triển khai & kiểm thử gần nhất
- Engine Python + CLI (`check`, `benchmark`, `profiles`), xử lý sạch job rỗng (0 cuboid) và cảnh báo GT nhỏ / sẵn có lỗi.
- 11 bộ kiểm tra đồng bộ Python ↔ JS; `floating_box` và `tilted_box` dùng chung ước lượng mặt phẳng đường LiDAR. `tilted_box` có thêm confidence gate cho nền; box bị bỏ qua vì nền thiếu tin cậy nằm trong `tilt.lowConfidence`.
- Profile `guideline_3d_cuboid_v1` theo đúng *3D Cuboid Annotation Guideline V1*.
- Chrome Extension **v0.3.0**: UI 3 tab, resize popup, phím tắt bật/tắt, phân trang lỗi, bỏ qua lỗi tạm thời, pool 4 Web Worker LiDAR có tiến độ live, chạy QC trực tiếp từ trang `/jobs`, inspect không reload trang qua `cvat_bridge.js`, đọc vị trí box chưa lưu trên canvas, quản lý/nhập/xuất profile JSON, kiểm tra `tilted_box`.
- Lần kiểm thử xanh gần nhất trước khi thêm `tilted_box`: **13/13** unit test Python (`tests/test_core.py`), **102/102** lỗi khớp Python ↔ JS (`extension/test_parity.js` + `floating_box`/live canvas/PCD), **7/7** test điều phối job (`extension/test_job.js`). `tilted_box` chưa được kiểm thử tự động.

### Cần tiếp tục xác minh trên CVAT thật
1. **Inspect không reload (`cvat_bridge.js`) & menu `/jobs` (`jobs_menu.js`)** trên CVAT local `2.81.0` và `cvat.edufun.ai` sau các bản cập nhật UI CVAT.
2. **Dấu yaw & `front_axis`:** nếu cờ ngược chiều báo nhầm hàng loạt xe trên dữ liệu thật, kiểm tra lại quy ước trục mũi tên đỏ (`+x` vs `-x` / `+y`).
3. **Hiệu chỉnh ngưỡng ước lượng:** xem lại `min_points`, `max_speed_mps`, `max_yaw_rate_deg_s`, `floating.max_gap_m` trên nhiều job đã gán nhãn thật.

### Lộ trình phát triển tiếp theo
1. **Đạt chuẩn báo cáo đầu ra (N2-04C):** chạy benchmark trên job thật đã review kỹ (≥ 50 cuboid) và thu thập dữ liệu đo thật **baseline → pilot** (số vòng trả lại + IoU 3D trước/sau).
2. **Công cụ sinh profile JSON tự động từ tài liệu Guideline (`.docx` / `.pdf`):** tải guideline lên → trích xuất class, phạm vi, bảng kích thước, sai số, luật occluded/track → sinh file JSON đúng chuẩn để nạp thẳng vào Extension & Python.
3. **Mở rộng kiểm tra hình học nâng cao:** phát hiện box chìm xuống mặt đường và box bao dư quá rộng so với đám mây điểm bên trong.
4. **Tích hợp ghi issue ngược về CVAT local** (tùy chọn chỉ dành cho bản Python local, không áp dụng cho Extension / edufun).
