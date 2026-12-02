# Kiến trúc Đề xuất (Tương lai): Tự động sinh Profile JSON từ Tài liệu Guideline

Tài liệu này mô tả kiến trúc kỹ thuật dự kiến cho tính năng mở rộng sau khi hoàn thiện lõi QC: **nhập tài liệu Guideline gán nhãn (`.docx` / `.pdf` / `.md`) → tự động phân tích và sinh ra file Profile JSON chuẩn (`rules/*.json`)** để nạp ngay vào Extension và Python CLI cho nhiều tập dữ liệu khác nhau (nuScenes, Waymo, KITTI, dự án nội bộ…).

---

## 1. Bối cảnh & Mục tiêu

- Hiện tại hệ thống đã tách hoàn toàn **bộ máy kiểm tra (Engine)** khỏi **bộ luật (Profile JSON)**:
  - `rules/default.json`: phù hợp với cấu trúc 10 class tổng quát của **nuScenes** (đáp ứng dữ liệu gốc đề bài `N2-04C`).
  - `rules/guideline_3d_cuboid_v1.json`: ánh xạ từ tài liệu *3D Cuboid Annotation Guideline V1* (8 class).
- **Vấn đề thực tế:** Mỗi dự án / tập dữ liệu mới có một tài liệu guideline riêng (danh sách class khác nhau, bảng kích thước khác nhau, giới hạn khoảng cách và quy tắc occluded khác nhau). Việc đọc thủ công tài liệu dài 15–30 trang rồi gõ tay file JSON tốn thời gian và dễ sai sót.
- **Mục tiêu:** Xây dựng công cụ **Guideline → Profile Compiler** giúp rút ngắn việc tạo profile mới từ vài giờ xuống vài phút, nhưng **vẫn đảm bảo độ chính xác 100% và không bao giờ chạy luật "ảo giác" do LLM bịa ra**.

---

## 2. Nguyên tắc Kiến trúc Cốt lõi

1. **Tách biệt khỏi Extension đọc CVAT (giữ nguyên nguyên tắc an toàn):**
   - Chrome Extension chạy trên CVAT **tuyệt đối giữ chế độ CHỈ ĐỌC và không gửi dữ liệu CVAT ra máy chủ ngoài**.
   - Công cụ sinh Profile JSON sẽ chạy như một **module độc lập** (Python CLI `python -m qccuboid generate-profile` hoặc Web UI nội bộ chạy local `localhost`), chỉ nhận đầu vào là **file Guideline** và xuất ra file `.json`. Người dùng sau đó bấm **Nhập JSON** ở tab *Quản lý Profile* của Extension (hoặc truyền `--rules` cho Python CLI).
2. **Kiến trúc Lai (Hybrid: LLM trích xuất có cấu trúc + Bộ kiểm duyệt tất định + Con người chốt):**
   - Không để LLM tự sinh tự do rồi dùng thẳng.
   - Bắt buộc tách rạch ròi 2 loại thông số trong kết quả:
     - **Luật trích trực tiếp từ Guideline** *(có trích dẫn trang/mục gốc — `evidence`)*.
     - **Thông số ước lượng / mặc định (`assumptions`)** cho những mục tài liệu không ghi con số cụ thể (ví dụ `min_points`, `max_speed_mps`, `max_yaw_rate_deg_s`, `floating.max_gap_m`).

---

## 3. Sơ đồ Kiến trúc Đề xuất

```mermaid
flowchart LR
    A["Tài liệu Guideline (.docx / .pdf / .md)"] --> B["1. Document Parser (python-docx / pdfplumber)"]
    B --> C["Văn bản có cấu trúc + Bảng kích thước (Markdown/JSON)"]
    C --> D["2. Structured LLM Extractor (JSON Schema + Citations)"]
    D --> E["3. Deterministic Validator & Normalizer (validate_profile + Defaults)"]
    E --> F["4. Human Review UI / Diff Preview (Bôi màu luật gốc vs Giả định)"]
    F -->|Người dùng chỉnh & duyệt| G["File Profile JSON chuẩn (rules/<name>.json)"]
    G --> H["Python CLI (--rules)"]
    G --> I["Chrome Extension (Nhập JSON)"]
```

---

## 4. Chi tiết 4 tầng xử lý

### Tầng 1 — Document Parser (Trích xuất cấu trúc văn bản & bảng biểu)
- **Thư viện đề xuất (Python):** `python-docx` (cho `.docx`) và `pdfplumber` hoặc `pymupdf` (cho `.pdf`).
- **Điểm quan trọng:** Tài liệu guideline 3D luôn chứa **bảng tham chiếu kích thước L × W × H** và bảng phân nhóm class. Parser **phải bảo toàn cấu trúc bảng** (chuyển sang bảng Markdown hoặc JSON bảng) kèm số mục/số trang thay vì ghép thành chuỗi text phẳng (vốn dễ làm LLM đọc lệch cột dài/rộng/cao).

### Tầng 2 — Structured LLM Extractor (Trích xuất theo JSON Schema cứng)
- Dùng **Structured Outputs (JSON Schema)** của model (Gemini / OpenAI / Claude hoặc model local qua Ollama nếu guideline bảo mật nội bộ) để ép đầu ra khớp chính xác với schema `rules/*.json`:
  - `groups`: tên nhóm, `max_range_m`, `size_tolerance`.
  - `classes`: tên chuẩn, `aliases`, `group`, `is_vehicle`, `axis_free`, `size.{length, width, height}`, `max_speed_mps`.
  - `attributes`: `max_occluded_frames`, `forbid_occluded_and_outside`, `forbid_track_reuse`.
  - `overlap`: `allowed_pairs` (ví dụ có tách riêng người đi xe máy hay gộp vào `Two_wheels`).
- **Cơ chế chống ảo giác (`extraction_report`):** Với mỗi trường trích xuất, LLM trả về kèm:
  - `source_quote`: câu/hàng bảng gốc trong tài liệu.
  - `confidence`: `high` (có số rõ ràng) | `inferred` (suy luận từ mô tả) | `missing` (tài liệu không nêu → cần dùng giá trị mặc định và ghi vào `assumptions`).

### Tầng 3 — Deterministic Validator & Normalizer (Kiểm duyệt bằng code thuần)
- Tái sử dụng trực tiếp `qccuboid.rules.validate_profile()` làm cổng kiểm tra bắt buộc:
  - Tự động chuẩn hóa tên class (`norm()`), kiểm tra `min ≤ max`, kiểm tra mọi `class.group` đều tồn tại trong `groups`.
  - Tự điền giá trị mặc định an toàn từ profile nền (`default.json` của nuScenes hoặc `guideline_3d_cuboid_v1.json`) cho các trường `missing`, đồng thời tự động sinh câu giải thích vào mảng `assumptions`.
  - Nếu có lỗi schema, tự động chạy vòng sửa (tối đa 1–2 lần) kèm thông báo lỗi cụ thể từ `validate_profile()`.

### Tầng 4 — Human-in-the-Loop Review (Giao diện duyệt trước khi xuất)
- Hiển thị bản xem trước trực quan cho người phụ trách QA:
  - **Cột xanh (Trích từ Guideline):** hiện kèm câu trích dẫn gốc để đối chiếu trong 5 giây.
  - **Cột vàng (Giả định mặc định):** đánh dấu rõ các ngưỡng ước lượng (`min_points`, `max_gap_m`, `max_yaw_rate_deg_s`...) để người dùng chỉnh tay nếu cần.
- Nút **Xuất Profile JSON** → tải file `.json` hợp lệ 100%, nạp thẳng vào Extension hoặc đặt vào `rules/`.

---

## 5. Lộ trình triển khai (3 giai đoạn gọn nhẹ)

1. **Giai đoạn 1 — CLI Prototype (MVP nhanh nhất):**
   - Thêm lệnh `python -m qccuboid gen-profile guideline.docx --out rules/new_project.json --report reports/new_project_extract.md`.
   - Xuất đồng thời file profile JSON và file báo cáo đối chiếu trích dẫn `.md` để người dùng kiểm tra và chỉnh sửa bằng tay.
2. **Giai đoạn 2 — Local Web UI / Review Tool:**
   - Dựng giao diện web nhỏ chạy local (FastAPI/HTML hoặc tích hợp form editor tương tự tab *Quản lý Profile*) để kéo-thả file `.docx/.pdf`, xem highlight trích dẫn, chỉnh sửa và tải JSON.
3. **Giai đoạn 3 — Hỗ trợ chế độ Offline/Nội bộ & Benchmark tự kiểm:**
   - Cho phép chọn nhà cung cấp model linh hoạt (API cloud hoặc LLM chạy local qua Ollama cho guideline mật).
   - Tự động chạy thử profile vừa sinh lên 1 job mẫu sạch để cảnh báo nếu có ngưỡng nào quá chặt gây báo nhầm (false positive).
