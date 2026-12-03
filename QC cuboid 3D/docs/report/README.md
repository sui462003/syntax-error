# Thư mục Báo cáo Thử nghiệm & Số liệu So sánh (`docs/report/`)

Thư mục này dùng để các thành viên ghi lại **bằng chứng thử nghiệm, bảng số liệu so sánh và nhận xét** trên bộ dữ liệu **nuScenes** đã lọc (dùng profile **`default`** — 10 class). *(Khác với thư mục `reports/` ở gốc repo vốn bị `.gitignore` để chứa JSON/CSV tạm từ CLI, các file Markdown trong `docs/report/` được lưu trên Git để cả nhóm cùng xem và tổng hợp cho Mentor).*

## Danh sách file báo cáo theo thành viên

| File báo cáo | Người phụ trách | Nội dung chính | Link Google Sheet đi kèm |
|---|---|---|---|
| `01_lam_anh_edge_case_report.md` | **Phạm Lâm Anh** | Ma trận tiêm lỗi thủ công 10/10 bộ kiểm tra, tỷ lệ bắt trúng (FP/FN) & test UX | [Sheet tiến độ](https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing) |
| `02_thanh_tung_pilot_rework_report.md` | **Phạm Thanh Tùng** | Thực nghiệm A/B **Baseline vs Pilot**: Thời gian QC, lỗi sót, **số vòng Rework** | [Sheet tiến độ](https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing) |
| `03_trung_hieu_benchmark_tuning_report.md` | **Lâm Trung Hiếu** | Benchmark `qccuboid`: **Precision/Recall, IoU 3D, Heading Accuracy** & tinh chỉnh ngưỡng | [Sheet tiến độ](https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing) |
| `04_final_summary_for_mentor.md` | **Cả nhóm tổng hợp** | Ghép kết quả chốt từ 3 báo cáo trên để đưa thẳng vào Slide báo cáo Mentor | [Sheet tiến độ](https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing) |

## Quy ước làm việc
1. Điền trực tiếp vào đúng file mang tên mình (có thể nhờ AI Agent đọc file báo cáo JSON/CSV kết quả và điền giúp vào bảng mẫu).
2. Sau khi cập nhật báo cáo xong, nhớ đổi trạng thái task tương ứng trên Google Sheet chung.
