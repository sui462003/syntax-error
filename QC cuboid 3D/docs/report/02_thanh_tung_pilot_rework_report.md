# Báo cáo 02 — Thực nghiệm A/B Baseline vs Pilot (Rework & Thời gian QC)

- **Người thực hiện:** Phạm Thanh Tùng
- **Ngày thực hiện:** `YYYY-MM-DD`
- **Bộ dữ liệu:** Các job nuScenes test mù (do Phạm Lâm Anh chuẩn bị, mỗi job ≥ 50 cuboid)
- **Link đồng bộ số liệu:** [Google Sheet — Sheet `Bang_Do_Pilot_Baseline`](https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing)

---

## 1. Bảng ghi nhận chi tiết từng Job

| Job ID | Chế độ | Tổng Cuboid | Thời gian QC (phút) | Số lỗi tìm thấy | Số lỗi bị sót (khi đối chiếu đáp án) | Số vòng Rework | Ghi chú lỗi khó (heading 180°, floating, size ±5%) |
|---|---|---:|---:|---:|---:|---:|---|
| Job ... | Baseline (Thủ công) | | | | | | |
| Job ... | Baseline (Thủ công) | | | | | | |
| Job ... | Pilot (Có QC 3D) | | | | | | |
| Job ... | Pilot (Có QC 3D) | | | | | | |

---

## 2. Bảng so sánh tổng hợp (Baseline → Pilot)

| Chỉ số | Trung bình Baseline (Thủ công) | Trung bình Pilot (Có QC 3D) | Mức cải thiện (Delta / %) |
|---|---:|---:|---:|
| **Thời gian QC / job (phút)** | | | `- ...%` |
| **Số vòng trả lại (Rework rounds)** | | | `- ... vòng` |
| **Số lỗi bị sót trung bình / job** | | | `- ... lỗi` |

---

## 3. Nhận xét thực tế khi sử dụng Extension
- **Điểm giúp tiết kiệm thời gian nhất:** ...
- **Loại lỗi nào kiểm bằng mắt rất dễ sót nhưng tool bắt ngay:** ...
- **Điểm UI/UX nào còn bất tiện cần Tiến & Đức cải thiện:** ...
