# Báo cáo 01 — Tiêm lỗi thủ công & Kiểm thử UX (nuScenes)

- **Người thực hiện:** Phạm Lâm Anh
- **Ngày thực hiện:** `YYYY-MM-DD`
- **Phiên bản Extension:** `v0.2.8`
- **Profile sử dụng:** `guideline_3d_cuboid_v1` / `default`
- **Các Job ID nuScenes đã dùng trên CVAT local:** `Job ...`, `Job ...`

---

## 1. Bảng đối chiếu tiêm lỗi thủ công (10/10 bộ kiểm tra)

| # | Mã lỗi | Job / Frame / Track ID | Mô tả lỗi đã cố tình tiêm | Tool có bắt trúng? (Có/Không) | Mức độ tool báo | Ghi chú (False Positive / False Negative nếu có) |
|---|---|---|---|---|---|---|
| 1 | `few_points` | | | | | |
| 2 | `bad_size` | | | | | |
| 3 | `overlap` | | | | | |
| 4 | `heading` | | | | | |
| 5 | `floating_box` | | *(Ghi rõ đã test lúc chưa Save chưa)* | | | |
| 6 | `taxonomy` | | | | | |
| 7 | `out_of_range` | | | | | |
| 8 | `size_consistency` | | | | | |
| 9 | `trajectory` | | | | | |
| 10 | `attributes` | | | | | |

---

## 2. Kết quả kiểm thử UX trên CVAT

| Hạng mục kiểm thử | Kết quả (Đạt / Lỗi) | Mô tả chi tiết nếu lỗi |
|---|---|---|
| Chạy QC từ menu `⋯` → `QC job` ở trang `/jobs` | | |
| Ấn đúp / `Soi 3D` nhảy frame & highlight sidebar **không reload trang** | | |
| Kiểm `floating_box` trên box vừa kéo **chưa bấm Save** | | |
| Tải LiDAR PCD qua 4 Web Worker (có bị đơ tab không?) | | |
| Nút `Bỏ qua lỗi` & xuất báo cáo JSON / CSV | | |

---

## 3. Tóm tắt & Đề xuất gửi đội Dev (Tiến & Đức)
- **Tỷ lệ bắt trúng lỗi đã tiêm:** `... / 10` (`...%`)
- **Các trường hợp báo nhầm (False Positive) cần sửa:**
  - ...
- **Các trường hợp bỏ sót (False Negative) cần sửa:**
  - ...
