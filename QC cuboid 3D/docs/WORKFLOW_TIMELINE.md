# Quy trình Triển khai & Thứ tự Bàn giao giữa 5 Thành viên (QC Cuboid 3D)

Tài liệu này giải thích rõ **ai làm trước, ai làm sau, việc nào phụ thuộc vào việc nào** qua **4 giai đoạn** để cả nhóm 5 người phối hợp nhịp nhàng mà không bị chờ nhau hoặc giẫm chân nhau.

---

## 1. Sơ đồ luồng phụ thuộc (Ai làm trước → Ai làm sau)

```mermaid
flowchart TD
    subgraph G1["Giai đoạn 1: Chuẩn bị Nền & Dữ liệu nuScenes"]
        T1["Tiến + Đức: Đóng gói Extension v0.2.8 & test chuẩn (100% pass)"]
        T2["Lâm Anh: Nạp 2-3 job nuScenes sạch (>=50 cuboid) lên CVAT local"]
        T3["Trung Hiếu: Cài môi trường Python + chạy benchmark --demo"]
    end

    subgraph G2["Giai đoạn 2: Tiêm lỗi thủ công & Xác minh Tool"]
        T4["Lâm Anh: Tiêm lỗi thủ công 10/10 bộ kiểm tra + test UX (Soi 3D, live canvas)"]
        T5["Trung Hiếu: Chạy check & benchmark trên job nuScenes sạch (đo gt_preexisting_issues)"]
        T6["Tiến + Đức: Nhận bug/false-positive từ Lâm Anh & Trung Hiếu -> Sửa logic/UI + tinh chỉnh ngưỡng"]
    end

    subgraph G3["Giai đoạn 3: Thực nghiệm Pilot & Đo Chỉ số N2-04C"]
        T7["Lâm Anh: Tạo bộ job test mù (có lỗi nhưng không báo trước vị trí)"]
        T8["Thanh Tùng: Chạy A/B Baseline (thủ công) vs Pilot (có Extension) -> Đo thời gian & Rework rounds"]
        T9["Trung Hiếu: Chạy benchmark chốt (10 seeds) -> Đo Precision/Recall, IoU 3D & Heading Accuracy"]
    end

    subgraph G4["Giai đoạn 4: Tổng hợp Báo cáo & Demo Mentor"]
        T10["Thanh Tùng + Trung Hiếu + Lâm Anh: Ghép bảng số liệu cuối cùng"]
        T11["Tiến + Đức: Đưa số liệu thật vào Slide & tập duyệt Demo trực tiếp"]
    end

    T1 --> T4
    T2 --> T4
    T2 --> T5
    T3 --> T5
    T4 --> T6
    T5 --> T6
    T6 --> T7
    T6 --> T9
    T7 --> T8
    T8 --> T10
    T9 --> T10
    T10 --> T11
```

---

## 2. Chi tiết từng giai đoạn (Thứ tự thực hiện)

### Giai đoạn 1 — Khởi động & Chuẩn bị đầu vào *(Có thể chạy song song)*
> **Mục tiêu:** Mọi người đều có môi trường sẵn sàng và có sẵn job nuScenes sạch trên CVAT local để test.

1. **Nguyễn Viết Tiến & Nguyễn Minh Đức (`T1.1`, `T1.2`):**
   - Chạy toàn bộ bộ test chuẩn (`unittest`, `test_parity.js`, `test_job.js`) đảm bảo nền code sạch 100%.
   - Hỗ trợ 3 bạn QA cài Extension (`Load unpacked`) lên Chrome và kiểm tra quyền truy cập CVAT local.
2. **Phạm Lâm Anh (`T1.3`):** *(Làm ngay không cần chờ ai)*
   - Chọn 2–3 scene **nuScenes** (mỗi scene **≥ 50 cuboid**, có đủ LiDAR PCD) đưa lên CVAT local.
   - Thống nhất với Tiến/Đức về bộ nhãn dùng để test (`guideline_3d_cuboid_v1` 8 class hoặc `default` 10 class).
3. **Lâm Trung Hiếu (`T1.4`):** *(Làm song song)*
   - Cài `pip install -r requirements.txt`, kiểm tra kết nối CVAT local (file `.env`) và chạy thử `python -m qccuboid benchmark --demo`.
4. **Phạm Thanh Tùng (`T1.5`):** *(Làm song song)*
   - Đọc trước *3D Cuboid Annotation Guideline V1* và chuẩn bị bảng ghi chép Baseline vs Pilot (đã có sẵn ở Sheet 4 trong file Excel).

> **Điều kiện qua Giai đoạn 2:** Có ít nhất 2 job nuScenes sạch trên CVAT local + cả 5 người đã cài xong Extension/Python.

---

### Giai đoạn 2 — Tiêm lỗi thủ công, Xác minh & Sửa lỗi *(Vòng lặp QA → Dev)*
> **Mục tiêu:** Chắc chắn tool chạy ổn định trên dữ liệu nuScenes thật, không báo nhầm hàng loạt, sửa hết bug UX trước khi đem đi đo Pilot.

1. **Phạm Lâm Anh (`T2.1`, `T2.2`):** *(Bắt đầu ngay sau khi có job nuScenes ở GĐ 1)*
   - Nhân bản 1 job nuScenes, **tự tay tiêm lỗi cho đủ 10 bộ kiểm tra** (theo bảng trong `docs/tasks/pham_lam_anh.md`), ghi lại chính xác `(frame, track_id, loại lỗi)`.
   - Chạy Extension với LiDAR PCD → kiểm tra xem có bắt trúng 10/10 lỗi không, test `Soi 3D` không reload trang và `floating_box` trên box **chưa bấm Save**.
   - Xuất báo cáo JSON và gửi danh sách lỗi sót / báo nhầm / lỗi UI về cho Tiến & Đức.
2. **Lâm Trung Hiếu (`T2.3`):** *(Song song với Lâm Anh)*
   - Chạy `python -m qccuboid check --job <ID> --pcd` trên job nuScenes **sạch** để kiểm tra `gt_preexisting_issues` (xem ngưỡng nào đang báo nhầm trên dữ liệu thật, đặc biệt dấu `yaw` / `front_axis`, `min_points`, `floating.max_gap_m`).
   - Gửi đề xuất tinh chỉnh ngưỡng cho Tiến & Đức.
3. **Nguyễn Viết Tiến & Nguyễn Minh Đức (`T2.4`, `T2.5`):** *(Làm sau khi nhận báo cáo từ Lâm Anh & Trung Hiếu)*
   - Sửa các bug logic / UI/UX phát hiện được (giữ đồng bộ Python ↔ JS) và cập nhật ngưỡng mới vào `rules/guideline_3d_cuboid_v1.json` + chạy `sync_rules.py`.
   - Chạy lại toàn bộ cổng kiểm thử (13 unittest, 102 parity, 7 job test) rồi bàn giao bản Extension ổn định cho Giai đoạn 3.

> **Điều kiện qua Giai đoạn 3:** Tool bắt đúng 10/10 loại lỗi tiêm thủ công, không còn lỗi báo nhầm hàng loạt về `yaw` / `floating_box`, `Soi 3D` hoạt động trơn tru.

---

### Giai đoạn 3 — Thực nghiệm Pilot & Đo Chỉ số Chứng minh Đầu ra *(Lõi báo cáo N2-04C)*
> **Mục tiêu:** Thu thập số liệu khách quan chứng minh giá trị của tool (**Rework rounds**, **Thời gian QC**, **IoU 3D**, **Heading Accuracy**).

1. **Phạm Lâm Anh (`T3.1`):** *(Làm đầu tiên ở GĐ 3)*
   - Chuẩn bị 2 cặp job nuScenes tương đương (≥ 50 cuboid/job), tiêm sẵn một số lỗi thực tế nhưng **giấu vị trí lỗi** (test mù) để bàn giao cho Thanh Tùng.
2. **Phạm Thanh Tùng (`T3.2`, `T3.3`):** *(Làm sau `T3.1`)*
   - **Luồng Baseline (Thủ công):** Tắt Extension, tự QC bằng mắt thường, ghi lại thời gian, số lỗi tìm thấy, gửi sửa và đếm **số vòng rework** cho đến khi sạch.
   - **Luồng Pilot (Có Extension):** Bật Extension QC 3D, chạy kiểm tra + dùng `Soi 3D`, ghi lại thời gian và **số vòng rework**.
   - Điền toàn bộ số liệu vào Sheet `Bang_Do_Pilot_Baseline` và tính `% giảm thời gian` + `mức giảm rework`.
3. **Lâm Trung Hiếu (`T3.4`, `T3.5`):** *(Chạy song song với Thanh Tùng sau khi Tiến/Đức chốt ngưỡng ở GĐ 2)*
   - Chạy `python -m qccuboid benchmark --job <ID> --pcd --seeds 10` trên các job nuScenes sạch.
   - Trích xuất bảng **Precision / Recall / F1**, **IoU 3D trước–sau** và **Heading Accuracy** từ `reports/benchmark.json`.

> **Điều kiện qua Giai đoạn 4:** Có đủ bảng số liệu Baseline vs Pilot (Thanh Tùng) và kết quả Benchmark định lượng (Trung Hiếu).

---

### Giai đoạn 4 — Tổng hợp, Cập nhật Slide & Tập duyệt Demo Mentor
1. **Lâm Trung Hiếu + Phạm Thanh Tùng + Phạm Lâm Anh (`T4.1`):** Gộp 3 bảng số liệu (Detection Rate, Baseline vs Pilot Rework, Benchmark IoU 3D & Heading Accuracy) thành 1 trang kết quả chốt.
2. **Nguyễn Viết Tiến & Nguyễn Minh Đức (`T4.2`, `T4.3`):**
   - Cập nhật số liệu thật vào Slide `docs/mentor_presentation.html` và kịch bản nói `docs/MENTOR_SPEECH_SCRIPT.md`.
   - Chuẩn bị sẵn 1 job demo đẹp trên CVAT và chạy thử trọn vẹn `docs/DEMO_SCRIPT.md` (5–7 phút) cùng cả nhóm trước buổi báo cáo Mentor.

---

## 3. Bảng Google Sheet theo dõi tiến độ nhóm (Cập nhật trực tiếp sau mỗi Task)
- **Link Google Sheet chính thức:** https://docs.google.com/spreadsheets/d/1Mp_TNziM-KJ4o4cMDUO43f1TWLbSzXGSPhUHkxDJXVw/edit?usp=sharing
- **File Excel gốc dự phòng:** `docs/QC_Cuboid_3D_Team_Tracker.xlsx`
- **Quy ước cập nhật:** Ngay sau khi hoàn thành (hoặc bắt đầu) mỗi mã task (`T1.1` → `T4.3`), thành viên mở link Google Sheet ở trên → đổi cột **Trạng thái** trong sheet `Checklist_Cong_Viec` (`Đang làm` / `Chờ review` / `Hoàn thành`) và cập nhật `% Tiến độ` để người làm bước kế tiếp biết đã sẵn sàng bàn giao.
