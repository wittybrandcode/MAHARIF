import { makeDiamondDot, type SampleGlyphBlueprint } from './starterBlueprintTypes';

/**
 * Starter calligraphic blueprints for Alef, Beh, Teh, Hah, Dal, and Reh forms (1000 UPM).
 */
export const STARTER_ALEF_REH_BLUEPRINTS: Record<string, SampleGlyphBlueprint> = {
  // ─── Alef ───────────────────────────────────────────────────────────────
  alef: {
    advanceWidth: 260,
    topAnchor: { x: 130, y: 800 },
    bottomAnchor: { x: 130, y: -90 },
    strokes: [
      {
        pts: [
          { x: 140, y: 740, ho: [136, 520], type: 'smooth' },
          { x: 128, y: 20, hi: [132, 240], type: 'smooth' },
        ],
        width: 72,
        startCap: 'tarwis',
        endCap: 'chisel',
      },
    ],
  },
  'alef.fina': {
    advanceWidth: 320,
    topAnchor: { x: 160, y: 800 },
    bottomAnchor: { x: 160, y: -90 },
    strokes: [
      {
        pts: [
          { x: 320, y: 36, ho: [230, 36], type: 'smooth' },
          { x: 170, y: 40, hi: [215, 36], ho: [152, 85], type: 'smooth' },
          { x: 158, y: 740, hi: [158, 480], type: 'smooth' },
        ],
        width: 70,
        startCap: 'flat',
        endCap: 'tarwis',
      },
    ],
  },

  // ─── Beh / Teh / Noon tooth family ──────────────────────────────────────
  beh: {
    advanceWidth: 680,
    topAnchor: { x: 340, y: 340 },
    bottomAnchor: { x: 340, y: -230 },
    strokes: [
      {
        pts: [
          { x: 590, y: 220, ho: [588, 100], type: 'smooth' },
          { x: 350, y: 36, hi: [500, 36], ho: [190, 36], type: 'smooth' },
          { x: 92, y: 200, hi: [104, 96], type: 'smooth' },
        ],
        width: 70,
        startCap: 'chisel',
        endCap: 'taper',
      },
      makeDiamondDot(340, -110, 46),
    ],
  },
  'beh.init': {
    advanceWidth: 300,
    topAnchor: { x: 160, y: 340 },
    bottomAnchor: { x: 160, y: -220 },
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
      makeDiamondDot(160, -110, 44),
    ],
  },
  'beh.medi': {
    advanceWidth: 280,
    topAnchor: { x: 140, y: 340 },
    bottomAnchor: { x: 140, y: -220 },
    strokes: [
      {
        pts: [
          { x: 280, y: 36, ho: [220, 36], type: 'corner' },
          { x: 144, y: 36, hi: [190, 36], ho: [96, 36], type: 'smooth' },
          { x: 0, y: 36, hi: [60, 36], type: 'corner' },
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
      makeDiamondDot(144, -110, 44),
    ],
  },
  'beh.fina': {
    advanceWidth: 680,
    topAnchor: { x: 340, y: 340 },
    bottomAnchor: { x: 340, y: -230 },
    strokes: [
      {
        pts: [
          { x: 680, y: 36, ho: [630, 36], type: 'corner' },
          { x: 560, y: 180, hi: [600, 68], ho: [548, 80], type: 'smooth' },
          { x: 340, y: 36, hi: [470, 36], ho: [190, 36], type: 'smooth' },
          { x: 92, y: 200, hi: [104, 96], type: 'smooth' },
        ],
        width: 68,
        startCap: 'flat',
        endCap: 'taper',
      },
      makeDiamondDot(340, -110, 46),
    ],
  },

  // ─── Teh ────────────────────────────────────────────────────────────────
  teh: {
    advanceWidth: 680,
    topAnchor: { x: 340, y: 420 },
    bottomAnchor: { x: 340, y: -110 },
    strokes: [
      {
        pts: [
          { x: 590, y: 220, ho: [588, 100], type: 'smooth' },
          { x: 350, y: 36, hi: [500, 36], ho: [190, 36], type: 'smooth' },
          { x: 92, y: 200, hi: [104, 96], type: 'smooth' },
        ],
        width: 70,
        startCap: 'chisel',
        endCap: 'taper',
      },
      makeDiamondDot(300, 260, 42),
      makeDiamondDot(390, 260, 42),
    ],
  },
  'teh.init': {
    advanceWidth: 300,
    topAnchor: { x: 160, y: 450 },
    bottomAnchor: { x: 160, y: -110 },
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
      makeDiamondDot(128, 330, 40),
      makeDiamondDot(210, 330, 40),
    ],
  },
  'teh.medi': {
    advanceWidth: 280,
    topAnchor: { x: 140, y: 450 },
    bottomAnchor: { x: 140, y: -110 },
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
      makeDiamondDot(108, 330, 40),
      makeDiamondDot(188, 330, 40),
    ],
  },
  'teh.fina': {
    advanceWidth: 680,
    topAnchor: { x: 340, y: 420 },
    bottomAnchor: { x: 340, y: -110 },
    strokes: [
      {
        pts: [
          { x: 680, y: 36, ho: [630, 36], type: 'corner' },
          { x: 560, y: 180, hi: [600, 68], ho: [548, 80], type: 'smooth' },
          { x: 340, y: 36, hi: [470, 36], ho: [190, 36], type: 'smooth' },
          { x: 92, y: 200, hi: [104, 96], type: 'smooth' },
        ],
        width: 68,
        startCap: 'flat',
        endCap: 'taper',
      },
      makeDiamondDot(300, 260, 42),
      makeDiamondDot(390, 260, 42),
    ],
  },

  // ─── Hah ────────────────────────────────────────────────────────────────
  hah: {
    advanceWidth: 560,
    topAnchor: { x: 280, y: 440 },
    bottomAnchor: { x: 280, y: -260 },
    strokes: [
      {
        pts: [
          { x: 140, y: 260, ho: [220, 340], type: 'smooth' },
          { x: 460, y: 260, hi: [350, 330], ho: [300, 210], type: 'corner' },
          { x: 130, y: -10, hi: [160, 140], ho: [110, -170], type: 'smooth' },
          { x: 420, y: -160, hi: [240, -210], type: 'smooth' },
        ],
        width: 68,
        startCap: 'chisel',
        endCap: 'taper',
      },
    ],
  },
  'hah.init': {
    advanceWidth: 480,
    topAnchor: { x: 250, y: 420 },
    bottomAnchor: { x: 250, y: -110 },
    strokes: [
      {
        pts: [
          { x: 110, y: 240, ho: [190, 320], type: 'smooth' },
          { x: 400, y: 230, hi: [310, 310], ho: [260, 140], type: 'corner' },
          { x: 170, y: 36, hi: [240, 44], ho: [90, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 66,
        startCap: 'chisel',
        endCap: 'flat',
      },
    ],
  },
  'hah.medi': {
    advanceWidth: 500,
    topAnchor: { x: 250, y: 420 },
    bottomAnchor: { x: 250, y: -110 },
    strokes: [
      {
        pts: [
          { x: 500, y: 36, ho: [430, 36], type: 'corner' },
          { x: 370, y: 220, hi: [420, 130], ho: [270, 300], type: 'smooth' },
          { x: 140, y: 230, hi: [210, 290], ho: [220, 120], type: 'corner' },
          { x: 140, y: 36, hi: [190, 36], ho: [70, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 64,
        startCap: 'flat',
        endCap: 'flat',
      },
    ],
  },
  'hah.fina': {
    advanceWidth: 580,
    topAnchor: { x: 290, y: 440 },
    bottomAnchor: { x: 290, y: -260 },
    strokes: [
      {
        pts: [
          { x: 580, y: 36, ho: [500, 36], type: 'corner' },
          { x: 430, y: 240, hi: [480, 140], ho: [300, 320], type: 'smooth' },
          { x: 140, y: -10, hi: [180, 150], ho: [110, -170], type: 'smooth' },
          { x: 430, y: -160, hi: [250, -210], type: 'smooth' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'taper',
      },
    ],
  },

  // ─── Dal ────────────────────────────────────────────────────────────────
  dal: {
    advanceWidth: 420,
    topAnchor: { x: 220, y: 440 },
    bottomAnchor: { x: 220, y: -110 },
    strokes: [
      {
        pts: [
          { x: 190, y: 340, ho: [310, 280], type: 'smooth' },
          { x: 330, y: 120, hi: [350, 220], ho: [310, 36], type: 'smooth' },
          { x: 86, y: 36, hi: [200, 24], type: 'smooth' },
        ],
        width: 68,
        startCap: 'chisel',
        endCap: 'taper',
      },
    ],
  },
  'dal.fina': {
    advanceWidth: 460,
    topAnchor: { x: 230, y: 440 },
    bottomAnchor: { x: 230, y: -110 },
    strokes: [
      {
        pts: [
          { x: 460, y: 36, ho: [390, 36], type: 'corner' },
          { x: 330, y: 150, hi: [370, 56], ho: [320, 260], type: 'smooth' },
          { x: 210, y: 340, hi: [280, 310], ho: [310, 240], type: 'corner' },
          { x: 300, y: 56, hi: [326, 130], ho: [220, 32], type: 'smooth' },
          { x: 86, y: 42, hi: [170, 32], type: 'smooth' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'taper',
      },
    ],
  },

  // ─── Reh ────────────────────────────────────────────────────────────────
  reh: {
    advanceWidth: 380,
    topAnchor: { x: 240, y: 360 },
    bottomAnchor: { x: 190, y: -260 },
    strokes: [
      {
        pts: [
          { x: 300, y: 230, ho: [310, 80], type: 'smooth' },
          { x: 230, y: -40, hi: [280, 10], ho: [180, -140], type: 'smooth' },
          { x: 56, y: -170, hi: [120, -180], type: 'smooth' },
        ],
        width: 68,
        startCap: 'chisel',
        endCap: 'taper',
      },
    ],
  },
  'reh.fina': {
    advanceWidth: 420,
    topAnchor: { x: 270, y: 360 },
    bottomAnchor: { x: 210, y: -260 },
    strokes: [
      {
        pts: [
          { x: 420, y: 36, ho: [340, 36], type: 'corner' },
          { x: 310, y: 46, hi: [350, 40], ho: [275, -60], type: 'smooth' },
          { x: 195, y: -120, hi: [240, -70], ho: [140, -168], type: 'smooth' },
          { x: 56, y: -176, hi: [110, -180], type: 'smooth' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'taper',
      },
    ],
  },
};
