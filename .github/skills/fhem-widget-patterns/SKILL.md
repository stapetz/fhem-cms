---
name: fhem-widget-patterns
description: "Visual layout blueprints and data hierarchy patterns for FHEM smart-home widgets (climate, energy, cover, sensors, status grids)."
---

# Smart-Home Widget Blueprints

Apply this skill when designing new widgets or Free-HTML dashboards to ensure rich, glanceable Apple-Home-style visualizations instead of plain text lists.

## 1. Visual Hierarchy (The 3-Layer Rule)
Every tile should follow a clear visual hierarchy:
1. **Header:** Compact icon badge (28–36px circle/squircle) + single-line ellipsized title.
2. **Hero Metric:** Primary value in bold `tabular-nums` (`1.4rem–2.2rem`) with muted unit (`0.85rem`, `opacity: 0.7`).
3. **Context / Controls:** Secondary readings, mini progress bars, or touch buttons (`>= 48px`) aligned cleanly at the bottom.

## 2. Category Blueprints
- **Climate / Sensor:** Large temperature hero + secondary humidity/dewpoint pill; optional subtle 24h sparkline or min/max range bar.
- **Energy / Solar:** Directional flow diagram or stacked horizontal proportion bar (PV -> Home / Battery / Grid) with live Watt/kW values and SOC ring/bar.
- **Cover / Blinds:** Visual slatted/shaded window graphic reflecting `pct`/`position` (0–100%) + 3-segment touch bar (`▲` / `■` / `▼`, each `>= 48px`).
- **Status / Contact / Battery Matrix:** Responsive CSS Grid (`repeat(auto-fit, minmax(110px, 1fr))`) of compact sub-cards with semantic status dot/icon, device alias, and state pill.
- **Media / Appliance:** Progress bar for remaining time/program state + prominent status badge + compact action buttons.

## 3. Adaptive Container Rules
- Use `@container (max-width: 240px)` to hide secondary labels or stack controls vertically on tiny tiles.
- Never let long device aliases break the layout: apply `overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`.
