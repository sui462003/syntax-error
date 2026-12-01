# QC Cuboid 3D — Design System (`MASTER.md`)

> Generated with `ui-ux-pro-max` (`Minimalism & Swiss Style`, Variance `2/10`, Motion `2/10`, Density `8/10`) and tailored for a Chrome Extension 3D QA Inspector running inside CVAT.

## 1. Visual Direction
- **Style:** Modern Minimalist / Swiss Technical Inspector (inspired by Linear, Vercel, Chrome DevTools).
- **Unified Surface (No Dark-Header / Light-Body Split):** Header, tabs, status bar, and body share one cohesive neutral surface separated by crisp `1px` hairline borders instead of heavy dark banners or nested rounded cards.
- **Adaptive Light & Dark:** Light minimalist by default; automatically switches to Dark minimalist when CVAT Dark Mode (`html.qc-cvat-dark`) is active via `--qc-*` CSS custom properties.
- **Zero External Requests:** Uses system-ui / Segoe UI + `ui-monospace` / JetBrains Mono / Consolas fallback stack (preserving 100% offline/read-only extension guarantee).

## 2. Color Tokens (`#qc-root`)

| Token | Light Mode | Dark Mode (`html.qc-cvat-dark`) | Role |
|---|---|---|---|
| `--qc-bg` | `#ffffff` | `#111214` | Primary panel background |
| `--qc-surface` | `#fafafa` | `#17181c` | Secondary / subtle sections, sticky bars |
| `--qc-surface-hover` | `#f4f4f5` | `#202228` | Hover state for interactive rows & buttons |
| `--qc-border` | `#e4e4e7` | `#272930` | Primary `1px` hairlines |
| `--qc-border-strong` | `#d4d4d8` | `#353842` | Input borders, focused hairlines |
| `--qc-text` | `#09090b` | `#f4f4f5` | Primary text & metric values |
| `--qc-text-muted` | `#52525b` | `#a1a1aa` | Secondary labels & descriptions |
| `--qc-text-subtle` | `#71717a` | `#71717a` | Tertiary captions & hints |
| `--qc-accent` | `#18181b` | `#f4f4f5` | Primary CTA button (monochrome Swiss) |
| `--qc-accent-fg` | `#ffffff` | `#09090b` | Text on primary CTA |
| `--qc-focus` | `#2563eb` | `#38bdf8` | Keyboard `:focus-visible` ring |
| `--qc-high` | `#dc2626` | `#f87171` | High severity / error |
| `--qc-med` | `#d97706` | `#fbbf24` | Medium severity / warning |
| `--qc-low` | `#0284c7` | `#38bdf8` | Low severity / info |
| `--qc-ok` | `#16a34a` | `#4ade80` | Pass / ready indicator |

## 3. Typography & Density
- **Base font:** `12.5px` / `1.45` line-height.
- **Numeric alignment:** `font-variant-numeric: tabular-nums` on all metrics, frame numbers, counts, distances, and IoU values.
- **Radii:** Compact & architectural (`6px` controls, `8px` cards/groups, `10px` main panel).
- **Icons:** Crisp inline SVG (`14px`, `stroke-width: 1.75`, `aria-hidden="true"`), no raw emojis as UI icons.
- **Motion:** Subtle `140–180ms` ease transitions, honoring `@media (prefers-reduced-motion: reduce)`.
