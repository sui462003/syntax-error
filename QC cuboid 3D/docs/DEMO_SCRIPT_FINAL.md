# Kịch bản Demo Chính thức — Tool QC Cuboid 3D (N2-04C)

> **Tổng thời lượng:** `6 phút 30 giây` (khung cho phép: `5 – 7 phút`)  
> **Đối tượng:** Mentor, Hội đồng đánh giá  
> **Mục tiêu:** Chứng minh **sản phẩm chạy thật & mượt trên CVAT**, **đồng bộ 100% với Python CLI**, và được **kiểm chứng độc lập bởi 3 trụ cột** trên dữ liệu `nuScenes`.

---

## Tổng quan dòng chảy (3 Chặng — 6 Phút)

| Mốc thời gian | Chặng | Phương tiện hiển thị | Mục tiêu cốt lõi |
|---|---|---|---|
| **0:00 – 2:00** | **Chặng 1: Mở bài — Nỗi đau & Giải pháp** | **Lời dẫn (15s) + Video 8-bit `1:32` + Lời chốt (15s)** *(hoặc Slide 1–3 dự phòng)* | Chào hỏi, dẫn tự nhiên vào video tình huống Annotator ↔ QC, chốt gọn bài toán N2-04C và chuyển mượt sang Demo trực tiếp. |
| **2:00 – 4:45** | **Chặng 2: Demo trực tiếp (Extension + CLI)** | **CVAT Live** (1 job đã tiêm lỗi) + **VS Code / Terminal** (kết quả CLI Job 58) | Chứng minh tool chạy thật: quét 10 lỗi bằng 4 Web Worker, **Soi 3D không reload**, bắt **`floating_box` chưa bấm Save**, và đồng bộ với CLI `check` / `benchmark`. |
| **4:45 – 6:15** | **Chặng 3: Bằng chứng 3 trụ cột kiểm chứng** | **Slide 4–5** (Bảng số liệu tổng hợp) | Tung số liệu độc lập của **Lâm Anh – Trung Hiếu – Thanh Tùng** để chốt độ tin cậy & hiệu quả giảm Rework. |
| **6:15 – 6:30** | **Kết thúc & Mời Q&A** | **Slide 5** | Chốt 1 câu giá trị cốt lõi và mở phần hỏi đáp. |

---

## Chặng 1 — Mở bài: Nỗi đau & Giải pháp (`0:00 – 2:00`)

> **Chiến lược kép (An toàn tuyệt đối):** Chuẩn bị **cả Video `docs/demo_intro_8bit.mp4` (`1:32`) lẫn Slide 1–3**. Khi demo sẽ ưu tiên **Phương án A**; nếu máy chiếu/Meet gặp sự cố âm thanh hoặc video bị lag, chuyển ngay sang **Phương án B (Slide 1–3)** nói trực tiếp mà không bị gián đoạn.

### Phương án A (Ưu tiên): Lời dẫn + Video 8-bit (`1:32`) + Lời chuyển vào Demo

1. **Lời dẫn trước khi bật video (`0:00 – 0:15` — ~15 giây):**
   > *"Em chào anh/chị Mentor ạ. Hôm nay nhóm em xin trình bày sản phẩm cho đề tài **N2-04C — Công cụ QC Cuboid 3D trên CVAT**. Thay vì mở đầu bằng những gạch đầu dòng khô khan, mời anh/chị xem một đoạn video ngắn hơn 1 phút rưỡi mô phỏng đúng câu chuyện thực tế giữa người gán nhãn 3D và người QC khi làm việc trên CVAT ạ."*
   *(Bấm phát toàn màn hình file `docs/demo_intro_8bit.mp4` — đã tắt nhạc nền chói, có 3 giọng Việt bản địa Eleven v3 + phụ đề rõ nét + âm thanh chuyển cảnh 8-bit).*

2. **Phát Video `docs/demo_intro_8bit.mp4` (`0:15 – 1:47` — `1 phút 32 giây`):**
   - 9 cảnh 8-bit dẫn mạch: Bối cảnh 3D LiDAR → Annotator nộp 500 cuboid → QC soi ra 5 lỗi ẩn (`few_points`, `bad_size`, `overlap`, `heading 180°`, `floating_box`) & `REJECT` → Vòng lặp Rework + hạn chế export trên CVAT online → Giải pháp **QC Cuboid 3D** (`GET ONLY`, `10 bộ kiểm tra`, `4 Web Worker`) → Tự quét sửa sạch → **`PASS — 1 ROUND!`**.

3. **Lời dẫn chốt sau khi kết thúc video (`1:47 – 2:00` — ~15 giây):**
   > *"Như anh/chị vừa thấy trong video, khi kiểm tra thủ công trong không gian 3D rất dễ bỏ sót các lỗi ẩn, dẫn đến trả bài nhiều vòng, tốn rất nhiều thời gian và công sức. Với **QC Cuboid 3D**, cả Annotator lẫn QC đều có thể quét tự động đủ 10 bộ kiểm tra ngay trên trình duyệt mà không cần export dữ liệu. Sau đây, em xin chuyển sang màn hình CVAT để demo trực tiếp cách công cụ hoạt động ạ."*
   *(Alt+Tab mượt sang Cửa sổ 2 — CVAT Live).*

### Phương án B (Dự phòng): Nói trực tiếp với Slide 1–3 (`1 phút – 1 phút 30 giây`)
- **Slide 1 (`0:00 – 0:15` — Giới thiệu đề tài):** Tên đề tài `N2-04C — QC Cuboid 3D`, bài toán kiểm soát chất lượng nhãn 3D LiDAR trên CVAT.
- **Slide 2 (`0:15 – 0:40` — Nỗi đau thực tế):**
  - 4 lỗi lõi dễ sót bằng mắt thường: `few_points`, `bad_size`, `overlap`, `heading` (ngược mũi tên đỏ) + lỗi ẩn 3D `floating_box`.
  - Hậu quả: Rework trả bài nhiều vòng; trên `cvat.edufun.ai` không thể export/import để chạy script ngoài.
- **Slide 3 (`0:40 – 1:00` — Giải pháp QC Cuboid 3D):**
  - Chrome Extension **chỉ đọc (`GET`)** + Python CLI đồng bộ 100% qua `rules/*.json`.
  - 10 bộ kiểm tra tự động, xử lý LiDAR song song bằng **4 Web Worker**.
  - *Câu chuyển:* *"Sau đây em xin demo trực tiếp trên CVAT để Mentor thấy rõ cách tool hoạt động."*

---

## Chặng 2 — Demo trực tiếp Extension & CLI (`1:00 – 4:15`)

### Cảnh 2A: Quét toàn job & "Soi 3D" không reload trang (`1:00 – 2:30`)
- **Màn hình:** Tab trình duyệt mở sẵn **1 job nuScenes đã tiêm sẵn các lỗi điển hình** trên CVAT local (đã đăng nhập, load xong frame 0).
- **Thao tác:**
  1. Bấm nút **QC 3D** ở góc phải dưới để mở panel giao diện 8-bit tối giản (kéo nhẹ góc trên-trái cho thấy có thể resize).
  2. Chọn profile `default(nuscene)` (hoặc `guideline_3d_cuboid_v1` tùy job demo), tích **Dùng dữ liệu LiDAR (tải PCD)**, bấm **▶ Chạy QC**.
  3. Chỉ vào **thanh tiến độ theo từng frame** chạy mượt nhờ pool **4 Web Worker** xử lý đám mây điểm song song (không làm đơ giao diện CVAT).
  4. Khi chạy xong, bấm lọc vào 1–2 chip lỗi lõi (`heading`, `overlap`, `bad_size`, `few_points`).
  5. **Ấn đúp vào 1 thẻ lỗi** (hoặc bấm **Soi 3D**) → CVAT tự nhảy tới đúng frame, kích hoạt hộp 3D trên canvas và **nháy đỏ** ở sidebar Objects mà **không reload trang**.
- **Lời dẫn mẫu:**
  > "Đây là một job nuScenes 3D đã được nhóm tiêm sẵn các lỗi điển hình. Em mở Extension QC 3D, bật đọc LiDAR và bấm Chạy QC. Nhờ 4 Web Worker xử lý song song, toàn bộ job được quét qua 10 bộ kiểm tra chỉ trong vài giây mà không làm đơ trình duyệt. Khi bấm **Soi 3D** vào một lỗi ngược hướng hoặc chồng hộp, cầu nối `cvat_bridge` đưa thẳng tới đúng frame và nháy đỏ đúng đối tượng ở sidebar mà không cần reload trang."

### Cảnh 2B: Highlight kỹ thuật — Bắt `floating_box` trên box CHƯA BẤM SAVE (`2:30 – 3:15`)
- **Màn hình:** Giữ nguyên job đang mở trên CVAT.
- **Thao tác:**
  1. Chọn 1 chiếc xe đang chạm mặt đường bình thường.
  2. Kéo trục `Z` nâng hộp lên cao khoảng `0.5 m` — **cố tình KHÔNG bấm Save**.
  3. Trên panel QC 3D, chuyển bộ lọc sang **Frame hiện tại** → bấm **▶ Chạy QC**.
  4. Chỉ vào cảnh báo **`floating_box`** vừa xuất hiện kèm khoảng hở thực tế (`gap_m`).
  5. Hạ hộp về lại mặt đường → bấm chạy lại → lỗi biến mất.
  6. *(Lướt nhanh 5 giây)* Chỉ nút xuất **JSON / CSV** và tab **Quản lý Profile** (khẳng định mọi ngưỡng đều cấu hình qua JSON, không hard-code).
- **Lời dẫn mẫu:**
  > "Điểm rất thực tế cho Annotator là tool đọc được trạng thái live ngay trên canvas trước khi bấm Save. Em thử kéo chiếc xe này lơ lửng lên 0.5 mét mà không bấm Save — bấm quét frame hiện tại, tool ước lượng mặt phẳng đường từ LiDAR và báo ngay `floating_box`. Khi hạ xuống đúng mặt đường, lỗi biến mất ngay lập tức. Ngoài ra team có thể xuất báo cáo JSON/CSV hoặc đổi bộ luật ngay trong tab Quản lý Profile."

### Cảnh 2C: Show kết quả Python CLI `check` & `benchmark` (`3:15 – 4:15`)
- **Màn hình:** Chuyển sang cửa sổ **VS Code Preview / Terminal** đã mở sẵn kết quả chạy trên dữ liệu nuScenes thật.
- **Thao tác:**
  1. Mở file **`<name>_report.md`** của lệnh `qccuboid check`: chỉ nhanh bảng phân loại lỗi và mức độ `high / medium / low`.
  2. Chuyển sang tab **[benchmark_report.md](file:///d:/edu/AI-learning(VinUni)/build-phase/syntax-error/QC%20cuboid%203D/reports/bench_job_0796/benchmark_report.md)** của lệnh `qccuboid benchmark --seeds 10`: chỉ 3 bảng (Precision/Recall, IoU 3D & Heading Accuracy, Rework Simulation).
- **Lời dẫn mẫu:**
  > "Song song với Extension trên trình duyệt, tụi em có bộ Python CLI dùng chung đúng 1 bộ luật JSON và khớp kết quả 100% với Extension. Lệnh `check` giúp quét nguyên trạng job và tự sinh báo cáo Markdown/CSV; còn lệnh `benchmark` lấy dữ liệu nuScenes chuẩn, tự động tiêm lỗi ngẫu nhiên qua 10 lần chạy rồi đo mức phục hồi IoU 3D và Heading Accuracy sau khi sửa theo gợi ý của tool."

---

## Chặng 3 — Bằng chứng 3 Trụ cột Kiểm chứng & Kết thúc (`4:15 – 6:00`)

### Slide 4: Thực nghiệm A/B Baseline vs Pilot & Tiêm lỗi thủ công (`4:45 – 5:30` — ~45 giây)
- **Lời dẫn mẫu (Slide 4):**
  > *"Để chứng minh công cụ thực sự hiệu quả ngoài thực tế, 3 thành viên QA trong nhóm đã kiểm chứng độc lập trên dữ liệu nuScenes. Đầu tiên ở **Slide 4**: bạn Lâm Anh đã tiêm thủ công đủ 10 loại lỗi trên 527 cuboid và tool bắt trúng **10/10**. Tiếp theo, bạn Thanh Tùng đo thực nghiệm A/B trên 2 bộ test mù gần 900 cuboid: khi làm thủ công mất tới **90 phút** và phải trả bài **2 vòng**, còn khi bật Extension với nút **Soi 3D**, thời gian giảm ngay xuống **35 phút — tiết kiệm 61.1% thời gian**, giảm một nửa số vòng Rework và bắt trọn **100% (15/15)** lỗi đơn frame ngay từ lượt đầu tiên."*

### Slide 5: Benchmark định lượng trên 2.410 Cuboid (`5:30 – 6:05` — ~35 giây)
- **Lời dẫn mẫu (Slide 5):**
  > *"Sang **Slide 5** là kết quả benchmark định lượng của bạn Trung Hiếu trên **2.410 cuboid** qua 10 lần tiêm lỗi ngẫu nhiên. Sau khi tinh chỉnh ngưỡng theo phản hồi QA, báo nhầm trên Ground Truth giảm một nửa, đưa độ chính xác tổng hợp đạt **F1 = 0.891** — trong đó `bad_size` bắt **100%**, `overlap` đạt **F1 = 0.981**, và `heading` đạt **Precision 0.999**. Về chất lượng hình học đúng chuẩn N2-04C: **Heading Accuracy tăng +4.2 điểm phần trăm** (lên **97.9%**), **IoU 3D phục hồi từ 0.844 lên 0.984**, và số vòng Rework mô phỏng giảm tới **85.8%**."*

### Slide 6: Vòng lặp QA → Dev, Lộ trình & Mời Q&A (`6:05 – 6:30` — ~25 giây)
- **Lời dẫn mẫu chốt (Slide 6):**
  > *"Cuối cùng ở **Slide 6**, điểm tụi em tâm đắc nhất là vòng lặp QA → Dev thực tế: từ phản hồi của đội kiểm chứng, tụi em đã vá dứt điểm lỗi `floating_box` chưa Save, tinh chỉnh ngưỡng giảm 50% báo nhầm và đảm bảo đồng bộ 100% Python ↔ JS qua bộ test tự động. Tóm lại, **QC Cuboid 3D** giải quyết trọn vẹn bài toán N2-04C một cách an toàn và thực chiến. Em xin cảm ơn anh/chị Mentor đã lắng nghe và rất mong nhận được câu hỏi, góp ý ạ."*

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

## Bộ Q&A thủ sẵn cho Mentor

1. **Hỏi: Sao trong bảng Benchmark Job 58, `few_points` Precision chỉ `0.226` và có `gt_preexisting_issues = 115`?**
   - **Đáp:** Benchmark chấm theo chế độ *strict* (chỉ coi lỗi do máy tự tiêm là đúng). Trên dữ liệu nuScenes gốc, 115 cảnh báo sẵn có chủ yếu là các xe ở rất xa (`≥ 25 m`) chỉ có 1–2 điểm LiDAR nên bị tính là False Positive. Khi đội kiểm chứng tinh chỉnh `points.ref_distance` từ `20 → 15` và thêm cặp ngoại lệ `["trailer", "truck"]`, tổng cảnh báo nền trên GT giảm **84%** (từ 89 xuống 14 trên 3 job) mà Recall không hề giảm.
2. **Hỏi: Extension chạy trên `cvat.edufun.ai` có an toàn không, có sửa nhầm dữ liệu không?**
   - **Đáp:** Tuyệt đối an toàn. Extension chỉ gọi API **`GET`** trên cùng origin (`same-origin`), không bao giờ gọi `POST/PUT/PATCH/DELETE`, và toàn bộ xử lý LiDAR chạy cục bộ trong trình duyệt qua 4 Web Worker, không gửi dữ liệu ra máy chủ ngoài.
3. **Hỏi: Tại sao IoU 3D tự sửa chỉ tăng từ `0.510 → 0.566` trong khi sửa tay lên tới `0.948`?**
   - **Đáp:** Vì `auto-fix` của benchmark chỉ làm được các thao tác tự động đơn giản (như kẹp lại kích thước về biên chuẩn, xoay ngược `180°` hoặc xóa box chồng dư), không thể tự đoán lại tọa độ tâm xe bị kéo lệch. Con số `0.948` cho thấy khi tool chỉ đúng vị trí lỗi để người gán nhãn (Annotator) sửa lại bằng tay, chất lượng hộp 3D phục hồi gần như tuyệt đối.
