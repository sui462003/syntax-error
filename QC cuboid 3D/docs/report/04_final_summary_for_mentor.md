# Báo cáo 04 — Tổng hợp Kết quả N2-04C trình bày Mentor

> **Mục đích:** Bảng số liệu chốt hợp nhất từ 3 báo cáo độc lập (`01_lam_anh`, `02_thanh_tung`, `03_trung_hieu`) để đưa trực tiếp lên Slide báo cáo cuối kỳ & kịch bản Demo Mentor.

---

## 1. Quy mô dữ liệu thử nghiệm thực tế
- **Dữ liệu kiểm chứng:** Bộ `nuScenes v1.0-mini` (đã lọc 6 camera + Track 3D + `pose.json` lên CVAT local) và 2 bộ test mù (`BlindTest1`, `BlindTest2`).
- **Tổng khối lượng đã kiểm định:**
  - **Tiêm lỗi thủ công & kiểm thử UX (`01_lam_anh`):** `1` job (`Job 28` — `527` cuboid, đủ 10/10 bộ kiểm tra).
  - **Benchmark định lượng 10 seeds có pose (`03_trung_hieu`):** `3` jobs (`Job 20 / scene-0796`: 513, `Job 21 / scene-1077`: 609, `Job 22 / scene-0553`: 1.288 — tổng **`2.410` cuboid**).
  - **Thực nghiệm A/B Baseline vs Pilot (`02_thanh_tung`):** `2` bộ test mù (`Job 35`: 436 cuboid, `Job 36`: 423 cuboid — tổng **`859` cuboid**, 48 frame/job, 13 lỗi tiêm/job).

---

## 2. Bảng chỉ số đầu ra chính (Chuẩn N2-04C: Baseline → Pilot & Benchmark)

| Chỉ số đánh giá | Baseline (Thủ công / Chưa sửa) | Pilot / Có QC Cuboid 3D | Mức cải thiện | Nguồn báo cáo |
|---|---:|---:|---:|---|
| **Thời gian QC / job (phút)** | **90.0 phút** *(20.6p / 100 cuboid)* | **35.0 phút** *(độc lập, 8.3p / 100 cuboid)* / **30.0 phút** *(TB 2 lượt)* | **`-61.1%`** *(tiết kiệm 55 phút/job)* | `02_thanh_tung` |
| **Số vòng bị trả lại (Rework rounds — đo thật)** | **2.0 vòng** | **1.0 vòng** *(nhóm lỗi đơn frame)* | **`-1.0 vòng` (`-50.0%`)** | `02_thanh_tung` |
| **Số vòng bị trả lại (Mô phỏng từ Recall)** | **3.03 vòng** | **0.43 – 0.48 vòng** | **`-84.2%` đến `-85.8%`** | `03_trung_hieu` |
| **IoU 3D trung bình (toàn bộ 2.410 hộp)** | **0.844** | **0.860** *(tự sửa)* / **0.984** *(cận trên sửa tay)* | **`+0.015`** *(tự sửa)* / **`+0.140`** *(sửa tay)* | `03_trung_hieu` |
| **IoU 3D trên các hộp bị lỗi** | **0.476** | **0.531** *(tự sửa)* / **0.945** *(cận trên sửa tay)* | **`+0.054`** *(tự sửa)* / **`+0.469`** *(sửa tay)* | `03_trung_hieu` |
| **Heading Accuracy (%)** *(có pose)* | **93.7%** | **97.9%** *(tự sửa)* / **98.4%** *(sửa tay)* | **`+4.2 điểm %`** | `03_trung_hieu` |
| **Precision / Recall / F1 tổng hợp** *(profile đã tuning `ref15`)* | — | **0.880 / 0.903 / 0.891** | Giảm **50%** báo nhầm GT (`269 → 134`) | `03_trung_hieu` |
| **Tỷ lệ bắt trúng lỗi tiêm thủ công (10 loại)** | — | **10 / 10 (`100%`)** sau Save *(+ 15/15 = `100%` lỗi đơn frame ở test mù)* | Bắt trọn vẹn ngay vòng 1 | `01_lam_anh`, `02_thanh_tung` |

### Điểm nhấn chi tiết từng lỗi lõi N2-04C (Trung bình 3 job, 10 seeds, có pose)
- **`bad_size`:** Recall **`1.000`** trên cả 3 job (không bỏ sót bất kỳ hộp sai kích thước nào).
- **`overlap`:** Precision **`0.978`**, Recall **`0.984`**, F1 **`0.981`** (gần như tuyệt đối).
- **`heading`:** Precision **`0.999`** (gần như `0` báo oan nhờ `pose.json`; xóa sạch `90/90` báo nhầm do bù ego-motion bằng `median`).
- **`few_points`:** Sau khi tinh chỉnh `ref_distance: 20 → 15`, giảm một nửa cảnh báo nhầm ở vật xa `≥ 25 m` mà Recall vẫn giữ vững (`0.73–0.78`).

---

## 3. Kết luận, Hiệu chỉnh đã chốt & Bài học quy trình

1. **Hiệu quả thực tế rõ rệt trên cả 2 thước đo N2-04C:**
   - **Tốc độ & Rework:** Nút **Soi 3D** (không reload trang) + 4 Web Worker LiDAR cắt **61.1%** thời gian QC (`90 → 35 phút`), giảm **50%** số vòng trả lại thực tế và bắt **100%** lỗi đơn frame ngay vòng 1.
   - **Chất lượng hình học:** Giá trị lớn nhất của tool là **chỉ đúng hộp lỗi cho người sửa** (đưa IoU 3D toàn bộ lên `0.984`, IoU hộp lỗi lên `0.945`, Heading Accuracy tăng `+4.2%`).
2. **Các hiệu chỉnh kỹ thuật đã áp dụng từ phản hồi QA (Vòng lặp QA → Dev thực tế):**
   - Áp dụng ngưỡng đã kiểm chứng bằng ablation study vào `rules/default(nuscene).json` + `sync_rules.py`: `points.ref_distance: 20 → 15`, `car.size.width: [1.4, 2.8]`, giữ `skip_occluded: false` (vì bật `true` làm tụt Recall tới `0.28`).
   - Bổ sung `--pose` cho lệnh `benchmark` và cơ chế **`[Auto-pose]`** tự động nạp `<scene>_pose.json` trên CLI, đồng bộ 100% kết quả giữa CLI và Extension.
   - Sửa lỗi UX `floating_box` trên box vừa kéo **chưa bấm Save** (từ báo cáo `01_lam_anh`).
   - Chủ động **revert** thử nghiệm `tilted_box` sau khi QA (`02_thanh_tung`) phát hiện 20–25 báo giả do dốc nền cục bộ, giữ bản chốt ổn định 100% pass test (`16/16` Python, `102/102` parity, `8/8` JS job tests).
3. **Giới hạn nhận diện & Hướng phát triển tiếp theo:**
   - **Cảnh báo mất `track_id`:** Trong 2 bộ test mù `BlindTest1/2`, file export ở dạng Shape rời (`track_id: null`) khiến 4 bộ kiểm tra theo track không chạy được → hướng cải tiến ngay: hiện banner cảnh báo khi job có `0 track` trên Extension.
   - **Box bay quá cao (`4.6–16.9 m`):** Mở rộng cửa sổ tìm mặt đường hoặc liên kết gợi ý giữa `few_points (0 điểm)` và `floating_box`.
   - **Lộ trình sau N2-04C:** Tự động sinh Profile JSON từ tài liệu Guideline `.docx/.pdf`, kiểm tra box chìm mặt đường / bao dư quá rộng, và tùy chọn ghi issue về CVAT local cho CLI.
