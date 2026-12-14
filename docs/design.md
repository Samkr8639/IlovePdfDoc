# PDFTailor Design & Layout Specification (`docs/design.md`)

> **Warm Cream Editorial with Whispered Headlines — A Bauhaus Studio Notebook**
> Eggshell paper (`#fdfcfc`), Warm Taupe surfaces (`#f5f3f1`), Stone hairlines (`#ebe8e4`), Pure Black Ink (`#000000`), and signature Violet Spark (`#0447ff`) + Ember Orange (`#ff4704`) strictly inside product visual artwork.

---

## Table of Contents

1. [Purpose and Rules](#1-purpose-and-rules)
2. [Brand and Tokens](#2-brand-and-tokens)
3. [Typography](#3-typography)
4. [Spacing, Shapes & Elevation](#4-spacing-shapes--elevation)
5. [App Shell](#5-app-shell)
6. [Page Templates](#6-page-templates)
7. [Component Catalogue](#7-component-catalogue)
8. [Behaviour & Responsive Rules](#8-behaviour--responsive-rules)
9. [Accessibility & Motion](#9-accessibility--motion)
10. [Voice & Copy Guide](#10-voice--copy-guide)
11. [Verification Checklist (PR Gate)](#11-verification-checklist-pr-gate)
12. [Do and Don't + Canonical Glossary](#12-do-and-dont--canonical-glossary)

---

## 1. Purpose and Rules

This document is the binding visual and layout specification for `apps/web` in the PDFTailor repository.

As mandated by [`AGENTS.md`](../AGENTS.md):
- Read this file completely before modifying any UI component, workspace, or static/legal page.
- Reuse the `:root` tokens and patterns documented here. Never re-introduce Ocean Teal (`#0F766E`), Deep Navy (`#14213D`), Sora `800` extra-bold headings, gradient hero banners, or heavy drop shadows (`--pt-shadow-xl` glows).
- Do not introduce Tailwind CSS. All styles use pure semantic CSS inside Angular components paired with global design tokens in `apps/web/src/styles.css`.
- **Product Visual Accent Rule:** `--color-violet-spark` (`#0447ff`) and `--color-ember-orange` (`#ff4704`) may appear **only** inside signature visual artwork (dropzone rim/hoop illustrations, processing orbital spinner, guided tour spotlight halo, download success slam dunk). They must **never** be used on buttons, links, navigation chrome, form focus states, or card borders.

---

## 2. Brand and Tokens

### 2.1 Token Definition Source
All CSS variables are defined inside `:root` in [`apps/web/src/styles.css`](../apps/web/src/styles.css).

### 2.2 Colour Palette

#### Primary Studio Notebook Surfaces & Ink
| Token | Hex | Role |
|---|---|---|
| `--color-eggshell` | `#fdfcfc` | Primary page canvas, header, sidebars, elevated cards, outline pill fill |
| `--color-warm-taupe` | `#f5f3f1` | Workspace viewports, section bands, flat feature cards, secondary panels |
| `--color-stone` | `#ebe8e4` | Hairline `1px` dividers, icon plates, progress tracks, soft card strokes |
| `--color-ink` | `#000000` | Primary typography, headlines, filled pill CTAs, active tabs/selections, focus rings |
| `--color-graphite` | `#44403b` | Strong secondary body text, mono eyebrow labels |
| `--color-smoke` | `#777169` | Muted descriptions, subtitles, caption body text |
| `--color-ash` | `#a59f97` | Faint helper copy, placeholders, subtle dashed dropzone borders |
| `--color-btn-border` | `#e5e5e5` | Standard `1px` pill border on Filled and Outline pill controls |

#### Signature Artwork Sparks (Artwork Only — Zero UI Chrome)
| Token | Hex | Allowed Context |
|---|---|---|
| `--color-violet-spark` | `#0447ff` | Processing orbital spark gradient, guided tour spotlight ring, SVG brand artwork highlights |
| `--color-ember-orange` | `#ff4704` | Processing orbital spark gradient pairing, interactive dropzone basketball rim/upload artwork, download success hoop |

#### Functional Error & Document Canvas Exceptions
- Destructive / validation feedback: `--pt-coral` (`#c53030`), `--pt-coral-hover` (`#9b2c2c`), `--pt-coral-subtle` (`#fdf3f1`).
- In-PDF authoring inks (e.g., Signature Dialog ink swatches, Stamp Dialog ink presets, Edit PDF drawing/highlight pen dots): document authoring inks retain multi-color PDF output presets so exported PDFs remain true-to-life, while all surrounding modal/toolbar chrome adheres strictly to Eggshell/Taupe/Stone/Ink.

#### Compatibility Aliases (`--pt-*`)
`styles.css` maps legacy `--pt-*` semantic variables to Studio Notebook primitives (`--pt-primary: #000000`, `--pt-navy: #000000`, `--pt-teal-700: #000000`, `--pt-surface-white: #fdfcfc`, `--pt-subtle-bg: #f5f3f1`, `--pt-soft-outline: #ebe8e4`, `--pt-outline: #e5e5e5`). Component stylesheets must avoid hardcoded `#0F766E` / `#14213D` / `#E6F5F3` / `#CCEBE6` / `#e900311c` fallbacks.

---

## 3. Typography

| Role | Font Variable | Weights | Sizes | Line Height | Tracking |
|---|---|---|---|---|---|
| Display | `--font-waldenburg` (fallback `Inter Light`) | `300` | `48px` | `1.08` | `-0.02em` |
| Section Heading | `--font-waldenburg` | `300` | `36px` | `1.17` | `-0.02em` |
| Small Heading / Modal | `--font-waldenburg` | `300` | `22px–32px` | `1.13–1.20` | `-0.02em` |
| UI & Body | `--font-inter` | `400`, `500` | `14px–18px` | `1.47–1.60` | `+0.01em` (`14–16px`) |
| Technical Meta / Eyebrows / Counters | `--font-geist-mono` | `400` | `10px–13px` | `1.60–1.69` | `0.06em–0.08em` (uppercase eyebrows) |

- Display headings use `font-weight: 300` and `font-feature-settings: 'ss01' on` for editorial restraint.
- Interactive controls (`buttons`, `tabs`, `pills`) use `Inter` weight `500` — never bold `700`/`800`.

---

## 4. Spacing, Shapes & Elevation

- **Base grid unit:** `4px` (`--spacing-4` to `--spacing-160`).
- **Fluid Full-Width Layout:** Primary shells, header, hero, tool grids, editorial sections, and footer consume the full device width dynamically (`--page-max-width: 100%`) with responsive horizontal edge gutters (`padding-inline: clamp(16px, 3vw, 56px)`), adapting seamlessly from `320px` mobile to `2560px+` ultrawide viewports. Multi-column tool grids use fluid auto-fit/breakpoint columns (`1` col mobile -> `2` cols tablet -> `4–5` cols desktop/ultrawide). Only long-form reading prose containers (legal/whitepaper articles, FAQs) keep a comfortable `960px` reading measure inside their fluid full-width band.
- **Border Radii:**
  - Pill buttons & status/filter tags: `9999px` (`--radius-full`)
  - Large showcase cards & modals: `24px` (`--radius-large-cards`)
  - Standard feature / document / option cards: `20px` (`--radius-cards`)
  - Icon plates / compact controls: `10px` (`--radius-lg`)
  - Text & number inputs: `4px` (`--radius-inputs`)
- **Shadows:**
  - Feature cards on Warm Taupe (`#f5f3f1`): `none` (flat surface contrast).
  - Elevated White Showcase Cards (`#fdfcfc`) & Modals (`24px`): `--shadow-subtle` (`rgba(0, 0, 0, 0.4) 0px 0px 1px 0px, rgba(0, 0, 0, 0.04) 0px 1px 1px 0px, rgba(0, 0, 0, 0.04) 0px 2px 4px 0px`).
  - Document PDF sheets inside workspace canvas: white `#ffffff` with `1px solid #ebe8e4` hairline + `--shadow-subtle`.

---

## 5. App Shell

- **Navbar (`navbar.gallery` — `Tiquo` / `Formable` / `ActNow` Studio Pill Synthesis):**
  - **Floating Pill Studio Header (Home, Upload Heroes, Editorial & Static Pages):** Detached top-centered frosted capsule (`top: 12px`, `height: 58px`, `border-radius: 9999px`, `width: calc(100% - 2 * clamp(16px, 3vw, 40px))`, `background: rgba(253, 252, 252, 0.9)`, `backdrop-filter: blur(18px) saturate(160%)`, `1px solid #ebe8e4` hairline border, `--shadow-subtle`). Zero left sidebar navigation component anywhere in the app.
  - **Docked Studio Header (Active Tool Workspaces `.workspace-active`):** Transitions smoothly to a flush `64px` top bar (`border-radius: 0`, `border-bottom: 1px solid #ebe8e4`) so PDF editing canvases retain full vertical height.
  - **3 Balanced Zones (Minimal Pill Tray + Sleek Search, Zero Trailing CTA):**
    1. **Left Lockup:** Original monochrome Ink `PDFTailor` SVG wordmark (`/pdftailor-logo.svg`).
    2. **Center Segmented Nav Tray:** Warm Taupe (`#f5f3f1`) `9999px` pill container with 4 concise items: `Merge PDF`, `Split PDF`, `Compress PDF`, and `All PDF Tools` (`Inter 13.5px/500`).
    3. **Right Minimal Search Pill & Mobile Drawer Trigger:** Compact `158px -> 248px` focus-expanding pill (`height: 36px`, hairline `#ebe8e4`, subtle sheen hover, soft elevation focus ring without heavy black stroke, rotating idle placeholder + tactile `/` keycap) opening a sleek `356px` `20px`-radius GSAP-animated command palette (`QUICK JUMP · POPULAR` header, custom thin scrollbar, top 6 live defaults, and `↑↓ · ↵ · Esc` shortcut footer), plus circular hamburger button triggering the responsive mobile navigation popover on `<= 1024px`.
  - **Bento Mega-Menu (`All PDF Tools`):** Detached `24px` showcase popover pairing an Obsidian Ink (`#0d0c0b`) **In-Browser Spotlight** card (`100% Private Document Suite` + workflow chain) with 5 evenly balanced tool columns (`grid-template-columns: repeat(5, minmax(0, 1fr))` on desktop, `3` columns on compact screens) using original monochrome Lucide stroke SVG icon plates (`10px`) and `Live`/`Soon` pills.
  - **Navbar Scroll Progress Indicator:** Integrated `2px` `#000000` Ink stroke anchored cleanly inside the navbar tracking page scroll progress (`0% -> 100%`) via GSAP `ScrollTrigger` (`scrub: true`).
- **Mobile Navigation Popover (`<= 1024px`):** Clean floating frosted Eggshell card (`border-radius: 20px`) inside `<app-header>` containing primary tool links, collapsible conversion grid, and privacy/security quick links (`data-lenis-prevent` scrollable).
- **Statement Editorial Footer (`app-footer`, inspired by `footer.design`):** Full-width Obsidian Ink (`#0d0c0b`) surface contrasting cleanly against the light Eggshell/Warm Taupe page canvas, separated into hairline-divided (`#24221f`) zones: top brand manifesto + live `"In-Browser Engine · Operational"` pulse chip + Trust pills + inverted Eggshell CTA pill; fluid multi-column directory grid with `Geist Mono` uppercase headings; utility strip (26-language upward flyout selector, UTF-8 `©` copyright, social icon pills); and a monumental edge-to-edge cropped `PDFTailor` wordmark along the bottom baseline.

---

## 6. Page Templates

### 6.1 Home Page
- Warm Eggshell `#fdfcfc` hero with asymmetric 2-column layout (`hero-asymmetric-grid`) spanning full fluid width: left editorial headline (`32px–54px` Waldenburg `300`, stable 2 lines on desktop featuring borderless GSAP `SplitText` `.swap` word transitions `tailor PDFs` → `tailor Word` → `convert files` with soft `14%` `--accent` highlighter, unclipped descenders, and gradient underline) + right `<app-hero-particles>` crystal-clear Apple-style Liquid Glass stage (`32px` radius, near-transparent over the `#fdfcfc` canvas with `backdrop-filter: blur(10px) saturate(135%) brightness(1.025)`, crisp white bevel rim-light inset shadows, pointer-following `--mx/--my` specular reflection, Schlick Fresnel lip highlight, crystal pearl caustic orbs without color gradient wash, single-pass Snell displacement, ultra-light SVG film-grain overlay, and fixed `1/120s` symplectic particle physics with deep accent cores, ~12% near-white sparkles, `#0B1220` bottom action typography, and Rayleigh speed glow) synchronized onto one master GSAP timeline.
- Interactive category switcher tabs (`9999px` pills), fluid auto-fitting `20px` Flat Warm Taupe tool cards containing `#ebe8e4` Stone `10px` icon plates and Geist Mono category pills.
- Alternating bands (`#fdfcfc` / `#f5f3f1`) separated cleanly by `1px solid #ebe8e4` Stone hairlines with GSAP `ScrollTrigger` progressive section choreography.

### 6.2 Tool Page — Upload Hero State
- `.unified-hero-section`: Flat Eggshell `#fdfcfc` surface with `1px solid #ebe8e4` bottom border, visible `48px` Waldenburg `300` `.tool-h1`, `18px` `.hero-subtitle`, centered `<app-dropzone>` (`24px` showcase container with architectural dotted grid, Ember Orange `#ff4704` interactive rim accent, and a `.trust-badge-chip` limit pill rendering each tool's canonical `limitInfo` file count and size caps alongside privacy and speed pills).
- Editorial sections below fold (Features, How-To Steps, FAQs, Explore More Tools) alternate `#fdfcfc` and `#f5f3f1` with `20px` flat cards and `9999px` Ink Geist Mono step badges.

### 6.3 Tool Page — Workspace State (Organize / Convert / Edit / Sign / Watermark)
- Full-viewport workspace (`100vh - 64px`) split cleanly across desktop and mobile:
  - **Optional Top Toolbar (`48–54px`):** Eggshell `#fdfcfc`, `1px solid #ebe8e4` bottom hairline, `Geist Mono` item counter, and `9999px` mode/arrangement/action/zoom pills (`Clear all` danger pill uses `--pt-coral` hover).
  - **Center Viewport:** Warm Taupe `#f5f3f1` drafting table canvas with white document cards (`20px` radius for file cards and live page-preview cards with `:hover`/`:focus-within` Lucide icon action overlays; crisp `#ffffff` paper sheets for interactive PDF viewers), floating `9999px` Eggshell dock or `#000000` Ink bottom capsule navigation bar.
  - **Unified Right Properties Sidebar (`--pt-workspace-sidebar-width: 360px`):** Consistent across every tool page (`merge-pdf`, `pdf-to-word`, `word-to-pdf`, `pdf-to-excel`, `excel-to-pdf`, `powerpoint-to-pdf`, `pdf-to-powerpoint`, `pdf-to-jpg`, `jpg-to-pdf`, `edit-pdf`, `sign-pdf`, `watermark-pdf`, `tool-placeholder`): Eggshell `#fdfcfc` canvas, `1px solid #ebe8e4` left hairline, Waldenburg `300` `.sidebar-title`/`.sidebar-heading` (`28px`), Geist Mono section labels, `4px` inputs/selects with `--pt-coral` (`#c53030`) invalid border + inline helper message when validation fails, `9999px` `#000000` Filled Pill sticky primary CTA at footer, narrowing to `300px` on tablet (`<= 1024px`) and converting cleanly into a fixed slide-over drawer (`88vw`, max `360px`) with `#000000` mobile gear FAB + bottom sticky action bar on `<= 768px`.
  - **Split PDF canvas (`tool-placeholder`):** Page sheets are white `220x290` cards showing the real page thumbnail (placeholder lines until it renders) with a Geist Mono page label. In Custom range mode, each dashed range card shows the first and last page of its range side by side as two `150x200` sheets (`130x175` on `<= 768px`), `12px` apart; a single-page or invalid range shows one full-size sheet.

### 6.4 Processing & Result States
- **Processing (`<app-processing-state>`):** Centered Eggshell card, `36px` Waldenburg `300` status heading, SVG orbital spark spinner (`#0447ff` -> `#ff4704`) rotating inside `#ebe8e4` ring track, Outline Pill cancel button.
- **Result (`<app-result-view>`):** Focused `720px` `24px` Eggshell showcase card (`--shadow-subtle`) with Ink/Stone PDF/DOCX vector badge, Geist Mono file size transition pill (`Pages` for documents, `PDF Files` for multi-PDF ZIP archives), crisp paired `#000000` `9999px` Filled Pill download CTA + Outline Pill reset action (plus optional Quick Preview drawer without fake cloud-save/blob-link/social-footer clutter), aligned `720px` Flat Warm Taupe privacy notice, and centered `1080px` `"Continue with your document"` 4-column Flat Warm Taupe recommendation grid excluding the active tool (matched consistently by `/pdf-to-jpg`, multi-file `/watermark-pdf`, and all tool result wrappers). Download CTAs open a native Save As folder/filename picker via `FileDownloadService` (legacy download fallback only).

- **Download success (`<app-download-success>`, all tools):** After `FileDownloadService` saves a file, the file is thrown through the upload hoop with the same gravity, spin and net drag, fades out as it leaves the net, then shows a `9999px` Ink label: `Saved ✓` after a Save As write, `Download started` on the legacy fallback. On `<app-result-view>` it replaces the success tick above the heading (no card, stays on screen). Downloads from any other screen show a small `24px` radius Eggshell card in the bottom-right corner that closes itself after about 3 seconds. It never takes clicks or focus, does not appear when Save As is cancelled, and under `prefers-reduced-motion: reduce` shows the still hoop and label.

### 6.5 Static & Legal Pages (`/about-us`, `/contact-us`, `/cookie-settings`, `/gdpr-compliance`, `/press-media-kit`, `/privacy-policy`, `/security-whitepaper`, `/terms-and-conditions`)
- Flat Eggshell heroes (`1px solid #ebe8e4` divider), Geist Mono `.hero-kicker` and `.section-eyebrow-text`, Waldenburg `300` headlines, `9999px` Filled/Outline action pills, and Warm Taupe `24px` closing `.editorial-cta-box` (so `#000000` primary CTA buttons retain full contrast).

---

## 7. Component Catalogue

- **Filled Pill Button:** `#000000` fill, `#fdfcfc` text, `1px solid #e5e5e5`, `border-radius: 9999px`, `Inter` `14px/500`. Hover `#24211e`.
- **Outline Pill Button:** `#fdfcfc` fill, `#000000` text, `1px solid #e5e5e5`, `border-radius: 9999px`, `Inter` `14px/500`. Hover `#f5f3f1` with `#000000` border.
- **Feature / Step / File Card (Flat Taupe):** `#f5f3f1` fill, `20px` radius, zero shadow/border.
- **Showcase Card / Modal Dialog:** `#fdfcfc` fill, `24px` radius, `1px solid #ebe8e4`, `--shadow-subtle`. Backdrop `rgba(28, 25, 23, 0.45)`. Used for tool result cards, upload consent, and destructive confirmation prompts (e.g., `Clear all` confirmation).
- **Badge / Counter (`<app-pt-badge>`):** `9999px` pill, `Geist Mono` `400`, `#f5f3f1` / `#ebe8e4` or `#000000` / `#fdfcfc`.

---

## 8. Behaviour & Responsive Rules

- **Download Save Location (all tools):** Primary and individual download actions use `FileDownloadService` to open the browser native Save As dialog (`showSaveFilePicker`) whenever the File System Access API is available, so the user can choose the destination folder and filename before the file is written. Unsupported browsers (or cancelled dialogs) fall back to a classic object-URL download with no extra UI chrome. No new button variants, modals, or visual patterns are introduced — existing Filled/Outline download pills retain their current look.
- **Desktop (`>= 1025px`):** Full device width fluid container (`padding-inline: clamp(16px, 3vw, 56px)`) with the Floating Pill Studio Navbar across Home, Upload Heroes & Editorial pages, plus standardized `360px` right properties sidebars + left page thumbnail rails inside active tool workspaces.
- **Tablet (`<= 1024px`):** Workspace right sidebars narrow cleanly (`300px`); editorial and tool grids scale fluidly to 2–3 columns; top nav links fold into the floating frosted `.mobile-nav-popover` menu triggered from the circular header hamburger button.
- **Mobile (`<= 768px`):** Header adapts cleanly (`54px` floating capsule / `60px` docked bar in workspaces); Home displays clean full-width hero + 1-column cards; tool workspaces convert the right options sidebar into a fixed off-canvas drawer (`88vw`, max `360px`) triggered by floating `#000000` gear FAB + fixed bottom `.mobile-convert-bar`. Zero horizontal overflow (`scrollWidth <= clientWidth`).

---

## 9. Accessibility & Motion

- High-contrast `#000000` focus-visible rings (`2px solid #000000`, `outline-offset: 2px`) across all buttons, links, inputs, and interactive cards.
- Global `.skip-link` in Ink Pill style (`9999px`) and full `@media (prefers-reduced-motion: reduce)` safeguard disabling Lenis smooth scrolling, GSAP ScrollTrigger reveals, parallax depth, particle physics RAF, and transitions when requested.
- **Smooth Scroll & Elevated GSAP `ScrollTrigger` Choreography:** Document scrolling uses `lenis` synchronized with `gsap.ticker` and `ScrollTrigger.update` via `SmoothScrollService`, automatically exempted (`data-lenis-prevent`) on locked active tool workspaces (`.workspace-active`, `.organize-mode`), scrollable drawers, and modals. Across scrolling pages, GSAP `ScrollTrigger` drives: (1) continuous scrubbed navbar scroll progress hairline (`scrub: true`), (2) section heading/eyebrow unmasks and staggered card waves (`start: 'top 84%'`, `y: 36 -> 0`, `scale: 0.975 -> 1`, `power3.out`), (3) scrubbed mockup depth parallax (`scrub: 0.6`) on showcase visual containers, and (4) Obsidian footer wordmark baseline reveal — recalculated post-render via `afterNextRender` / frame-settled refresh.
- **Site-Wide Page & Workspace Transitions (`<app-page-transition>` + `PageTransitionService`):**
  1. **Route Entry to Tool Upload & Return to Home (`toolTransitionResolver` — Staggered 4-Column Curtain Wipe):** Navigating in-app to any live tool upload page — or returning to `/` from any tool page (such as clicking the PDFTailor brand logo) — triggers four edge-to-edge Warm Taupe (`#f5f3f1`) vertical columns separated by `1px solid #ebe8e4` Stone hairlines, sweeping upward smoothly (`0.52s`, `0.075s` stagger, `power4.inOut`) with a centered `Geist Mono` category eyebrow, `Waldenburg 300` `#000000` destination title (`All PDF Tools` on Home return), and `84px` Ink rule holding for a readable `320ms` editorial dwell while `<router-outlet>` swaps cleanly underneath, then cascading upward out (`0.56s`, `expo.inOut`) as the Upload Hero or Home Hero settles. Skipped on initial cold load, same-route Home clicks, and under `prefers-reduced-motion: reduce`.
  2. **Upload Dropzone to Tool Workspace (`DropzoneComponent` + `LayoutService.hideFooter()` — Staggered 4-Column Curtain Wipe):** After an uploaded document scores through the `<app-dropzone>` basketball hoop and shows `"Uploaded ✓"`, the same luxury-paced Warm Taupe 4-Column Architectural Curtain sweeps across the screen (`"<N> DOCUMENT(S) UPLOADED · OPENING WORKSPACE"` + tool title) before switching into workspace mode (`filesSelected` + `hideFooter()`), then lifts smoothly to reveal the already-mounted workspace canvas and right properties sidebar with zero flash and clean `prefers-reduced-motion: reduce` bypass.
- Mechanical UI hover/focus transitions (`150ms–200ms`) replacing bouncy scales/glows.

---

## 10. Voice & Copy Guide

- Restrained, factual, studio-grade technical tone.
- Every primary tool button clearly states the output action (`Merge PDF`, `Split PDF`, `Compress PDF`, `Sign PDF`, `Apply Watermark`, `Save & Download`, `Convert to ...`).
- All privacy statements accurately reflect in-browser JavaScript execution vs. ephemeral RAM-only conversion endpoints.

---

## 11. Verification Checklist (PR Gate)

Before merging any UI change to `dev` / `main`:
1. **Unit Tests:** Run `npm test -- --watch=false` inside the workspace and confirm 100% test pass rate with zero skipped/relaxed specs.
2. **Production Build:** Run `npm run build` and confirm clean Angular compilation without budget or style errors.
3. **Knowledge Graph Sync:** Run `graphify update .` if structural/component files changed.
4. **Multi-Viewport Screenshot Audit:** Capture headless browser screenshots at:
   - Desktop (`1440x900`)
   - Tablet (`1024x768`)
   - Mobile (`390x844`)
   covering Home, Upload Heroes (`merge-pdf`, `watermark-pdf`, `sign-pdf`, `edit-pdf`), active Tool Workspaces, and Static Pages (`about-us`), checking contrast, alignment, typography, and zero horizontal overflow.

---

## 12. Do and Don't + Canonical Glossary

| Do | Don't |
|---|---|
| Use `--color-eggshell` (`#fdfcfc`) and `--color-warm-taupe` (`#f5f3f1`) | Don't use `#FFFFFF` clinical glare grids or gradients on heroes |
| Use `Waldenburg` weight `300` (`-0.02em`) for display headings | Don't use bold `700`/`800` `Sora` display headlines |
| Use `9999px` `#000000` Filled Pills & `#fdfcfc` Outline Pills | Don't use rectangular `8px`/`12px` primary CTA buttons or teal fills |
| Keep `#0447ff` / `#ff4704` strictly in spinners & artwork | Don't put Violet/Ember on buttons, links, active tabs, or borders |
| Use `20px` flat cards & `24px` modal/showcase containers | Don't add heavy blur drop shadows or neon glow halos |
