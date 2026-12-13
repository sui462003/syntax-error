# Kịch bản Demo Chính thức — Tool QC Cuboid 3D v0.4.0 (N2-04C)

> **Tổng thời lượng:** `6 phút` (đã rút gọn 35% lời nói để giữ nhịp chặt, không bao giờ lố khung `5 – 7 phút`)  
> **Đối tượng:** Mentor, Hội đồng đánh giá  
> **Mục tiêu:** Chứng minh **QC Cuboid 3D v0.4.0** nổi bật hơn mọi giải pháp hiện có (Zero-server chỉ đọc `GET`, xác minh 3D↔2D bằng `yolo11n.onnx` cục bộ, tự sinh Profile từ `.pdf/.docx`, hỗ trợ CVAT Cloud `app.cvat.ai`) và đã được **kiểm chứng độc lập trên 3 bộ dữ liệu chuẩn quốc tế (3.894 cuboid)**.

---

## Tổng quan dòng chảy (8 Slide — 3 Chặng)

| Mốc thời gian | Chặng | Slide / Màn hình | Mục tiêu cốt lõi |
|---|---|---|---|
| **0:00 – 2:45** | **Chặng 1: Mở bài, Điểm nổi bật & Kiến trúc** | **Slide 1–4** (Video 8-bit `1:32` có nút dự phòng + Bảng so sánh nổi bật + Pipeline 4 bước) | Đặt vấn đề nghiêm trọng của Rework, chứng minh vì sao QC Cuboid 3D v0.4.0 nổi bật hơn hẳn và giải thích gọn cách hoạt động. |
| **2:45 – 5:45** | **Chặng 2: Demo trực tiếp (Extension v0.4.0 + CLI)** | **Slide 5 → CVAT Live** (2 tab + Bảng 3D↔2D + Sinh Profile `.pdf/.docx`) + **VS Code** (CLI) | Chứng minh chạy thật: 10 lỗi, Soi 3D không reload, live `floating_box`, **Xác minh Cam 2D (ONNX)**, **Sinh Profile từ Guideline** và CLI đồng bộ 100%. |
| **5:45 – 7:30** | **Chặng 3: Bằng chứng Thực tế & Đa Dataset** | **Slide 6–8** (A/B Test mù + Benchmark 3 dataset 3.894 cuboid + Kết luận) | Chốt hiệu quả bằng số liệu người thật (`-61.1%` thời gian, `-50%` Rework) & Benchmark trên `Argoverse 2`, `KITTI 3D`, `nuScenes`. |

---

## Chặng 1 — Mở bài: Nỗi đau & Giải pháp (`0:00 – 2:00`)

> **Chiến lược kép (An toàn tuyệt đối):** Chuẩn bị **cả Video `docs/demo_intro_8bit.mp4` (`1:32`) lẫn Slide 1–3**. Khi demo sẽ ưu tiên **Phương án A**; nếu máy chiếu/Meet gặp sự cố âm thanh hoặc video bị lag, chuyển ngay sang **Phương án B (Slide 1–3)** nói trực tiếp mà không bị gián đoạn.

### Phương án A (Ưu tiên): Lời dẫn + Video 8-bit (`1:32`) + Lời chuyển vào Demo

1. **Lời dẫn trước khi bật video (`0:00 – 0:10` — ~10 giây):**
   > *"Em chào mọi người ạ. Hôm nay nhóm em trình bày **QC Cuboid 3D (N2-04C)**. Mời mọi người xem nhanh video mở đầu mô phỏng câu chuyện thực tế giữa Annotator và QC trên CVAT."*
   *(Bấm phát toàn màn hình `docs/demo_intro_8bit.mp4` — `1 phút 32 giây`).*

2. **Phát Video `docs/demo_intro_8bit.mp4` (`0:10 – 1:42`):**
   - 9 cảnh 8-bit dẫn trọn mạch bài toán & giải pháp.

3. **Lời dẫn chốt sau khi hết video (`1:42 – 1:50` — ~8 giây):**
   > *"Từ tình huống trên, em xin điểm nhanh vì sao bài toán này nghiêm trọng và cách công cụ vận hành trước khi Demo trực tiếp."*

### Slide 3: Bài toán nghiêm trọng & Điểm nổi bật (`1:50 – 2:10` — ~20 giây)
- **Lời dẫn gọn (Slide 3):**
  > *"Một job 450 cuboid mất 90 phút QC thủ công — trả 2–3 vòng là mất tới 4 tiếng, đội chi phí gấp 2–3 lần; còn lỗi ngược hướng 180 độ tuy IoU vẫn cao nhưng làm AI học ngược hoàn toàn. **QC Cuboid 3D v0.4.0** nổi bật ở 4 điểm: chạy **chỉ đọc `GET`** trên cả CVAT local lẫn Cloud, tích hợp **AI YOLO ONNX** cục bộ chống báo oan xe xa, **tự sinh Profile từ `.pdf/.docx`** và đồng bộ **100%** với Python CLI."*

### Slide 4: Cách thức hoạt động (`2:10 – 2:25` — ~15 giây)
- **Lời dẫn gọn (Slide 4):**
  > *"Công cụ chạy hoàn toàn không cần server qua 4 bước: đọc chỉ đọc từ CVAT → nạp hoặc sinh luật JSON → quét song song 10 lỗi LiDAR cùng AI YOLO 2 vòng (toàn ảnh + zoom cận cảnh, giữ nguyên lỗi 0 điểm) → soi 3D trực tiếp. Sau đây em xin Demo ngay trên CVAT."*
  *(Lướt qua Slide 5 → Alt+Tab sang CVAT Live).*

### Phương án B (Dự phòng): Nói trực tiếp với Slide 2A & 2B (`1 phút – 1 phút 30 giây`)
*(Bấm nút **`⚡ DỰ PHÒNG: SLIDE THAY VIDEO`** ở góc phải trên của Slide 2 để chuyển ngay sang 2 slide mở bài):*

- **Slide 2A — Nỗi đau & Bài toán (`~45 giây`):**
  > *"Em chào mọi người ạ. Trong bài toán gán nhãn 3D LiDAR trên CVAT, mỗi job thường có hàng trăm khối cuboid. Khi kiểm tra thủ công bằng mắt thường, người làm nhãn rất dễ bỏ sót 4 lỗi lõi như hộp quá ít điểm LiDAR, sai kích thước theo class, hai hộp chồng nhau, ngược mũi tên hướng 180 độ, hay lỗi ẩn trong không gian 3D như hộp bị lơ lửng trên mặt đường. Điều này dẫn tới vòng lặp trả bài (Rework) nhiều lần rất tốn công sức, trong khi ở dự án thực tế trên CVAT online lại bị hạn chế quyền export/import để chạy script kiểm tra ngoài."*
- **Slide 2B — Giải pháp QC Cuboid 3D (`~35 giây`):**
  > *"Để giải quyết vấn đề này, nhóm em xây dựng công cụ **QC Cuboid 3D** gồm Chrome Extension hoạt động hoàn toàn ở chế độ **chỉ đọc (`GET`)** ngay trên trình duyệt kết hợp với Python CLI dùng chung một bộ luật `rules/*.json`. Công cụ hỗ trợ tự động 10 bộ kiểm tra, xử lý dữ liệu LiDAR song song ngay trên trình duyệt mà không làm đơ tab. Sau đây em xin demo trực tiếp trên CVAT để mọi người thấy rõ cách công cụ hoạt động ạ."*

---

## Chặng 2 — Demo trực tiếp Extension & CLI (`2:00 – 4:45`)

### Chuẩn bị TRƯỚC giờ G cho Chặng 2 (Bắt buộc làm sẵn)

#### 1. Chuẩn bị 2 tab CVAT (cùng 1 scene nuScenes)
- **Tab 1 (Job sạch):** Mở sẵn dữ liệu nuScenes gốc (chưa tiêm lỗi) ở frame 0.
- **Tab 2 (Job đã tiêm lỗi):** Duplicate/import cùng scene đó, cố tình tiêm sẵn **5 lỗi điển hình** rồi bấm **Save**:
  1. **`few_points` (`high`):** Kéo 1 chiếc `car` ra vùng trống không có điểm LiDAR (`0 điểm`).
  2. **`bad_size` + `size_consistency`:** Ở 1 keyframe của 1 chiếc `car`, kéo chiều dài lên **`8.0 m`** (vừa kích hoạt `bad_size`, vừa kích hoạt `size_consistency` lệch > ±5% so với các frame khác trong track).
  3. **`overlap` (`medium`):** Đặt 2 cuboid `car` khác `track_id` chồng lên nhau khoảng 20–30% (`IoU > 0.2`).
  4. **`heading` (`high/medium`):** Xoay ngược mũi tên đỏ (`+x`) của 1 chiếc xe đang di chuyển khoảng **`180°`**.
  5. **`out_of_range` / `attributes`:** Đặt 1 hộp ra xa `> 55 m` *(hoặc bật đồng thời `occluded + outside` ở 1 frame)*.
  - *(Riêng lỗi **`floating_box`** KHÔNG tiêm trước — để dành kéo live chưa bấm Save ở Cảnh 2B).*

#### 2. Chạy sẵn 2 lệnh Python CLI trước giờ G & mở sẵn tab VS Code Preview
- **Lệnh 1 — `check` (quét nguyên trạng job):**
  ```powershell
  python -m qccuboid check --job <JOB_ID_TIEM_LOI> --pcd --out reports/demo_check
  ```
  → Mở sẵn file `reports/demo_check/job_<JOB_ID>_report.md` ở VS Code Preview.
- **Lệnh 2 — `benchmark` (đo định lượng 10 seeds trên job sạch):**
  ```powershell
  python -m qccuboid benchmark --job <JOB_ID_SACH> --pcd --seeds 10 --out reports/demo_bench
  ```
  → Mở sẵn file `reports/demo_bench/benchmark_report.md` ở VS Code Preview.
- **Lệnh dự phòng chạy LIVE (~2 giây, offline không cần CVAT):** Gõ sẵn ở Terminal (chưa bấm Enter):
  ```powershell
  python -m qccuboid benchmark --demo
  ```

---

### Cảnh 2A: So sánh 2 Tab CVAT, Quét toàn job & "Soi 3D" không reload (`2:00 – 3:05`)
- **Màn hình:** Trình duyệt mở sẵn **Tab 1 (Job sạch)** và **Tab 2 (Job đã tiêm lỗi)**.
- **Thao tác:**
  1. Lướt nhanh 5 giây qua **Tab 1 (Job sạch)** → chuyển sang **Tab 2 (Job đã tiêm lỗi)**.
  2. Bấm nút **QC 3D** ở góc phải dưới để mở panel giao diện 8-bit tối giản.
  3. Chọn profile `default(nuscene)`, tích **Dùng dữ liệu LiDAR (tải PCD)**, bấm **▶ Chạy QC**.
  4. Chỉ vào **thanh tiến độ theo từng frame** chạy mượt nhờ pool **4 Web Worker** (không làm đơ CVAT).
  5. Bấm lọc vào 1–2 chip lỗi lõi (`heading`, `overlap`, `bad_size`, `few_points`) → **ấn đúp / Soi 3D** để CVAT tự nhảy tới đúng frame, kích hoạt hộp 3D và **nháy đỏ** ở sidebar Objects **không reload trang**.
- **Lời dẫn gọn (2A):**
  > *"Em mở sẵn 2 tab CVAT cùng 1 scene nuScenes: tab 1 là bản chuẩn, tab 2 đã tiêm sẵn 5 lỗi điển hình. Bấm Chạy QC trên tab 2, LiDAR quét song song chỉ vài giây không đơ tab. Ấn đúp **Soi 3D**, CVAT nhảy thẳng tới đúng frame và nháy đỏ đúng hộp ở sidebar mà không reload trang."*

### Cảnh 2B: Highlight kỹ thuật — Bắt `floating_box` trên box CHƯA BẤM SAVE (`3:05 – 3:40`)
- **Màn hình:** Giữ nguyên Tab 2 đang mở trên CVAT.
- **Thao tác:**
  1. Chọn 1 chiếc xe đang chạm mặt đường bình thường.
  2. Kéo trục `Z` nâng hộp lên cao khoảng `0.5 m` — **cố tình KHÔNG bấm Save**.
  3. Chuyển bộ lọc sang **Frame hiện tại** → bấm **▶ Chạy QC** → chỉ vào cảnh báo **`floating_box`** kèm khoảng hở thực tế (`gap_m`).
  4. Hạ hộp về lại mặt đường → bấm chạy lại → lỗi biến mất.
- **Lời dẫn gọn (2B):**
  > *"Tool còn đọc được trạng thái live trước khi Save: em kéo xe lơ lửng lên 0.5 mét mà không bấm Save → quét frame hiện tại báo ngay `floating_box`, hạ xuống là hết lỗi."*

### Cảnh 2C: Highlight v0.4.0 — Xác minh Cam 2D (ONNX), Sinh Profile từ PDF/DOCX & Tiện ích (`3:40 – 4:40`)
- **Màn hình:** Giữ nguyên Extension v0.4.0 trên CVAT.
- **Thao tác:**
  1. **Xác minh `few_points` bằng Camera 2D (`yolo11n.onnx`):** Mở mục gập **Cấu hình tham chiếu ảnh Cam 2D** → bật xác minh (chỉ 2 thanh trượt *Độ tự tin AI* & *Khớp IoU 2D*) → chạy lại QC → mở mục lỗi đã xác minh → bấm **"Mở bảng đối chiếu 3D ↔ 2D"**.
     - *Điểm nhấn trên màn hình:* Kéo chuột xoay đám mây điểm LiDAR ở khung trái (điểm trong hộp xanh ngọc) + chỉ khung phải (khung cam nét đứt 3D chiếu xuống khớp với khung xanh lá nét liền của AI YOLO 2D kèm `%` tự tin & `IoU 2D`), chỉ nút **Khôi phục lỗi** nếu muốn giữ lại.
  2. **Tự động sinh Profile từ Guideline (`.pdf / .docx`):** Chuyển sang tab **Quản lý Profile** → thả thử 1 file mẫu từ `docs/sample_guidelines/` (dùng BYOK Gemini hoặc Copy Prompt) → chỉ nhanh **bảng duyệt trích dẫn phân màu** (Xanh lá = trích trực tiếp từ tài liệu vs Vàng = giả định mặc định) và nút **Xuất JSON cho CLI**.
  3. *(Lướt nhanh 10 giây)* Chỉ tính năng **chiếu khung 3D sang cam 2D**, **đổi màu nền CVAT / màu cuboid** và xuất báo cáo **JSON / CSV**.
- **Lời dẫn gọn (2C):**
  > *"Ở bản **v0.4.0**, em bật thêm **Xác minh Cam 2D (YOLO ONNX)** chạy cục bộ trên trình duyệt — mở **Bảng đối chiếu 3D ↔ 2D** có thể xoay LiDAR bên trái và đối chiếu khung chiếu cam (nét đứt) với khung AI YOLO (nét liền) bên phải, tăng 4× xác minh đúng xe xa mà vẫn giữ nguyên lỗi 0 điểm. Còn sang tab **Quản lý Profile**, chỉ cần thả file Guideline `.pdf/.docx` là tự sinh Profile JSON kèm bảng duyệt xanh/vàng chống ảo giác."*

### Cảnh 2D: Show kết quả Python CLI `check` & `benchmark` (`4:10 – 4:45`)
- **Màn hình:** Chuyển sang cửa sổ **VS Code Preview** đã mở sẵn 2 báo cáo chạy trước từ lệnh `check` và `benchmark`.
- **Thao tác:**
  1. Mở tab **`job_<ID>_report.md`** (từ lệnh `check`): chỉ nhanh bảng phân loại lỗi và mức độ `high / medium / low`.
  2. Chuyển sang tab **`benchmark_report.md`** (từ lệnh `benchmark --seeds 10`): chỉ 3 bảng (Precision/Recall, IoU 3D & Heading Accuracy, Rework Simulation).
- **Lời dẫn gọn (2D):**
  > *"Song song với Extension là Python CLI dùng chung đúng 1 bộ luật JSON và model ONNX: `check` xuất báo cáo lỗi Markdown/CSV, còn `benchmark` tự tiêm lỗi 10 lần để đo định lượng IoU 3D và Heading Accuracy."*

---

## Chặng 3 — Bằng chứng 3 Trụ cột Kiểm chứng & Kết thúc (`4:45 – 6:30`)

### Lời dẫn chuyển tiếp sang Chặng 3 (~10 giây)
> *"Để chứng minh hiệu quả một cách khách quan, nhóm em kiểm chứng bằng **2 cách độc lập**: test mù A/B trên người thật và chạy Benchmark tự động trên 3 bộ dữ liệu chuẩn."*

### Slide 6: Test mù A/B trên người thật (~25 giây)
- **Lời dẫn gọn (Slide 6):**
  > *"Ở **Slide 6**: tiêm thủ công đủ 10 loại lỗi tool bắt trúng **10/10**. Trên 2 bộ test mù gần 900 cuboid, dùng Extension cắt thời gian từ **90 phút xuống 35 phút (giảm 61.1%)**, giảm một nửa số vòng Rework và bắt **100% (15/15)** lỗi đơn frame ngay lượt đầu."*

### Slide 7: Benchmark Đa Dataset (~25 giây)
- **Lời dẫn gọn (Slide 7):**
  > *"Ở **Slide 7**, nhóm kiểm chứng độ tổng quát hóa trên **3 bộ dữ liệu khác hoàn toàn về cảm biến**: **Argoverse 2** (10 Hz), **KITTI 3D** (64 tia) và **nuScenes** (32 tia). Chỉ cần đổi Profile JSON, Recall đạt **85.8% – 93.4%**, `IoU 3D` phục hồi lên **0.948 – 0.980**, `Heading Accuracy` lên tới **99.7%**, và Rework mô phỏng giảm **76% – 89%**."*

### Slide 8: Giá trị cốt lõi & Mời Q&A (~20 giây)
- **Lời dẫn gọn (Slide 8):**
  > *"Cuối cùng, giá trị lớn nhất của **QC Cuboid 3D** là: giải phóng sức người để chấm dứt vòng lặp Rework, bảo vệ chất lượng dữ liệu đầu vào cho AI, và sẵn sàng triển khai ngay trên mọi dự án CVAT chỉ bằng 1 click thả file Guideline. Em xin cảm ơn mọi người đã lắng nghe và rất mong nhận được câu hỏi ạ."*

---

## Checklist Chuẩn bị trước giờ G & Phương án Dự phòng (Plan B)

### 1. Sẵn sàng 4 cửa sổ (chỉ cần `Alt + Tab`, không gõ lệnh dài)
- [ ] **Cửa sổ 1:** Video hoạt hình 1 phút (ưu tiên, đã test bật tiếng + có sẵn phụ đề) **và** bộ Slide đầy đủ `1 → 5` (Slide 1–3 để sẵn làm dự phòng mở bài, Slide 4–5 dùng chốt số liệu sau Demo).
- [ ] **Cửa sổ 2:** CVAT local mở sẵn **1 job đã tiêm lỗi**, đã đăng nhập, load xong frame 0, Extension **v0.2.8** đã bật.
- [ ] **Cửa sổ 3:** VS Code mở sẵn 2 tab Preview: `<name>_report.md` (lệnh `check`) và `reports/bench_job_0796/benchmark_report.md` (lệnh `benchmark`).
- [ ] **Cửa sổ 4 (dự phòng):** Terminal đứng sẵn tại thư mục dự án, gõ sẵn lệnh `python -m qccuboid benchmark --demo` (chưa bấm Enter).

### 2. Phương án dự phòng (Plan B)
- **Nếu CVAT local lag/treo lúc demo:** Mở ngay clip quay màn hình dự phòng (1.5 phút) của Cảnh 2A + 2B, sau đó bấm Enter chạy `python -m qccuboid benchmark --demo` (chạy offline ~2 giây) để chứng minh engine chạy thật.
- **Nếu Video 1 phút bị lỗi âm thanh / lag / không phát được:** Không mất thời gian xử lý kỹ thuật — tắt video ngay lập tức và chuyển sang **Phương án B (Slide 1–3)** để nói trực tiếp trong đúng 1 phút.

---

## Bộ Q&A thủ sẵn khi bị hỏi

1. **Hỏi: Tại sao trên dữ liệu chuẩn / Extension vẫn còn các cảnh báo ít điểm LiDAR (`few_points`)?**
   - **Đáp:** Trong huấn luyện xe tự hành, ngoài các mô hình chỉ dùng LiDAR còn có các mô hình **kết hợp đa cảm biến (LiDAR + Camera 2D)**. Trên dữ liệu thật như nuScenes, nhiều vật thể ở xa hoặc bị che khuất tạm thời chỉ có 1–2 điểm LiDAR nhưng lại hiện rất rõ trên ảnh Camera 2D (hoặc xuất hiện rõ ở frame trước/sau), nên nhãn đó vẫn hoàn toàn hợp lệ để đưa vào huấn luyện. Vì vậy, cảnh báo `few_points` mức `medium` đóng vai trò **nhắc người làm nhãn đối chiếu lại với ảnh camera 2D** (nếu đúng thì bấm **Bỏ qua lỗi**), còn mức `high` (`0 điểm`) mới là hộp rỗng cần ưu tiên kiểm tra sửa.

2. **Hỏi: Tool này dành cho Annotator hay QC và tại sao?**
   - **Đáp:** Tool dùng được cho **cả hai**, nhưng **người dùng chính là Annotator**. Vì mục tiêu cốt lõi của bài toán N2-04C là **giảm số vòng trả lại (Rework rounds)**: thay vì làm xong rồi nộp lên chờ QC soi lỗi và trả về sửa nhiều lần, Annotator tự chạy QC để bắt và sửa dứt điểm các lỗi hình học/guideline ngay trước khi nộp. Về phía QC, tool giúp rà soát nhanh lần cuối và xuất báo cáo `JSON/CSV` minh bạch.

3. **Hỏi: Tại sao làm Chrome Extension rồi mà còn làm thêm Python CLI?**
   - **Đáp:** Hai phiên bản phục vụ 2 nhu cầu bổ trợ nhau nhưng dùng chung đúng **1 bộ luật `rules/*.json`** (khớp kết quả 100%):
     - **Chrome Extension:** Phục vụ thao tác trực quan ngay trên trình duyệt (đặc biệt trên CVAT online bị hạn chế export, không cần cài Python).
     - **Python CLI:** Phục vụ chạy tự động hàng loạt trên nhiều job (batch/CI) và chạy **Benchmark định lượng** (tự tiêm lỗi qua 10 seeds để đo Precision/Recall, IoU 3D, Heading Accuracy).

4. **Hỏi: `Pose` là gì? `Calib` là gì?**
   - **Đáp:**
     - **`Pose` (Ego-pose):** Tọa độ vị trí (`translation`) và góc xoay (`rotation`) của **chính xe tự hành** trong hệ tọa độ thế giới theo từng frame — giúp loại trừ chuyển động của xe mình để xác định chính xác hướng di chuyển thật của các xe xung quanh.
     - **`Calib` (Calibration — Hiệu chuẩn cảm biến):** Tham số vị trí và góc lắp đặt tương đối giữa cảm biến **LiDAR và Camera** (ma trận nội tại/ngoại tại) — dùng để chiếu chính xác khung cuboid 3D từ không gian LiDAR sang ảnh camera 2D.

5. **Hỏi: Các câu hỏi về số liệu Benchmark (sao `few_points` Precision còn thấp, hay IoU tự sửa vs sửa tay, hay `heading` Recall `0.679`)?**
   - **Đáp:**
     - *Về `few_points` Precision:* Benchmark chấm theo chế độ *strict* (chỉ coi lỗi máy tiêm là đúng), nên các vật thể ở rất xa (`≥ 25 m`) có 1–2 điểm LiDAR trên GT nuScenes bị tính là báo nhầm; sau khi tinh chỉnh ngưỡng theo phản hồi QA, cảnh báo nền trên GT đã giảm **50%** (`269 → 134`).
     - *Về IoU 3D (`0.844 → 0.984`):* Tự sửa tự động chỉ kẹp lại biên kích thước/xoay 180°/xóa box trùng chứ không tự đoán lại tọa độ tâm xe bị kéo lệch; giá trị lớn nhất của tool là **chỉ đúng hộp lỗi cho người sửa** (đưa IoU 3D toàn bộ lên `0.984`, IoU hộp lỗi lên `0.945`).
     - *Về `heading` Recall (`0.679`) nhưng Precision `0.999`:* Thuật toán ưu tiên **không báo oan** (cần dấu hiệu lệch ổn định qua nhiều keyframe), nên các đoạn track quá ngắn hoặc chỉ lật ở 1 frame đầu/cuối ít bị gắn cờ hơn.

6. **Hỏi: Tại sao Extension dùng 4 Web Worker để xử lý LiDAR?**
   - **Đáp:** Mỗi frame LiDAR nuScenes có khoảng ~35.000 điểm 3D; nếu giải mã và tính toán trên luồng chính (main thread) của trình duyệt sẽ làm đơ giao diện 3D của CVAT. Tách sang **4 Web Worker** chạy song song giúp quét nhanh cả job mà thao tác kéo/xoay CVAT vẫn mượt, đồng thời giữ mức tiêu thụ RAM/CPU vừa phải cho laptop phổ thông.

7. **Hỏi: Extension chạy trên CVAT online / CVAT Cloud (`app.cvat.ai`) có an toàn không, có sửa nhầm dữ liệu không?**
   - **Đáp:** Tuyệt đối an toàn. Extension chỉ gọi API **`GET`** trên cùng origin (`same-origin`), không bao giờ gọi `POST/PUT/PATCH/DELETE`, và toàn bộ xử lý LiDAR lẫn AI ONNX chạy cục bộ trong trình duyệt, không gửi dữ liệu CVAT ra máy chủ ngoài.

8. **Hỏi: Xác minh Cam 2D chạy YOLO (`yolo11n.onnx`) ngay trong trình duyệt có nặng không, có cần server GPU không, và có sợ bỏ sót lỗi `0 điểm` không?**
   - **Đáp:**
     - **Không cần server GPU:** Model `yolo11n.onnx` (~10.2 MB) chạy trực tiếp bằng `onnxruntime-web` (WASM) trong Web Worker riêng, mỗi ảnh camera chỉ tải & chạy tối đa 1 lần, và mặc định **TẮT** để không tốn tài nguyên khi chưa cần.
     - **Không bao giờ bỏ sót lỗi `0 điểm`:** Tool khóa cứng quy tắc an toàn — mọi hộp `0 điểm LiDAR` (`high`) luôn được giữ nguyên, chỉ xác minh các cảnh báo `medium` (≥ 1 điểm), và mọi hộp được xác minh đều nằm trong mục thu gọn kèm **Bảng đối chiếu 3D ↔ 2D** để người dùng kiểm tra hoặc bấm **Khôi phục lỗi** bất kỳ lúc nào.
     - **Tại sao dùng 2 vòng (Full-frame + ROI Zoom)?** Vì ảnh 1600×900 khi thu nhỏ về 640×360 dễ làm mất xe ở xa; vòng 2 tự cắt vùng ảnh gốc quanh khung chiếu 3D (đệm ≥ 120 px) chạy lại giúp tăng gấp **4×** tỷ lệ xác minh đúng xe thật (`3/21 → 12/21` trên 20 frame `scene-0757`).

9. **Hỏi: Tính năng sinh Profile từ file PDF/DOCX bằng AI có sợ AI bị "ảo giác" (hallucination) ra ngưỡng sai không? Và có làm lộ dữ liệu CVAT không?**
   - **Đáp:**
     - **Chống ảo giác 2 lớp:** Mọi JSON AI trả về đều bị kiểm duyệt bắt buộc qua bộ kiểm tra tất định `QC.validateProfile()`, đồng thời hiển thị **bảng duyệt trích dẫn phân màu** — **Xanh lá** (trích trực tiếp kèm câu/hàng bảng gốc trong Guideline) vs **Vàng** (tham số tài liệu không ghi, tool điền giả định mặc định) để con người duyệt trước khi lưu.
     - **An toàn dữ liệu:** Chế độ BYOK Gemini API chỉ gửi **duy nhất file Guideline**, tuyệt đối không bao giờ gửi annotation hay ảnh/LiDAR từ CVAT. Nếu muốn dùng miễn phí không cần API key, có sẵn chế độ **Copy Prompt / Dán JSON**.

10. **Hỏi: Trong bảng Benchmark Đa Dataset, tại sao KITTI 3D không có `heading` (`n/a`) và Recall `few_points` là `37.0%`?**
    - **Đáp:** Bộ mẫu `kitti_sample` (45 frame rời, không có `track_id` liên tục giữa các frame) nên kiểm tra `heading` theo quỹ đạo track tự động bỏ qua (`n/a`). Còn Recall `few_points` thấp hơn (`37.0%`) là do LiDAR KITTI **64 tia dày gấp đôi** nuScenes 32 tia, nên khi benchmark dịch chuyển hộp ra vị trí khác vẫn dễ vướng vào nhiều điểm nền/điểm lân cận.

11. **Hỏi: Trên Argoverse 2 sao có `61` cảnh báo `overlap` trên GT gốc?**
    - **Đáp:** Trên dữ liệu Argoverse 2 gốc có nhiều cụm vật thể sát nhau (ví dụ người đi bộ gần xe hoặc cặp xe đầu kéo/rơ-moóc, hoặc các hộp GT sát nhau vượt ngưỡng `IoU` mặc định của profile `av2`), nhưng khi chạy benchmark tiêm lỗi thì `overlap` vẫn bắt chính xác **100%** và Precision tổng vẫn đạt cao (**85.3%**).


---

## Phụ lục Ôn bài — Giải thích chi tiết Số liệu (Trung Hiếu, Lâm Anh & Thanh Tùng)

> **Mục đích:** Giúp người thuyết trình hiểu bản chất **từng con số** trên Slide 4, Slide 5 và trong báo cáo tự sinh `benchmark_report.md` bằng ngôn ngữ đời thường, không bị lúng túng nếu bị hỏi bất kỳ cột nào.

---

### Phần A — Hiểu trọn vẹn phần Benchmark của Lâm Trung Hiếu (Slide 5 & `benchmark_report.md`)

#### 1. Lệnh `qccuboid benchmark` thực chất đang làm thí nghiệm gì?
Hãy tưởng tượng như một **bài kiểm tra chấm điểm tự động** cho chính công cụ QC Cuboid 3D trên **3 job nuScenes thật** (Job 20, 21, 22 — tổng cộng **2.410 cuboid**):
- **Ground Truth (GT — Đáp án chuẩn):** Lấy 2.410 hộp 3D chuẩn của nuScenes làm "đáp án đúng 100%".
- **Tự động tiêm lỗi (`8%` số hộp):** Máy tính tự đóng vai một Annotator vẽ ẩu — lấy ngẫu nhiên 8% số hộp đem "phá hỏng" theo 4 lỗi lõi (`few_points`, `bad_size`, `overlap`, `heading`).
- **`10 seeds` là gì?** Máy lặp lại trò chơi "phá hỏng ngẫu nhiên → chạy tool bắt lỗi → sửa lại" đúng **10 lần với 10 bộ ngẫu nhiên khác nhau**, rồi lấy **trung bình cộng** để kết quả khách quan, không bị ăn may.

#### 2. Giải thích Bảng 1: `Precision`, `Recall`, `F1-Score` (Độ chính xác bắt lỗi)
- **`Recall` (Độ nhạy — "Có bỏ sót lỗi không?"):**
  - Trong 100 lỗi máy cố tình tiêm vào, tool bắt được bao nhiêu lỗi?
  - Ví dụ: `bad_size` Recall = **`1.000` (100%)** → tiêm 100 hộp sai kích thước, tool bắt đủ cả 100, không sót hộp nào. `overlap` Recall = **`0.984` (98.4%)** → gần như không sót.
- **`Precision` (Độ chuẩn — "Bắt có bị oan không?"):**
  - Trong 100 cảnh báo tool báo ra, có bao nhiêu cảnh báo đúng là lỗi thật (không phải báo nhầm trên hộp đúng)?
  - Ví dụ: `heading` Precision = **`0.999` (99.9%)** → hễ tool báo ngược hướng là gần như chắc chắn 100% đúng lỗi, không báo oan.
  - **Tại sao `Precision (strict)` của `few_points` lại thấp (`0.411`)?**
    - Chữ `strict` nghĩa là máy chấm rất khắt khe: **chỉ tính là đúng nếu hộp đó nằm trong danh sách máy vừa tiêm lỗi**.
    - Trên dữ liệu nuScenes gốc vốn đã có sẵn các vật thể ở rất xa (`≥ 25 m`) chỉ có 1–2 điểm LiDAR (gọi là **`gt_preexisting_issues` — cảnh báo sẵn có trên GT**). Khi tool cảnh báo các hộp này, máy chấm quy hết thành "báo nhầm", làm tụt `Precision`. Sau khi tinh chỉnh ngưỡng theo phản hồi QA, số cảnh báo nền trên GT giảm **50%** (từ `269 → 134`).
- **`F1-Score` (Điểm tổng hợp cân bằng giữa Precision & Recall):**
  - Tổng hợp 4 lỗi lõi sau tinh chỉnh đạt **`Precision = 0.880` / `Recall = 0.903` / `F1 = 0.891`** → rất cao cho một bài toán kiểm định 3D thực tế.

#### 3. Giải thích Bảng 2: Chất lượng hình học (`IoU 3D` & `Heading Accuracy`)
Đây là **2 chỉ số chuẩn đầu ra bắt buộc của đề tài N2-04C**:
- **`IoU 3D` (Intersection over Union 3D — Độ trùng khớp thể tích 3D, thang `0 → 1`):**
  - Đo xem hộp 3D vẽ ra khớp với hộp đáp án chuẩn bao nhiêu phần trăm thể tích (`1.0` là khớp tuyệt đối).
  - **Trước khi dùng tool (bị tiêm lỗi):** `IoU 3D` toàn bộ 2.410 hộp tụt xuống **`0.844`**; tính riêng trên các hộp bị lỗi thì chỉ còn **`0.476`**.
  - **Sau khi sửa theo gợi ý của tool:**
    - Nếu để **máy tự sửa tự động (`Auto-fix`)** thì chỉ tăng nhẹ (`0.844 → 0.860`) vì máy chỉ biết xoay lại 180° hoặc xóa hộp trùng, không tự đoán được vị trí tâm xe bị kéo lệch.
    - Giá trị thực sự của tool là **chỉ đúng hộp lỗi cho người gán nhãn sửa bằng tay (`Cận trên sửa tay`)**: khi đó `IoU 3D` toàn bộ phục hồi lên **`0.984`** và `IoU 3D` trên hộp lỗi vọt từ **`0.476 → 0.945`**!
- **`Heading Accuracy` (Độ chính xác hướng đầu xe):**
  - **Tại sao phải đo thêm chỉ số này?** Vì một chiếc xe hình chữ nhật nếu bị **xoay ngược 180°** thì thể tích hộp vẫn khớp y hệt (`IoU 3D` vẫn gần `1.0`), nhưng hướng mũi tên đỏ bị ngược hoàn toàn!
  - Kết quả: Dùng tool giúp `Heading Accuracy` tăng từ **`93.7% → 97.9%` (`+4.2 điểm %`)**.

#### 4. Giải thích Bảng 3: `Rework Simulation` (Số vòng trả lại mô phỏng: `3.03 → 0.43`, giảm `85.8%`)
- Đây là con số **mô phỏng toán học từ `Recall`** (khác với số đo người thật của Thanh Tùng):
  - Giả định một job có 10 lỗi, nếu không có tool thì mỗi vòng kiểm tra bằng mắt thường người review bắt được 50% lỗi còn lại → trung bình cần **`3.03 vòng`** mới sạch lỗi.
  - Khi có tool (Recall ~90%), tool đã quét sạch ~90% lỗi ngay trước khi nộp → số vòng trả lại giảm mạnh xuống còn **`0.43 vòng` (giảm `85.8%`)**.

---

### Phần B — Hiểu trọn vẹn Giai đoạn 3 của Phạm Lâm Anh & Phạm Thanh Tùng (Slide 4)

#### 1. Hai bạn đã phối hợp làm "Test mù A/B" như thế nào?
Để chứng minh tool có ích với **người thật** (không chỉ trên máy tính mô phỏng), hai bạn làm quy trình **Test mù (Blind Test)** giống hệt thực tế:
- **Vai trò của Lâm Anh (Người ra đề thi):**
  1. Trước đó (GĐ 1–2), Lâm Anh đã trực tiếp tiêm thủ công đủ **10/10 loại lỗi** trên `Job 28` (527 cuboid) để xác nhận Extension bắt trúng **10/10** và test UX mượt.
  2. Sang GĐ 3, Lâm Anh tạo **2 bộ đề thi test mù**: **`BlindTest1` (`Job 35`, 436 cuboid, 48 frame)** và **`BlindTest2` (`Job 36`, 423 cuboid, 48 frame)**, cố tình giấu **13 lỗi/job** vào bên trong rồi giữ kín đáp án, không cho Thanh Tùng biết vị trí lỗi.
- **Vai trò của Thanh Tùng (Người làm bài thi & bấm giờ):**
  - **Luồng A — Baseline (Thủ công, tắt hoàn toàn Extension):** Tùng mở `Job 35`, tự lướt mắt từng frame trong 48 frame để soi lỗi và sửa → bấm giờ hết **90 phút**, chỉ tìm ra `11/13` lỗi (bị mỏi mắt sót 1 lỗi `heading 180°` và nhìn nhầm 1 lỗi `size_consistency`), nên phải mất **2 vòng Rework**.
  - **Luồng B — Pilot (Bật Extension QC 3D + nút Soi 3D):**
    - *Lượt kiểm chéo trên `Job 35`:* Bật tool quét lại chỉ mất **25 phút** (giảm **72%** so với 90 phút).
    - *Lượt độc lập trên `Job 36` (bài mới hoàn toàn — con số công bằng nhất để so sánh):* Bật tool quét + dùng **Soi 3D** nhảy thẳng tới từng lỗi chỉ mất **35 phút** → so với 90 phút là **giảm `61.1%` thời gian** (tiết kiệm **55 phút/job**!), và chỉ cần **1 vòng** (giảm **50%** số vòng Rework).

#### 2. Hiểu bản chất con số `7/7` và `8/8` (`15/15 = 100%` lỗi đơn frame)
- Trong 13 lỗi Lâm Anh tiêm ở mỗi bài test mù có 2 nhóm:
  - **Nhóm lỗi đơn frame** (7 lỗi ở Job 35 + 8 lỗi ở Job 36 = **15 lỗi**, gồm box bay, box rỗng 0 điểm, box rác `1×1×1m`, box kéo dài `8m`...): Extension bắt trúng **15/15 (`100%`) ngay từ lượt đầu tiên**, không sót ca nào.
  - **Nhóm lỗi theo chuỗi track** (6 lỗi ở Job 35 + 5 lỗi ở Job 36, như ngược hướng `heading` qua các frame): Do lúc xuất file test mù từ CVAT bị xuất thành các hộp rời từng frame (mất mã nối chuỗi `track_id`), nên các bộ kiểm tra cần theo dõi xe di chuyển qua nhiều frame không chạy được trên 2 file này *(còn khi có `track_id` đầy đủ như trên `Job 28` của Lâm Anh và 3 job của Trung Hiếu thì tool bắt bình thường)*.
- **Cách trình bày an toàn:** Trên Slide 4 bạn chỉ cần tự tin nói các con số chính: **giảm `61.1%` thời gian QC (`90 → 35 phút`)**, **giảm `50%` số vòng Rework (`2 → 1 vòng`)**, và **bắt `100%` lỗi đơn frame ngay vòng 1 (`15/15`) + `10/10` loại lỗi tiêm thủ công**. Chỉ khi nào bị hỏi sâu tại sao ghi *"đơn frame"* thì mới giải thích ngắn gọn do file test mù xuất dạng hộp rời không có `track_id`.
