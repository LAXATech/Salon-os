# Premium Salon OS — Complete UI Theme

The design system is **light-first, sky-blue, cool-slate, soft-rounded** — a calm, dense operating console for salon owners, staff, and platform admins on mobile, tablet, and desktop web.

**Sources of truth**

- Tokens (runtime): `src/theme/tokens.ts`
- Theme hook: `src/theme/useTheme.ts` (`useTheme()` → `ThemePalette`, currently `lightPalette`)
- Utility classes (NativeWind): `tailwind.config.js`
- Web base layer: `global.css`
- Primitives: `src/components/ui/`

---

## 1. Design Principles

1. **One accent, many soft tones.** Sky blue (`#0077CC`) carries primary actions, mobile headers, active navigation, and focus. Semantic and chart states use pastel-tinted backgrounds with darker inks, never saturated fills behind body text.
2. **White cards on cool slate.** Content lives on `#F8FAFC` with white `#FFFFFF` surfaces, hairline `#E2E8F0` borders, and shallow ink-tinted shadows.
3. **Generous rounding, tight spacing.** Cards at 22 px, controls at 16 px, pills at full radius; an 4 / 8 / 12 / 16 / 20 / 24 scale keeps density compact but breathable.
4. **Numbers are tabular.** All currency, counts, and metric values use `tabularStyle` (`font-variant-numeric: tabular-nums`) so columns align.
5. **Motion confirms, never distracts.** Short 100–210 ms fades and small spring interpolations (press scale 0.98, icon jump −3.5 px) reinforce touch without blocking work.
6. **System-first type.** No network fonts. SF Pro on iOS, Roboto on Android, and a system stack on web.

---

## 2. Color

### 2.1 Core palette (light — shipped)

| Token | Hex | Usage |
|---|---|---|
| `bg` | `#F8FAFC` | Page background, modal sheet body, splash background |
| `surface` | `#FFFFFF` | Cards, inputs, sidebar, rails, floating chrome |
| `surfaceAlt` | `#F1F5F9` | Segmented control track, chips, secondary fills, icon buttons |
| `border` | `#E2E8F0` | Hairline borders, dividers, input outlines |
| `ink` | `#0F172A` | Primary text, headings, shadow base |
| `secondary` | `#475569` | Body copy, labels, inactive nav text |
| `muted` | `#64748B` | Captions, helper text, placeholders, section overlines |
| `barInactive` | `#CBD5E1` | Inactive bars, sheet grabber, disabled fills |
| `accent` | `#0077CC` | Primary actions, mobile header, active nav, focus |
| `accentSoft` | `#E8F3FE` | Active nav background, soft badges, icon wells |
| `accentText` | `#035388` | Text/icons on `accentSoft`, active labels |
| `onAccent` | `#FFFFFF` | Text/icons on `accent` and `danger` |
| `success` | `#15803D` | Paid, present, positive deltas |
| `successSoft` | `#EAFBF0` | Success badge/stat backgrounds |
| `warning` | `#C2410C` | Warnings, attention, read-only inspect |
| `warningSoft` | `#FFF1EB` | Warning badge/stat backgrounds |
| `danger` | `#B91C1C` | Errors, destructive actions, sign out |
| `dangerSoft` | `#FEF2F2` | Error/danger backgrounds |
| `overlay` | `rgba(15, 23, 42, 0.40)` | Modal/sheet scrim |
| `overlayStrong` | `rgba(15, 23, 42, 0.72)` | Heavy dim over media |
| `cameraBg` / `cameraInk` | `#0A0A0B` / `#FFFFFF` | Barcode scanner chrome |
| `cameraButtonBg` / `cameraButtonInk` | `#FFFFFF` / `#0F172A` | Scanner shutter/secondary buttons |

### 2.2 Brand ramp — Sky ("SalonPro Blue")

| Step | Hex | Step | Hex |
|---|---|---|---|
| 50 | `#F0F8FF` | 500 | `#0D8CE0` |
| 100 | `#E0F1FE` | **600** | **`#0077CC`** (accent) |
| 200 | `#B9E0FD` | 700 | `#0362A8` |
| 300 | `#7CC7FA` | 800 | `#075285` |
| 400 | `#38A8F2` | 900 | `#0B456E` |

### 2.3 Neutral ramp — Slate

`50 #F8FAFC` · `100 #F1F5F9` · `200 #E2E8F0` · `300 #CBD5E1` · `400 #94A3B8` · `500 #64748B` · `600 #475569` · `700 #334155` · `800 #1E293B` · `900 #0F172A` · `950 #020617`

### 2.4 Semantic tone triples (`main` / `soft` / `ink`)

| Tone | Main | Soft | Ink (text on soft) |
|---|---|---|---|
| success | `#15803D` | `#EAFBF0` | `#166534` |
| warning | `#C2410C` | `#FFF1EB` | `#9A3412` |
| danger | `#B91C1C` | `#FEF2F2` | `#991B1B` |
| info / accent | `#0077CC` | `#E8F3FE` | `#035388` |
| neutral | `#64748B` | `#F1F5F9` | `#334155` |

### 2.5 Data-visualization series (`seriesPalette`)

Six categorical series for charts, avatars, payment methods, and category chips. Always pair `main` with its matching `soft` background and `ink` label.

| Key | Main | Soft | Ink | Typical use |
|---|---|---|---|---|
| `blue` | `#0077CC` | `#E8F3FE` | `#035388` | UPI, primary series |
| `orange` | `#EA580C` | `#FFF1EB` | `#C2410C` | Advance payments |
| `green` | `#16A34A` | `#EAFBF0` | `#15803D` | Cash, completed |
| `rose` | `#E11D48` | `#FEF2F2` | `#B91C1C` | Refunds, alerts |
| `plum` | `#7C3AED` | `#F3E8FF` | `#6D28D9` | Card payments |
| `teal` | `#0D9488` | `#E6F7F5` | `#0F766E` | Secondary series |

Payment map: `cash → green`, `upi → blue`, `card → plum`, `advance → orange`.
`pickSeriesColor(seed)` deterministically hashes names/indices to a series color.

### 2.6 Focus, translucency, and glass

- Focus/active border: `#0077CC` at 1–2 px; web removes the native outline in favor of container borders.
- Glass chrome (floating tab bar): `rgba(255, 255, 255, 0.88)` fill, `rgba(226, 232, 240, 0.95)` border, `backdrop-filter: blur(24px) saturate(180%)` on web.
- Active tab pill: `rgba(0, 119, 204, 0.11)` with `rgba(255, 255, 255, 0.85)` inner border.
- Active sidebar row border: `rgba(0, 119, 204, 0.14)`.

### 2.7 Dark palette (prepared, not yet active)

`darkPalette` mirrors every `ThemePalette` key for future theme switching: bg `#0B1220`, surface `#111C2E`, surfaceAlt `#17253B`, border `#24344D`, ink `#F1F5F9`, secondary `#CBD5E1`, muted `#94A3B8`, accent `#38A8F2`, accentSoft `#0F2E4A`, accentText `#7CC7FA`, onAccent `#04121F`, success `#4ADE80`, successSoft `#0D2B1B`, warning `#FB923C`, warningSoft `#3A1B0C`, danger `#F87171`, dangerSoft `#3A1418`. Overlays `rgba(2, 6, 23, 0.60 / 0.82)`.

### 2.8 Contrast notes

- `ink` on `bg` / `surface`: ≈ 16:1 (AAA).
- `secondary` on `surface`: ≈ 7.5:1 (AAA).
- `muted` on `surface`: ≈ 4.8:1 (AA).
- `onAccent` on `accent`: ≈ 4.7:1 (AA), safe for 14 px semibold button labels and icons.
- Never place `muted` body text on `accentSoft`; use `accentText` instead.

---

## 3. Typography

**Family:** system UI sans (`Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` on web; SF Pro on iOS; Roboto on Android). Monospace stack for codes/IDs: `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`.

**Weights:** 400 regular (body), 500 medium (labels, meta, nav, badges, captions), 600 semibold (headings, buttons, active nav, metrics), 700 bold (reserved for landing/marketing emphasis).

| Role | Size / Line | Weight | Tracking | Usage |
|---|---|---|---|---|
| `display` | 30 / 36 | 600 | −0.3 | Landing hero, large empty-state titles |
| `title` | 24 / 30 | 600 | −0.2 | Screen titles, auth headings |
| `metric` | 24 / 30 | 600 | −0.2 | StatCard values (tabular) |
| `section` | 18 / 24 | 600 | −0.1 | Card/section headers, modal & dialog titles |
| `metricSmall` | 18 / 24 | 600 | 0 | Compact KPI values, inline totals |
| `subtitle` | 15 / 22 | 500 | 0 | Supporting headings, list titles |
| `body` | 14 / 20 | 400 | 0 | Default paragraph and list text |
| `bodyStrong` | 14 / 20 | 600 | 0 | Emphasized body, active labels |
| `button` | 14 / 20 | 600 | 0.1 | Default/large button labels |
| `buttonSmall` | 12 / 16 | 600 | 0.1 | Small button labels |
| `meta` | 12 / 16 | 500 | 0 | Secondary info, timestamps, hints |
| `label` | 12 / 16 | 500 | 0 | Field labels (with `*` in `danger` when required) |
| `caption` | 11 / 14 | 500 | 0 | Dense helper text, badges, tab labels |
| `overline` | 11 / 14 | 600 | +0.6 | Sidebar group headers, uppercase micro-labels |

**Rules**

- Headlines use tight tracking (`−0.2` to `−0.3`); labels and caps use positive tracking.
- All money, counts, and metric values use `tabularStyle` and right-align in tables.
- Truncate single-line labels with `numberOfLines={1}`; metric values may auto-shrink (`minimumFontScale 0.75`).
- Minimum body size is 12 px; 11 px is limited to captions/badges/tab labels.

---

## 4. Spacing

Base unit: **4 px**.

| Token | px | Typical use |
|---|---|---|
| `2xs` | 2 | Icon optical nudges |
| `xs` | 4 | Badge dot gap, tight pills |
| `sm` | 8 | Stacked inline items, header gaps |
| `md` | 12 | Card internal gaps, list row gaps |
| `lg` | 16 | Screen horizontal padding (mobile), card padding |
| `xl` | 20 | Section inner padding, sheet padding |
| `xxl` | 24 | Section gaps, sheet/tablet padding |
| `section` | 32 | Desktop content padding, major section breaks |
| `3xl` | 40 | Empty-state breathing room |
| `4xl` | 48 | Page-level vertical rhythm on desktop |
| `5xl` | 64 | Auth / hero offsets |

Layout constants: sidebar `248 px`; top bar `min-height 64 px`; floating tab bar `70 px` tall, `max-width 520 px`, `14 px` side inset, `12 px` above safe area; content max width `1440 px` (desktop) / `1024 px` (tablet); auth form max width `440 px`; modal max width `512 px`; minimum touch target `44 px`.

---

## 5. Shape & Elevation

| Radius token | px | Applied to |
|---|---|---|
| `sm` | 8 | Avatar tiles, tiny chips |
| `md` | 12 | Small inline controls, menu icon wells |
| `lg` | 14 | Icon wells (40×40 stat icons) |
| `xl` | 16 | Buttons (default/large), inputs, list rows |
| `card` | 22 | Cards, stat cards |
| `sheet` | 28 | Bottom sheets, dialog corners, mobile header bottom |
| `full` | 999 | Pills, badges, tabs, FABs, small buttons |

Border widths: hairline `1 px` on cards, inputs, dividers, sheet borders; focus/accent rings `2 px` where keyboard focus must be explicit.

| Shadow token | Offset Y | Opacity | Radius | Elevation | Color | Usage |
|---|---|---|---|---|---|---|
| `subtle` | 1 | 0.04 | 3 | 1 | ink | Chips, inert controls |
| `card` | 3 | 0.05 | 12 | 2 | ink | Cards, stat cards, segmented thumb |
| `primary` | 4 | 0.22 | 10 | 3 | accent | Primary buttons |
| `raised` | 6 | 0.10 | 16 | 6 | ink | Toasts |
| `modal` | 12 | 0.12 | 24 | 8 | ink | Dialogs |
| `floating` | 12 | 0.11 | 26 | 10 | ink | Floating tab bar |
| `header` | 6 | 0.16 | 14 | 5 | accent | Rounded mobile header |

Use `shadowStyle(shadows.card, p.ink)` for consistent iOS/Android/web shadows; desktop layouts drop decorative shadows on the top bar in favor of a hairline border.

---

## 6. Motion

| Token | Value | Usage |
|---|---|---|
| `duration.instant` | 100 ms | Icon press feedback |
| `duration.fast` | 120 ms | Capsule stretch-in, press states |
| `duration.normal` | 180 ms | Sidebar hover background/border transitions |
| `duration.enter` | 210 ms | Screen content fade-in |
| `duration.slow` | 320 ms | Larger sheets/overlays |
| `easing.standard` | `cubic-bezier(0.22, 1, 0.36, 1)` | Web transitions, enters |
| `easing.decelerate` | `cubic-bezier(0.33, 1, 0.68, 1)` | Elements settling into place |
| `easing.accelerate` | `cubic-bezier(0.32, 0, 0.67, 0)` | Dismissals |

Springs: `snappy` (damping 20, stiffness 230, mass 0.85) for tabs/segmented controls; `gentle` (22 / 220 / 0.85) for screen entry translateY; `tab` (19 / 220 / 0.90) for floating tab pill; `pop` (14 / 260 / 0.65) for active icon bounce.

Interaction feedback: press scale `0.98`, pressed opacity `0.85` (subtle targets `0.75`), disabled opacity `0.50`. Screen content enters with opacity 0→1 + translateY 8 px→0 using native driver on native platforms.

---

## 7. Iconography

- Custom inline SVG set (`src/components/ui/Icon.tsx`), 24×24 viewBox, rounded caps and joins, **1.9 px** default stroke, **2.15 px** when active/selected.
- Sizes: 14 (xs), 16 (sm), 18 (md — default), 20 (lg), 24 (xl).
- Color follows text hierarchy: `ink` for actions on surfaces, `muted` for inactive, `accent` for active and primary mobile-on-accent-free chrome, semantic `success` / `warning` / `danger` for status.
- Icon wells: 40×40 with 14 px radius and soft tone background for stat cards; 36×36 with 12 px radius for menu rows.
- No emoji as icons; no filled icon styles. WhatsApp is the lone brand glyph.

---

## 8. Component Style Recipes

### Buttons
- **Primary:** `accent` fill, white 600 label, radius 16 (sm = pill), shadow `primary`, min-height 44 (sm 36, lg 48), horizontal padding 16 (sm 14, lg 20).
- **Secondary:** `accentSoft` fill, `accentText` label, no border.
- **Outline:** `surface` fill, 1 px `border`, `ink` label.
- **Danger:** `danger` fill, `onAccent` label.
- **Ghost:** transparent, `accentText` label.
- Disabled/loading: 50% opacity, spinner replaces label; label never wraps.

### Inputs
- 44 px min-height (multiline 80), radius 16, `surface` fill, 1 px `border` (→ `danger` on error), 14 px horizontal padding, 14 px text, `muted` placeholder, optional 16 px leading icon and password visibility toggle.
- Label: 12 px / 500 `secondary`, required asterisk in `danger`; helper/error 12 px below.
- Web focus relies on container border; remove native outline.

### Cards
- `surface` fill, 1 px `border`, radius 22, padding 16, shadow `card`.
- Stat cards add a 40×40 tone icon well, 24 px tabular metric, 12 px label/hint; tone-colored border on accent/success/warning/danger variants.

### Badges & Avatars
- Badge: pill, 6 px dot + 12 px/500 label, soft tone fill with matching ink; tones: neutral, accent, success, warning, danger, teal, cobalt, plum.
- Avatar: 32 / 40 / 48 px rounded squares (radius 8 / 8 / 12), initials 12 / 13 / 16 px weight 500, tone-tinted fill; `auto` picks a deterministic series color from the name.

### Segmented tabs (`LiquidTabs`)
- Pill track on `surfaceAlt` with 1 px border, 4 px inset; 42 px tall (38 small). White thumb with 0.08 ink shadow; thumb stretches 109% / squashes 94% during transitions; active label `accentText` 600, inactive `secondary` 500.

### Floating tab bar (mobile/tablet)
- 70 px tall translucent white pill, max-width 520, bottom inset + 12, radius 35, shadow `floating`, blur on web.
- Active capsule: accent 11% fill, white 85% inner border, accent shadow; icons 19 px (active 2.15 stroke) with −3.5 px / 112% bounce; labels 11/14, active `accent` 600, inactive `muted` 500.
- Hidden on desktop (`≥ 1024 px`), replaced by the sidebar.

### Sidebar (desktop ≥ 1024 px)
- 248 px wide `surface` panel, 1 px right border; brand block 64 px high with 34 px logo mark + product name + workspace subtitle.
- Group labels: 12 px 500 `muted` ("Workspace", "Manage"). Rows 40 px tall, radius 12, 18 px icon + 14 px label; active = `accentSoft` fill, accent 14% border, `accent` icon, `accentText` 600; inactive = `secondary` 500.
- Footer sign-out row in `danger` with 16 px icon.

### Headers & layout shells
- Mobile/tablet: `accent` header with 28 px rounded bottom corners, white 18 px title + `accentSoft` 12 px subtitle, white circular back button, shadow `header`.
- Desktop: white 64 px top bar with 1 px bottom border, 20 px `ink` title + 12 px `muted` subtitle, content centered in 1440 px with 32 px gutters.
- Body: `bg` with 16 / 24 / 32 px horizontal padding by breakpoint; mobile scroll content reserves 98 px bottom clearance for the floating tab bar.

### Modals, sheets, dialogs, toasts
- Sheet/dialog: `bg` or `surface` panel, radius 28 (dialogs 26), 1 px border, scrim `overlay`; mobile bottom sheet has 38×4 px grabber in `barInactive`; desktop centers with max-width 512 px.
- Dialog: `surface`, padding 20, shadow `modal`, 18 px title, 14 px `secondary` message, right-aligned button pair.
- Toast: pill, `surface`, 1 px border, shadow `raised`, 8 px status dot, 14 px/500 `ink`, top centered with 1000 z-index.

### Charts & data
- Bars use a categorical series color (`pickSeriesColor`) with soft track/grid in `border`; axis labels 12 px `muted`; values tabular.
- Skeleton loading uses `surfaceAlt` blocks with the same card radius; empty states center an icon well, 18 px title, 14 px `muted` copy, optional primary action.

### States
- **Loading:** skeletons for content regions, inline spinner on the triggering button; never block the whole screen.
- **Empty:** icon well + short title + one-line guidance + single primary action.
- **Error:** inline `danger` helper text for fields; toast for transient failures; banner `warningSoft` / `dangerSoft` for persistent conditions.
- **Read-only / inspect:** `warningSoft` banner with `warning` text and a lock/unlock action; `accentSoft` for editable inspect mode.

---

## 9. Z-Index Scale

`base 0` → `header 10` → `dropdown 40` → `tabBar 50` → `overlay 100` → `modal 200` → `toast 1000`.

---

## 10. Do & Don't

**Do**
- Pull colors from `useTheme()` (`p.accent`, `p.ink`, …) and dimensions from tokens.
- Use soft tone backgrounds with matching dark ink for status.
- Keep one primary action per view; use outline/ghost for secondary actions.
- Use `tabularStyle` on every numeric value.
- Respect touch targets ≥ 44 px even when visuals are smaller.

**Don't**
- Don't introduce new hex colors or gradient fills in screens.
- Don't use `accent` as a large text background with white body copy below 14 px.
- Don't mix radii outside the scale (8 / 12 / 14 / 16 / 22 / 28 / full).
- Don't use emoji or filled icon mixes in navigation.
- Don't animate layout-heavy properties on native; prefer transform/opacity with the native driver.
