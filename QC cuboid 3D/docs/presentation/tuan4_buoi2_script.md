# Nội dung Báo cáo & Kịch bản Thuyết trình — Tuần 4 · Buổi 2

- **Slide đi kèm:** `docs/presentation/tuan4_buoi2.html` (9 slide, phong cách 8-bit nhám)
- **Thời lượng dự kiến:** ~4 – 5 phút trình bày + Q&A với Mentor
- **Mục tiêu buổi báo cáo:** Báo cáo hoàn thành **Giai đoạn 2** (tiêm lỗi thủ công 10/10, kiểm định độ sạch GT trên 2.410 cuboid nuScenes, đề xuất tinh chỉnh ngưỡng `tuned_ref15` giảm 84% báo nhầm, chốt quy trình Pilot) và kế hoạch vào **Giai đoạn 3**.

---

### Slide 1 — Trang bìa (`TUẦN 4 · BUỔI 2`)
> "Chào anh/chị Mentor, hôm nay em đại diện nhóm báo cáo **Tuần 4 · Buổi 2** cho đề tài **N2-04C — QC Cuboid 3D**.  
> Tính đến hôm nay, nhóm đã **hoàn thành Giai đoạn 2 (Xác minh & Tinh chỉnh trên dữ liệu nuScenes thật)** và sẵn sàng bước sang **Giai đoạn 3 (Chạy Pilot A/B & Benchmark chính thức)**."

---

### Slide 2 — 4 Kết quả cốt lõi của Giai đoạn 2
> "Tóm tắt nhanh 4 con số chính nhóm thu được sau Giai đoạn 2:  
> 1. **10/10 loại lỗi tiêm thủ công** đều được Extension bắt trúng 100% sau khi Save trên CVAT.  
> 2. **90 → 0 cảnh báo nhầm `heading`** khi bật `--pose` trên 3 job nuScenes sạch — xác nhận quy ước trục `+x` là hoàn toàn chính xác.  
> 3. **Giảm 84% báo nhầm trên 2.410 cuboid GT** (từ 89 xuống chỉ còn 14 cảnh báo) với cấu hình tinh chỉnh `tuned_ref15`, đồng thời nâng Precision từ `0.890` lên `0.924` mà không làm giảm Recall.  
> 4. Tìm ra **3 điểm kỹ thuật cụ thể** cần đội Dev xử lý ngay trước khi vào Pilot."

---

### Slide 3 — Báo cáo Tiêm lỗi thủ công & Kiểm thử UX (Phạm Lâm Anh)
> "Ở phần kiểm thử thủ công của **Phạm Lâm Anh** trên Job 28 (527 cuboid), bạn đã cố tình tiêm đủ **10/10 loại lỗi** — gồm cả 4 lỗi lõi N2-04C, `floating_box` nâng cao `1.77 m`, lẫn 5 lỗi Guideline V1 như `taxonomy`, `out_of_range` ở `213.7 m`, `size_consistency` lệch `43.6%`, `trajectory` và đủ 3 trường hợp `attributes`.  
> Kết quả: tool bắt trúng **10/10 loại lỗi** sau khi Save và xuất đầy đủ bằng chứng JSON/CSV (399 issues).  
> Về UX, 4/5 tính năng đạt mượt: chạy `QC job` từ `/jobs`, ấn đúp **Soi 3D** không reload trang, 4 Web Worker xử lý 41 frame LiDAR không đơ tab và xuất báo cáo. Tuy nhiên bạn phát hiện **1 lỗi UX quan trọng**: khi vừa kéo box lên cao nhưng **chưa bấm Save**, Extension chưa báo `floating_box` ngay mà phải bấm Save mới báo — đội Dev sẽ kiểm tra lại `cvat_bridge.js`."

---

### Slide 4 — Kiểm định độ sạch Ground Truth trên 2.410 Cuboid (Lâm Trung Hiếu)
> "Song song đó, **Lâm Trung Hiếu** đã chạy kiểm tra độ sạch Ground Truth bằng Python CLI trên cả 3 job nuScenes sạch (`Job 20`, `Job 21`, `Job 22` — tổng **2.410 cuboid**) với profile `default`.  
> Phát hiện giá trị nhất là: khi không có file pose, việc bù ego-motion bằng `median` sinh tới **90 cảnh báo nhầm `heading`** (do xe đứng yên hoặc chạy chậm nhìn như đang lùi so với xe ego). Khi chạy lại với `--pose`, toàn bộ **90 cảnh báo `heading` giảm về 0**. Ngoài ra, 41 cảnh báo `overlap` ở Job 22 đều là cặp xe đầu kéo + rơ-moóc (`trailer–truck`) khớp nối hợp lệ, và 42/46 cảnh báo `few_points` là các vật ở xa ≥ 25 m chỉ có 1–2 điểm LiDAR."

---

### Slide 5 — Thử nghiệm Tinh chỉnh Ngưỡng (`tuned_ref15`)
> "Từ phân tích trên, Trung Hiếu đã thử nghiệm 3 bộ cấu hình tinh chỉnh và kiểm tra chéo bằng benchmark 3 seeds trên Job 20 để đảm bảo không làm giảm khả năng bắt lỗi thật.  
> Kết quả tối ưu nhất là cấu hình **`tuned_ref15`** gồm 3 điều chỉnh nhỏ: giảm `points.ref_distance` từ `20` xuống `15`, thêm cặp `["trailer", "truck"]` vào `allowed_pairs`, và nới `car.size.width` tối đa từ `2.7` lên `2.8 m`.  
> Tổng cảnh báo nhầm trên 2.410 cuboid GT giảm **84%** (từ 89 xuống 14), Precision tổng tăng từ `0.890` lên `0.924`, Precision `bad_size` đạt `1.000`, trong khi Recall `few_points` giữ nguyên `0.431`."

---

### Slide 6 — Chốt Quy trình Thực nghiệm A/B Pilot (Phạm Thanh Tùng)
> "Về phía **Phạm Thanh Tùng**, bạn đã hoàn thiện quy trình đo A/B **Baseline vs Pilot** rất chặt chẽ tại `02_thanh_tung_pilot_rework_report.md`:  
> - Sử dụng 2–4 job nuScenes test mù (người kiểm không biết trước vị trí lỗi).  
> - Quy định rõ cách bấm giờ từ frame đầu đến lúc bấm Save chốt (cộng dồn thời gian các vòng rework), cách đếm **Rework rounds** và đối chiếu số lỗi sót cho các lỗi khó như `heading` 180° và `floating_box`.  
> Mọi biểu mẫu và công thức tính `% cải thiện` đã sẵn sàng cho Giai đoạn 3."

---

### Slide 7 — 3 Đầu việc Kỹ thuật Core Dev chốt trước Giai đoạn 3
> "Từ báo cáo của đội QA, em và Minh Đức đã chốt **3 đầu việc kỹ thuật ưu tiên** xử lý ngay đầu tuần tới:  
> 1. **Fix `floating_box` chưa Save:** Rà soát cầu nối `cvat_bridge.js` để đọc đúng tọa độ live khi kéo box trên canvas.  
> 2. **Bổ sung cờ `--pose` cho lệnh `benchmark`:** Hiện mới có trên `check`, cần thêm vào `benchmark` để Trung Hiếu đo `heading` chuẩn xác khi chạy 10 seeds.  
> 3. **Cập nhật ngưỡng `tuned_ref15` vào `rules/default.json`** (chạy `sync_rules.py` đồng bộ JS) và kiểm tra lại 4 hộp ở rìa xa (~99 m) bị đếm 0 điểm trong `points_in_box`."

---

### Slide 8 — Kế hoạch Tuần sau (Giai đoạn 3: Pilot & Benchmark)
> "Sau khi Tiến & Đức chốt bản fix đầu tuần, nhóm bước thẳng vào **Giai đoạn 3**:  
> - **Lâm Anh** tạo 2 cặp job test mù từ `scene-0796` và `scene-1077`.  
> - **Thanh Tùng** thực hiện đo A/B **Baseline vs Pilot** để thu thập số liệu thật về thời gian QC và **Rework rounds**.  
> - **Trung Hiếu** chạy `qccuboid benchmark --pose --seeds 10` lấy bảng Precision/Recall, **IoU 3D trước–sau** và **Heading Accuracy** để ghép báo cáo chốt cho Mentor."

---

### Slide 9 — 2 Câu hỏi xin ý kiến Mentor
> "Trước khi bước vào Giai đoạn 3, tụi em xin ý kiến Mentor về 2 điểm:  
> 1. Vì dùng `pose.json` xóa sạch 90/90 báo nhầm `heading` trên nuScenes, trong báo cáo cuối kỳ nhóm nên trình bày kết quả chính theo chế độ **có pose**, hay nên đối chiếu song song cả 2 chế độ (không pose và có pose)?  
> 2. Hướng tinh chỉnh ngưỡng `tuned_ref15` dựa trên phân tích lỗi GT sạch (giảm 84% báo nhầm, giữ nguyên Recall) như vậy đã hợp lý để chốt làm cấu hình chuẩn cho giai đoạn đo Pilot & Benchmark chưa ạ?  
> Em cảm ơn anh/chị Mentor ạ!"
