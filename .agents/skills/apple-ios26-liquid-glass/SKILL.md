---
name: apple-ios26-liquid-glass
description: >-
  Apple iOS 26 and macOS Tahoe Liquid Glass design system and fluid web interface guidelines.
  Synthesizes Apple HIG Liquid Glass (two-layer architecture, Regular vs. Clear glass, specular
  rims, luminance adaptation, scroll-edge fade), Emil Kowalski's tactile web physics and optical
  typography, and Glisse's React Liquid Glass composition rules. Use whenever designing, reviewing,
  or upgrading web UI/UX to authentic iOS 26 / macOS Tahoe Liquid Glass standards.
---

# Apple iOS 26 & macOS Tahoe Liquid Glass Skill (Web / React)

Active project skill for GreenTrip (`D:\ĐỒ ÁN\repo-develop`). Synthesized from the three verified Apple design reference skills stored in `docs/ui-audit/apple-design-sources/` (`emilkowalski/skills`, `dickwu/apple-design-skill`, `0kzh/glisse`) alongside web Liquid Glass implementation references (`stormaref/LiquidGlassSkill`, `rdev/liquid-glass-react`, `iyinchao/liquid-glass-studio`).

---

## 1. The Two-Layer Liquid Glass Architecture (`dickwu/references/hig/liquid-glass.md`)

Apple's iOS 26 / macOS Tahoe interface enforces **strictly two layers**:

1. **Content Layer (Opaque / Standard Materials):**
   - Text, photography, itinerary cards, calendar grids, list rows, and scroll views.
   - **NEVER** apply Liquid Glass (`backdrop-filter`) to ordinary content cards, backgrounds, or table rows — glass on content ruins hierarchy and legibility.
   - Extend visually rich content (maps, photos, scrolling timelines) *underneath* the floating glass controls so the material has pixels to refract.
2. **Functional Layer (Floating Liquid Glass):**
   - Floating map toolbars, segmented controls, utility capsules, popovers, context menus, floating sheets, and sticky translucent calendar headers.
   - Never stack a translucent glass control on top of another translucent glass surface (`glisse/rules/glass.md`: group sibling controls into one unified glass capsule instead).

---

## 2. Regular vs. Clear Liquid Glass Tokens for Web CSS

### Regular Liquid Glass (Toolbars, Utility Capsules, Menus, Popovers, Sticky Headers)
Use over maps, scrolling text, or mixed backgrounds:
```css
background: linear-gradient(180deg, rgba(255, 255, 255, 0.80) 0%, rgba(246, 250, 248, 0.68) 100%);
-webkit-backdrop-filter: blur(22px) saturate(185%);
backdrop-filter: blur(22px) saturate(185%);
border: 1px solid rgba(255, 255, 255, 0.78);
box-shadow:
  inset 0 1px 0 rgba(255, 255, 255, 0.95),
  inset 0 -0.5px 0 rgba(24, 36, 30, 0.08),
  0 8px 28px rgba(24, 36, 30, 0.13),
  0 1px 3px rgba(24, 36, 30, 0.06);
```

### Clear Liquid Glass (Pills Over Photography or Video)
Use **only** over photographs or rich media, with a dark dimming scrim (~35–55% black) so light typography passes WCAG contrast:
```css
background: rgba(18, 28, 23, 0.52);
-webkit-backdrop-filter: blur(12px) saturate(160%);
backdrop-filter: blur(12px) saturate(160%);
border: 1px solid rgba(255, 255, 255, 0.28);
color: #ffffff;
```

### Color & Restraint Budget (`liquid-glass.md › Color on glass`)
- Liquid Glass has no loud brand tint on the whole bar; let the background content show through and keep chrome neutral.
- Reserve brand color (GreenTrip forest emerald `#1F6B4E`) strictly for **primary actions, active selections, route polylines, and unread/selected badges**.

---

## 3. Fluid Tactility & Optical Typography (`emilkowalski/apple-design/SKILL.md`)

- **Instant Pointer-Down Response:** Highlight and compress interactive pills on `:active` (`transform: scale(0.97); transition: transform 100ms ease-out;`) instead of waiting for release.
- **Spatial & Concentric Geometry:** Outer cards, inner thumbnails, and floating capsules share concentric border radii (`999px` pill for floating map capsules/segmented tabs; `18px` for cards/popovers/drawers; `12–14px` for nested items).
- **Size-Specific Tracking & Tabular Figures:** Negative tracking (`-0.02em` to `-0.025em`) on headings, `0` on body copy, `+0.05em` on uppercase eyebrows, and `font-variant-numeric: tabular-nums` on all prices, times, distances, and counts.

---

## 4. Mandatory Accessibility Fallbacks

Every Liquid Glass rule must provide clean fallbacks for all three system preferences:
- `@media (prefers-reduced-transparency: reduce)` → opaque `#ffffff`, `backdrop-filter: none`, crisp neutral border.
- `@media (prefers-contrast: more)` → opaque `#ffffff`, high-contrast border (`#5a6b62`), zero translucency.
- `@media (prefers-reduced-motion: reduce)` → disable scale/hover-zoom transitions.

---

## 5. Local Reference Sources

- `docs/ui-audit/apple-design-sources/dickwu/references/hig/liquid-glass.md`
- `docs/ui-audit/apple-design-sources/dickwu/references/hig/layout.md`
- `docs/ui-audit/apple-design-sources/dickwu/references/hig/split-views.md`
- `docs/ui-audit/apple-design-sources/emilkowalski/apple-design/SKILL.md`
- `docs/ui-audit/apple-design-sources/0kzh/skills/glisse/rules/glass.md`
