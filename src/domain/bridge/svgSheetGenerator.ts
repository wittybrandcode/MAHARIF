import { buildGlyphLookupMap } from '../componentResolver';
import type { FontProject, GlyphCategory, GlyphDefinition, GlyphForm, JoiningType } from '../types';
import {
  buildBridgeManifestForSelection,
  computeBridgeWorkbookLayout,
  computeGlyphArtboardWidth,
  resolveArtboardSvgDisplayPath,
  resolveMasterGlyphData,
} from './bridgeMath';
import { selectGlyphsForBridge } from './bridgeSelection';
import {
  BRIDGE_SCHEMA_ID,
  type BridgeKitOptions,
  type BridgeManifestV1,
} from './bridgeTypes';

export interface BuiltUniversalSvgSheet {
  svgText: string;
  filename: string;
  manifest: BridgeManifestV1;
  glyphs: GlyphDefinition[];
  sheetWidth: number;
  sheetHeight: number;
}

const CATEGORY_LABELS: Record<GlyphCategory, string> = {
  arabic_letters: 'Arabic Letters',
  hamza_forms: 'Hamza & Alif',
  diacritics: 'Diacritics',
  ligatures: 'Ligatures',
  numerals: 'Numerals',
  punctuation: 'Punctuation',
  alternates: 'Alternates',
  ornaments: 'Ornaments',
  symbols: 'Symbols',
};

const FORM_BADGES: Partial<Record<GlyphForm, string>> = {
  isolated: 'ISOL',
  initial: 'INIT',
  medial: 'MEDI',
  final: 'FINA',
  ligature: 'LIGA',
  mark: 'MARK',
};

function describeJoining(form: GlyphForm, joiningType: JoiningType): string {
  if (form === 'mark') return 'Mark (0 AW)';
  if (form === 'initial') return 'Dual (← Exit)';
  if (form === 'medial') return 'Dual (← In/Exit)';
  if (form === 'final') return 'Final (In ←)';
  if (joiningType === 'dual') return 'Dual-Joining';
  if (joiningType === 'right') return 'Right-Joining';
  return 'Non-Joining';
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

/**
 * Generates a studio-grade scriptless Universal Multi-Glyph Type Engineering SVG Sheet
 * (`1pt = 1 font unit`) using compact variable-width RTL row packing, high-contrast Drafting
 * Cards, dark obsidian header banner with visual color legend, graduated X/Y rulers,
 * LSB/RSB bearing borders, mark zones, Arabic joining cues, and anchor coordinates.
 * Compatible with Illustrator, Figma, Affinity Designer, and Inkscape — and round-trips
 * cleanly back into MAHARIF even if Illustrator strips `data-*` attributes.
 */
export function buildUniversalSvgSheet(
  project: FontProject,
  options: BridgeKitOptions,
): BuiltUniversalSvgSheet {
  const glyphs = selectGlyphsForBridge(project, {
    scope: options.scope,
    category: options.category,
    customGlyphIds: options.customGlyphIds,
  });

  const manifest = buildBridgeManifestForSelection(
    project,
    glyphs,
    options.scope,
    options.masterId,
  );
  const glyphsById = buildGlyphLookupMap(project.glyphs);
  const spec = manifest.artboard;
  const uScale = Math.max(0.5, manifest.unitsPerEm / 1000);
  const showRulers = options.includeRulersAndBearings !== false;
  const showGrid = Boolean(options.includeDraftingGrid);

  const widths = glyphs.map((g) => {
    const resolved = resolveMasterGlyphData(project, g, options.masterId, glyphsById);
    return computeGlyphArtboardWidth(resolved.advanceWidth, spec);
  });

  // Pack all glyphs into ONE unified sheet using variable-width RTL row packing
  const layout = computeBridgeWorkbookLayout(widths, spec.height, manifest.unitsPerEm, {
    gridColumns: options.gridColumns,
    artboardGapPt: options.artboardGapPt,
    layoutDensity: options.layoutDensity,
    includeRulersAndBearings: showRulers,
    maxPerDocCap: 10000,
    maxCanvasSpan: 100000,
  });

  const packed = layout.docs[0] ?? { cells: [], gridWidth: 800, gridHeight: spec.height };
  const cardPad = layout.cardPad;
  const outerPadX = Math.round(72 * uScale);
  const headerH = options.includeGuideLabels && showRulers ? Math.round(160 * uScale) : 0;
  const headerGap = headerH > 0 ? Math.round(34 * uScale) : 0;
  const outerPadTop = Math.round(64 * uScale) + headerH + headerGap;
  const outerPadBottom = Math.round(64 * uScale);
  const sheetWidth = outerPadX * 2 + Math.max(packed.gridWidth, showRulers ? Math.round(1800 * uScale) : 0);
  const sheetHeight = outerPadTop + packed.gridHeight + outerPadBottom;

  const guideFragments: string[] = [];
  const glyphFragments: string[] = [];
  const anchorFragments: string[] = [];

  // Sheet Engineering Header Banner & Visual Color Legend
  if (options.includeGuideLabels && showRulers) {
    const hBoxY = Math.round(48 * uScale);
    const hBoxW = sheetWidth - outerPadX * 2;
    const pad = Math.round(32 * uScale);
    const ly = hBoxY + Math.round(126 * uScale);
    const sx = Math.round(210 * uScale);
    const sw = Math.round(18 * uScale);
    guideFragments.push(
      `    <g id="sheet-header">` +
        `<rect id="guide-zone-header" x="${outerPadX}" y="${hBoxY}" width="${hBoxW}" height="${headerH}" fill="#12161D" stroke="#2D3340" stroke-width="${Math.round(1.5 * uScale)}" />` +
        `<rect x="${outerPadX}" y="${hBoxY}" width="${hBoxW}" height="${Math.round(6 * uScale)}" fill="#8CC63F" />` +
        `<text x="${outerPadX + pad}" y="${hBoxY + Math.round(40 * uScale)}" fill="#FFFFFF" font-family="sans-serif" font-weight="bold" font-size="${Math.round(24 * uScale)}">MAHARIF TYPE ENGINEERING SHEET  |  ${escapeXmlAttr(manifest.projectName)} ${escapeXmlAttr(manifest.styleName)}  ·  ${escapeXmlAttr(manifest.masterLabel)}</text>` +
        `<text x="${outerPadX + pad}" y="${hBoxY + Math.round(69 * uScale)}" fill="#8CC63F" font-family="monospace" font-size="${Math.round(15 * uScale)}">${glyphs.length} Glyphs  ·  Single Sheet  ·  1pt = 1u  ·  UPM ${manifest.unitsPerEm}</text>` +
        `<text x="${outerPadX + pad}" y="${hBoxY + Math.round(96 * uScale)}" fill="#BEC8D6" font-family="monospace" font-size="${Math.round(13.5 * uScale)}">ASC ${signed(spec.ascender)}  |  CAP ${signed(spec.capHeight)}  |  BODY ${signed(spec.arabicBodyHeight)}  |  X-H ${signed(spec.xHeight)}  |  BASE 0  |  DESC ${signed(spec.descender)}  |  TOP MARK ${signed(spec.topMarkZoneBottom)}..${signed(spec.topMarkZoneTop)}  |  BOT MARK ${signed(spec.bottomMarkZoneBottom)}..${signed(spec.bottomMarkZoneTop)}</text>` +
        `<line x1="${outerPadX + pad}" y1="${hBoxY + Math.round(110 * uScale)}" x2="${outerPadX + hBoxW - pad}" y2="${hBoxY + Math.round(110 * uScale)}" stroke="#262C38" stroke-width="${Math.round(1 * uScale)}" />` +
        `<rect x="${outerPadX + pad}" y="${ly}" width="${sw}" height="${Math.round(4 * uScale)}" fill="#65A30D" /><text x="${outerPadX + pad + sw + Math.round(8 * uScale)}" y="${ly + Math.round(7 * uScale)}" fill="#BEC8D6" font-family="sans-serif" font-size="${Math.round(13 * uScale)}">Baseline (Y=0)</text>` +
        `<rect x="${outerPadX + pad + sx}" y="${ly}" width="${sw}" height="${Math.round(4 * uScale)}" fill="#3B82F6" /><text x="${outerPadX + pad + sx + sw + Math.round(8 * uScale)}" y="${ly + Math.round(7 * uScale)}" fill="#BEC8D6" font-family="sans-serif" font-size="${Math.round(13 * uScale)}">Arabic Body</text>` +
        `<rect x="${outerPadX + pad + sx * 2}" y="${ly}" width="${sw}" height="${Math.round(4 * uScale)}" fill="#D97706" /><text x="${outerPadX + pad + sx * 2 + sw + Math.round(8 * uScale)}" y="${ly + Math.round(7 * uScale)}" fill="#BEC8D6" font-family="sans-serif" font-size="${Math.round(13 * uScale)}">LSB / RSB Bearings</text>` +
        `<rect x="${outerPadX + pad + sx * 3.15}" y="${ly - Math.round(4 * uScale)}" width="${sw}" height="${Math.round(12 * uScale)}" fill="#DB2777" /><text x="${outerPadX + pad + sx * 3.15 + sw + Math.round(8 * uScale)}" y="${ly + Math.round(7 * uScale)}" fill="#BEC8D6" font-family="sans-serif" font-size="${Math.round(13 * uScale)}">Mark Zones &amp; Anchors</text>` +
        `<rect x="${outerPadX + pad + sx * 4.4}" y="${ly}" width="${sw}" height="${Math.round(4 * uScale)}" fill="#0891B2" /><text x="${outerPadX + pad + sx * 4.4 + sw + Math.round(8 * uScale)}" y="${ly + Math.round(7 * uScale)}" fill="#BEC8D6" font-family="sans-serif" font-size="${Math.round(13 * uScale)}">Arabic Joining (←)</text>` +
        `</g>`,
    );
  }

  const stepMinor = manifest.unitsPerEm >= 1600 ? 200 : 100;
  const stepMajor = stepMinor * 2;
  const showCap = Math.abs(spec.capHeight - spec.ascender) >= 20;
  const showXH = Math.abs(spec.xHeight - spec.arabicBodyHeight) >= 20;

  for (const cell of packed.cells) {
    const idx = cell.index;
    const glyph = glyphs[idx];
    const resolved = resolveMasterGlyphData(project, glyph, options.masterId, glyphsById);
    const cellW = cell.width;
    const cellX = outerPadX + cell.x;
    const cellY = outerPadTop + cell.y;
    const cardLeft = cellX - cardPad.left;
    const cardTop = cellY - cardPad.top;
    const cardW = cellW + cardPad.left + cardPad.right;
    const cardH = spec.height + cardPad.top + cardPad.bottom;
    const aw = Math.round(resolved.advanceWidth);
    const lsb = Math.round(resolved.leftSideBearing);
    const rsb = Math.round(resolved.rightSideBearing);
    const baselineY = cellY + spec.baselineFromTop;
    const ascY = baselineY - spec.ascender;
    const capY = baselineY - spec.capHeight;
    const descY = baselineY - spec.descender;
    const bodyY = baselineY - spec.arabicBodyHeight;
    const xhY = baselineY - spec.xHeight;
    const topMarkTopY = baselineY - spec.topMarkZoneTop;
    const topMarkBotY = baselineY - spec.topMarkZoneBottom;
    const botMarkTopY = baselineY - spec.bottomMarkZoneTop;
    const botMarkBotY = baselineY - spec.bottomMarkZoneBottom;

    if (options.includeGuideLabels) {
      const safeName = escapeXmlAttr(glyph.productionName);
      const parts: string[] = [];

      // Drafting card surround (marked guide-zone-* so svgSheetParser always reads guide-rect-*)
      parts.push(
        `<rect id="guide-zone-card-${safeName}" x="${cardLeft}" y="${cardTop}" width="${cardW}" height="${cardH}" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="${Math.round(1 * uScale)}" />`,
      );
      if (showRulers) {
        const hdrH = Math.round(52 * uScale);
        const ftrH = Math.round(28 * uScale);
        parts.push(
          `<rect id="guide-zone-hdr-${safeName}" x="${cardLeft}" y="${cardTop}" width="${cardW}" height="${hdrH}" fill="#141820" />`,
          `<rect id="guide-zone-ftr-${safeName}" x="${cardLeft}" y="${cardTop + cardH - ftrH}" width="${cardW}" height="${ftrH}" fill="#F1F5F9" stroke="#CBD5E1" stroke-width="${0.7 * uScale}" />`,
        );
      }

      // Canonical artboard frame rect (`id="guide-rect-<name>"`) for exact svgSheetParser recovery
      parts.push(
        `<rect id="guide-rect-${safeName}" x="${cellX}" y="${cellY}" width="${cellW}" height="${spec.height}" fill="#FFFFFF" stroke="#94A3B8" stroke-width="${Math.round(1 * uScale)}" />`,
      );

      if (showGrid) {
        const minFy = Math.ceil((spec.baselineFromTop - spec.height) / stepMinor) * stepMinor;
        const maxFy = Math.floor(spec.baselineFromTop / stepMinor) * stepMinor;
        for (let fy = minFy; fy <= maxFy; fy += stepMinor) {
          if (fy === 0) continue;
          const gy = baselineY - fy;
          parts.push(
            `<line x1="${cellX}" y1="${gy}" x2="${cellX + cellW}" y2="${gy}" stroke="#E2E8F0" stroke-width="${0.6 * uScale}" />`,
          );
        }
        for (let fx = stepMinor; fx < cellW; fx += stepMinor) {
          parts.push(
            `<line x1="${cellX + fx}" y1="${cellY}" x2="${cellX + fx}" y2="${cellY + spec.height}" stroke="#E2E8F0" stroke-width="${0.6 * uScale}" />`,
          );
        }
      }

      if (showRulers) {
        if (topMarkBotY > topMarkTopY) {
          parts.push(
            `<rect id="guide-zone-top-${safeName}" x="${cellX}" y="${topMarkTopY}" width="${cellW}" height="${topMarkBotY - topMarkTopY}" fill="#DB2777" fill-opacity="0.05" />`,
          );
        }
        if (botMarkBotY > botMarkTopY) {
          parts.push(
            `<rect id="guide-zone-bot-${safeName}" x="${cellX}" y="${botMarkTopY}" width="${cellW}" height="${botMarkBotY - botMarkTopY}" fill="#DB2777" fill-opacity="0.05" />`,
          );
        }

        const midX = cellX + cellW / 2;
        parts.push(
          `<line x1="${midX}" y1="${cellY}" x2="${midX}" y2="${cellY + spec.height}" stroke="#CBD5E1" stroke-width="${0.7 * uScale}" stroke-dasharray="4 8" />`,
        );
        if (glyph.form !== 'mark' && lsb > 0 && lsb < cellW) {
          const lx = cellX + lsb;
          parts.push(
            `<line x1="${lx}" y1="${cellY}" x2="${lx}" y2="${cellY + spec.height}" stroke="#D97706" stroke-width="${0.9 * uScale}" stroke-dasharray="10 6" />`,
            `<text x="${lx + Math.round(4 * uScale)}" y="${cellY + spec.height - Math.round(12 * uScale)}" fill="#D97706" font-family="monospace" font-size="${Math.round(11 * uScale)}">LSB</text>`,
          );
        }
        const rsbX = cellX + (aw - rsb);
        if (glyph.form !== 'mark' && rsb > 0 && rsbX > cellX + 10 && rsbX < cellX + cellW - 10) {
          parts.push(
            `<line x1="${rsbX}" y1="${cellY}" x2="${rsbX}" y2="${cellY + spec.height}" stroke="#D97706" stroke-width="${0.9 * uScale}" stroke-dasharray="10 6" />`,
            `<text x="${rsbX - Math.round(28 * uScale)}" y="${cellY + spec.height - Math.round(12 * uScale)}" fill="#D97706" font-family="monospace" font-size="${Math.round(11 * uScale)}">RSB</text>`,
          );
        }
      }

      // Named Horizontal Metric Lines
      parts.push(
        `<line id="guide-base-${safeName}" x1="${cellX}" y1="${baselineY}" x2="${cellX + cellW}" y2="${baselineY}" stroke="#65A30D" stroke-width="${Math.round(2 * uScale)}" />`,
        `<line x1="${cellX}" y1="${bodyY}" x2="${cellX + cellW}" y2="${bodyY}" stroke="#3B82F6" stroke-width="${0.95 * uScale}" stroke-dasharray="10 8" />`,
        `<line x1="${cellX}" y1="${ascY}" x2="${cellX + cellW}" y2="${ascY}" stroke="#64748B" stroke-width="${0.85 * uScale}" />`,
        `<line x1="${cellX}" y1="${descY}" x2="${cellX + cellW}" y2="${descY}" stroke="#64748B" stroke-width="${0.85 * uScale}" />`,
        `<line x1="${cellX}" y1="${topMarkTopY}" x2="${cellX + cellW}" y2="${topMarkTopY}" stroke="#DB2777" stroke-opacity="0.5" stroke-width="${0.7 * uScale}" stroke-dasharray="6 8" />`,
        `<line x1="${cellX}" y1="${botMarkBotY}" x2="${cellX + cellW}" y2="${botMarkBotY}" stroke="#DB2777" stroke-opacity="0.5" stroke-width="${0.7 * uScale}" stroke-dasharray="6 8" />`,
      );
      if (showCap) {
        parts.push(
          `<line x1="${cellX}" y1="${capY}" x2="${cellX + cellW}" y2="${capY}" stroke="#94A3B8" stroke-width="${0.7 * uScale}" stroke-dasharray="6 6" />`,
        );
      }
      if (showXH) {
        parts.push(
          `<line x1="${cellX}" y1="${xhY}" x2="${cellX + cellW}" y2="${xhY}" stroke="#94A3B8" stroke-width="${0.7 * uScale}" stroke-dasharray="4 6" />`,
        );
      }

      if (showRulers) {
        const tagX = cellX + cellW + Math.round(9 * uScale);
        const tagSz = Math.round(11 * uScale);
        parts.push(
          `<text x="${tagX}" y="${topMarkTopY + Math.round(4 * uScale)}" fill="#DB2777" font-family="monospace" font-size="${tagSz}">TM ${signed(spec.topMarkZoneTop)}</text>`,
          `<text x="${tagX}" y="${ascY + Math.round(4 * uScale)}" fill="#64748B" font-family="monospace" font-size="${tagSz}">ASC ${signed(spec.ascender)}</text>`,
          `<text x="${tagX}" y="${bodyY + Math.round(4 * uScale)}" fill="#3B82F6" font-family="monospace" font-size="${tagSz}">BODY ${signed(spec.arabicBodyHeight)}</text>`,
          `<text x="${tagX}" y="${baselineY + Math.round(4 * uScale)}" fill="#65A30D" font-family="monospace" font-size="${tagSz}">BASE 0</text>`,
          `<text x="${tagX}" y="${descY + Math.round(4 * uScale)}" fill="#64748B" font-family="monospace" font-size="${tagSz}">DESC ${signed(spec.descender)}</text>`,
          `<text x="${tagX}" y="${botMarkBotY + Math.round(4 * uScale)}" fill="#DB2777" font-family="monospace" font-size="${tagSz}">BM ${signed(spec.bottomMarkZoneBottom)}</text>`,
        );

        const yrX = cellX - Math.round(12 * uScale);
        const tickMin = Math.round(6 * uScale);
        const tickMaj = Math.round(11 * uScale);
        const rSz = Math.round(11 * uScale);
        parts.push(
          `<line x1="${yrX}" y1="${cellY}" x2="${yrX}" y2="${cellY + spec.height}" stroke="#64748B" stroke-width="${0.8 * uScale}" />`,
        );
        const minFy = Math.ceil((spec.baselineFromTop - spec.height) / stepMinor) * stepMinor;
        const maxFy = Math.floor(spec.baselineFromTop / stepMinor) * stepMinor;
        for (let fy = minFy; fy <= maxFy; fy += stepMinor) {
          const py = baselineY - fy;
          const isZero = fy === 0;
          const isMaj = fy % stepMajor === 0 || isZero;
          const tl = isMaj ? tickMaj : tickMin;
          parts.push(
            `<line x1="${yrX - tl}" y1="${py}" x2="${yrX}" y2="${py}" stroke="${isZero ? '#65A30D' : '#64748B'}" stroke-width="${(isZero ? 1.4 : 0.7) * uScale}" />`,
          );
          if (isMaj) {
            parts.push(
              `<text x="${yrX - tl - Math.round(5 * uScale)}" y="${py + Math.round(4 * uScale)}" text-anchor="end" fill="${isZero ? '#65A30D' : '#475569'}" font-family="monospace" font-size="${rSz}">${isZero ? '0' : signed(fy)}</text>`,
            );
          }
        }

        const xrY = cellY + spec.height + Math.round(10 * uScale);
        parts.push(
          `<line x1="${cellX}" y1="${xrY}" x2="${cellX + cellW}" y2="${xrY}" stroke="#64748B" stroke-width="${0.8 * uScale}" />`,
        );
        for (let fx = 0; fx <= cellW; fx += stepMinor) {
          const px = cellX + fx;
          const isMaj = fx % stepMajor === 0;
          const tl = isMaj ? tickMaj : tickMin;
          parts.push(
            `<line x1="${px}" y1="${xrY}" x2="${px}" y2="${xrY + tl}" stroke="#64748B" stroke-width="${0.7 * uScale}" />`,
          );
          if (isMaj && (cellW - fx >= stepMinor * 0.65 || fx === 0)) {
            parts.push(
              `<text x="${px}" y="${xrY + tl + Math.round(12 * uScale)}" text-anchor="middle" fill="#475569" font-family="monospace" font-size="${rSz}">${fx}</text>`,
            );
          }
        }
        parts.push(
          `<line x1="${cellX + cellW}" y1="${xrY}" x2="${cellX + cellW}" y2="${xrY + tickMaj}" stroke="#475569" stroke-width="${0.9 * uScale}" />`,
          `<text x="${cellX + cellW}" y="${xrY + tickMaj + Math.round(12 * uScale)}" text-anchor="end" fill="#475569" font-family="monospace" font-size="${rSz}">${Math.round(cellW)}</text>`,
        );

        const cSz = Math.round(16 * uScale);
        if (glyph.form === 'initial' || glyph.form === 'medial') {
          parts.push(
            `<line x1="${cellX - cSz}" y1="${baselineY}" x2="${cellX + Math.round(cSz * 0.3)}" y2="${baselineY}" stroke="#0891B2" stroke-width="${2 * uScale}" />`,
            `<text x="${cellX + Math.round(6 * uScale)}" y="${baselineY - Math.round(8 * uScale)}" fill="#0891B2" font-family="monospace" font-size="${tagSz}">← EXIT</text>`,
          );
        }
        if (glyph.form === 'final' || glyph.form === 'medial') {
          parts.push(
            `<line x1="${cellX + cellW - Math.round(cSz * 0.3)}" y1="${baselineY}" x2="${cellX + cellW + cSz}" y2="${baselineY}" stroke="#0891B2" stroke-width="${2 * uScale}" />`,
            `<text x="${cellX + cellW - Math.round(6 * uScale)}" y="${baselineY - Math.round(8 * uScale)}" text-anchor="end" fill="#0891B2" font-family="monospace" font-size="${tagSz}">IN ←</text>`,
          );
        }

        const idxStr = String(idx + 1).padStart(2, '0');
        const formTag = FORM_BADGES[glyph.form] ?? 'GLYPH';
        const uniStr = glyph.unicode ? ` · ${glyph.unicode}` : glyph.baseUnicode ? ` · ${glyph.baseUnicode}` : '';
        const featStr = glyph.openTypeFeature ? ` · ${glyph.openTypeFeature}` : '';
        const joinTxt = describeJoining(glyph.form, glyph.joiningType);
        const catTxt = CATEGORY_LABELS[glyph.category] ?? glyph.category;
        const ancNames = resolved.anchors.map((a) => a.name).join(',');

        parts.push(
          `<text x="${cardLeft + Math.round(12 * uScale)}" y="${cardTop + Math.round(23 * uScale)}" fill="#FFFFFF" font-family="monospace" font-weight="bold" font-size="${Math.round(14.5 * uScale)}">#${idxStr} ${safeName}</text>`,
          `<text x="${cardLeft + cardW - Math.round(12 * uScale)}" y="${cardTop + Math.round(23 * uScale)}" text-anchor="end" fill="#BEC8D6" font-family="sans-serif" font-size="${Math.round(14.5 * uScale)}">${escapeXmlAttr(glyph.arabicName)}</text>`,
          `<text x="${cardLeft + Math.round(12 * uScale)}" y="${cardTop + Math.round(42 * uScale)}" fill="#38BDF8" font-family="monospace" font-size="${Math.round(11 * uScale)}">${formTag}${escapeXmlAttr(uniStr)}${escapeXmlAttr(featStr)} · ${escapeXmlAttr(joinTxt)} · ${escapeXmlAttr(catTxt)}</text>`,
          `<text x="${cardLeft + Math.round(12 * uScale)}" y="${cardTop + cardH - Math.round(9 * uScale)}" fill="#334155" font-family="monospace" font-size="${Math.round(11.5 * uScale)}">AW:${aw}  LSB:${lsb}  RSB:${rsb}${ancNames ? `  · ${escapeXmlAttr(ancNames)}` : ''}</text>`,
        );

        if (options.includeAnchorLayer && resolved.anchors.length > 0) {
          for (const a of resolved.anchors) {
            const acx = Math.round(cellX + a.x);
            const acy = Math.round(baselineY - a.y);
            const cr = Math.round(18 * uScale);
            parts.push(
              `<line x1="${acx - cr}" y1="${acy}" x2="${acx + cr}" y2="${acy}" stroke="#DB2777" stroke-opacity="0.6" stroke-width="${0.9 * uScale}" />`,
              `<line x1="${acx}" y1="${acy - cr}" x2="${acx}" y2="${acy + cr}" stroke="#DB2777" stroke-opacity="0.6" stroke-width="${0.9 * uScale}" />`,
              `<text x="${acx + Math.round(14 * uScale)}" y="${acy + Math.round(4 * uScale)}" fill="#DB2777" font-family="monospace" font-size="${tagSz}">${escapeXmlAttr(a.name)} (${Math.round(a.x)},${Math.round(a.y)})</text>`,
            );
          }
        }
      } else {
        parts.push(
          `<text x="${cardLeft + Math.round(12 * uScale)}" y="${cardTop + Math.round(26 * uScale)}" fill="#0F172A" font-family="monospace" font-size="${Math.round(14 * uScale)}">#${String(idx + 1).padStart(2, '0')} ${safeName} [${aw}u]</text>`,
        );
      }

      guideFragments.push(`    <g id="guide-${safeName}">${parts.join('')}</g>`);
    }

    const svgDisplay = options.includeExistingOutlines
      ? resolveArtboardSvgDisplayPath(
          resolved.paths,
          spec.baselineFromTop,
          glyph.asset?.fillRule ?? 'nonzero',
        )
      : { d: '', fillRule: 'nonzero' as const };
    const pathEls = svgDisplay.d
      ? `<path d="${svgDisplay.d}" fill="#111827" fill-rule="${svgDisplay.fillRule}" />`
      : '';

    glyphFragments.push(
      `    <g id="maharif-cell-${escapeXmlAttr(glyph.productionName)}" ` +
        `data-maharif-glyph-id="${escapeXmlAttr(glyph.id)}" ` +
        `data-maharif-name="${escapeXmlAttr(glyph.productionName)}" ` +
        `data-cell-x="${cellX}" data-cell-y="${cellY}" ` +
        `data-cell-w="${cellW}" data-cell-h="${spec.height}" ` +
        `data-advance="${aw}" ` +
        `data-baseline-from-top="${spec.baselineFromTop}" ` +
        `transform="translate(${cellX}, ${cellY})">${pathEls}</g>`,
    );

    if (options.includeAnchorLayer && resolved.anchors.length > 0) {
      const circles = resolved.anchors
        .map((a) => {
          const cx = Math.round(cellX + a.x);
          const cy = Math.round(baselineY - a.y);
          return `<circle id="anchor-${escapeXmlAttr(glyph.productionName)}-${escapeXmlAttr(a.name)}" cx="${cx}" cy="${cy}" r="${Math.round(12 * uScale)}" fill="#DB2777" data-anchor-name="${escapeXmlAttr(a.name)}" data-maharif-glyph-id="${escapeXmlAttr(glyph.id)}" />`;
        })
        .join('');
      anchorFragments.push(
        `    <g id="anchors-${escapeXmlAttr(glyph.productionName)}" data-maharif-glyph-id="${escapeXmlAttr(glyph.id)}">${circles}</g>`,
      );
    }
  }

  const safeFamily = (project.metadata.familyName || 'MAHARIF_Font')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'MAHARIF_Font';

  const svgLines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetWidth}pt" height="${sheetHeight}pt" viewBox="0 0 ${sheetWidth} ${sheetHeight}" ` +
      `data-maharif-bridge="${BRIDGE_SCHEMA_ID}" ` +
      `data-project-id="${escapeXmlAttr(manifest.projectId)}" ` +
      `data-master-id="${escapeXmlAttr(manifest.masterId ?? '')}" ` +
      `data-upm="${manifest.unitsPerEm}" ` +
      `data-baseline-from-top="${spec.baselineFromTop}" ` +
      `data-artboard-height="${spec.height}">`,
    `  <g id="_MAHARIF_GUIDES">`,
    ...guideFragments,
    `  </g>`,
    `  <g id="_GLYPHS">`,
    ...glyphFragments,
    `  </g>`,
    ...(options.includeAnchorLayer
      ? [`  <g id="_ANCHORS">`, ...anchorFragments, `  </g>`]
      : []),
    `</svg>`,
    '',
  ];

  return {
    svgText: svgLines.join('\n'),
    filename: `${safeFamily}_MAHARIF_Sheet.svg`,
    manifest,
    glyphs,
    sheetWidth,
    sheetHeight,
  };
}
