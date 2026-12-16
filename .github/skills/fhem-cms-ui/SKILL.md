---
name: fhem-cms-ui
description: "Design system, UX patterns, and Lit Web Component architecture for fhem-cms. Always use when creating or editing UI widgets, dashboards, CSS styles, GridStack layouts, or FHEM device mappings."
---

# fhem-cms UI design and architecture

Apply this skill to all frontend, UI, CSS, Lit, and widget tasks in fhem-cms,
including edits to existing components. The
`dev-docs/entwicklerdoku_und_styleguides.md` remains authoritative for existing
contracts, implementation details, accessibility, and tested behavior;
`dev-docs/ENTWICKLUNG.md` remains authoritative for security, compatibility,
testing, and development procedures. This skill does not authorize changing
those contracts or retroactively redesigning existing widgets.

## Technology and architecture

- Build UI with native Web Components, Lit (`LitElement`, `html`, `css`), and
  modern ES modules. Do not introduce React, Vue, Angular, Bootstrap, or
  Tailwind for UI work.
- Scope CSS in Lit component styles (for example, `static styles = css\`...\``)
  with Shadow DOM. Reuse existing theme tokens (`--cms-*`, `--fcui-*`) rather
  than assuming a `--fhem-*` token already exists; use `--fhem-*` for new
  shared design tokens when adding them to the central theme layer. Expose
  deliberate styling hooks with CSS custom properties or `::part()`.
- Use GridStack for dashboard layouts and Leaflet for map views. Preserve
  configured layouts and existing map/tile-provider choices; apply a
  dark/light tile treatment only where supported and appropriate.
- Keep each widget mounted during FHEM WebSocket/Longpoll updates. Update
  reactive Lit properties rather than rebuilding GridStack items or replacing
  whole widgets.
- Make widgets responsive to their actual GridStack cell size with
  `container-type: inline-size` and `@container` queries when supported by the
  existing layout and target browsers. Preserve established mobile behavior
  and avoid changing saved geometry as a side effect.

## Visual system

- Aim for the calm, polished visual language of Apple Home, with useful
  glanceable tiles and visualizations inspired by Home Assistant. Treat these
  as design direction, not a reason to add decorative elements or controls
  without a user need.
- Use translucent surfaces with a restrained glass effect
  (`backdrop-filter: blur(16px) saturate(180%)`) and fine hairline borders
  where they improve hierarchy and remain legible in both themes. Prefer
  generous 18–22px card corners, pill-shaped chips, and depth from contrast
  rather than heavy shadows. Respect the user's theme and configured
  transparency.
- Use the system font stack
  (`-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto,
  sans-serif`), tabular numerals for changing measurements and times, and a
  consistent 8px-based spacing scale such as 8, 12, 16, and 24px.
- Keep inactive devices visually quiet. Apply semantic accents only when the
  device meaning and state are known:
  - Lighting/dimmers: warm amber (`#FFB300`, `#FF9F0A`).
  - Heating: warm orange-red (`#FF453A`).
  - Cooling, climate, and water: cool blue/cyan (`#0A84FF`, `#64D2FF`).
  - Confirmed safety/OK states: green (`#30D158`).
  - Warnings, explicitly mapped open states, and low battery: yellow/red
    (`#FFD60A`, `#FF453A`).
- Never infer safety or device semantics from a generic `on`, `off`, `open`,
  reading name, or numeric value alone. Unknown states stay visibly unknown;
  color is never the only status cue.
- Interactive targets must remain at least 48 × 48 CSS pixels, following the
  stricter existing fhem-cms requirement (and exceeding the 44px baseline).
  Use restrained `:active` feedback (for example, `scale(0.97)`) and
  spring-like transitions; respect `prefers-reduced-motion`.

## Smart-home interaction patterns

- Use consistent dialog appearance, flow, and behavior throughout the CMS.
  Device and reading fields open their search directly, without separate
  selection buttons. Where the destination supports it, use the combined
  device/reading selection pattern from the condition editor, including unit
  and filter only when meaningful. For several readings of an already chosen
  device, restrict reading search to that device. Preserve existing choices,
  capability restrictions, keyboard access, and cancellation behavior.
  Display reading-only search directly beneath its field so its fixed label or
  user-defined row name remains visible.
- Prefer progressive disclosure: glanceable status summaries where useful,
  compact tiles for common tasks, and a detail dialog or overlay for controls
  that would overload a tile.
- A compact tile may use a rounded stateful icon badge beside a single-line,
  ellipsized title and a secondary status/value line.
- A split interaction may put an obvious, safe primary action on an icon and
  details on the rest of a tile. Use it only when the action is unmistakable,
  keyboard/touch accessible, and permitted in the current mode. Preserve the
  distinction between editing, preview, and live operation.
- Use direct, touch-friendly sliders with a visible fill level for dimmers and
  blinds when continuous control is appropriate. Do not let gestures interfere
  with page scrolling or accidentally send commands.
- Show only controls relevant to the device's confirmed mode. For example, an
  explicitly known thermostat `off` mode can show the current temperature
  without active setpoint controls.
- Render complex controls such as color temperature, schedules, histories, or
  blind slats in a focused detail view when they do not fit clearly in a tile.

## FHEM data and safe presentation

- Translate technical FHEM states to human-readable labels and icons only
  through known or explicitly configured mappings. For example, known
  `opened`/`open` and `closed` contact states may be presented as “Geöffnet”
  and “Geschlossen”; unknown values must not be presented as a confirmed
  state.
- Show `pct`/`dim` as a percentage and fill indication only when the reading
  is validated and its meaning is established. Show unavailable or
  `reachable: 0` / `Activity: dead` devices as offline without implying a
  successful action.
- Treat device values and user input as untrusted text. Keep existing
  validation, sanitization, authorization, CSRF, and command-safety checks.
  Configuration, catalog, and selection previews are side-effect-free and must
  not send device commands. Page/device previews may intentionally mirror live
  behavior, including its device actions, only where the project contract
  explicitly requires it; do not extend that behavior to settings previews.
  Errors and pending states must not look like success.
- Keep previews visually consistent with the real widget for the same
  configuration, data, theme, and logical size. Use the existing preview
  lifecycle and prevent side effects.

## Before changing UI

1. Read the leading styleguide and the relevant development documentation.
2. Reuse existing components, theme variables, helpers, and test patterns.
   Do not add a dependency when the existing stack can do the job.
3. Check desktop, tablet, and phone sizes; light and dark themes; keyboard and
   touch operation; live updates; preview behavior; and persisted-layout
   compatibility as applicable.
4. Run the smallest relevant existing tests and browser checks. Document
   unresolved device/browser checks rather than claiming them as passed.
