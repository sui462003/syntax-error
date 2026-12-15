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
   > *"Em chào mọi người ạ. Hôm nay e đại diện cho nhóm em trình bày về sản phẩm QC Cuboid 3D cho Cvat. để mở đầu phần trình bày của nhóm, e xin Mời mọi người xem nhanh video mở đầu mô phỏng câu chuyện thực tế giữa Annotator và QC trên CVAT."*
   *(Bấm phát toàn màn hình `docs/demo_intro_8bit.mp4` — `1 phút 32 giây`).*

2. **Phát Video `docs/demo_intro_8bit.mp4` (`0:10 – 1:42`):**
   - 9 cảnh 8-bit dẫn trọn mạch bài toán & giải pháp.

3. **Lời dẫn chốt sau khi hết video (`1:42 – 1:50` — ~8 giây):**
   > *"Từ tình huống trong video, em xin điểm nhanh vì sao bài toán này nghiêm trọng và cách công cụ vận hành trước khi Demo trực tiếp."*

### Slide 3: Bài toán nghiêm trọng & Điểm nổi bật (`1:50 – 2:10` — ~20 giây)
- **Lời dẫn gọn (Slide 3):**
  > *"Một job 450 cuboid mất 90 phút QC thủ công — trả 2–3 vòng là mất tới tận 4 tiếng, đội chi phí gấp 2–3 lần; còn lỗi ngược hướng 180 độ tuy IoU vẫn cao nhưng làm AI học ngược hoàn toàn. với tool **QC Cuboid 3D** nổi bật ở 4 điểm: chạy **read only bằng api  `GET`** trên cả CVAT local lẫn Cloud, tích hợp **AI YOLO ** cục bộ chống báo oan xe xa, **tự sinh Profile từ tài liệu như `pdf hoặc docs ** và đồng bộ **100%** với Python CLI."*

### Slide 4: Cách thức hoạt động (`2:10 – 2:25` — ~15 giây)
- **Lời dẫn gọn (Slide 4):**
  > *"Công cụ chạy hoàn toàn không cần server qua 4 bước như sau: đọc apiget từ CVAT →(sau đó sẽ) nạp hoặc sinh luật JSON có sẵn →(từ đó) quét song song 10 lỗi LiDAR cùng AI YOLO 2 vòng  → và cuối cùng là soi 3D các lỗi mà tool phát hiện. Sau đây em xin Demo ngay trên CVAT."*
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
  > *"Em đã mở sẵn 2 tab CVAT cùng 1 scene data nuScenes giống nhau: tab 1 là bản chuẩn, tab 2 đã tiêm sẵn 6 lỗi điển hình.Em đã chạy trước 2 tab để cho mọi người thấy được sự khác biệt, "*



### Cảnh 2C: Highlight v0.4.0 — Xác minh Cam 2D (ONNX), Sinh Profile từ PDF/DOCX & Tiện ích (`3:40 – 4:40`)
- **Màn hình:** Giữ nguyên Extension v0.4.0 trên CVAT.
- **Thao tác:**
  1. **Xác minh `few_points` bằng Camera 2D (`yolo11n.onnx`):** Mở mục gập **Cấu hình tham chiếu ảnh Cam 2D** → bật xác minh (chỉ 2 thanh trượt *Độ tự tin AI* & *Khớp IoU 2D*) → chạy lại QC → mở mục lỗi đã xác minh → bấm **"Mở bảng đối chiếu 3D ↔ 2D"**.
     - *Điểm nhấn trên màn hình:* Kéo chuột xoay đám mây điểm LiDAR ở khung trái (điểm trong hộp xanh ngọc) + chỉ khung phải (khung cam nét đứt 3D chiếu xuống khớp với khung xanh lá nét liền của AI YOLO 2D kèm `%` tự tin & `IoU 2D`), chỉ nút **Khôi phục lỗi** nếu muốn giữ lại.
  2. **Tự động sinh Profile từ Guideline (`.pdf / .docx`):** Chuyển sang tab **Quản lý Profile** → thả thử 1 file mẫu từ `docs/sample_guidelines/` (dùng BYOK Gemini hoặc Copy Prompt) → chỉ nhanh **bảng duyệt trích dẫn phân màu** (Xanh lá = trích trực tiếp từ tài liệu vs Vàng = giả định mặc định) và nút **Xuất JSON cho CLI**.
  3. *(Lướt nhanh 10 giây)* Chỉ tính năng **chiếu khung 3D sang cam 2D**, **đổi màu nền CVAT / màu cuboid** và xuất báo cáo **JSON / CSV**.
- **Lời dẫn gọn (2C):**
  > *"ngoài ra Ở bản mới này, em bật thêm **Xác minh Cam 2D ** chạy cục bộ trên trình duyệt sử dụng mô hình yolo11n để detect trên cam 2D — giúp tăng tỉ lệ xác minh đúng xe xa chỉ có ít điểm lidar bên trong cuboid .------------- Còn sang tab **Quản lý Profile**, thì hoàn toàn có thể hiệu trỉnh cho các bộ dataset hay dự án khác nhau không chỉ nuscene, ngoài ra e đã thêm 1 tính năng mới cho công cụ giúp tự sinh ra profile dựa trên tài liệu guildeline--------------------còn ở tab cài đặt hoàn toàn có thể tùy chỉnh giao diện như đổi màu cvat hoặc tool hay màu sắc cuboid cho dẽ nhìn "*

### Cảnh 2D: Show kết quả Python CLI `check` & `benchmark` (`4:10 – 4:45`)
- **Màn hình:** Chuyển sang cửa sổ **VS Code Preview** đã mở sẵn 2 báo cáo chạy trước từ lệnh `check` và `benchmark`.
- **Thao tác:**
  1. Mở tab **`job_<ID>_report.md`** (từ lệnh `check`): chỉ nhanh bảng phân loại lỗi và mức độ `high / medium / low`.
  2. Chuyển sang tab **`benchmark_report.md`** (từ lệnh `benchmark --seeds 10`): chỉ 3 bảng (Precision/Recall, IoU 3D & Heading Accuracy, Rework Simulation).
- **Lời dẫn gọn (2D):**
  > *"Song song với Extension là Python CLI dùng chung đúng 1 bộ luật JSON và model yolo: như mọi người có thể thấy thì nó khớp hoàn toàn với kết quả trên cvat  

---

## Chặng 3 — Bằng chứng 3 Trụ cột Kiểm chứng & Kết thúc (`4:45 – 6:30`)

### Lời dẫn chuyển tiếp sang Chặng 3 (~10 giây)
> *"Để chứng minh hiệu quả một cách khách quan, nhóm em kiểm chứng bằng **2 cách độc lập**: test mù A/B trên người thật và chạy Benchmark tự động trên 3 bộ dữ liệu chuẩn."*

### Slide 6: Test mù A/B trên người thật (~20 giây)
- **Lời dẫn gọn (Slide 6):**
  > *"Ở slide 6 là thực nghiệm A/B test mù trên gần 900 cuboid của bạn Tùng: dùng Extension cắt thời gian từ **90 phút xuống 35 phút (giảm 61.1%)**, giảm một nửa số vòng Rework từ 2 xuống chỉ còn 1 vòng."*

### Slide 7 (6B): Chi tiết 10/10 loại lỗi đã tiêm & tỷ lệ bắt trúng (~15 giây)
- **Lời dẫn gọn (Slide 7):**
  > *"Sang slide 7 là bảng đối chiếu chi tiết từng lỗi đã cố tình tiêm: cả **10/10 loại lỗi** trên Job 28 (527 cuboid) và **15/15 lỗi** trong đề test mù, tool đều bắt trúng **100%** ngay lượt đầu, vượt hẳn mức 84.6% khi kiểm bằng mắt thường."*

### Slide 8 (7A): Benchmark Đa Dataset — Đủ 6 Scene / 3.894 Cuboid (~20 giây)
- **Lời dẫn gọn (Slide 8):**
  > *"Sang slide 8, nhóm kiểm chứng độ tổng quát hóa trên đủ **4 bộ nuScenes**, **Argoverse 2** và **KITTI 3D** (tổng 3.894 cuboid). Chỉ cần đổi Profile JSON, cả 6 scene đều đạt Recall ổn định **85.8% – 93.4%**, riêng `bad_size` và `overlap` gần như đạt tuyệt đối **97% – 100%**."*

### Slide 9 (7B): Hiệu quả Trước → Sau khi sửa theo gợi ý Tool (~20 giây)
- **Lời dẫn gọn (Slide 9):**
  > *"Và ở slide 9 là mức cải thiện trực tiếp **trước và sau khi sửa** trên cả 6 scene: **IoU 3D** phục hồi từ **0.845 lên 0.969** (nuScenes tới **0.983**), **Heading Accuracy** đạt tới **99.7%**, và số vòng Rework mô phỏng giảm **76% – 89%**."*

### Slide 10: Giá trị cốt lõi & Mời Q&A (~20 giây)
- **Lời dẫn gọn (Slide 10):**
  > *"Cuối cùng, giá trị lớn nhất của **QC Cuboid 3D** là: giải phóng sức người để chấm dứt vòng lặp Rework, bảo vệ chất lượng dữ liệu đầu vào cho AI, và sẵn sàng triển khai ngay trên mọi dự án CVAT. Đó là phần trình bày của nhóm em, em xin cảm ơn mọi người đã lắng nghe và rất mong nhận được các câu hỏi ạ."*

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

### Câu hỏi "xoáy" từ Giám khảo khó tính — Xác minh Cam 2D (`yolo11n.onnx`) & Sinh Profile tự động

12. **Hỏi (Xoáy về `yolo11n` & ngưỡng `0.15`): Tại sao lại dùng `yolo11n` (bản nano nhỏ nhất) và để ngưỡng confidence thấp tới `0.15`? Không sợ AI nhận diện nhầm rồi xóa oan lỗi thật sao?**
    - **Đáp:** Nhóm chọn `yolo11n.onnx` (~10.2 MB) vì đây là **điểm cân bằng tốt nhất để chạy mượt 100% cục bộ trong trình duyệt không cần GPU**. Để tránh nhận diện nhầm ở ngưỡng `0.15`, hệ thống khóa **4 lớp bảo vệ**:
      1. **Chỉ chạy trên vùng đã có hộp 3D chiếu xuống** và bắt buộc phải **khớp cả nhóm class tương thích lẫn `IoU 2D ≥ 0.25`** (không phải thấy vật gì trên ảnh cũng nhận).
      2. **Không bao giờ bỏ qua lỗi `0 điểm LiDAR` (`high`)**, chỉ đối chiếu cảnh báo `medium` (≥ 1 điểm).
      3. Người dùng có thể kéo **2 thanh trượt Độ tự tin AI (`5%–80%`) & Khớp IoU 2D (`0.10–0.60`)** nếu muốn siết chặt hơn.
      4. Lỗi được xác minh **không bị xóa âm thầm** mà nằm trong mục thu gọn kèm **Bảng đối chiếu 3D ↔ 2D** để người QC soi lại và bấm **Khôi phục lỗi** bất kỳ lúc nào.

13. **Hỏi (Xoáy về vật thể ngoài COCO & trường hợp che khuất 2D): Nếu gặp vật thể ngoài bộ COCO (như `traffic_cone`, `barrier`, xe chuyên dụng) hoặc 2 xe đứng che nhau theo góc nhìn camera thì hệ thống xử lý thế nào?**
    - **Đáp:**
      - **Với vật thể ngoài bộ COCO (`traffic_cone`, `barrier`...):** Hệ thống áp dụng nguyên tắc **an toàn mặc định (fail-safe)** — không ép khớp vào COCO mà **giữ nguyên cảnh báo `few_points`** để người QC kiểm tra thủ công.
      - **Với trường hợp che khuất 2D:** Chính vì rủi ro hai xe trùng góc chiếu 2D, nên hệ thống mới cung cấp **Bảng đối chiếu 3D ↔ 2D** đặt song song đám mây điểm LiDAR xoay 3D bên trái và ảnh camera 2D bên phải; đồng thời mặc định tính năng này **TẮT** và cho phép bật/tắt linh hoạt kèm nút **Khôi phục lỗi**.

14. **Hỏi (Xoáy về CSP trình duyệt & hiệu năng 240 ảnh): CVAT có chính sách CSP chặt, làm sao chạy được `onnxruntime-web` WASM? Và nếu 1 job có 40 frame × 6 camera = 240 ảnh thì có làm treo máy không?**
    - **Đáp:**
      - **Vượt qua CSP an toàn:** Extension chạy `onnxruntime-web` (WASM) trong một **Web Worker tách riêng (`qc_vision2d_worker.js`)** nằm trong origin của Extension, hoàn toàn độc lập với CSP của trang CVAT.
      - **Tối ưu không bị quá tải:** Hệ thống **không chạy YOLO trên toàn bộ 240 ảnh**, mà chỉ gom các cặp `(frame, camera)` thực sự có cảnh báo `few_points` mức `medium` chiếu vào — mỗi ảnh liên quan chỉ tải và suy luận tối đa **1 lần**, nên tốc độ rất nhanh và không làm đơ CVAT.

15. **Hỏi (Xoáy về trách nhiệm khi AI sinh Profile sai): Guideline thực tế dài hàng chục trang nhiều ngoại lệ — nếu AI hiểu sai 1 dòng sinh ra Profile sai khiến cả đội QC chạy theo thì sao?**
    - **Đáp:** Nhóm thiết kế theo triết lý **Human-in-the-Loop (AI hỗ trợ, con người chốt)** chứ tuyệt đối không tự động áp luật mù quáng:
      1. Mọi JSON AI sinh ra đều qua bộ kiểm duyệt tất định **`QC.validateProfile()`** để chặn sai cấu trúc, sai kiểu số hoặc khoảng `[min, max]` vô lý.
      2. Giao diện hiện **bảng duyệt trích dẫn phân màu**: **Xanh lá** (trích trực tiếp kèm câu/hàng bảng gốc trong Guideline để đối chiếu trong 5 giây) vs **Vàng** (tham số tài liệu không ghi, hệ thống điền giả định mặc định). Tech Lead chỉ bấm **Lưu & Áp dụng** sau khi đã rà soát xong các dòng màu vàng.

16. **Hỏi (Xoáy về bảo mật doanh nghiệp & API Key): Doanh nghiệp cấm gửi Guideline nội bộ lên Gemini hoặc nhân viên không có API key thì tính năng này có vô dụng không?**
    - **Đáp:** Hoàn toàn không:
      - **Không cần API Key:** Có sẵn **Chế độ 2 (Copy Prompt / Dán JSON)** — 1 click copy Prompt chuẩn hóa (đã trích sẵn bảng biểu) để dán vào bất kỳ mô hình nội bộ (LLM on-premise) hoặc ChatGPT/Claude Web của công ty rồi dán JSON ngược lại.
      - **An toàn khi dùng BYOK Gemini:** API Key lưu cục bộ trên `chrome.storage.local` của chính trình duyệt người dùng, và hệ thống **chỉ gửi duy nhất file Guideline**, tuyệt đối không bao giờ gửi annotation, LiDAR hay ảnh CVAT ra ngoài.

17. **Hỏi (Xoáy về đọc bảng `.docx` không cần server & chia sẻ cả team): Không có server Python thì Extension đọc bảng trong file `.docx` kiểu gì mà không vỡ cấu trúc? Và sinh xong thì chia sẻ cho cả team 20 người và Python CLI thế nào?**
    - **Đáp:**
      - **Đọc `.docx` thuần trình duyệt:** File `.docx` bản chất là gói nén ZIP chứa `word/document.xml`; Extension tự giải nén trực tiếp trong trình duyệt và parse thẻ bảng XML (`<w:tbl>`, `<w:tr>`, `<w:tc>`) sang **bảng Markdown giữ nguyên hàng/cột**, còn `.pdf` gửi trực tiếp để mô hình đọc nguyên bảng biểu.
      - **Chia sẻ cho cả team & CLI:** Sau khi 1 người duyệt xong Profile, chỉ cần bấm **Xuất JSON** gửi file `*.json` cho cả team (nhập 1 click ở tab Quản lý Profile), hoặc chạy `python scripts/import_profile.py <file>.json` để đồng bộ thẳng vào thư mục `rules/` dùng chung cho cả Python CLI lẫn bản build Extension.

### Bộ câu hỏi mở rộng theo 4 mức độ khó (Dễ → Siêu khó)

#### Mức 1 — Dễ (Hiểu sản phẩm & Trải nghiệm thực tế)
18. **Hỏi: Một nhân viên gán nhãn không biết gì về lập trình thì cài và sử dụng công cụ này mất bao lâu?**
    - **Đáp:** Chỉ mất khoảng **15–30 giây**: giải nén file `.zip` → mở `chrome://extensions` → bật *Developer mode* → *Load unpacked* chọn thư mục là xong (hoặc 1 click khi lên Chrome Web Store). Không cần cài Python, không cần mở terminal; vào CVAT chỉ bấm nút **QC 3D → Chạy QC** là dùng được ngay.

19. **Hỏi: Khi bấm "Bỏ qua lỗi" trên Extension thì lỗi đó có bị xóa vĩnh viễn hay ghi đè gì lên server CVAT không?**
    - **Đáp:** Không. Nút **Bỏ qua lỗi** chỉ ẩn tạm thẻ cảnh báo trong phiên QC hiện tại trên trình duyệt của người dùng (kèm bộ đếm lỗi đã ẩn), tuyệt đối không ghi hay sửa bất kỳ dữ liệu nào trên server CVAT.

20. **Hỏi: Nếu mạng chập chờn hoặc CVAT chưa kịp nén xong file chunk LiDAR (trả về HTTP 202) thì Extension có bị crash không?**
    - **Đáp:** Không. Bộ điều phối `qc_job.js` có sẵn cơ chế **tự động retry HTTP 202** (tối đa 30 lần, mỗi 2 giây) và **tự động chuyển sang tải từng frame lẻ** nếu chunk bị lỗi hoặc job có frame không liền nhau. Ngoài ra, nếu Web Worker gặp sự cố hoặc timeout, hệ thống tự fallback về main thread mà không làm mất kết quả.

21. **Hỏi: Extension có hỗ trợ chế độ Sáng/Tối, phím tắt hay thu phóng giao diện để đỡ che màn hình CVAT không?**
    - **Đáp:** Có đầy đủ. Extension hỗ trợ **4 giao diện (Sáng/Tối Tối giản & Sáng/Tối 8-Bit)**, cho phép kéo góc trên-trái để phóng to/thu nhỏ popup tự do, và cho phép tự cài **phím tắt bật/tắt nhanh** trong tab Quản lý Profile.

22. **Hỏi: Nếu quản lý đang ở trang danh sách `/jobs` thì có chạy QC nhanh được không hay phải mở từng job một?**
    - **Đáp:** Chạy thẳng từ trang `/jobs` được luôn. Extension tự động chèn mục **`QC job`** ngay dưới `View analytics` trong menu `⋯` của từng job để quét nhanh các hộp đã lưu; khi cần soi lỗi cụ thể chỉ cần bấm **Soi 3D** là tự mở đúng frame đó trong tab mới.

23. **Hỏi: Kết quả kiểm tra xuất ra định dạng gì để gửi cho quản lý hoặc lưu báo cáo?**
    - **Đáp:** Trên Extension xuất trực tiếp **`.json`** (cho script/hệ thống) và **`.csv`** (mở ngay bằng Excel/Google Sheets để lọc theo frame, track, mức độ). Trên Python CLI xuất thêm file **Markdown (`_report.md`)** tóm tắt sẵn các bảng tổng hợp.

24. **Hỏi: Nếu dự án khác dùng bộ nhãn hoàn toàn mới (ví dụ kho bãi có `forklift`, `pallet`) thì tool có dùng được không?**
    - **Đáp:** Dùng được ngay mà không cần sửa 1 dòng code nào. Chỉ cần thả file Guideline `.pdf/.docx` của dự án kho bãi vào tab **Quản lý Profile** (hoặc chỉnh trực tiếp bảng class/kích thước JSON) để tạo Profile riêng và chạy ngay.

#### Mức 2 — Trung bình (Thuật toán, Kiểm thử & Số liệu)
25. **Hỏi: Thuật toán `floating_box` ước lượng mặt đường kiểu gì nếu xe đỗ trên dốc hoặc có nhiều xe khác đứng sát bên cạnh?**
    - **Đáp:** Thuật toán chia vùng quanh box thành lưới ô `0.5 m`, **loại bỏ trước toàn bộ điểm LiDAR nằm trong các cuboid khác** (để không nhận nhầm nóc xe bên cạnh thành mặt đường) và lọc nhiễu/ổ gà, sau đó ước lượng mặt phẳng nghiêng cục bộ (cho phép độ dốc lên tới `0.6`). Chỉ báo `floating_box` khi **cả 4 góc đáy** đều cao hơn mặt đường vượt ngưỡng `0.35 m`.

26. **Hỏi: Làm sao đảm bảo bản Python CLI và bản Chrome Extension JS không bị "lệch pha" kết quả khi nhóm sửa code?**
    - **Đáp:** Nhóm thiết lập **cổng kiểm thử đồng bộ tự động (Parity Gate)**: file `rules/*.json` là nguồn chân lý duy nhất (đồng bộ sang Extension bằng `sync_rules.py`), và mỗi lần sửa code đều bắt buộc chạy `make_fixture.py` + `extension/test_parity.js` để so khớp **102/102 lỗi đầu ra** (kèm test parity riêng cho YOLO 2D) cùng **18 test Python** và **18 test Node** phải xanh 100%.

27. **Hỏi: Tại sao Slide 7 chỉ đưa 1 scene `nuScenes` (`scene-0553`) — có phải nhóm cố tình chọn bài đẹp nhất ("cherry-pick") không?**
    - **Đáp:** Không hề. Trên nuScenes nhóm đã chạy đầy đủ cả **4 scene** (`scene-0757`, `0796`, `1077`, `0553` — tổng **2.941 cuboid**), tất cả đều đạt Recall ổn định **`89.1% – 92.0%`**, IoU 3D phục hồi **`0.969 – 0.983`**, và Rework giảm **`82% – 86%`**. Slide 7 chỉ hiển thị `scene-0553` (scene lớn nhất với `1.288 cuboid`) để bảng gọn gàng, dễ đối chiếu với `Argoverse 2` và `KITTI 3D`, còn toàn bộ bảng 6 scene đầy đủ đều có trong báo cáo.

28. **Hỏi: Thuật toán `overlap` tính IoU 3D thế nào khi hai hộp xoay các góc `yaw` khác nhau?**
    - **Đáp:** Không xấp xỉ bằng hộp trục thẳng (AABB) vì sẽ sai lớn khi xe xoay chéo. Engine chiếu mặt đáy xoay 2D của hai hộp rồi tính diện tích giao chính xác bằng **thuật toán cắt đa giác Sutherland–Hodgman**, sau đó nhân với phần chiều cao giao nhau theo trục `Z` để ra thể tích giao và **IoU 3D xoay chính xác**.

29. **Hỏi: Trên CVAT, track chỉ lưu keyframe — vậy các frame nội suy ở giữa có được kiểm tra không?**
    - **Đáp:** Cả `loader.py` và `qc_core.js` đều **tự nội suy tuyến tính** vị trí, kích thước và góc xoay giữa các keyframe giống hệt CVAT để tính vận tốc và đếm điểm chính xác dọc theo track. Mặc định chỉ báo lỗi tại **keyframe** để tránh spam hàng chục cảnh báo trùng lặp (và có tùy chọn `report_interpolated` nếu muốn bật báo cả frame nội suy).

30. **Hỏi: Ngưỡng `few_points` có tính theo khoảng cách không, hay xe ở 5m và xe ở 45m đều yêu cầu số điểm LiDAR giống nhau?**
    - **Đáp:** Có tính theo khoảng cách theo quy luật vật lý tia LiDAR loe dần: ngưỡng giảm theo **bình phương khoảng cách** (`need = max(min_floor, ceil(min_points × min(1, (ref_distance / d)²)))`). Nhờ vậy xe ở gần yêu cầu đủ điểm dày, còn xe ở xa 30–45m tự động hạ ngưỡng hợp lý xuống `1–2 điểm` để không báo oan.

31. **Hỏi: Khi bật tính năng chiếu khung 3D sang ảnh Camera 2D hoặc đổi màu nền/cuboid trên Extension, dữ liệu gốc trên CVAT có bị thay đổi không?**
    - **Đáp:** Không hề. Toàn bộ khung chiếu 2D và màu sắc chỉ được vẽ/áp lớp hiển thị cục bộ trên trình duyệt (overlay), tắt đi là trở về nguyên trạng, không can thiệp bất kỳ dữ liệu annotation nào trên CVAT.

#### Mức 3 — Khó (Phản biện Học thuật & Giới hạn Hệ thống)
32. **Hỏi: Trong thực nghiệm A/B, tại sao 2 bộ test mù chỉ ghi 100% ở một phần lỗi? Nếu job có đủ `track_id` thì mức giảm 61.1% thời gian có còn đúng không?**
    - **Đáp:** Hai bộ test mù bị xuất từ CVAT ở dạng Shape rời (`track_id: null`), nên 4 bộ kiểm tra theo chuỗi thời gian (`heading`, `size_consistency`, `trajectory`, `attributes`) không có track để chạy. Thực tế, **khi job có đủ `track_id`, lợi ích tiết kiệm thời gian còn lớn hơn nữa**, vì lỗi ngược hướng 180° hay lệch kích thước `±5%` giữa các frame là những lỗi tốn thời gian soi bằng mắt nhất mà tool bắt được ngay trong vài giây (đã chứng minh trên `Job 28` đạt `10/10` và trên `Argoverse 2` / `nuScenes` có track đạt `Heading Acc` tới `99.7%`).

33. **Hỏi: Tại sao nhóm dùng phương pháp luật hình học (rule-based) kết hợp YOLO 2D, mà không dùng hẳn một mô hình 3D Object Detection (như CenterPoint / BEVFusion) để tự động QC luôn?**
    - **Đáp:** Có **3 lý do thực tế**:
      1. **Không có hạ tầng GPU cho từng Annotator:** Mô hình 3D Detection nặng đòi hỏi server GPU đắt đỏ, trong khi tool của nhóm chạy **zero-server ngay trên laptop thường** qua trình duyệt.
      2. **Tính giải thích & Minh bạch theo Guideline:** Luật hình học chỉ rõ nguyên nhân cụ thể (*"thiếu 3 điểm", "dài 8.0m vượt ngưỡng 5.3m ±5%", "hở đáy 0.52m"*) để Annotator sửa đúng chuẩn Guideline, còn model 3D black-box dễ sai trên class hiếm hoặc miền dữ liệu mới.
      3. **Không phụ thuộc miền dữ liệu (Domain Shift):** Nhờ tách luật ra `rules/*.json`, tool chạy ngay trên cả `nuScenes`, `Argoverse 2` và `KITTI 3D` mà không cần train lại mô hình 3D nào.

#### Mức 4 — Siêu khó (Phản biện Sản phẩm, Bảo trì & Thị trường)
34. **Hỏi: Nếu CVAT nâng cấp phiên bản mới làm thay đổi DOM hoặc Redux store khiến `cvat_bridge.js` lỗi thì Extension có bị tê liệt hoàn toàn không?**
    - **Đáp:** Không bị tê liệt. Kiến trúc của nhóm **tách biệt hoàn toàn** giữa **Engine QC (`qc_core.js` + `qc_job.js`, chỉ gọi REST API chuẩn của CVAT)** và **cầu nối UI (`cvat_bridge.js`)**. Nếu CVAT đổi giao diện làm cầu nối `Soi 3D` hoặc đọc live state bị ảnh hưởng, toàn bộ 10 bộ kiểm tra, xử lý LiDAR, xác minh Cam 2D và xuất báo cáo JSON/CSV vẫn chạy bình thường, và nhóm chỉ cần cập nhật duy nhất file `cvat_bridge.js` là khôi phục lại.

35. **Hỏi: Các nền tảng thương mại như Scale AI hay Segments.ai đã có sẵn QC tự động — vậy sản phẩm của nhóm có giá trị thực tế gì ở ngoài thị trường?**
    - **Đáp:** Giá trị lớn nhất nằm ở **phân khúc cực rộng các công ty, lab nghiên cứu và đội gia công dữ liệu dùng CVAT (mã nguồn mở phổ biến nhất thế giới)** vì lý do bảo mật dữ liệu nội bộ hoặc tối ưu chi phí (không thuê nền tảng SaaS đắt đỏ). CVAT gốc hiện **chưa có sẵn** hệ thống QC 3D đa bộ luật + xác minh 2D ONNX + tự sinh Profile từ Guideline; sản phẩm của nhóm lấp đúng khoảng trống đó theo kiểu *plug-and-play* (cài Extension 15 giây là có ngay năng lực QC chuyên nghiệp).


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


---

### Phần C — Giải thích thật kỹ các số liệu trên Slide 8 & Slide 9 (Benchmark 6 Scene / 3 Dataset)

> **Đọc nhanh phần này trước khi thuyết trình** để hiểu bản chất mọi con số trên Slide 8 và Slide 9, không bao giờ bị bất ngờ khi giám khảo chỉ vào bất kỳ ô nào!

#### 1. Giải thích Slide 8 — Bảng độ chính xác phát hiện lỗi trên 6 Scene (3.894 cuboid)
- **3 bộ dữ liệu khác nhau điểm gì?**
  - **Argoverse 2 (`av2_02678d04`, 10 Hz, 30 frame / 692 box):** Quét cực nhanh (10 khung hình/giây) bằng 2 cảm biến LiDAR 32 tia xếp chồng. Dùng profile `av2`.
  - **KITTI 3D (`kitti_sample`, 64 tia, 45 frame / 261 box):** Cảm biến LiDAR 64 tia mật độ điểm dày gấp đôi nuScenes; nhưng bộ mẫu này gồm **45 ảnh/frame độc lập rời rạc, không phải video liên tục** (không có `track_id`). Dùng profile `kitti`.
  - **nuScenes (4 scene `0757`, `0796`, `1077`, `0553`, 2 Hz, tổng 2.941 box):** LiDAR 32 tia, mỗi 0.5 giây 1 frame, có đủ track liên tục. Dùng profile `default(nuscene)`.
- **Đọc các cột số liệu trên Slide 8 thế nào?**
  - **`Recall tổng` (`85.8% – 93.4%`):** Trong toàn bộ lỗi máy tự tiêm vào, tool bắt được bao nhiêu phần trăm? Cao nhất là **Argoverse 2 (`93.4%`)** và **nuScenes `scene-0553` (`92.0%`)** → nghĩa là cứ 10 lỗi thì tool bắt được hơn 9 lỗi!
  - **`Precision tổng` (`82.6% – 93.2%`):** Trong các cảnh báo tool báo ra, có bao nhiêu phần trăm là lỗi thật (không phải báo oan trên dữ liệu gốc)? Đạt rất cao ở **nuScenes `scene-0553` (`93.2%`)** và **KITTI 3D (`92.2%`)**.
  - **4 cột lỗi lõi (`few_points`, `bad_size`, `overlap`, `heading`)** là **tỷ lệ bắt trúng (Recall)** riêng cho từng loại lỗi:
    - **`bad_size` (`91% – 100%`) & `overlap` (`96.9% – 100%`):** Bắt gần như tuyệt đối trên cả 3 bộ dữ liệu.
    - **`heading` (`62.7% – 80.7%`):** Để tránh báo oan, thuật toán chỉ báo ngược hướng khi thấy dấu hiệu lệch ổn định qua nhiều keyframe liên tiếp (nên các đoạn track quá ngắn hoặc ở đầu/cuối ít bị gắn cờ hơn).
    - **Tại sao KITTI 3D ghi `Không có track (45f rời)` ở cột `heading`?** Vì để biết một chiếc xe đang chạy tiến hay chạy lùi (ngược mũi tên đỏ), bắt buộc phải so sánh vị trí của cùng 1 chiếc xe ở **Frame 1 → Frame 2 → Frame 3** (tức là phải có `track_id`). Bộ mẫu KITTI này là 45 frame chụp rời rạc khác nhau, không có chuỗi di chuyển nên không thể tính hướng chạy → hệ thống tự động bỏ qua kiểm tra `heading`.
    - **Tại sao KITTI 3D có `few_points = 37.0%` thấp hơn nuScenes (`60–75%`)?** Vì LiDAR 64 tia của KITTI dày gấp đôi 32 tia; khi máy benchmark dịch chuyển 1 hộp sang vị trí lân cận để giả lập lỗi "hộp rỗng", hộp đó vẫn dễ dính nhiều tia LiDAR của mặt đường/vật thể xung quanh nên vẫn đủ điểm vượt ngưỡng!

#### 2. Giải thích Slide 9 — Bảng hiệu quả Trước → Sau khi sửa theo gợi ý Tool
- **Cột `IoU 3D trước sửa` (~`0.843 – 0.850`) → `IoU 3D sau sửa (theo tool)` (`0.948 – 0.983`):**
  - `IoU 3D` đo độ khớp thể tích hộp 3D so với đáp án chuẩn (`1.0` là khớp 100%).
  - Khi bị tiêm lỗi (kích thước méo, hộp dịch lệch, hộp chồng dư...), `IoU 3D` tụt xuống quanh **`0.845`**.
  - Khi Annotator sửa đúng các hộp mà tool đã chỉ ra, `IoU 3D` phục hồi ngoạn mục lên **`0.948 – 0.983`** (tăng `+0.104` đến `+0.140` trên toàn bộ hàng nghìn hộp!).
- **Cột `Heading Acc (Trước → Sau)`:**
  - Đo tỷ lệ hộp có hướng mũi tên đỏ (`+x`) đúng chiều di chuyển.
  - Ví dụ: trên `nuScenes scene-1077`, độ chính xác hướng tăng từ **`90.4% → 97.7%` (`+7.3%`)**; trên `Argoverse 2` lên tới **`99.7%`**!
  - *(Nhắc lại lý do phải đo riêng cột này: xe xoay ngược 180° thì `IoU 3D` vẫn cao, chỉ có `Heading Accuracy` mới bắt ra được).*
- **Cột `Rework mô phỏng` (`3.03 → 0.33 – 0.72`, giảm `76.2% – 89.1%`):**
  - Nếu kiểm tra bằng mắt thường (giả định mỗi vòng chỉ bắt được 50% lỗi còn lại) thì trung bình phải trả bài **`3.03 vòng`** mới sạch lỗi.
  - Khi có tool chặn sẵn ~86–93% lỗi ngay trước khi nộp, số vòng trả bài giảm mạnh xuống chỉ còn **`0.33 – 0.72 vòng`** (phần lớn job qua ngay trong 1 vòng!).
