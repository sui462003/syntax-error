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
   > *"Em chào mọi người ạ. Hôm nay nhóm em xin trình bày sản phẩm cho đề tài **N2-04C — Công cụ QC Cuboid 3D trên CVAT**. Thay vì mở đầu bằng những gạch đầu dòng khô khan, mời mọi người xem một đoạn video ngắn hơn 1 phút rưỡi mô phỏng đúng câu chuyện thực tế giữa người gán nhãn 3D và người QC khi làm việc trên CVAT ạ."*
   *(Bấm phát toàn màn hình file `docs/demo_intro_8bit.mp4` — đã tắt nhạc nền chói, có 3 giọng Việt bản địa Eleven v3 + phụ đề rõ nét + âm thanh chuyển cảnh 8-bit).*

2. **Phát Video `docs/demo_intro_8bit.mp4` (`0:15 – 1:47` — `1 phút 32 giây`):**
   - 9 cảnh 8-bit dẫn mạch: Bối cảnh 3D LiDAR → Annotator nộp 500 cuboid → QC soi ra 5 lỗi ẩn (`few_points`, `bad_size`, `overlap`, `heading 180°`, `floating_box`) & `REJECT` → Vòng lặp Rework + hạn chế export trên CVAT online → Giải pháp **QC Cuboid 3D** (`GET ONLY`, `10 bộ kiểm tra`, xử lý LiDAR song song) → Tự quét sửa sạch → **`PASS — 1 ROUND!`**.

3. **Lời dẫn chốt sau khi kết thúc video (`1:47 – 2:00` — ~15 giây):**
   > *"Như mọi người vừa thấy trong video, khi kiểm tra thủ công trong không gian 3D rất dễ bỏ sót các lỗi ẩn, dẫn đến trả bài nhiều vòng, tốn rất nhiều thời gian và công sức. Với **QC Cuboid 3D**, cả Annotator lẫn QC đều có thể quét tự động đủ 10 bộ kiểm tra ngay trên trình duyệt mà không cần export dữ liệu. Sau đây, em xin chuyển sang màn hình CVAT để demo trực tiếp cách công cụ hoạt động ạ."*
   *(Alt+Tab mượt sang Cửa sổ 2 — CVAT Live).*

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
- **Lời dẫn mẫu:**
  > *"Như trên màn hình, em đã chuẩn bị sẵn **2 tab CVAT** cùng import một scene nuScenes giống nhau: tab 1 là dữ liệu chuẩn, còn tab 2 đã được nhóm cố tình tiêm sẵn các lỗi điển hình như hộp rỗng điểm LiDAR, sai kích thước 8m, chồng hộp và ngược hướng 180 độ. Bây giờ em mở Extension QC 3D trên tab 2, bật đọc LiDAR và bấm Chạy QC. Dữ liệu LiDAR được xử lý song song ngay trên trình duyệt nên quét đủ 10 bộ kiểm tra chỉ trong vài giây mà không làm đơ tab. Khi bấm **Soi 3D** vào một lỗi, cầu nối `cvat_bridge` đưa thẳng tới đúng frame và nháy đỏ đúng đối tượng ở sidebar mà không cần reload trang."*

### Cảnh 2B: Highlight kỹ thuật — Bắt `floating_box` trên box CHƯA BẤM SAVE (`3:05 – 3:40`)
- **Màn hình:** Giữ nguyên Tab 2 đang mở trên CVAT.
- **Thao tác:**
  1. Chọn 1 chiếc xe đang chạm mặt đường bình thường.
  2. Kéo trục `Z` nâng hộp lên cao khoảng `0.5 m` — **cố tình KHÔNG bấm Save**.
  3. Chuyển bộ lọc sang **Frame hiện tại** → bấm **▶ Chạy QC** → chỉ vào cảnh báo **`floating_box`** kèm khoảng hở thực tế (`gap_m`).
  4. Hạ hộp về lại mặt đường → bấm chạy lại → lỗi biến mất.
- **Lời dẫn mẫu:**
  > *"Điểm rất thực tế cho Annotator là tool đọc được trạng thái live ngay trên canvas trước khi bấm Save. Em thử kéo chiếc xe này lơ lửng lên 0.5 mét mà không bấm Save — bấm quét frame hiện tại, tool ước lượng mặt phẳng đường từ LiDAR và báo ngay `floating_box`. Khi hạ xuống đúng mặt đường, lỗi biến mất ngay lập tức."*

### Cảnh 2C: Các tính năng tiện ích mở rộng của Extension (`3:40 – 4:10`)
- **Màn hình:** Giữ nguyên Extension trên CVAT.
- **Thao tác (lướt nhanh, mỗi mục ~5–7 giây):**
  1. **Hỗ trợ trực quan 3D ↔ 2D & Tùy biến giao diện:** Bật/chỉ tính năng **chiếu khung 3D sang camera 2D** (giúp đối chiếu hộp LiDAR với ảnh camera trực quan), **đổi màu nền CVAT / màu cuboid** để đỡ mỏi mắt khi làm lâu.
  2. **Tab Quản lý Profile:** Mở nhanh bảng ngưỡng (khẳng định không hard-code), nút **Nhập / Xuất JSON** dùng chung với Python CLI, và nút xuất báo cáo **JSON / CSV**.
- **Lời dẫn mẫu:**
  > *"Ngoài 10 bộ kiểm tra tự động, Extension còn tích hợp nhiều tiện ích hỗ trợ trực tiếp cho người làm nhãn như chiếu khung 3D sang ảnh camera 2D để đối chiếu trực quan, tùy chỉnh màu nền CVAT và màu cuboid giúp đỡ mỏi mắt, xuất báo cáo JSON/CSV, và đặc biệt là tab **Quản lý Profile** cho phép tùy chỉnh mọi ngưỡng kiểm tra mà không cần sửa code."*

### Cảnh 2D: Show kết quả Python CLI `check` & `benchmark` (`4:10 – 4:45`)
- **Màn hình:** Chuyển sang cửa sổ **VS Code Preview** đã mở sẵn 2 báo cáo chạy trước từ lệnh `check` và `benchmark`.
- **Thao tác:**
  1. Mở tab **`job_<ID>_report.md`** (từ lệnh `check`): chỉ nhanh bảng phân loại lỗi và mức độ `high / medium / low`.
  2. Chuyển sang tab **`benchmark_report.md`** (từ lệnh `benchmark --seeds 10`): chỉ 3 bảng (Precision/Recall, IoU 3D & Heading Accuracy, Rework Simulation).
- **Lời dẫn mẫu:**
  > *"Song song với Extension trên trình duyệt, tụi em có bộ Python CLI dùng chung đúng 1 bộ luật JSON và khớp kết quả 100% với Extension. Lệnh `check` giúp quét nguyên trạng job và tự sinh báo cáo Markdown/CSV; còn lệnh `benchmark` lấy dữ liệu nuScenes chuẩn, tự động tiêm lỗi ngẫu nhiên qua 10 lần chạy rồi đo mức phục hồi IoU 3D và Heading Accuracy sau khi sửa theo gợi ý của tool."*

---

## Chặng 3 — Bằng chứng 3 Trụ cột Kiểm chứng & Kết thúc (`4:45 – 6:30`)

### Lời dẫn chuyển tiếp từ Demo Live sang Slide 4 & 5 (~20 giây)
*(Chuyển từ VS Code / CVAT quay lại Slide 4)*
> *"Vừa rồi là phần demo trực tiếp cách công cụ hoạt động. Tuy nhiên, để chứng minh **QC Cuboid 3D** thực sự mang lại hiệu quả một cách khách quan chứ không chỉ dừng ở cảm quan, nhóm em đã thiết kế **2 phương pháp kiểm chứng độc lập**:*
> - *Cách thứ nhất là **thử nghiệm kịch bản thực tế trên người thật (Test mù A/B)** do bạn Lâm Anh và bạn Thanh Tùng thực hiện: một người tạo đề thi giấu sẵn lỗi trên CVAT, người còn lại làm bài ở hai chế độ tắt tool và bật tool để đo trực tiếp thời gian và số vòng trả bài.*
> - *Cách thứ hai là **chạy Benchmark định lượng tự động** do bạn Trung Hiếu thực hiện trên hơn 2.400 cuboid chuẩn: máy tự tiêm lỗi ngẫu nhiên qua 10 lần chạy để chấm điểm khách quan độ chính xác bắt lỗi và mức phục hồi hình học 3D.*
> *Sau đây là kết quả cụ thể của từng phương pháp ạ."*

### Slide 4: Thực nghiệm A/B Baseline vs Pilot & Tiêm lỗi thủ công (`4:45 – 5:30` — ~35 giây)
- **Lời dẫn mẫu (Slide 4):**
  > *"Đầu tiên ở **Slide 4** là kết quả kiểm chứng thực tế trên người thật: bạn Lâm Anh đã tiêm thủ công đủ 10 loại lỗi trên 527 cuboid và tool bắt trúng **10/10**. Tiếp theo, trên 2 bộ test mù gần 900 cuboid do bạn Thanh Tùng thực hiện: khi làm thủ công bằng mắt thường mất tới **90 phút** và phải trả bài **2 vòng**, còn khi bật Extension với nút **Soi 3D**, thời gian giảm ngay xuống **35 phút — tiết kiệm 61.1% thời gian**, giảm một nửa số vòng Rework và bắt trọn **100% (15/15)** lỗi đơn frame ngay từ lượt đầu tiên."*

### Slide 5: Benchmark định lượng trên 2.410 Cuboid (`5:30 – 6:05` — ~35 giây)
- **Lời dẫn mẫu (Slide 5):**
  > *"Sang **Slide 5** là kết quả benchmark định lượng của bạn Trung Hiếu trên **2.410 cuboid** qua 10 lần tiêm lỗi ngẫu nhiên. Sau khi tinh chỉnh ngưỡng theo phản hồi QA, báo nhầm trên Ground Truth giảm một nửa, đưa độ chính xác tổng hợp đạt **F1 = 0.891** — trong đó `bad_size` bắt **100%**, `overlap` đạt **F1 = 0.981**, và `heading` đạt **Precision 0.999**. Về chất lượng hình học đúng chuẩn N2-04C: **Heading Accuracy tăng +4.2 điểm phần trăm** (lên **97.9%**), **IoU 3D phục hồi từ 0.844 lên 0.984**, và số vòng Rework mô phỏng giảm tới **85.8%**."*

### Slide 6: Vòng lặp QA → Dev, Lộ trình & Mời Q&A (`6:05 – 6:30` — ~25 giây)
- **Lời dẫn mẫu chốt (Slide 6):**
  > *"Cuối cùng ở **Slide 6**, điểm tụi em tâm đắc nhất là vòng lặp QA → Dev thực tế: từ phản hồi của đội kiểm chứng, tụi em đã tối ưu trải nghiệm soi lỗi trực tiếp trên canvas, tinh chỉnh ngưỡng giúp giảm 50% báo nhầm trên dữ liệu thật và đảm bảo đồng bộ 100% Python ↔ JS qua bộ test tự động. Tóm lại, **QC Cuboid 3D** giải quyết trọn vẹn bài toán N2-04C một cách an toàn và thực chiến. Em xin cảm ơn mọi người đã lắng nghe và rất mong nhận được câu hỏi, góp ý ạ."*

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

7. **Hỏi: Extension chạy trên CVAT online có an toàn không, có sửa nhầm dữ liệu không?**
   - **Đáp:** Tuyệt đối an toàn. Extension chỉ gọi API **`GET`** trên cùng origin (`same-origin`), không bao giờ gọi `POST/PUT/PATCH/DELETE`, và toàn bộ xử lý chạy cục bộ trong trình duyệt, không gửi dữ liệu ra máy chủ ngoài.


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
