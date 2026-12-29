---
name: svg-micro-visuals
description: "Standards for crisp, theme-aware inline SVGs, gauges, sparklines, and flow animations in fhem-cms."
---

# Inline SVG & Micro-Visualization Standards

Apply this skill whenever generating `<svg>` graphics, gauges, icons, or flow diagrams in widgets or Free-HTML.

## 1. Scaling & Theme Compatibility
- **Responsive ViewBox:** Always define `viewBox="0 0 W H"` and `preserveAspectRatio="xMidYMid meet"` (never hardcode pixel `width`/`height` that prevents scaling).
- **Theme Colors:** Use `stroke="currentColor"` or `fill="currentColor"` with `opacity` (`0.15` for tracks, `0.85` for active lines) and CSS variables (`var(--cms-accent, #3b82f6)`) so SVGs adapt to Light, Dark, and Liquid Glass themes.
- **Crisp Geometry:** Use `stroke-linecap="round"`, `stroke-linejoin="round"`, and keep `stroke-width` proportional (`2` to `4` in a `100×100` viewBox). Leave at least `4–8` viewBox units padding around strokes so caps/glows never clip.

## 2. Standard Micro-Visuals
- **Radial Ring / Arc Gauge:** Two `<circle>` or `<path>` elements (background track at `opacity: 0.15` + foreground arc using `stroke-dasharray` and `stroke-dashoffset`).
- **Energy / Water Flow Lines:** Dashed `<path>` (`stroke-dasharray="6 6"`) animated via CSS `@keyframes` shifting `stroke-dashoffset` from `24` to `0` (`1.2s linear infinite`).
- **Sparklines:** Smooth `<polyline>` or `<path>` with `fill="none"` and a subtle vertical `<linearGradient>` area fill (`opacity: 0.25` to `0`).

## 3. Accessibility & Performance
- Add `aria-hidden="true"` to purely decorative SVGs when the value is already rendered as text.
- Wrap all CSS `@keyframes` animations inside `@media (prefers-reduced-motion: no-preference)`.
- In Free-HTML widgets, strictly obey the Sanitizer allowlist (no `<script>`, no external `href`s, only local `#id` references).
