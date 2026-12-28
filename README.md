<p align="center">
  <img src="public/icon.svg" alt="MAHARIF Icon" width="64" />
  <br />
  <img src="public/maharif-logo.svg" alt="محارف — MAHARIF" width="210" />
</p>

<h3 align="center">MAHARIF · The 100% Arabic OpenType & Variable Font Studio</h3>

<p align="center">
  A local-first Windows Desktop studio (Tauri v2) engineered from the ground up for Arabic calligraphy, 100% Arabic OpenType shaping, Variable Fonts, and commercial binary compilation — zero servers, zero subscriptions, direct in-app updates.
</p>

<p align="center">
  <strong>Windows Desktop (.exe)</strong> &nbsp;·&nbsp; <strong>100% Arabic OpenType (138 Features)</strong> &nbsp;·&nbsp; <strong>Variable Fonts (VF)</strong> &nbsp;·&nbsp; <strong>HarfBuzz WASM</strong> &nbsp;·&nbsp; <strong>OTF · TTF · WOFF · WOFF2</strong>
</p>

<p align="center">
  <strong>English</strong> &nbsp;|&nbsp; <a href="README.ar.md">العربية</a> &nbsp;|&nbsp; <a href="ROADMAP.md">Product Roadmap</a>
</p>

---

## Overview

**MAHARIF (محارف)** is not a generic Latin font editor with Arabic bolted on — it is a purpose-built **Arabic type engineering desktop studio**. It unites parametric calligraphic spines, CAD-grade Bezier drawing, **100% Arabic OpenType GSUB/GPOS coverage**, real-time **HarfBuzz WASM** proofing, **Variable Font** binary compilation, and zero-loss font binary import inside one calm, precision workspace with built-in automatic updates from GitHub Releases.

---

## By the Numbers — Engineered to Compete

| Capability | MAHARIF Specification | Why It Matters |
| :--- | :--- | :--- |
| **Arabic OpenType GSUB Coverage** | **100% · 138 Feature Tags** | Full Arabic pipeline from `locl` & `ccmp` through `isol`/`init`/`medi`/`fina`, `rlig`, `calt`, `clig`, `liga`, `dlig`, `cswh`, `swsh`, `titl`, `jalt`, `ornm`, `ss01–ss20`, `cv01–cv99`, `salt`, `rand`, and automatic `aalt`. |
| **Native GSUB Lookup Compiler** | **5 Lookup Types (1, 2, 3, 4, 6)** | Pure TypeScript binary writer supporting Single (`1→1`), Multiple Decomposition (`1→N`), Multi-Choice Alternates (`aalt`/`salt`/`rand`), 2–4 Glyph Ligatures (longest-match-first), and Chaining Context with `IgnoreMarks` over Tashkeel. |
| **Arabic `GPOS` & `GDEF` Positioning** | **4 Positioning Systems** | Mark-to-Base (`mark`), Mark-to-Mark (`mkmk` — e.g. Shadda + Fatha stacking), Cursive Entry/Exit (`curs`), and Pair Kerning (`kern`) with `GDEF` glyph & mark-attachment classes. |
| **Stylistic Sets & Character Variants** | **20 `ssXX` + 99 `cvXX`** | Full OpenType standard (`ss01–ss20` & `cv01–cv99`) with smart next-unused `cvXX` suggestion and auto-hiding preview toggles that stay clutter-free. |
| **Arabic Script Language Systems** | **6 `arab` `LangSys` Tags** | Built-in `locl` multi-language table emission for `dflt`, Arabic (`ARA`), Persian (`FAR`), Urdu (`URD`), Sindhi (`SND`), and Kashmiri (`KSH`). |
| **Variable Font Engineering** | **6 Variation Tables** | Browser-native compilation of `fvar`, `gvar`, `HVAR`, `MVAR`, `STAT`, and Variable `GPOS` (`ItemVariationStore`), plus DesignSpace axes and static instance generation. |
| **Production Export Formats** | **6 Deliverables + Print Specimen** | Static `.otf` (CFF auto-hinted), `.ttf` (`gasp` ClearType), `.woff`, `.woff2`, Variable `.ttf`/`.woff2`, complete Webfont Kits with A4 commercial print specimens, and portable `.mft` archives. |
| **Editorial Arabic Blueprint** | **158 Core Slots + Unlimited Custom** | Ready-to-draw positional forms, Hamza variants, Tashkeel, Arabic-Indic numerals, Lam-Alef ligatures, ornament packs, Latin companions, and unlimited dynamic alternates. |
| **Verification & Reliability** | **105+ Automated Test Suites** | End-to-end binary SFNT validation and live HarfBuzz WASM shaping parity tests. |
| **Cloud Lock-In / Server Dependency** | **0 Servers · 100% Local-First** | Every vector, HarfBuzz proof, and binary font compile executes locally on your device — even completely offline. |

---

## Competitive Edge at a Glance

| Feature | Traditional Desktop Font Editors | Generic Web Font Tools | **MAHARIF (محارف)** |
| :--- | :---: | :---: | :---: |
| **Built Arabic-First (RTL Joining, Kashida, Tashkeel)** | Partial / Plugin-dependent | Basic | **Native Core Architecture** |
| **100% Arabic OpenType (`locl`, `ccmp`, `cswh`, `swsh`, `jalt`, `rand`, `ss01–ss20`, `cv01–cv99`, `aalt`)** | Manual FEA coding | Rare / Limited | **Visual Builders + Custom FEA + Auto `aalt`** |
| **Interactive Click-to-Swap Alternates in Live Preview** | Separate proof apps | No | **Built-In Per-Glyph Popover** |
| **Live Parametric Calligraphic Nib Spines** | Third-party plugins | No | **Native Non-Destructive Spines** |
| **Real HarfBuzz WASM Shaping Inside the Editor** | External proofing | JS approximation only | **Live HarfBuzz WASM Engine** |
| **Variable Font Binary Compilation (`fvar`/`gvar`/`HVAR`/`STAT`)** | Heavy toolchain setup | No | **1-Click Local Browser Compiler** |
| **Zero-Loss Multi-Alternate Binary Import (`.otf`/`.ttf`/`.woff2`)** | Partial | No | **Auto-Extracts `aalt`, `salt`, `ssXX`, `cvXX` & All Decorative Tags** |
| **Native Windows Desktop (.exe) + Direct Self-Updater + Full AR / EN UI** | Heavy legacy installers | Cloud-dependent | **Lightweight Tauri v2 `.exe` + 1-Click In-App Auto-Update** |

---

## Product Roadmap

Development is organized into a master roadmap and four focused engineering tracks executed chapter by chapter:

- **[Master Roadmap (`ROADMAP.md`)](ROADMAP.md)**
  - [Track 01 — UI Simplification & Visual Craft](docs/roadmap/01-ui-simplification-and-visual-craft.md)
  - [Track 02 — Core Arabic Drawing & Calligraphy UX](docs/roadmap/02-arabic-drawing-and-calligraphy-ux.md)
  - [Track 03 — Metrics, Kerning & Commercial Proofing](docs/roadmap/03-shaping-metrics-and-specimen.md)
  - [Track 04 — Bug Bash, Performance & Release QA](docs/roadmap/04-stability-bug-bash-and-release-qa.md)

---

## What It Does

- **Calligraphic & Vector Glyph Workspace** — Draw with live parametric calligraphic spines (nib angle, contrast, variable width stops, and caps), precision Bezier pen and node CAD tools, integer metric grids, and linked reusable glyph components.
- **Full Arabic Character Inventory** — Organize 158 core Arabic editorial slots covering all contextual joining forms (`isol`, `init`, `medi`, `fina`), Hamza forms, diacritics, Arabic-Indic numerals, mandatory Lam-Alef ligatures, ornament packs, Latin companions, and unlimited dynamic alternates.
- **100% Arabic OpenType Shaping & Interactive Preview** — Build localized forms (`locl` across 6 `LangSys`), compositions/decompositions (`ccmp` LookupType 2 & 4), contextual & decorative alternates (`calt`, `cswh`, `swsh`, `jalt`, `titl`, `ornm`, `rand`), contextual & multi-glyph ligatures (`rlig`, `clig`, `liga`, `dlig`), all 20 stylistic sets (`ss01–ss20`), all 99 character variants (`cv01–cv99`), custom FEA rules, and automatic `aalt`. Click any glyph directly in the preview to swap alternates interactively, and verify real shaping live via **HarfBuzz WASM**.
- **Smart SVG & Zero-Loss Binary Font Import** — Batch-import SVG glyphs with automatic stroke expansion and overlap cleanup, or open existing `.otf`, `.ttf`, `.woff`, and `.woff2` fonts to audit coverage and recover every alternate (`aalt`, `salt`, `swsh`, `jalt`, `titl`, `ornm`, `rand`, `ss01–ss20`, `cv01–cv99`) with zero loss.
- **Metrics, Anchors, Kerning & Variable Fonts** — Fine-tune vertical metrics, sidebearings, kerning pairs, and `GPOS` anchors (`mark`, `mkmk`, `curs`, `kern`), then design multi-master **Variable Fonts** with live axis proofing, master compatibility auditing, and static instance extraction.
- **Direct Commercial Production Export** — Compile standards-compliant static `.otf`, `.ttf`, `.woff`, `.woff2`, **Variable `.ttf`/`.woff2`**, and complete Webfont Kits (including interactive + print-ready A4 commercial specimens) locally in the browser with `OS/2`, `gasp`, `GSUB`, `GPOS`, `GDEF`, `fvar`, `gvar`, `HVAR`, `MVAR`, and `STAT` tables.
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
npm run test:unit                # Run unit test suite
npm run version:sync -- 1.1.0    # Sync SemVer across package.json, Tauri & Cargo
```
