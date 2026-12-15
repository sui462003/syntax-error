# Kịch bản Thuyết trình (Chế độ Video Demo Tích hợp) — QC Cuboid 3D v0.4.0

> **Tổng thời lượng:** `~6 phút 20 giây` (trong đó có `1:10` video mở đầu + `2:43` video demo CVAT; tổng thời gian nói trực tiếp chỉ `~2 phút 25 giây` — cực kỳ nhàn, không sợ lố giờ, không sợ lỗi mạng/lag CVAT!)  
> **Slide trình chiếu:** `docs/demo_presentation.html` *(hoặc bản Google Slides từ `docs/QC_Cuboid_3D_Demo_Slides.pptx`)*  
> **Bộ Q&A (35 câu) & Phụ lục Ôn bài số liệu:** Xem tại `docs/DEMO_SCRIPT_FINAL.md`.

---

## Tổng quan dòng chảy (10 Slide — 1 Cửa sổ duy nhất)

| Mốc thời gian | Slide | Nội dung | Thời lượng |
|---|---|---|---|
| **0:00 – 1:28** | **Slide 1 → 2** | Chào hỏi + Phát **Video mở đầu 8-bit (`01:10`)** *(có nút `Video không hoạt động?`)* | ~1p 28s |
| **1:28 – 2:03** | **Slide 3 → 4** | Nghiêm trọng hóa Rework & Điểm nổi bật + Sơ đồ Cách thức hoạt động | ~35s |
| **2:03 – 5:08** | **Slide 5** | Lời dẫn vào + Phát **Video Demo CVAT (`02:43`)** + Lời dẫn chốt *(kèm show nhanh CLI nếu cần)* | ~3p 05s |
| **5:08 – 6:20** | **Slide 6 → 10** | Bằng chứng A/B (Slide 6–7) + Benchmark 6 Scene (Slide 8–9) + Giá trị & Mời Q&A (Slide 10) | ~1p 12s |

---

## Chặng 1 — Mở bài, Điểm nổi bật & Cách hoạt động (`0:00 – 2:25`)

### Slide 1 → Slide 2: Chào hỏi & Video mở đầu (`0:00 – 1:50`)
- **Lời dẫn trước khi bấm Play Video mở đầu (~10 giây):**
  > *"Em chào mọi người ạ. Hôm nay đội Syntax Error xin trình bày **QC Cuboid 3D v0.4.0 (đề tài N2-04C)**. Mời mọi người xem nhanh video mở đầu mô phỏng câu chuyện thực tế giữa người gán nhãn 3D và người QC trên CVAT."*
- **Phát Video `demo_intro_8bit.mp4` (`01:10`)** *(nếu video lỗi, bấm nút **`Video không hoạt động?`** ở góc phải trên để nói theo Slide 2A & 2B trong `DEMO_SCRIPT_FINAL.md`)*.
- **Lời dẫn chuyển (~8 giây):**
  > *"Từ tình huống trên, em xin điểm nhanh vì sao bài toán này nghiêm trọng và cách công cụ vận hành trước khi xem phần demo sản phẩm ạ."*

### Slide 3: Bài toán nghiêm trọng & Điểm nổi bật (`1:50 – 2:10` — ~20 giây)
> *"Một job 450 cuboid mất 90 phút QC thủ công — trả 2–3 vòng là mất tới 4 tiếng, đội chi phí gấp 2–3 lần; còn lỗi ngược hướng 180 độ tuy IoU vẫn cao nhưng làm AI học ngược hoàn toàn. **QC Cuboid 3D v0.4.0** nổi bật ở 4 điểm: chạy **chỉ đọc `GET`** trên cả CVAT local lẫn Cloud, tích hợp **AI YOLO ONNX** cục bộ chống báo oan xe xa, **tự sinh Profile từ `.pdf/.docx`** và đồng bộ **100%** với Python CLI."*

### Slide 4: Cách thức hoạt động (`2:10 – 2:25` — ~15 giây)
> *"Công cụ chạy hoàn toàn không cần server qua 4 bước: đọc chỉ đọc từ CVAT → nạp hoặc sinh luật JSON → quét song song 10 lỗi LiDAR cùng mô hình đối chiếu Camera 2D YOLO (giữ nguyên mọi lỗi 0 điểm) → soi 3D trực tiếp."*

---

## Chặng 2 — Video Demo Sản phẩm trên CVAT (`2:25 – 5:30`)

### Slide 5: Video Demo thao tác đầy đủ (`demo_cvat_walkthrough.mp4` — `02:43`)
- **Lời dẫn trước khi bấm Play Video Demo (~10 giây):**
  > *"Để mọi người theo dõi đầy đủ và rõ nét nhất mọi tính năng mà không bị gián đoạn bởi thao tác chuyển cửa sổ, nhóm em đã quay lại toàn bộ quy trình làm việc thực tế trên CVAT từ tùy biến giao diện, bắt 6 lỗi điển hình, xác minh Camera 2D bằng YOLO đến tự sinh Profile từ Guideline. Mời mọi người cùng xem ạ."*
- **Phát Video `demo_cvat_walkthrough.mp4` (`02:43`)** *(đã có sẵn chia đôi màn hình 3D CVAT / Bảng QC, phụ đề tiếng Việt rõ nét và thuyết minh đầy đủ 6 phần; nếu cần dự phòng bấm nút **`Video không hoạt động?`** ở góc phải trên Slide 5)*.
- **Lời dẫn chốt sau khi hết Video Demo (~15 giây):**
  > *"Như mọi người vừa thấy, toàn bộ quá trình từ kiểm tra 10 loại lỗi, soi 3D không reload, đối chiếu ảnh Camera 2D bằng AI để tránh báo lỗi giả cho tới sinh bộ luật mới từ file Guideline đều diễn ra mượt mà ngay trên trình duyệt. Song song với Extension là bản **Python CLI** dùng chung đúng 1 bộ luật JSON và model YOLO để chạy hàng loạt và đo benchmark định lượng."*
  *(Tùy chọn: nếu còn dư thời gian, Alt+Tab nhanh 10 giây cho xem 1 file `benchmark_report.md` đã chạy sẵn trên VS Code, còn không thì bấm `→` sang thẳng Slide 6).*

---

## Chặng 3 — Bằng chứng Kiểm chứng & Kết thúc (`5:30 – 6:45`)

- **Lời dẫn chuyển tiếp (~8 giây):**
  > *"Để chứng minh hiệu quả một cách khách quan, nhóm em kiểm chứng bằng **2 cách độc lập**: test mù A/B trên người thật và chạy Benchmark tự động trên 3 bộ dữ liệu chuẩn."*

### Slide 6: Test mù A/B trên người thật (~18 giây)
> *"Ở slide 6 là thực nghiệm A/B test mù trên gần 900 cuboid: dùng Extension cắt thời gian từ **90 phút xuống 35 phút (giảm 61.1%)**, và giảm một nửa số vòng Rework từ 2 xuống chỉ còn 1 vòng."*

### Slide 7: Chi tiết 10/10 loại lỗi đã tiêm (~15 giây)
> *"Sang slide 7 là bảng đối chiếu chi tiết từng lỗi đã tiêm: cả **10/10 loại lỗi** trên Job 28 và **15/15 lỗi** trong đề test mù, tool đều bắt trúng **100%** ngay lượt đầu, vượt hẳn mức 84.6% khi kiểm bằng mắt thường."*

### Slide 8: Benchmark Đa Dataset — 6 Scene / 3.894 Cuboid (~15 giây)
> *"Sang slide 8, nhóm kiểm chứng độ tổng quát hóa trên đủ **4 bộ nuScenes**, **Argoverse 2** và **KITTI 3D**. Chỉ cần đổi Profile JSON, cả 6 scene đều đạt Recall ổn định **85.8% – 93.4%**, riêng `bad_size` và `overlap` gần như đạt tuyệt đối **97% – 100%**."*

### Slide 9: Hiệu quả Trước → Sau khi sửa (~15 giây)
> *"Và ở slide 9 là mức phục hồi trực tiếp **trước và sau khi sửa** trên cả 6 scene: **IoU 3D** phục hồi từ **0.845 lên 0.969** (nuScenes tới **0.983**), **Heading Accuracy** đạt tới **99.7%**, và số vòng Rework mô phỏng giảm **76% – 89%**."*

### Slide 10: Giá trị cốt lõi & Mời Q&A (~15 giây)
> *"Cuối cùng, giá trị lớn nhất của **QC Cuboid 3D** là: giải phóng sức người để chấm dứt vòng lặp Rework, bảo vệ chất lượng dữ liệu đầu vào cho AI, và sẵn sàng triển khai ngay trên mọi dự án CVAT. Đó là phần trình bày của nhóm em, em xin cảm ơn mọi người đã lắng nghe và rất mong nhận được các câu hỏi ạ."*
