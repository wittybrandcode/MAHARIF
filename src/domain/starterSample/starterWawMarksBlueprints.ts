import { makeDiamondDot, type SampleGlyphBlueprint } from './starterBlueprintTypes';

/**
 * Starter calligraphic blueprints for Waw, Yeh, Lam-Alef ligatures, Diacritics, and Punctuation (1000 UPM).
 */
export const STARTER_WAW_MARKS_BLUEPRINTS: Record<string, SampleGlyphBlueprint> = {
  // ─── Waw ────────────────────────────────────────────────────────────────
  waw: {
    advanceWidth: 420,
    topAnchor: { x: 265, y: 450 },
    bottomAnchor: { x: 190, y: -260 },
    strokes: [
      {
        pts: [
          { x: 255, y: 120, ho: [335, 145], type: 'smooth' },
          { x: 255, y: 300, hi: [335, 290], ho: [175, 290], type: 'smooth' },
          { x: 180, y: 175, hi: [170, 235], ho: [265, 130], type: 'smooth' },
          { x: 315, y: 115, hi: [320, 155], ho: [305, -60], type: 'smooth' },
          { x: 195, y: -125, hi: [265, -75], ho: [135, -170], type: 'smooth' },
          { x: 56, y: -175, hi: [105, -180], type: 'smooth' },
        ],
        width: 64,
        startCap: 'round',
        endCap: 'taper',
      },
    ],
  },
  'waw.fina': {
    advanceWidth: 460,
    topAnchor: { x: 270, y: 450 },
    bottomAnchor: { x: 200, y: -260 },
    strokes: [
      {
        pts: [
          { x: 460, y: 36, ho: [380, 36], type: 'corner' },
          { x: 325, y: 115, hi: [355, 55], ho: [345, 285], type: 'smooth' },
          { x: 260, y: 300, hi: [325, 300], ho: [185, 295], type: 'smooth' },
          { x: 185, y: 175, hi: [175, 235], ho: [265, 130], type: 'smooth' },
          { x: 315, y: 115, hi: [320, 155], ho: [305, -60], type: 'smooth' },
          { x: 195, y: -125, hi: [265, -75], ho: [135, -170], type: 'smooth' },
          { x: 56, y: -175, hi: [105, -180], type: 'smooth' },
        ],
        width: 62,
        startCap: 'flat',
        endCap: 'taper',
      },
    ],
  },

  // ─── Yeh ────────────────────────────────────────────────────────────────
  yeh: {
    advanceWidth: 560,
    topAnchor: { x: 300, y: 360 },
    bottomAnchor: { x: 280, y: -270 },
    strokes: [
      {
        pts: [
          { x: 450, y: 200, ho: [360, 260], type: 'smooth' },
          { x: 325, y: 110, hi: [330, 180], ho: [435, 90], type: 'corner' },
          { x: 430, y: -40, hi: [455, 40], ho: [390, -155], type: 'smooth' },
          { x: 235, y: -155, hi: [335, -155], ho: [110, -155], type: 'smooth' },
          { x: 86, y: 95, hi: [76, -30], type: 'smooth' },
        ],
        width: 64,
        startCap: 'chisel',
        endCap: 'taper',
      },
      makeDiamondDot(225, -245, 42),
      makeDiamondDot(315, -245, 42),
    ],
  },
  'yeh.init': {
    advanceWidth: 300,
    topAnchor: { x: 160, y: 340 },
    bottomAnchor: { x: 160, y: -230 },
    strokes: [
      {
        pts: [
          { x: 220, y: 220, ho: [218, 110], type: 'smooth' },
          { x: 160, y: 36, hi: [200, 44], ho: [105, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 68,
        startCap: 'chisel',
        endCap: 'flat',
      },
      makeDiamondDot(125, -110, 40),
      makeDiamondDot(205, -110, 40),
    ],
  },
  'yeh.medi': {
    advanceWidth: 280,
    topAnchor: { x: 144, y: 340 },
    bottomAnchor: { x: 144, y: -230 },
    strokes: [
      {
        pts: [
          { x: 280, y: 36, type: 'corner' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'flat',
      },
      {
        pts: [
          { x: 144, y: 210, type: 'corner' },
          { x: 144, y: 40, type: 'corner' },
        ],
        width: 58,
        startCap: 'chisel',
        endCap: 'flat',
      },
      makeDiamondDot(108, -110, 40),
      makeDiamondDot(188, -110, 40),
    ],
  },
  'yeh.fina': {
    advanceWidth: 580,
    topAnchor: { x: 300, y: 340 },
    bottomAnchor: { x: 280, y: -270 },
    strokes: [
      {
        pts: [
          { x: 580, y: 36, ho: [510, 36], type: 'corner' },
          { x: 430, y: 80, hi: [470, 56], ho: [430, -155], type: 'smooth' },
          { x: 235, y: -155, hi: [335, -155], ho: [110, -155], type: 'smooth' },
          { x: 86, y: 95, hi: [76, -30], type: 'smooth' },
        ],
        width: 64,
        startCap: 'flat',
        endCap: 'taper',
      },
      makeDiamondDot(225, -245, 42),
      makeDiamondDot(315, -245, 42),
    ],
  },

  // ─── Mandatory Lam-Alef Ligatures ───────────────────────────────────────
  lam_alef: {
    advanceWidth: 560,
    topAnchor: { x: 280, y: 800 },
    bottomAnchor: { x: 280, y: -110 },
    strokes: [
      {
        pts: [
          { x: 440, y: 740, ho: [435, 450], type: 'smooth' },
          { x: 340, y: 170, hi: [410, 320], ho: [280, 40], type: 'smooth' },
          { x: 110, y: 36, hi: [200, 36], type: 'smooth' },
        ],
        width: 68,
        startCap: 'tarwis',
        endCap: 'chisel',
      },
      {
        pts: [
          { x: 155, y: 720, ho: [185, 480], type: 'smooth' },
          { x: 380, y: 40, hi: [290, 200], ho: [240, 36], type: 'smooth' },
          { x: 120, y: 36, type: 'corner' },
        ],
        width: 66,
        startCap: 'tarwis',
        endCap: 'flat',
      },
    ],
  },
  'lam_alef.fina': {
    advanceWidth: 620,
    topAnchor: { x: 300, y: 800 },
    bottomAnchor: { x: 300, y: -110 },
    strokes: [
      {
        pts: [
          { x: 620, y: 36, ho: [540, 36], type: 'corner' },
          { x: 455, y: 110, hi: [495, 46], ho: [455, 380], type: 'smooth' },
          { x: 455, y: 740, hi: [455, 540], type: 'smooth' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'tarwis',
      },
      {
        pts: [
          { x: 452, y: 150, ho: [340, 44], type: 'smooth' },
          { x: 110, y: 36, hi: [220, 36], type: 'smooth' },
        ],
        width: 66,
        startCap: 'round',
        endCap: 'chisel',
      },
      {
        pts: [
          { x: 165, y: 720, ho: [200, 480], type: 'smooth' },
          { x: 390, y: 40, hi: [305, 200], ho: [240, 36], type: 'smooth' },
          { x: 125, y: 36, type: 'corner' },
        ],
        width: 64,
        startCap: 'tarwis',
        endCap: 'flat',
      },
    ],
  },

  // ─── Diacritic Marks (zero advance width + mark anchors) ────────────────
  fatha: {
    advanceWidth: 0,
    markAnchor: { anchorClass: 'mark_top', x: 0, y: 540 },
    strokes: [
      {
        pts: [
          { x: 92, y: 620, type: 'corner' },
          { x: -92, y: 545, type: 'corner' },
        ],
        width: 46,
        startCap: 'chisel',
        endCap: 'taper',
      },
    ],
  },
  kasra: {
    advanceWidth: 0,
    markAnchor: { anchorClass: 'mark_bottom', x: 0, y: -120 },
    strokes: [
      {
        pts: [
          { x: 92, y: -125, type: 'corner' },
          { x: -92, y: -200, type: 'corner' },
        ],
        width: 46,
        startCap: 'chisel',
        endCap: 'taper',
      },
    ],
  },
  damma: {
    advanceWidth: 0,
    markAnchor: { anchorClass: 'mark_top', x: 0, y: 530 },
    strokes: [
      {
        pts: [
          { x: 10, y: 635, ho: [75, 650], type: 'smooth' },
          { x: 15, y: 715, hi: [75, 710], ho: [-45, 715], type: 'smooth' },
          { x: -35, y: 650, hi: [-45, 680], ho: [45, 635], type: 'smooth' },
          { x: 45, y: 605, hi: [55, 625], ho: [30, 545], type: 'smooth' },
          { x: -72, y: 535, hi: [-20, 535], type: 'smooth' },
        ],
        width: 38,
        startCap: 'round',
        endCap: 'taper',
      },
    ],
  },
  sukun: {
    advanceWidth: 0,
    markAnchor: { anchorClass: 'mark_top', x: 0, y: 540 },
    strokes: [
      {
        pts: [
          { x: 0, y: 575, ho: [62, 575], type: 'smooth' },
          { x: 0, y: 695, hi: [62, 695], ho: [-62, 695], type: 'smooth' },
          { x: 0, y: 575, hi: [-62, 575], type: 'smooth' },
        ],
        width: 34,
        closed: true,
        startCap: 'round',
        endCap: 'round',
      },
    ],
  },
  shadda: {
    advanceWidth: 0,
    markAnchor: { anchorClass: 'mark_top', x: 0, y: 540 },
    topAnchor: { x: 0, y: 725 },
    strokes: [
      {
        pts: [
          { x: 88, y: 668, ho: [88, 608], type: 'smooth' },
          { x: 44, y: 576, hi: [70, 576], ho: [18, 576], type: 'smooth' },
          { x: 0, y: 656, hi: [6, 610], ho: [-6, 610], type: 'corner' },
          { x: -44, y: 576, hi: [-18, 576], ho: [-70, 576], type: 'smooth' },
          { x: -88, y: 668, hi: [-88, 608], type: 'smooth' },
        ],
        width: 34,
        startCap: 'round',
        endCap: 'round',
      },
    ],
  },

  // ─── Punctuation & Tatweel ──────────────────────────────────────────────
  tatweel: {
    advanceWidth: 260,
    topAnchor: { x: 130, y: 240 },
    bottomAnchor: { x: 130, y: -110 },
    strokes: [
      {
        pts: [
          { x: 260, y: 36, type: 'corner' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'flat',
      },
    ],
  },
  period: {
    advanceWidth: 220,
    strokes: [makeDiamondDot(110, 56, 56)],
  },
  commaArabic: {
    advanceWidth: 240,
    strokes: [
      {
        pts: [
          { x: 120, y: 60, ho: [165, 110], type: 'smooth' },
          { x: 110, y: 195, hi: [160, 175], type: 'smooth' },
        ],
        width: 52,
        startCap: 'chisel',
        endCap: 'taper',
      },
    ],
  },
};
