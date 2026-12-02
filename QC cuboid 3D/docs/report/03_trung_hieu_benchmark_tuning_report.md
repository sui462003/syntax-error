# Báo cáo 03 — Benchmark Định lượng & Tinh chỉnh Ngưỡng (nuScenes)

- **Người thực hiện:** Lâm Trung Hiếu
- **Ngày thực hiện:** `YYYY-MM-DD`
- **Lệnh đã chạy:** `python -m qccuboid benchmark --job <ID> --pcd --seeds 10`
- **Profile đánh giá:** `guideline_3d_cuboid_v1` (và đối chiếu `default` nếu cần)

---

## 1. Kiểm tra độ sạch dữ liệu Ground Truth (`gt_preexisting_issues`)

| Job ID | Tổng Cuboid | Số cảnh báo sẵn có trên GT | Loại lỗi xuất hiện nhiều trên GT sạch | Nhận định (GT sai thật hay ngưỡng tool quá gắt?) |
|---|---:|---:|---|---|
| Job ... | | | | |
| Job ... | | | | |

---

## 2. Kết quả Benchmark (`reports/benchmark.json`)

### 2.1. Độ chính xác phát hiện lỗi (Precision / Recall / F1)
| Loại lỗi | Precision | Recall | F1-Score | Ghi chú |
|---|---:|---:|---:|---|
| `few_points` | | | | |
| `bad_size` | | | | |
| `overlap` | | | | |
| `heading` | | | | |
| `floating_box` | | | | |
| **Tổng hợp** | | | | |

### 2.2. Chất lượng hình học trước và sau khi sửa (Chỉ số chuẩn N2-04C)
| Chỉ số | Trước khi dùng tool (Corrupted) | Sau khi sửa theo gợi ý tool (Fixed) | Mức cải thiện |
|---|---:|---:|---:|
| **IoU 3D trung bình** | | | `+ ...` |
| **Heading Accuracy (%)** | | | `+ ...%` |

---

## 3. Đề xuất tinh chỉnh ngưỡng cho `rules/guideline_3d_cuboid_v1.json`

| Tham số | Giá trị hiện tại | Giá trị đề xuất | Lý do dựa trên dữ liệu nuScenes |
|---|---|---|---|
| `heading.front_axis` | `+x` | | |
| `floating.max_gap_m` | `0.35` | | |
| `points.min_floor` / `min_points` | | | |
| `heading.max_yaw_rate_deg_s` | `120` | | |
