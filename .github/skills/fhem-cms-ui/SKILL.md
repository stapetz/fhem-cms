---
name: fhem-cms-ui
description: "Apple-Home-inspired visual system, Liquid Glass styling, spacing, and semantic colors for fhem-cms widgets."
---

# fhem-cms Visual Design System

Apply this skill for UI styling, CSS, and widget layout tasks. Do **not** re-read full documentation files unless explicitly needed; rely on the rules below and `.github/instructions/frontend.instructions.md`.

## 1. Visual Language & Surfaces
- **Aesthetic:** Calm, high-contrast Apple Home / Home Assistant glanceable tiles. Never add decorative badges, subtitles, or controls unless requested.
- **Glass & Surfaces:** Inherit `.tile` surface (`--cms-surface`), border (`--cms-frame`), and text color (`color: inherit`, `currentColor` for SVGs). For inner sub-cards, use subtle translucent overlays (`rgba(128, 128, 128, 0.08)` or `color-mix(in srgb, currentColor 6%, transparent)`) with hairline borders (`1px solid color-mix(in srgb, currentColor 12%, transparent)`).
- **Geometry:** Generous outer card corners (`18px–22px`), inner sub-cards (`12px–14px`), and pill-shaped status badges (`999px`). Use contrast and subtle borders instead of heavy drop shadows.
- **Typography & Spacing:** System font stack (`-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif`), `font-variant-numeric: tabular-nums` for all live numbers/times, and an **8px spacing grid** (`4px`, `8px`, `12px`, `16px`, `24px`).

## 2. Semantic Color Palette
Keep inactive/neutral states quiet. Apply accent colors **only** when the semantic state is confirmed:
- **Lighting / Dimmers:** Warm Amber (`#FFB300` / `#FF9F0A`)
- **Heating:** Warm Orange-Red (`#FF453A`)
- **Cooling / Climate / Water:** Cool Blue / Cyan (`#0A84FF` / `#64D2FF`)
- **Confirmed OK / Safe / Closed:** Green (`#30D158`) — *never* for generic switches
- **Warning / Open / Low Battery (`<= 20%`):** Yellow / Red (`#FFD60A` / `#FF453A`)
- **Unknown / Stale:** Muted neutral + dashed border or explicit status text (never infer state from missing data).

## 3. Layout & Progressive Disclosure
- **Responsive Tiles:** Use `@container` queries (`container-type: inline-size`) to adapt layouts cleanly between narrow mobile stacks and wide desktop tiles without horizontal overflow.
- **Hierarchy:** Keep tiles glanceable (icon badge + single-line ellipsized title + primary value). Move complex histories, schedules, or secondary settings into detail modals (`showCmsModal`).
- **Motion:** Subtle spring-like transitions (`0.18s cubic-bezier(0.2, 0.8, 0.2, 1)`) and `:active { transform: scale(0.97); }`. Always wrap animations in `@media (prefers-reduced-motion: no-preference)`.
