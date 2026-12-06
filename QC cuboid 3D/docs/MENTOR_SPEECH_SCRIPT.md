# Kịch bản Thuyết trình Kế hoạch với Mentor (khớp 10 Slide)

> **Thời lượng đọc:** ~4 – 5 phút (trước khi chuyển sang Demo trực tiếp theo `docs/DEMO_SCRIPT.md`).  
> **File trình chiếu đi kèm:** `docs/mentor_presentation.html`

---

### Slide 1 — Trang bìa: QC Cuboid 3D cho CVAT (`N2-04C`)
> "Chào anh/chị Mentor, hôm nay em đại diện nhóm trình bày kế hoạch triển khai và cách làm việc của tụi em cho đề tài **N2-04C — QC Cuboid 3D cho CVAT**.  
> Hiện tại hệ thống đã hoàn thiện nền tảng cốt lõi với **10 bộ kiểm tra tự động**, đạt độ khớp **102/102** giữa engine Python và Chrome Extension, xử lý LiDAR song song qua **4 Web Worker** và hoạt động ở chế độ **chỉ đọc (`GET`)** để chạy an toàn trên cả CVAT local lẫn `cvat.edufun.ai`."

---

### Slide 2 — Bối cảnh & Lý do chọn đề tài
> "Lý do tụi em chọn bài toán này xuất phát từ thực tế làm việc trên dữ liệu LiDAR 32 tia dạng nuScenes. Khi QC thủ công bằng mắt thường trên không gian 3D, có hai nhóm vấn đề lớn:  
> Thứ nhất là **các lỗi hình học rất khó nhìn bằng mắt**: ví dụ nhìn từ trên xuống (BEV) thì box ôm xe rất đẹp, nhưng xoay ngang lại mới thấy box bị lơ lửng khỏi mặt đường vài chục cm; hoặc trường hợp quên xoay mũi tên đỏ 180° — về mặt IoU 3D thì box vẫn khớp xe, nhưng AI sẽ học ngược hướng di chuyển.  
> Thứ hai là **áp lực quy chuẩn và hạ tầng**: Guideline V1 có tới 8 class, 3 ngưỡng tầm xa, sai số ±5% đến ±10%, khóa kích thước track và nhiều luật thuộc tính `occluded`/`track_id`. Trên môi trường thực tế như `cvat.edufun.ai`, người dùng không export được dữ liệu ra ngoài để chạy script, nên bắt buộc phải có một tool chạy trực tiếp ngay trên trình duyệt mà vẫn đảm bảo chỉ đọc, không sửa bậy dữ liệu."

---

### Slide 3 — Phạm vi kỹ thuật: 10 Bộ kiểm tra
> "Để giải quyết triệt để, tụi em xây dựng 10 bộ kiểm tra chia thành 3 lớp:  
> - **4 lỗi lõi bắt buộc của đề bài:** `few_points` (đếm điểm LiDAR theo bình phương khoảng cách), `bad_size` (đối chiếu bảng kích thước L×W×H), `overlap` (tính IoU 3D xoay chính xác bằng thuật toán cắt đa giác Sutherland–Hodgman), và `heading` (bù chuyển động xe ego để bắt ngược hướng hoặc nhảy góc yaw).  
> - **1 lỗi hình học LiDAR mở rộng:** `floating_box` — chia lưới mặt đất quanh box và dùng RANSAC khớp mặt phẳng đường để phát hiện box lơ lửng trên `0.35 m`, đặc biệt đọc được cả vị trí box chưa bấm Save.  
> - **5 bộ kiểm tra theo Guideline V1:** kiểm tra đúng 8 class chuẩn (`taxonomy`), giới hạn khoảng cách (`out_of_range`), độ ổn định kích thước ±5% trên cùng `track_id` (`size_consistency`), giới hạn vận tốc (`trajectory`) và các lỗi thuộc tính như `occluded` kéo dài quá 6 frame hay tái sử dụng ID (`attributes`)."

---

### Slide 4 — Kiến trúc hệ thống & Cổng kiểm thử
> "Về cách làm việc kỹ thuật, tụi em áp dụng nguyên tắc **Single Source of Truth**: toàn bộ ngưỡng và luật nằm trong `rules/*.json`, không hard-code. Từ file luật này, engine Python (`qccuboid/`) đóng vai trò bản chuẩn để chạy CLI và benchmark, còn Extension (`qc_core.js`) được port 1-1 sang JavaScript để chạy trên Chrome.  
> Giao tiếp với CVAT thông qua `cvat_bridge.js` ở MAIN world và chỉ dùng lệnh `GET`. Trước mỗi lần merge code, tụi em bắt buộc chạy qua 4 cổng kiểm thử: 13 unit test Python, 102 test so khớp Python–JS, 7 test điều phối job trên Node và kiểm tra cú pháp toàn bộ 8 file JS."

---

### Slide 5 — Tổ chức đội ngũ (5 thành viên)
> "Về phân công nhân sự trong nhóm 5 người, tụi em tách rõ **đội Phát triển (2 người)** và **đội Kiểm chứng độc lập trên dataset nuScenes (3 người)** để số liệu đánh giá được khách quan:  
> - **Em (Nguyễn Viết Tiến) và Nguyễn Minh Đức** cùng phụ trách Core Dev: xử lý logic 10 bộ kiểm tra, giữ đồng bộ Python–JS, tối ưu hiệu năng LiDAR và cải thiện UI/UX Extension.  
> - **3 bạn còn lại** sẽ dùng dataset **nuScenes** để thử nghiệm và chứng minh đầu ra của tool:  
>   - **Phạm Lâm Anh** chuẩn bị scene nuScenes trên CVAT và thực hiện tiêm lỗi thủ công có chủ đích cho đủ 10 bộ kiểm tra để test độ nhạy và UX.  
>   - **Phạm Thanh Tùng** chạy thực nghiệm A/B **Baseline vs Pilot** (so sánh QC thủ công và QC có tool) để đo thời gian review, số lỗi sót và **số vòng trả lại (rework rounds)**.  
>   - **Lâm Trung Hiếu** chạy `qccuboid benchmark` trên dữ liệu nuScenes để đo Precision/Recall, **IoU 3D trước/sau**, **Heading Accuracy**, và đề xuất tinh chỉnh ngưỡng thực tế."

---

### Slide 6 — Vận hành thực tế trên CVAT
> "Về trải nghiệm thực tế, dữ liệu PCD từ CVAT được tải theo chunk (có cơ chế tự fallback từng frame nếu frame không liền nhau) và đẩy vào **4 Web Worker** xử lý song song nên không làm đơ giao diện CVAT.  
> Người QC có thể bấm **QC job** ngay từ trang danh sách `/jobs`, hoặc trong workspace 3D chỉ cần **ấn đúp vào thẻ lỗi** là CVAT tự nhảy tới đúng frame, kích hoạt cuboid và nháy đỏ ở sidebar mà **không cần reload trang**."

---

### Slide 7 — Kế hoạch triển khai 3 giai đoạn
> "Lộ trình của tụi em chia làm 3 giai đoạn:  
> - **Giai đoạn 1 (Đã xong):** Hoàn thiện core Python, Extension v0.2.8, bộ luật Guideline V1 và xanh toàn bộ bộ test tự động.  
> - **Giai đoạn 2 (Hiện tại):** Kiểm chứng `cvat_bridge` trên CVAT thật, triển khai tiêm lỗi thủ công trên nuScenes, rà soát dấu `yaw`/`front_axis` và hiệu chỉnh ngưỡng.  
> - **Giai đoạn 3 (Kế tiếp):** Chạy benchmark trên job thật có ít nhất 50 cuboid và hoàn tất đo A/B **Baseline → Pilot** để chốt báo cáo chuẩn đầu ra N2-04C."

---

### Slide 8 — Khung đo lường đầu ra N2-04C
> "Để chứng minh hiệu quả với mentor ở cuối giai đoạn Pilot, tụi em sẽ báo cáo dựa trên 3 nhóm chỉ số chính từ đội QA/Eval: tỷ lệ bắt trúng lỗi trên bộ test tiêm lỗi của Lâm Anh; mức giảm thời gian QC và **số vòng rework** do Thanh Tùng đo; cùng với **IoU 3D và Heading Accuracy** do Trung Hiếu trích xuất từ benchmark."

---

### Slide 9 — Dự định tương lai sau khi hoàn thành bài toán
> "Sau khi hoàn thành chuẩn đầu ra N2-04C, tụi em dự kiến mở rộng 3 hướng:  
> 1. **Tự động sinh Profile JSON từ file Guideline `.docx`/`.pdf`** để khi sang dự án mới không cần nhập tay lại các bảng kích thước.  
> 2. **Bổ sung kiểm tra hình học nâng cao** như phát hiện box bị chìm xuống mặt đường (sinking box) hoặc box bao dư quá rộng so với cụm điểm LiDAR.  
> 3. **Tùy chọn ghi Issue ngược về CVAT local** cho luồng Python CLI nội bộ, trong khi vẫn giữ nguyên chế độ chỉ đọc an toàn cho Extension."

---

### Slide 10 — Chuyển sang phần Demo trực tiếp
> "Đó là toàn bộ kế hoạch và cách làm việc của nhóm tụi em. Sau đây, em xin phép chuyển sang phần **Demo trực tiếp trên CVAT** để anh/chị xem thực tế tool chạy 10 bộ kiểm tra, tính năng Soi 3D không reload trang và bắt lỗi `floating_box` ngay trên box chưa lưu. Em mời anh/chị theo dõi màn hình ạ."
