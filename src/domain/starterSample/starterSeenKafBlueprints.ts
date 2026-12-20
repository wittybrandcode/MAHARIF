import { makeDiamondDot, type SampleGlyphBlueprint } from './starterBlueprintTypes';

/**
 * Starter calligraphic blueprints for Seen, Feh, and Kaf forms (1000 UPM).
 */
export const STARTER_SEEN_KAF_BLUEPRINTS: Record<string, SampleGlyphBlueprint> = {
  // ─── Seen ───────────────────────────────────────────────────────────────
  seen: {
    advanceWidth: 780,
    topAnchor: { x: 460, y: 360 },
    bottomAnchor: { x: 260, y: -250 },
    strokes: [
      {
        pts: [
          { x: 700, y: 210, type: 'corner' },
          { x: 650, y: 46, hi: [690, 70], ho: [610, 40], type: 'smooth' },
          { x: 580, y: 190, hi: [590, 90], ho: [560, 70], type: 'corner' },
          { x: 520, y: 46, hi: [550, 40], ho: [480, 40], type: 'smooth' },
          { x: 440, y: 190, hi: [450, 80], ho: [430, 20], type: 'corner' },
          { x: 250, y: -140, hi: [410, -140], ho: [110, -140], type: 'smooth' },
          { x: 86, y: 110, hi: [76, -30], type: 'smooth' },
        ],
        width: 64,
        startCap: 'chisel',
        endCap: 'taper',
      },
    ],
  },
  'seen.init': {
    advanceWidth: 560,
    topAnchor: { x: 310, y: 360 },
    bottomAnchor: { x: 310, y: -110 },
    strokes: [
      {
        pts: [
          { x: 490, y: 210, type: 'corner' },
          { x: 430, y: 44, hi: [470, 56], ho: [380, 40], type: 'smooth' },
          { x: 350, y: 196, hi: [365, 86], ho: [335, 70], type: 'corner' },
          { x: 280, y: 44, hi: [310, 40], ho: [240, 40], type: 'smooth' },
          { x: 205, y: 186, hi: [220, 86], ho: [190, 62], type: 'corner' },
          { x: 140, y: 36, hi: [170, 36], ho: [80, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 62,
        startCap: 'chisel',
        endCap: 'flat',
      },
    ],
  },
  'seen.medi': {
    advanceWidth: 580,
    topAnchor: { x: 290, y: 360 },
    bottomAnchor: { x: 290, y: -110 },
    strokes: [
      {
        pts: [
          { x: 580, y: 36, ho: [530, 36], type: 'corner' },
          { x: 480, y: 196, hi: [500, 80], ho: [465, 70], type: 'corner' },
          { x: 410, y: 44, hi: [440, 40], ho: [370, 40], type: 'smooth' },
          { x: 335, y: 192, hi: [350, 80], ho: [320, 70], type: 'corner' },
          { x: 265, y: 44, hi: [295, 40], ho: [225, 40], type: 'smooth' },
          { x: 190, y: 182, hi: [205, 80], ho: [175, 60], type: 'corner' },
          { x: 130, y: 36, hi: [160, 36], ho: [70, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 62,
        startCap: 'flat',
        endCap: 'flat',
      },
    ],
  },
  'seen.fina': {
    advanceWidth: 800,
    topAnchor: { x: 470, y: 360 },
    bottomAnchor: { x: 250, y: -250 },
    strokes: [
      {
        pts: [
          { x: 800, y: 36, ho: [740, 36], type: 'corner' },
          { x: 690, y: 196, hi: [715, 76], ho: [675, 70], type: 'corner' },
          { x: 625, y: 46, hi: [655, 40], ho: [585, 40], type: 'smooth' },
          { x: 550, y: 190, hi: [565, 80], ho: [535, 70], type: 'corner' },
          { x: 490, y: 46, hi: [520, 40], ho: [450, 40], type: 'smooth' },
          { x: 425, y: 186, hi: [435, 76], ho: [418, 20], type: 'corner' },
          { x: 245, y: -140, hi: [400, -140], ho: [110, -140], type: 'smooth' },
          { x: 86, y: 110, hi: [76, -30], type: 'smooth' },
        ],
        width: 62,
        startCap: 'flat',
        endCap: 'taper',
      },
    ],
  },

  // ─── Feh ────────────────────────────────────────────────────────────────
  feh: {
    advanceWidth: 680,
    topAnchor: { x: 520, y: 560 },
    bottomAnchor: { x: 340, y: -110 },
    strokes: [
      {
        pts: [
          { x: 540, y: 190, ho: [610, 220], type: 'smooth' },
          { x: 530, y: 330, hi: [610, 320], ho: [455, 330], type: 'smooth' },
          { x: 460, y: 210, hi: [450, 270], ho: [560, 175], type: 'smooth' },
          { x: 585, y: 140, hi: [588, 185], ho: [575, 42], type: 'smooth' },
          { x: 340, y: 36, hi: [490, 36], ho: [180, 36], type: 'smooth' },
          { x: 92, y: 196, hi: [104, 96], type: 'smooth' },
        ],
        width: 64,
        startCap: 'round',
        endCap: 'taper',
      },
      makeDiamondDot(525, 445, 44),
    ],
  },
  'feh.init': {
    advanceWidth: 380,
    topAnchor: { x: 210, y: 560 },
    bottomAnchor: { x: 190, y: -110 },
    strokes: [
      {
        pts: [
          { x: 220, y: 190, ho: [290, 220], type: 'smooth' },
          { x: 210, y: 325, hi: [290, 315], ho: [140, 325], type: 'smooth' },
          { x: 145, y: 205, hi: [135, 265], ho: [240, 170], type: 'smooth' },
          { x: 268, y: 120, hi: [272, 165], ho: [255, 36], type: 'smooth' },
          { x: 150, y: 36, hi: [215, 36], ho: [80, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 62,
        startCap: 'round',
        endCap: 'flat',
      },
      makeDiamondDot(210, 440, 44),
    ],
  },
  'feh.medi': {
    advanceWidth: 400,
    topAnchor: { x: 200, y: 550 },
    bottomAnchor: { x: 200, y: -110 },
    strokes: [
      {
        pts: [
          { x: 400, y: 36, ho: [310, 36], type: 'corner' },
          { x: 225, y: 36, hi: [280, 36], ho: [120, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 64,
        startCap: 'flat',
        endCap: 'flat',
      },
      {
        pts: [
          { x: 200, y: 50, ho: [280, 70], type: 'smooth' },
          { x: 200, y: 290, hi: [280, 270], ho: [120, 270], type: 'smooth' },
          { x: 200, y: 50, hi: [120, 70], type: 'smooth' },
        ],
        width: 56,
        closed: true,
        startCap: 'round',
        endCap: 'round',
      },
      makeDiamondDot(200, 420, 44),
    ],
  },
  'feh.fina': {
    advanceWidth: 700,
    topAnchor: { x: 540, y: 560 },
    bottomAnchor: { x: 340, y: -110 },
    strokes: [
      {
        pts: [
          { x: 700, y: 36, ho: [640, 36], type: 'corner' },
          { x: 590, y: 120, hi: [625, 48], ho: [615, 290], type: 'smooth' },
          { x: 525, y: 325, hi: [590, 325], ho: [455, 325], type: 'smooth' },
          { x: 465, y: 205, hi: [455, 265], ho: [560, 170], type: 'smooth' },
          { x: 582, y: 120, hi: [586, 165], ho: [565, 36], type: 'smooth' },
          { x: 340, y: 36, hi: [490, 36], ho: [180, 36], type: 'smooth' },
          { x: 92, y: 196, hi: [104, 96], type: 'smooth' },
        ],
        width: 62,
        startCap: 'flat',
        endCap: 'taper',
      },
      makeDiamondDot(525, 440, 44),
    ],
  },

  // ─── Kaf ────────────────────────────────────────────────────────────────
  kaf: {
    advanceWidth: 660,
    topAnchor: { x: 350, y: 780 },
    bottomAnchor: { x: 340, y: -110 },
    strokes: [
      {
        pts: [
          { x: 560, y: 720, ho: [560, 450], type: 'smooth' },
          { x: 550, y: 76, hi: [558, 220], ho: [520, 36], type: 'smooth' },
          { x: 330, y: 36, hi: [460, 36], ho: [180, 36], type: 'smooth' },
          { x: 96, y: 196, hi: [106, 96], type: 'smooth' },
        ],
        width: 68,
        startCap: 'tarwis',
        endCap: 'taper',
      },
      {
        pts: [
          { x: 420, y: 490, ho: [360, 460], type: 'smooth' },
          { x: 270, y: 360, hi: [330, 400], ho: [360, 340], type: 'corner' },
          { x: 390, y: 240, hi: [390, 300], type: 'smooth' },
        ],
        width: 46,
        startCap: 'chisel',
        endCap: 'taper',
      },
    ],
  },
  'kaf.init': {
    advanceWidth: 460,
    topAnchor: { x: 260, y: 760 },
    bottomAnchor: { x: 230, y: -110 },
    strokes: [
      {
        pts: [
          { x: 380, y: 540, ho: [300, 480], type: 'smooth' },
          { x: 165, y: 360, hi: [240, 420], ho: [260, 290], type: 'corner' },
          { x: 315, y: 170, hi: [325, 250], ho: [300, 42], type: 'smooth' },
          { x: 180, y: 36, hi: [260, 36], ho: [90, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 64,
        startCap: 'chisel',
        endCap: 'flat',
      },
      {
        pts: [
          { x: 405, y: 690, type: 'corner' },
          { x: 190, y: 520, type: 'corner' },
        ],
        width: 54,
        startCap: 'chisel',
        endCap: 'chisel',
      },
    ],
  },
  'kaf.medi': {
    advanceWidth: 480,
    topAnchor: { x: 260, y: 760 },
    bottomAnchor: { x: 240, y: -110 },
    strokes: [
      {
        pts: [
          { x: 480, y: 36, ho: [380, 36], type: 'corner' },
          { x: 290, y: 36, hi: [350, 36], ho: [320, 150], type: 'smooth' },
          { x: 220, y: 340, hi: [300, 260], ho: [190, 260], type: 'corner' },
          { x: 160, y: 36, hi: [195, 110], ho: [80, 36], type: 'smooth' },
          { x: 0, y: 36, type: 'corner' },
        ],
        width: 62,
        startCap: 'flat',
        endCap: 'flat',
      },
      {
        pts: [
          { x: 390, y: 680, type: 'corner' },
          { x: 175, y: 500, type: 'corner' },
        ],
        width: 54,
        startCap: 'chisel',
        endCap: 'chisel',
      },
    ],
  },
  'kaf.fina': {
    advanceWidth: 680,
    topAnchor: { x: 360, y: 780 },
    bottomAnchor: { x: 340, y: -110 },
    strokes: [
      {
        pts: [
          { x: 680, y: 36, ho: [610, 36], type: 'corner' },
          { x: 565, y: 76, hi: [595, 42], ho: [565, 320], type: 'smooth' },
          { x: 565, y: 720, hi: [565, 520], type: 'smooth' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'tarwis',
      },
      {
        pts: [
          { x: 560, y: 46, ho: [460, 36], type: 'smooth' },
          { x: 320, y: 36, hi: [430, 36], ho: [180, 36], type: 'smooth' },
          { x: 96, y: 196, hi: [106, 96], type: 'smooth' },
        ],
        width: 66,
        startCap: 'flat',
        endCap: 'taper',
      },
      {
        pts: [
          { x: 420, y: 490, ho: [360, 460], type: 'smooth' },
          { x: 270, y: 360, hi: [330, 400], ho: [360, 340], type: 'corner' },
          { x: 390, y: 240, hi: [390, 300], type: 'smooth' },
        ],
        width: 46,
        startCap: 'chisel',
        endCap: 'taper',
      },
    ],
  },
};
