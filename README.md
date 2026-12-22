<p align="center">
  <img src="public/maharif-logo.svg" alt="محارف — MAHARIF" width="220" />
</p>

<h3 align="center">MAHARIF · Arabic Typeface Design & OpenType Studio</h3>

<p align="center">
  A local-first, offline-ready browser studio for designing, shaping, and compiling production Arabic fonts.
</p>

<p align="center">
  <strong>v1.0.0</strong> &nbsp;·&nbsp; <strong>AR / EN</strong> &nbsp;·&nbsp; <strong>OTF · TTF · WOFF · WOFF2</strong> &nbsp;·&nbsp; <strong>PWA</strong>
</p>

<p align="center">
  <strong>English</strong> &nbsp;|&nbsp; <a href="README.ar.md">العربية</a>
</p>

---

## Overview

**MAHARIF (محارف)** is a dedicated Arabic font engineering studio that runs directly in the browser. It brings vector drawing, Arabic calligraphic spines, OpenType shaping, HarfBuzz proofing, and binary font compilation into a single, distraction-free workspace—with no cloud lock-in and full offline support.

---

## Interface Preview

### Welcome Screen

<p align="center">
  <img src="docs/screenshots/welcome-splash.png" alt="MAHARIF Welcome Splash Screen" width="100%" />
</p>

### Quick Launch Shortcuts

<p align="center">
  <img src="docs/screenshots/welcome-shortcuts-en.png" alt="MAHARIF Quick Launch Shortcuts Screen" width="100%" />
</p>

---

## What It Does

- **Calligraphic & Vector Glyph Workspace** — Draw with live variable-width calligraphic spines, precision Bezier pen and node tools, integer metric grids, and linked reusable glyph components.
- **Full Arabic Character Inventory** — Organize all contextual joining forms (`isol`, `init`, `medi`, `fina`), Hamza forms, diacritics, Arabic-Indic numerals, mandatory Lam-Alef ligatures, and stylistic alternates.
- **Smart SVG & Binary Font Import** — Batch-import SVG glyphs with automatic stroke expansion and overlap cleanup, or open existing `.otf`, `.ttf`, `.woff`, and `.woff2` fonts to inspect and edit.
- **Metrics, Anchors & Kerning** — Fine-tune vertical metrics, sidebearings, kerning pairs, and diacritic attachment anchors (`GPOS`) with live visual guides.
- **Live OpenType Shaping & HarfBuzz Proofing** — Build contextual alternates (`calt`), custom ligatures, stylistic sets (`ss01–ss05`), and Kashida connections, then test real Arabic shaping live via HarfBuzz.
- **Direct Production Font Export** — Compile standards-compliant `.otf`, `.ttf`, `.woff`, `.woff2`, and webfont kits locally in the browser with cross-platform `OS/2`, `GSUB`, `GPOS`, and `GDEF` tables.
- **Local-First & Installable** — Works offline as a Progressive Web App, stores projects in portable `.mft` archives, includes an interactive starter sample font, and supports full Arabic and English interfaces.

---

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Useful Commands

```bash
npm run build       # Build production bundle and PWA assets
npm run start       # Serve production build on port 3000
npm run lint        # TypeScript strict type check
npm run test:unit   # Run unit test suite
```
