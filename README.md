# محارف · MAHARIF

A **local-first**, **offline-ready PWA**, bilingual (**AR / EN**) Arabic typeface engineering studio running directly in the browser—built with React, TypeScript (`strict`), Tailwind CSS, Vite, `opentype.js`, `fflate`, `woff2-encoder`, Web Workers, and **HarfBuzz WASM** (`harfbuzzjs`).

---

## Core Capabilities

- **Arabic Typography Inventory & Templates:** Canonical 28 letters with contextual joining awareness (`isol`, `init`, `medi`, `fina`), Hamza forms, diacritics, Arabic-Indic numerals, punctuation, mandatory Lam-Alef ligatures, custom 2–4 glyph ligatures, and stylistic alternates (`Naskh`, `Kufi Geometric`, `Editorial`, `Display Modern`).
- **Linked Glyph Components (`Schema v2`):** Reusable glyph components (`GlyphComponentRef[]`) with live propagation across Inventory, Preview, and Export, offset/scale/rotation matrix transforms, cycle detection, reverse usage tracking, and non-destructive overlap removal + decompose-to-outlines (`Ctrl+Z` undoable).
- **60fps CAD Glyph Workspace (`src/components/workspace/`):**
  - Direct Bezier node/handle editing, multi-node selection, knife/slice cuts, shape & pen tools, winding direction diagnostics/repair, vertical & horizontal rulers, metric snap guides, and anchor placement (`top`, `bottom`, `_top`, `_bottom`, `entry`, `exit`).
  - Independent `Undo / Redo` history per `(projectId, glyphId)` tab and live contextual Arabic word strip.
- **Smart SVG & Binary Font Importers:**
  - Single and batch SVG auto-matching (`beh.medi.svg`, `U+0628.svg`, `ب.svg`) with XSS/XXE sanitization, automatic **Expand Stroke**, automatic `fill-rule="evenodd"` → `nonzero` conversion, and **Union Contours / Remove Overlap (`Shift+U`)**.
  - Binary `.otf`, `.ttf`, `.woff`, and Brotli-compressed `.woff2` import reconstructing editable outlines and kerning pairs (`src/domain/fontImport/`).
- **Local Web Worker Font Compiler (`src/workers/fontCompilerWorker.ts` & `src/domain/sfnt/`):**
  - Compiles `.otf` (CFF), `.ttf` (TrueType), `.woff`, `.woff2` (Brotli), and `.zip` Webfont Kits (`stylesheet.css` + `specimen.html`) off the main thread with cancellation support.
  - Direct binary OpenType table emission: `GDEF`, `GSUB v1.0` (`isol`, `init`, `medi`, `fina`, `rlig`, `calt` `LookupType 6 Format 3`, `liga`, `dlig`, `ss01`–`ss05`, `salt` with `IgnoreMarks`), `GPOS` (`kern`, `mark`, `mkmk`, `curs`), and legacy Format 0 `kern`.
- **Advanced Arabic Shaping & Live HarfBuzz WASM Proofing:**
  - Visual builder for `calt` contextual rules, 2–4 glyph ligatures, `ss01–ss05` stylistic sets, and `tatweel` (`U+0640`) Kashida insertion and baseline validation.
  - Synchronized interactive feature toggles (`calt`, `liga`, `dlig`, `ss01`–`ss05`, `salt`) across SVG Preview, `@font-face` CSS, and browser **HarfBuzz WASM** glyph runs.
- **PWA & Offline-First Architecture:**
  - Installable Web App (`manifest.webmanifest` + Service Worker precaching JS/CSS/WASM assets, excluding `/api/*`), non-disruptive update prompts, OS `launchQueue` file handling (`.mft`, `.otf`, `.ttf`, `.woff`, `.woff2`), and quota-safe IndexedDB + `.mft` archive persistence.

---

## Scripts & Verification

```bash
npm install         # Install dependencies
npm run dev         # Start development server (port 3000)
npm run lint        # TypeScript strict check (tsc --noEmit)
npm run test:unit   # Run unit & integration test suite
npm run build       # Build production bundle + PWA assets
npm run test:e2e    # Run full Playwright E2E & Offline PWA suite
npm run start       # Serve production build (port 3000)
```
