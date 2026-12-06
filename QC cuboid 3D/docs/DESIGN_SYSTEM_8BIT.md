# Design System — Matte 8-Bit Retro (QC Cuboid 3D)

> **Single Source of Truth cho giao diện dự án QC Cuboid 3D (`N2-04C`)** — dùng chung khi thiết kế lại **Chrome Extension** (`extension/panel.css`, `extension/content.js`) và các **Slide / Tài liệu trình chiếu HTML** về sau.
> Khi giao việc UI/UX cho AI Agent, chỉ cần nhắc: *"Tuân thủ `docs/DESIGN_SYSTEM_8BIT.md`."*

---

## 1. Triết lý thẩm mỹ
- **8-Bit Nhám Tối Giản (Matte Retro Industrial):** Cảm hứng máy game cổ điển (NES / Game Boy Pocket / CRT) nhưng tiết chế, **không dùng màu neon rực, không dùng chữ gradient kiểu AI, không dùng bo góc (`border-radius: 0`)**.
- **Ít tông màu (Limited Palette):** 1 nền than nhám, 1 chữ kem ấm dịu mắt, và tối đa **3 màu nhấn trầm** có ngữ nghĩa rõ ràng (vàng hổ phách = nổi bật/active, xanh lục = đạt/pass, đỏ gạch = lỗi/nguy hiểm).
- **Chuyển động giật nhịp (`steps()`):** Mọi animation dùng hàm thời gian `steps(2..8)` để tạo cảm giác 8-bit sắc nét thay vì trượt mượt kiểu web hiện đại.

---

## 2. Design Tokens (CSS Variables)

```css
:root {
  /* Bề mặt & Nền nhám */
  --bg-deep: #101216;       /* Nền sâu nhất / HUD / code / ô tối */
  --bg: #17191E;            /* Nền chính */
  --panel: #21242C;         /* Khung hộp thoại / card */
  --panel-2: #2A2E38;       /* Trạng thái hover / tiêu đề khung */

  /* Chữ (ấm, không chói trắng #FFF) */
  --ink: #EAE6D8;           /* Chữ chính */
  --ink-dim: #A09D91;       /* Chữ phụ / mô tả */

  /* Viền & Bóng pixel cứng */
  --border: #484D5B;        /* Viền chuẩn 2px */
  --border-light: #6C7284;  /* Viền nhấn trung tính */
  --shadow: #0B0C0F;        /* Bóng đổ cứng 4px 4px 0 */

  /* 3 màu nhấn nhám trầm (tuyệt đối không dùng neon) */
  --amber: #D9A05B;         /* Active / Cảnh báo vừa / Highlight */
  --sage: #6EA87A;          /* Pass / Hoàn thành / LiDAR OK */
  --brick: #C46555;         /* Lỗi mức High / Nguy hiểm */

  /* Typography */
  --font-pixel: 'Silkscreen', monospace;
  --font-body: 'IBM Plex Mono', ui-monospace, monospace;
}
```

---

## 3. Quy tắc Typography (Tối ưu tiếng Việt)
- **Font Pixel (`Silkscreen`):** **Chỉ dùng cho tiếng Anh không dấu, số, mã lỗi, nhãn HUD** (`STAGE 01`, `102/102`, `N2-04C`, `GET ONLY`, `HP`). *Không dùng font pixel Latin cho đoạn tiếng Việt có dấu để tránh lỗi fallback.*
- **Font Tiếng Việt (`IBM Plex Mono`):** Dùng cho toàn bộ tiêu đề và nội dung tiếng Việt (hỗ trợ dấu tiếng Việt 100%, giữ đúng chất vuông vức kỹ thuật).
- **Cỡ chữ tham chiếu:**
  - Slide trình chiếu: Nội dung `15px`, tiêu đề `23–31px`, nhãn HUD `12px`.
  - Chrome Extension (`#qc-root`): Nội dung `12.5–13px`, tiêu đề `14–15px`, chip/badge `11px`.

---

## 4. Quy tắc Hình khối, Bề mặt & Animation
1. **Vuông tuyệt đối:** `border-radius: 0 !important;` trên mọi nút, hộp, thanh tiến trình, chip lọc lỗi.
2. **Hộp thoại RPG (`.px-box`):**
   - `background: var(--panel); border: 2px solid var(--border); box-shadow: 4px 4px 0 var(--shadow);`
   - Hover: nhấc lên nhẹ + phóng to `transform: translate(-2px, -2px) scale(1.014);`, đổi viền sang màu ngữ nghĩa (`--amber` / `--sage` / `--brick`), tăng bóng lên `7px 7px 0 var(--shadow)`.
3. **Nút bấm 8-bit:**
   - Có bóng cứng `2px 2px 0 var(--shadow)`. Khi bấm (`:active`), dịch chuyển `transform: translate(2px, 2px); box-shadow: none;` tạo cảm giác nút lún xuống.
4. **Thanh tiến trình & HP Bar:**
   - Dùng các ô vuông rời (pixel pips) hoặc thanh có viền `2px` kèm animation nạp từng nấc `steps(8)`.
5. **Chuyển động nền nhẹ & Accessibility:**
   - Khung nổi bật có thể nhấp nháy viền hổ phách chậm (`2.8s steps(4) infinite`).
   - Bắt buộc có `@media (prefers-reduced-motion: reduce)` để tắt toàn bộ animation khi người dùng yêu cầu.

---

## 5. Lưu ý khi áp dụng lại cho Chrome Extension (`extension/panel.css`)
- **Cô lập hoàn toàn dưới `#qc-root`:** Tuyệt đối không viết rule global ảnh hưởng tới giao diện CVAT bên ngoài.
- **Giữ nhẹ, không dùng scanline đè lên text nhỏ:** Trên popup Extension, bỏ lớp scanline toàn màn hình để người QC đọc số liệu tọa độ/kích thước rõ nét trong thời gian dài; chỉ dùng bảng màu nhám, viền vuông `2px`, bóng cứng pixel và nút bấm 8-bit.
- **Không tải font từ mạng nếu chạy offline CVAT local:** Trong `extension/panel.css`, khai báo fallback `font-family: 'IBM Plex Mono', Consolas, 'Courier New', monospace;` để chạy offline vẫn giữ đúng chất 8-bit.
