# Báo cáo 04 — Tổng hợp Kết quả N2-04C trình bày Mentor

> **Mục đích:** Ghép số liệu chốt từ 3 báo cáo (`01`, `02`, `03`) thành 1 bảng duy nhất để đưa vào Slide `docs/mentor_presentation.html` và kịch bản thuyết trình `docs/MENTOR_SPEECH_SCRIPT.md`.

---

## 1. Bộ dữ liệu thử nghiệm
- **Nguồn dữ liệu:** nuScenes (`v1.0-mini`, đã lọc các scene sạch đưa vào CVAT local).
- **Số lượng job thử nghiệm:** `...` jobs (tổng cộng `...` cuboid 3D, có dữ liệu LiDAR PCD).

---

## 2. Bảng chỉ số đầu ra chính (Baseline → Pilot)

| Chỉ số đánh giá | Baseline (Thủ công) | Pilot (Có QC Cuboid 3D) | Cải thiện | Nguồn báo cáo |
|---|---:|---:|---:|---|
| **Số vòng bị trả lại (Rework rounds)** | | | | `02_thanh_tung` |
| **Thời gian QC trung bình / job (phút)** | | | | `02_thanh_tung` |
| **IoU 3D trung bình** | | | | `03_trung_hieu` |
| **Heading Accuracy (%)** | | | | `03_trung_hieu` |
| **Tỷ lệ bắt trúng lỗi tiêm thủ công (10 loại)** | — | `... / 10` | | `01_lam_anh` |

---

## 3. Kết luận & Bài học rút ra
1. **Hiệu quả thực tế:** ...
2. **Các ngưỡng đã hiệu chỉnh theo dữ liệu nuScenes thật:** ...
3. **Giới hạn hiện tại & Hướng phát triển tiếp theo:** ...
