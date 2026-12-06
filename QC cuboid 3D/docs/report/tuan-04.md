# Nhật ký tuần 04 · 30/11 – 06/12/2026

**Lead tuần này:** @Nguyễn Viết Tiến  
**Dữ liệu / task CVAT:** `nuScenes v1.0-mini` — 4 scene đã lọc đủ 6 camera + Track 3D (`Job 28` / `scene-0757`, `Job 20` / `scene-0796`, `Job 21` / `scene-1077`, `Job 22` / `scene-0553`; tổng 2.941 cuboid).

## Thành viên và phân công

| Thành viên | Vị trí | Phân công tuần này |
|---|---|---|
| Nguyễn Viết Tiến | Lead / Core Dev (Logic & UI/UX) | Chốt Extension v0.2.8, đóng gói 4 scene nuScenes cho CVAT, lập kế hoạch 4 GĐ & slide Tuần 4. |
| Nguyễn Minh Đức | Core Dev (Logic & UI/UX) | Hỗ trợ cài Extension/CVAT local, phối hợp kiểm tra UI/UX & tiếp nhận fix bug GĐ 2. |
| Phạm Lâm Anh | Data & Edge-case QA | Tiêm lỗi thủ công 10/10 bộ kiểm tra trên Job 28, test UX Extension (`01_lam_anh`). |
| Phạm Thanh Tùng | Pilot & Rework Evaluator | Chốt quy trình bấm giờ, biểu mẫu đo A/B Baseline vs Pilot (`02_thanh_tung`). |
| Lâm Trung Hiếu | Benchmark & Threshold Tuning | Kiểm định GT 3 job (2.410 cuboid) với/không `--pose`, thử nghiệm tuning ngưỡng (`03_trung_hieu`). |

## Công việc

| # | Nội dung công việc | Phụ trách | Review | Hoàn thành | Ghi chú |
|---|---|---|---|---|---|
| 1 | Chốt Extension v0.2.8 (pass 100% test) & lọc 4 scene nuScenes 6-cam Track 3D | Tiến, Đức, Lâm Anh | Cả nhóm | ✅ 100% | Xong GĐ 1 |
| 2 | Tiêm lỗi thủ công 10/10 bộ kiểm tra & test UX (Job 28 — 527 cuboid) | Lâm Anh | Tiến, Đức | ✅ 100% | Bắt 10/10 sau Save; 4/5 UX đạt |
| 3 | Kiểm định GT 3 job (2.410 cuboid) & tuning ngưỡng `tuned_ref15` | Trung Hiếu | Tiến | ✅ 100% | `--pose` xóa 90/90 lỗi `heading`; giảm 84% báo nhầm GT |
| 4 | Chốt quy trình bấm giờ đo A/B Baseline vs Pilot | Thanh Tùng | Tiến | ✅ 100% | Sẵn sàng đo ở GĐ 3 |
| 5 | Fix live `floating_box`, thêm `--pose` cho `benchmark`, áp dụng `tuned_ref15` | Tiến, Đức | Lâm Anh, Trung Hiếu | 🟡 20% | Triển khai ngay đầu tuần 5 |

Mức hoàn thành: ✅ xong **và đã qua review** · 🟡 đang làm (ghi %) · ⛔ bị chặn (ghi lý do) · ⬜ chưa bắt đầu

## Tổng kết

- **Đã hoàn thành:** Trọn vẹn Giai đoạn 1 và toàn bộ phần kiểm chứng QA của Giai đoạn 2.
- **Kết quả chính:** Bắt trúng **10/10** loại lỗi tiêm thủ công; bật `--pose` xóa sạch **90/90** báo nhầm `heading`; ngưỡng **`tuned_ref15`** giảm **84%** báo nhầm GT (89 → 14) và tăng Precision (`0.890 → 0.924`).
- **Edge case đã chốt:** Thêm `["trailer", "truck"]` vào `allowed_pairs`, nới `car` width max `2.7 → 2.8 m`, giảm `ref_distance` `20 → 15`.

## Vướng mắc

- `floating_box` chưa bắt được ngay trên box vừa kéo **chưa bấm Save** (`cvat_bridge.js`).
- Lệnh `benchmark` chưa có cờ `--pose` (mới chỉ `check` có).
- 4 hộp ở rìa xa (~99 m) bị đếm 0 điểm trong `points_in_box` dù GT có ≥ 1 điểm.

## Kế hoạch tuần sau

- **Tiến & Đức:** Fix 3 vướng mắc trên, cập nhật `tuned_ref15` vào `rules/default.json` + sync Extension.
- **Lâm Anh → Thanh Tùng:** Tạo 2 cặp job test mù (`scene-0796`, `scene-1077`) và đo A/B Baseline vs Pilot (thời gian & Rework rounds).
- **Trung Hiếu:** Chạy `benchmark --pose --seeds 10` lấy Precision/Recall, IoU 3D & Heading Accuracy, ghép báo cáo chốt.
