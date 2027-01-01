<p align="center">
  <img src="public/icon.svg" alt="MAHARIF Icon" width="64" />
  <br />
  <img src="public/maharif-logo.svg" alt="محارف — MAHARIF" width="210" />
</p>

<h3 align="center">MAHARIF · The 100% Arabic OpenType & Variable Font Studio</h3>

<p align="center">
  <strong>The first modern desktop studio engineered from the ground up for Arabic type design:</strong> Live Calligraphic Spines, native Arabic OpenType shaping, 1:1 Adobe Illustrator sync, Variable Fonts with Kashida (<code>KASH</code>), and one-click commercial export — zero servers, zero subscriptions, direct in-app updates.
</p>

<p align="center">
  <strong>Windows Desktop (.exe)</strong> &nbsp;·&nbsp; <strong>100% Arabic OpenType (138 Features)</strong> &nbsp;·&nbsp; <strong>Variable Fonts (<code>wght</code> · <code>wdth</code> · <code>slnt</code> · <code>KASH</code>)</strong> &nbsp;·&nbsp; <strong>Illustrator 1:1 Bridge</strong> &nbsp;·&nbsp; <strong>HarfBuzz WASM</strong> &nbsp;·&nbsp; <strong>OTF · TTF · WOFF · WOFF2</strong>
</p>

<p align="center">
  <strong>English</strong> &nbsp;|&nbsp; <a href="README.ar.md">العربية</a> &nbsp;|&nbsp; <a href="ROADMAP.md">Product Roadmap</a> &nbsp;|&nbsp; <a href="https://github.com/wittybrandcode/MAHARIF/releases/latest">Download Windows (.exe)</a>
</p>

---

## Overview

**MAHARIF (محارف)** is not a generic Latin font editor with Arabic bolted on — it is a purpose-built **Arabic type engineering desktop studio**. It unites parametric calligraphic spines, CAD-grade Bezier drawing, direct **1:1 Adobe Illustrator clipboard/SVG synchronization**, **100% Arabic OpenType GSUB/GPOS coverage**, visual sidebearing drag on live words, real-time **HarfBuzz WASM** proofing, **Variable Font** binary compilation (including `KASH` Kashida elongation), commercial `16:9 PNG` & `A4 PDF` specimen export, and zero-loss font binary import inside one calm, precision workspace with built-in automatic updates from GitHub Releases.

---

## By the Numbers — Engineered to Compete

| Capability | MAHARIF Specification | Why It Matters |
| :--- | :--- | :--- |
| **Arabic OpenType GSUB Coverage** | **100% · 138 Feature Tags** | Full Arabic pipeline from `locl` & `ccmp` through `isol`/`init`/`medi`/`fina`, `rlig`, `calt`, `clig`, `liga`, `dlig`, `cswh`, `swsh`, `titl`, `jalt`, `ornm`, `ss01–ss20`, `cv01–cv99`, `salt`, `rand`, and automatic `aalt`. |
| **Native GSUB Lookup Compiler** | **5 Lookup Types (1, 2, 3, 4, 6)** | Pure TypeScript binary writer supporting Single (`1→1`), Multiple Decomposition (`1→N`), Multi-Choice Alternates (`aalt`/`salt`/`rand`), 2–4 Glyph Ligatures (longest-match-first), and Chaining Context with `IgnoreMarks` over Tashkeel. |
| **Arabic `GPOS` & `GDEF` Positioning** | **4 Positioning Systems + Auto-Anchors** | Mark-to-Base (`mark`), Mark-to-Mark (`mkmk` — e.g. Shadda + Fatha stacking), Cursive Entry/Exit (`curs`), and Pair Kerning (`kern`) with intelligent anchor suggestions and `GDEF` glyph classes. |
| **Stylistic Sets & Character Variants** | **20 `ssXX` + 99 `cvXX`** | Full OpenType standard (`ss01–ss20` & `cv01–cv99`) with smart next-unused `cvXX` suggestion and auto-hiding preview toggles that stay clutter-free. |
| **Arabic Script Language Systems** | **6 `arab` `LangSys` Tags** | Built-in `locl` multi-language table emission for `dflt`, Arabic (`ARA`), Persian (`FAR`), Urdu (`URD`), Sindhi (`SND`), and Kashmiri (`KSH`). |
| **Variable Font Engineering** | **6 Variation Tables + `KASH` Axis** | Local compilation of `fvar`, `gvar`, `HVAR`, `MVAR`, `STAT`, and Variable `GPOS` (`ItemVariationStore`), plus `wght`/`wdth`/`slnt`/`KASH` DesignSpace axes and static instance generation. |
| **Production Export Formats** | **6 Deliverables + Commercial Specimens** | Static `.otf` (CFF auto-hinted), `.ttf` (`gasp` ClearType), `.woff`, `.woff2`, Variable `.ttf`/`.woff2`, complete Webfont Kits with `16:9 PNG` & `A4 PDF` commercial specimens, and portable `.mft` archives. |
| **Editorial Arabic Blueprint** | **158 Core Slots + Unlimited Custom** | Ready-to-draw positional forms, Hamza variants, Tashkeel, Arabic-Indic numerals, Lam-Alef ligatures, ornament packs, Latin companions, and unlimited dynamic alternates. |
| **Verification & Reliability** | **700+ Automated Unit & SFNT Checks** | End-to-end binary SFNT/OS2/name validation, HarfBuzz WASM shaping parity, and desktop self-updater guardrails. |
| **Cloud Lock-In / Server Dependency** | **0 Servers · 100% Local-First** | Every vector, HarfBuzz proof, and binary font compile executes locally on your device — even completely offline. |

---

## Competitive Edge at a Glance

| Feature | Traditional Desktop Font Editors | Generic Web Font Tools | **MAHARIF (محارف)** |
| :--- | :---: | :---: | :---: |
| **Built Arabic-First (RTL Joining, Kashida, Tashkeel)** | Partial / Plugin-dependent | Basic | **Native Core Architecture** |
| **100% Arabic OpenType (`locl`, `ccmp`, `cswh`, `swsh`, `jalt`, `rand`, `ss01–ss20`, `cv01–cv99`, `aalt`)** | Manual FEA coding | Rare / Limited | **Visual Builders + Custom FEA + Auto `aalt`** |
| **1:1 Adobe Illustrator Bridge & Visual Margin Drag** | Manual copy/re-scale | No | **Native 1:1 Metric Sync + Live Word Drag** |
| **Live Parametric Calligraphic Nib Spines** | Third-party plugins | No | **Native Non-Destructive Spines** |
| **Real HarfBuzz WASM Shaping Inside the Editor** | External proofing | JS approximation only | **Live HarfBuzz WASM Engine** |
| **Variable Font Binary Compilation (`fvar`/`gvar`/`HVAR`/`STAT` + `KASH`)** | Heavy toolchain setup | No | **1-Click Local Compiler** |
| **Zero-Loss Multi-Alternate Binary Import (`.otf`/`.ttf`/`.woff2`)** | Partial | No | **Auto-Extracts `aalt`, `salt`, `ssXX`, `cvXX` & All Decorative Tags** |
| **Native Windows Desktop (.exe) + Direct Self-Updater + Full AR / EN UI** | Heavy legacy installers | Cloud-dependent | **Lightweight Tauri v2 `.exe` + 1-Click In-App Auto-Update** |

---

## Product Roadmap

Development is organized into a master roadmap and six focused tracks executed chapter by chapter:

- **[Master Roadmap (`ROADMAP.md`)](ROADMAP.md)**
  - [Track 01 — UI Simplification & Visual Craft (`v1.1.0`)](docs/roadmap/01-ui-simplification-and-visual-craft.md) — Completed
  - [Track 02 — Core Arabic Drawing & Calligraphy UX (`v1.2.0`)](docs/roadmap/02-arabic-drawing-and-calligraphy-ux.md) — Completed
  - [Track 03 — Metrics, Kerning & Commercial Proofing (`v1.3.0`)](docs/roadmap/03-shaping-metrics-and-specimen.md) — Completed
  - [Track 04 — Bug Bash, Performance & Release QA (`v1.4.0`)](docs/roadmap/04-stability-bug-bash-and-release-qa.md) — Completed
  - [Track 05 — Brand Identity, Outline Motion & Desktop Polish (`v1.5.0`)](docs/roadmap/05-brand-identity-motion-and-desktop-polish.md) — Completed
  - [Track 06 — Launch, Marketing & Growth Roadmap (`v1.5.0+`)](docs/roadmap/06-launch-marketing-and-growth-roadmap.md) — Planned

---

## What It Does

- **Calligraphic, Vector & Illustrator 1:1 Workspace** — Draw with live parametric calligraphic spines (nib angle, contrast, variable width stops, and caps), precision Bezier pen and node CAD tools, direct **1:1 Adobe Illustrator** copy/paste & SVG bridge, integer metric grids, and linked reusable glyph components.
- **Full Arabic Character Inventory** — Organize 158 core Arabic editorial slots covering all contextual joining forms (`isol`, `init`, `medi`, `fina`), Hamza forms, diacritics, Arabic-Indic numerals, mandatory Lam-Alef ligatures, ornament packs, Latin companions, and unlimited dynamic alternates.
- **100% Arabic OpenType Shaping & Interactive Preview** — Build localized forms (`locl` across 6 `LangSys`), compositions/decompositions (`ccmp` LookupType 2 & 4), contextual & decorative alternates (`calt`, `cswh`, `swsh`, `jalt`, `titl`, `ornm`, `rand`), contextual & multi-glyph ligatures (`rlig`, `clig`, `liga`, `dlig`), all 20 stylistic sets (`ss01–ss20`), all 99 character variants (`cv01–cv99`), custom FEA rules, and automatic `aalt`. Click any glyph directly in the preview to swap alternates interactively, and verify real shaping live via **HarfBuzz WASM**.
- **Smart SVG & Zero-Loss Binary Font Import** — Batch-import SVG glyphs with automatic stroke expansion and overlap cleanup, or open existing `.otf`, `.ttf`, `.woff`, and `.woff2` fonts to audit coverage and recover every alternate (`aalt`, `salt`, `swsh`, `jalt`, `titl`, `ornm`, `rand`, `ss01–ss20`, `cv01–cv99`) with zero loss.
- **Visual Metrics, Auto-Anchors, Kerning & Variable Fonts** — Drag sidebearings directly on live Arabic words, auto-suggest `GPOS` mark/mkmk/curs anchors, refine kerning pairs, and engineer multi-master **Variable Fonts** (including Weight `wght` and Kashida `KASH`) with live axis proofing and static instance extraction.
- **Direct Commercial Production Export** — Compile standards-compliant static `.otf`, `.ttf`, `.woff`, `.woff2`, **Variable `.ttf`/`.woff2`**, and complete Webfont Kits (including `16:9 PNG` social specimens and print-ready `A4 PDF` commercial specimens) locally with `OS/2`, `gasp`, `GSUB`, `GPOS`, `GDEF`, `fvar`, `gvar`, `HVAR`, `MVAR`, and `STAT` tables.
- **Local-First Windows Desktop App** — Installs cleanly per-user via a lightweight NSIS `.exe` installer with built-in automatic updates from GitHub Releases, stores projects in portable `.mft` archives, ships with an interactive Live Spine starter font, and delivers full bilingual Arabic (RTL) and English (LTR) interfaces.

---

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser, or download the latest Windows `.exe` installer from [GitHub Releases](https://github.com/wittybrandcode/MAHARIF/releases/latest).

### Useful Commands

```bash
npm run build                    # Build production frontend bundle
npm run lint                     # TypeScript strict type check
npm run test:unit                # Run full unit & SFNT test suite
npm run ci:check                 # Run lint + unit tests + production build
npm run brand:assets             # Regenerate icons, NSIS art & OpenGraph card from public/icon.svg
npm run version:sync -- 1.5.0    # Sync SemVer across package.json, Tauri & Cargo
```
