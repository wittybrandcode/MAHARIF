import { makeDiamondDot, type SampleGlyphBlueprint } from './starterBlueprintTypes';

/**
 * Starter calligraphic blueprints for Lam, Meem, Noon, and Heh forms (1000 UPM).
 */
export const STARTER_LAM_HEH_BLUEPRINTS: Record<string, SampleGlyphBlueprint> = {
  // ─── Lam ────────────────────────────────────────────────────────────────
  lam: {
    advanceWidth: 480,
    topAnchor: { x: 340, y: 800 },
    bottomAnchor: { x: 240, y: -250 },
    strokes: [
      {
        pts: [
          { x: 375, y: 740, ho: [375, 420], type: 'smooth' },
          { x: 370, y: 20, hi: [372, 220], ho: [360, -145], type: 'smooth' },
          { x: 215, y: -145, hi: [315, -145], ho: [105, -145], type: 'smooth' },
          { x: 86, y: 120, hi: [76, -20], type: 'smooth' },
        ],
        width: 68,
        startCap: 'tarwis',
        endCap: 'taper',
      },
    ],
  },
  'lam.init': {
    advanceWidth: 300,
    topAnchor: { x: 185, y: 800 },
    bottomAnchor: { x: 150, y: -110 },
    strokes: [
      {
        pts: [
          { x: 205, y: 740, ho: [205, 440], type: 'smooth' },
          { x: 200, y: 66, hi: [202, 200], ho: [185, 36], type: 'smooth' },
          { x: 120, y: 36, hi: [165, 36], ho: [60, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 68,
        startCap: 'tarwis',
        endCap: 'flat',
      },
    ],
  },
  'lam.medi': {
    advanceWidth: 300,
    topAnchor: { x: 150, y: 800 },
    bottomAnchor: { x: 150, y: -110 },
    strokes: [
      {
        pts: [
          { x: 300, y: 36, type: 'corner' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'flat',
      },
      {
        pts: [
          { x: 155, y: 740, ho: [155, 460], type: 'smooth' },
          { x: 155, y: 40, hi: [155, 220], type: 'smooth' },
        ],
        width: 66,
        startCap: 'tarwis',
        endCap: 'flat',
      },
    ],
  },
  'lam.fina': {
    advanceWidth: 520,
    topAnchor: { x: 360, y: 800 },
    bottomAnchor: { x: 240, y: -250 },
    strokes: [
      {
        pts: [
          { x: 520, y: 36, ho: [450, 36], type: 'corner' },
          { x: 385, y: 68, hi: [415, 42], ho: [385, 340], type: 'smooth' },
          { x: 385, y: 740, hi: [385, 520], type: 'smooth' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'tarwis',
      },
      {
        pts: [
          { x: 382, y: 50, ho: [370, -145], type: 'smooth' },
          { x: 220, y: -145, hi: [315, -145], ho: [105, -145], type: 'smooth' },
          { x: 86, y: 120, hi: [76, -20], type: 'smooth' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'taper',
      },
    ],
  },

  // ─── Meem ───────────────────────────────────────────────────────────────
  meem: {
    advanceWidth: 440,
    topAnchor: { x: 230, y: 360 },
    bottomAnchor: { x: 200, y: -260 },
    strokes: [
      {
        pts: [
          { x: 210, y: 190, ho: [290, 260], type: 'smooth' },
          { x: 345, y: 150, hi: [350, 230], ho: [330, 50], type: 'smooth' },
          { x: 180, y: 40, hi: [260, 40], ho: [120, 40], type: 'smooth' },
          { x: 120, y: -200, hi: [120, -60], type: 'smooth' },
        ],
        width: 64,
        startCap: 'round',
        endCap: 'taper',
      },
    ],
  },
  'meem.init': {
    advanceWidth: 380,
    topAnchor: { x: 210, y: 360 },
    bottomAnchor: { x: 190, y: -110 },
    strokes: [
      {
        pts: [
          { x: 185, y: 55, ho: [280, 60], type: 'smooth' },
          { x: 255, y: 210, hi: [310, 170], ho: [180, 240], type: 'smooth' },
          { x: 135, y: 65, hi: [130, 145], ho: [80, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 62,
        startCap: 'round',
        endCap: 'flat',
      },
    ],
  },
  'meem.medi': {
    advanceWidth: 400,
    topAnchor: { x: 200, y: 360 },
    bottomAnchor: { x: 200, y: -110 },
    strokes: [
      {
        pts: [
          { x: 400, y: 36, type: 'corner' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 62,
        startCap: 'flat',
        endCap: 'flat',
      },
      {
        pts: [
          { x: 200, y: 44, ho: [280, 60], type: 'smooth' },
          { x: 200, y: 225, hi: [280, 215], ho: [120, 215], type: 'smooth' },
          { x: 200, y: 44, hi: [120, 60], type: 'smooth' },
        ],
        width: 54,
        closed: true,
        startCap: 'round',
        endCap: 'round',
      },
    ],
  },
  'meem.fina': {
    advanceWidth: 460,
    topAnchor: { x: 240, y: 360 },
    bottomAnchor: { x: 200, y: -260 },
    strokes: [
      {
        pts: [
          { x: 460, y: 36, ho: [380, 36], type: 'corner' },
          { x: 310, y: 170, hi: [350, 90], ho: [220, 230], type: 'smooth' },
          { x: 170, y: 55, hi: [180, 140], ho: [125, 20], type: 'smooth' },
          { x: 120, y: -200, hi: [120, -60], type: 'smooth' },
        ],
        width: 62,
        startCap: 'flat',
        endCap: 'taper',
      },
    ],
  },

  // ─── Noon ───────────────────────────────────────────────────────────────
  noon: {
    advanceWidth: 500,
    topAnchor: { x: 250, y: 420 },
    bottomAnchor: { x: 250, y: -250 },
    strokes: [
      {
        pts: [
          { x: 410, y: 220, ho: [418, 10], type: 'smooth' },
          { x: 245, y: -145, hi: [365, -145], ho: [115, -145], type: 'smooth' },
          { x: 86, y: 130, hi: [76, -10], type: 'smooth' },
        ],
        width: 68,
        startCap: 'chisel',
        endCap: 'taper',
      },
      makeDiamondDot(245, 220, 46),
    ],
  },
  'noon.init': {
    advanceWidth: 300,
    topAnchor: { x: 165, y: 450 },
    bottomAnchor: { x: 165, y: -110 },
    strokes: [
      {
        pts: [
          { x: 220, y: 220, ho: [218, 110], type: 'smooth' },
          { x: 160, y: 36, hi: [200, 44], ho: [105, 36], type: 'smooth' },
          { x: 0, y: 36, hi: [60, 36], type: 'corner' },
        ],
        width: 68,
        startCap: 'chisel',
        endCap: 'flat',
      },
      makeDiamondDot(170, 330, 44),
    ],
  },
  'noon.medi': {
    advanceWidth: 280,
    topAnchor: { x: 144, y: 450 },
    bottomAnchor: { x: 144, y: -110 },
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
      makeDiamondDot(144, 330, 44),
    ],
  },
  'noon.fina': {
    advanceWidth: 540,
    topAnchor: { x: 260, y: 420 },
    bottomAnchor: { x: 250, y: -250 },
    strokes: [
      {
        pts: [
          { x: 540, y: 36, ho: [470, 36], type: 'corner' },
          { x: 420, y: 175, hi: [450, 70], ho: [418, 0], type: 'smooth' },
          { x: 245, y: -145, hi: [365, -145], ho: [115, -145], type: 'smooth' },
          { x: 86, y: 130, hi: [76, -10], type: 'smooth' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'taper',
      },
      makeDiamondDot(245, 220, 46),
    ],
  },

  // ─── Heh ────────────────────────────────────────────────────────────────
  heh: {
    advanceWidth: 420,
    topAnchor: { x: 210, y: 440 },
    bottomAnchor: { x: 210, y: -110 },
    strokes: [
      {
        pts: [
          { x: 210, y: 36, ho: [320, 36], type: 'smooth' },
          { x: 210, y: 320, hi: [320, 290], ho: [100, 290], type: 'smooth' },
          { x: 210, y: 36, hi: [100, 36], type: 'smooth' },
        ],
        width: 62,
        closed: true,
        startCap: 'round',
        endCap: 'round',
      },
    ],
  },
  'heh.init': {
    advanceWidth: 420,
    topAnchor: { x: 220, y: 440 },
    bottomAnchor: { x: 210, y: -110 },
    strokes: [
      {
        pts: [
          { x: 220, y: 310, ho: [330, 270], type: 'smooth' },
          { x: 310, y: 80, hi: [350, 170], ho: [220, 36], type: 'smooth' },
          { x: 0, y: 36, hi: [110, 36], type: 'corner' },
        ],
        width: 64,
        startCap: 'chisel',
        endCap: 'flat',
      },
      {
        pts: [
          { x: 215, y: 65, ho: [275, 95], type: 'smooth' },
          { x: 215, y: 225, hi: [275, 210], ho: [155, 210], type: 'smooth' },
          { x: 215, y: 65, hi: [155, 95], type: 'smooth' },
        ],
        width: 48,
        closed: true,
        startCap: 'round',
        endCap: 'round',
      },
    ],
  },
  'heh.medi': {
    advanceWidth: 420,
    topAnchor: { x: 210, y: 420 },
    bottomAnchor: { x: 210, y: -220 },
    strokes: [
      {
        pts: [
          { x: 420, y: 36, type: 'corner' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 62,
        startCap: 'flat',
        endCap: 'flat',
      },
      {
        pts: [
          { x: 210, y: 46, ho: [305, 66], type: 'smooth' },
          { x: 210, y: 255, hi: [305, 240], ho: [115, 240], type: 'smooth' },
          { x: 210, y: 46, hi: [115, 66], type: 'smooth' },
        ],
        width: 44,
        closed: true,
        startCap: 'round',
        endCap: 'round',
      },
      {
        pts: [
          { x: 210, y: 26, ho: [295, -10], type: 'smooth' },
          { x: 210, y: -150, hi: [295, -138], ho: [125, -138], type: 'smooth' },
          { x: 210, y: 26, hi: [125, -10], type: 'smooth' },
        ],
        width: 42,
        closed: true,
        startCap: 'round',
        endCap: 'round',
      },
    ],
  },
  'heh.fina': {
    advanceWidth: 440,
    topAnchor: { x: 200, y: 440 },
    bottomAnchor: { x: 200, y: -110 },
    strokes: [
      {
        pts: [
          { x: 440, y: 36, ho: [350, 36], type: 'corner' },
          { x: 295, y: 80, hi: [330, 44], ho: [295, 290], type: 'smooth' },
          { x: 185, y: 325, hi: [265, 325], ho: [100, 305], type: 'smooth' },
          { x: 120, y: 120, hi: [95, 210], ho: [165, 36], type: 'smooth' },
          { x: 295, y: 66, hi: [245, 36], type: 'smooth' },
        ],
        width: 62,
        startCap: 'flat',
        endCap: 'round',
      },
    ],
  },
};
