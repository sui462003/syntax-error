# Nội dung Báo cáo & Kịch bản Thuyết trình — Tuần 4 · Buổi 1

- **Slide đi kèm:** `docs/presentations/tuan4_buoi1.html` (9 slide, phong cách 8-bit nhám)
- **Thời lượng dự kiến:** ~4 – 5 phút trình bày + Q&A với Mentor
- **Mục tiêu buổi báo cáo:** Trình bày rõ lý do nhóm chọn đề tài `N2-04C` (từ vấn đề thực tế → giải pháp), kế hoạch triển khai 4 giai đoạn của 5 thành viên và báo cáo tiến độ hiện tại (**đã hoàn thành Giai đoạn 1**).

---

### Slide 1 — Trang bìa (`TUẦN 4 · BUỔI 1`)
> "Chào anh/chị Mentor, hôm nay em đại diện nhóm 5 thành viên báo cáo buổi 1 tuần 4 cho đề tài **N2-04C — QC Cuboid 3D cho CVAT**.  
> Trong buổi hôm nay, tụi em sẽ đi qua 3 phần chính: (1) Vấn đề thực tế và lý do tụi em chọn đề tài này; (2) Kế hoạch triển khai 4 giai đoạn cùng phân công nhân sự; và (3) Báo cáo tiến độ hiện tại khi nhóm vừa hoàn thành xong **Giai đoạn 1**."

---

### Slide 2 — Vấn đề thực tế (3 Nỗi đau khi QC Cuboid 3D thủ công)
> "Lý do nhóm làm đề tài này bắt nguồn trực tiếp từ những nỗi đau gặp phải khi gán nhãn và QC dữ liệu 3D LiDAR trên CVAT:  
> - **Thứ nhất là các điểm mù trong không gian 3D mà mắt thường rất dễ bỏ sót:** ví dụ nhìn từ góc trên xuống (BEV) thì box ôm xe rất đẹp, nhưng xoay ngang lại mới thấy cả đáy box đang **lơ lửng** trên mặt đường hơn `0.35 m`; hay trường hợp đặt **ngược mũi tên đỏ 180°** — về mặt hình khối thì IoU 3D vẫn rất cao nhưng mô hình AI sẽ học ngược hoàn toàn hướng xe chạy; hoặc box bị trôi rỗng ở khoảng xa.  
> - **Thứ hai là quá tải quy chuẩn:** *3D Cuboid Annotation Guideline V1* có rất nhiều ràng buộc cùng lúc (bảng kích thước `L×W×H`, dung sai ±5%/±10%, tầm xa tối đa, khóa kích thước track ±5%, luật `occluded` và `track_id`). Kiểm tra thủ công từng frame vừa chậm vừa dễ sót, dẫn đến **trả bài nhiều vòng (Rework rounds)**.  
> - **Thứ ba là rào cản hạ tầng:** trên môi trường gán nhãn thật như `cvat.edufun.ai`, tài khoản bị khóa không export/import được file để chạy script ngoài, nên bắt buộc phải có một công cụ chạy ngay trên trình duyệt."

---

### Slide 3 — Giải pháp & Lý do nhóm chọn đề tài
> "Từ 3 nỗi đau đó, nhóm xây dựng giải pháp **QC Cuboid 3D** gồm 2 phần dùng chung 1 bộ luật JSON (`rules/*.json`): một **Chrome Extension chế độ chỉ đọc (`GET`)** chạy 1-click ngay trên CVAT (dùng 4 Web Worker xử lý LiDAR song song, có nút **Soi 3D** nhảy thẳng tới cuboid lỗi không cần reload trang, và kiểm tra box lơ lửng ngay cả trước khi bấm Save), kết hợp với **Python CLI** để chạy benchmark định lượng trên CVAT local.  
>  
> Nhóm quyết định chọn đề tài này vì 3 lý do cốt lõi:  
> 1. **Giải quyết đúng bài toán thực tế** trong quy trình gán nhãn 3D LiDAR chứ không phải bài toán giả định.  
> 2. **Đo lường được hiệu quả rõ ràng bằng con số** (số vòng rework, thời gian QC, IoU 3D và Heading Accuracy).  
> 3. **Khả năng tái sử dụng cao** nhờ tách luật ra file profile JSON — đổi sang bộ dữ liệu hay guideline mới không cần viết lại code."

---

### Slide 4 — Mục tiêu đầu ra & Cách chứng minh hiệu quả (KPIs N2-04C)
> "Để chứng minh tool thực sự có giá trị chứ không chỉ dừng ở mức chạy được, tụi em chốt **3 nhóm chỉ số đầu ra** trên cùng bộ dữ liệu chuẩn **nuScenes v1.0-mini** (profile `default` 10 class, 4 scene với gần 3.000 cuboid):  
> - **KPI 1:** Thực nghiệm A/B test mù (**Baseline** thủ công vs **Pilot** có Extension) để đo **mức giảm số vòng trả lại (Rework rounds)** và **thời gian QC/job**.  
> - **KPI 2:** Chạy `qccuboid benchmark --seeds 10` để đo **IoU 3D trước–sau** và tách riêng **Heading Accuracy** (nhằm khắc phục điểm mù xoay 180° của IoU).  
> - **KPI 3:** Tiêm lỗi thủ công có chủ đích trên CVAT để đo **tỷ lệ bắt trúng lỗi (False Positive / False Negative)**."

---

### Slide 5 — Tổ chức đội ngũ 5 thành viên
> "Để số liệu đánh giá khách quan (không tự code rồi tự chấm), nhóm 5 người chia thành 2 đội độc lập:  
> - **Đội Phát triển (2 người):** Em (**Nguyễn Viết Tiến**) và **Nguyễn Minh Đức** cùng phụ trách logic 10 bộ kiểm tra (đồng bộ Python ↔ JS), tối ưu LiDAR/bridge và cải thiện UI/UX Extension.  
> - **Đội QA & Evaluation độc lập trên nuScenes (3 người):**  
>   - **Phạm Lâm Anh** phụ trách tiêm lỗi thủ công trên `scene-0757`, test UX Extension và tạo bộ job test mù.  
>   - **Phạm Thanh Tùng** chạy đo A/B **Baseline vs Pilot** trên `scene-0796` và `scene-1077` để đo thời gian QC và số vòng rework.  
>   - **Lâm Trung Hiếu** chạy `qccuboid benchmark` đo Precision/Recall, IoU 3D, Heading Accuracy và đề xuất tinh chỉnh ngưỡng."

---

### Slide 6 — Kế hoạch triển khai 4 Giai đoạn
> "Để mọi người biết rõ ai làm trước, ai làm sau mà không bị chờ nhau, nhóm chia kế hoạch thành **4 giai đoạn có điều kiện bàn giao rõ ràng**:  
> - **Giai đoạn 1 (Chuẩn bị nền):** Chốt bản Extension v0.2.8, lọc dữ liệu nuScenes import lên CVAT local và cài môi trường cho cả 5 người.  
> - **Giai đoạn 2 (Xác minh & Sửa lỗi):** Lâm Anh tiêm lỗi thủ công, Trung Hiếu kiểm tra báo nhầm trên GT sạch → gửi báo cáo về cho Tiến & Đức sửa bug và tinh chỉnh ngưỡng.  
> - **Giai đoạn 3 (Pilot & Benchmark):** Lâm Anh tạo bộ test mù → Thanh Tùng chạy đo Baseline vs Pilot; song song Trung Hiếu chạy Benchmark 10 seeds lấy số liệu chốt.  
> - **Giai đoạn 4 (Tổng hợp & Demo):** Ghép số liệu từ 3 báo cáo trong `docs/report/` lên Slide cuối kỳ và tập duyệt Demo trực tiếp.  
> Toàn bộ 18 mã task (`T1.1 → T4.3`) đều được theo dõi trực tiếp trên **Google Sheet chung** và mỗi thành viên có file hướng dẫn chi tiết riêng."

---

### Slide 7 — Báo cáo Tiến độ Hiện tại (Hoàn thành Giai đoạn 1)
> "Về tiến độ tính đến buổi hôm nay, nhóm đã **hoàn thành 100% Giai đoạn 1**:  
> 1. **Tool cốt lõi (v0.2.8):** Đã xanh 100% toàn bộ cổng kiểm thử (13 unit test Python, 102/102 test so khớp Python–JS, 7 test điều phối job Node và 8/8 file JS sạch lỗi cú pháp).  
> 2. **Dữ liệu nuScenes sẵn sàng trên CVAT local:** Tụi em đã tải `nuScenes v1.0-mini` và lọc đóng gói thành công **4 scene tiêu biểu** (`scene-0757`: 531 cuboid, `scene-0796`: 513 cuboid, `scene-1077`: 609 cuboid, `scene-0553`: 1.288 cuboid — tổng 2.941 cuboid), có **đủ 6 góc camera** và định dạng **Track 3D**, đã test import thành công lên CVAT local.  
> 3. **Hạ tầng làm việc nhóm:** Đã hoàn thiện 5 tài liệu nhiệm vụ, 4 mẫu báo cáo chuẩn và Google Sheet tiến độ. Nhóm đã sẵn sàng bước ngay vào **Giai đoạn 2**."

---

### Slide 8 — Hành động tiếp theo (Giai đoạn 2) & Rủi ro cần kiểm soát
> "Ngay sau buổi họp hôm nay, nhóm sẽ bắt đầu Giai đoạn 2 với 3 đầu việc chính:  
> - Lâm Anh thực hiện tiêm lỗi thủ công trên `scene-0757` và test UX (`Soi 3D`, kiểm `floating_box` chưa bấm Save).  
> - Trung Hiếu chạy `qccuboid check --rules default --pcd` trên các scene sạch để tìm các ngưỡng dễ báo nhầm.  
> - Em và Minh Đức sẽ xử lý ngay các phản hồi kỹ thuật để chốt bản ổn định cho Giai đoạn 3.  
>  
> Nhóm cũng lưu ý kiểm soát sớm 3 rủi ro kỹ thuật: kiểm tra dấu `yaw`/`front_axis` trên nuScenes để tránh báo ngược chiều hàng loạt; phân tách rõ profile `default` (10 class) cho thử nghiệm nuScenes và `guideline_3d_cuboid_v1` (8 class) cho `cvat.edufun.ai`; và xác minh CVAT local đọc đúng dạng Track 3D khi import."

---

### Slide 9 — Thảo luận & Xin góp ý từ Mentor
> "Trên đây là toàn bộ báo cáo Tuần 4 – Buổi 1 của nhóm. Trước khi triển khai Giai đoạn 2 và Giai đoạn 3, tụi em rất mong nhận được góp ý của anh/chị Mentor về 3 điểm:  
> 1. Quy trình đo A/B **Baseline vs Pilot** trên 2 cặp job test mù (`scene-0796` & `scene-1077`) như vậy đã đủ khách quan và thuyết phục chưa?  
> 2. Ngoài Precision/Recall, IoU 3D, Heading Accuracy và Rework rounds, anh/chị có đề xuất bổ sung thêm chỉ số nào cho báo cáo cuối không?  
> 3. Với buổi Demo cuối kỳ, tụi em nên ưu tiên Demo trực tiếp trên CVAT local (đủ 6 camera + LiDAR PCD) hay trên `cvat.edufun.ai`?  
> Em cảm ơn anh/chị Mentor ạ!"
