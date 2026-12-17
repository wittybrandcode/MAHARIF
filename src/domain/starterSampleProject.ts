import { getCoveragePresetConfig } from './arabicInventory';
import { computePathDataBounds } from './componentResolver';
import {
  analyzeGlyphWinding,
  parseSubpaths,
  prepareNormalizedPathsForFontExport,
  serializeSubpaths,
  type PathSegment,
} from './pathGeometry';
import { createFontProject } from './projectFactory';
import type {
  Anchor,
  FontProject,
  GlyphDefinition,
  LiveSpineNode,
  LiveSpineStroke,
  SpineCapStyle,
} from './types';
import {
  insertMissingExtremaOnPaths,
  removeMicroContoursFromPaths,
} from './validation/geometryInspector';
import { syncGlyphAssetLiveSpines } from './vector/liveSpineSync';
import { unionNormalizedPaths } from './vector/vectorBooleanOps';

export const SAMPLE_DEMO_FAMILY_NAME = 'Maharif Starter';
export const SAMPLE_DEMO_STYLE_NAME = 'Regular';

interface SamplePointSpec {
  x: number;
  y: number;
  hi?: [number, number];
  ho?: [number, number];
  type?: 'corner' | 'smooth' | 'symmetric';
}

interface SampleStrokeSpec {
  pts: SamplePointSpec[];
  width?: number;
  nibAngleDeg?: number;
  nibMinRatio?: number;
  startCap?: SpineCapStyle;
  endCap?: SpineCapStyle;
  widthMode?: 'calligraphic' | 'perpendicular';
  closed?: boolean;
}

interface SampleGlyphBlueprint {
  advanceWidth: number;
  strokes: SampleStrokeSpec[];
  topAnchor?: { x: number; y: number };
  bottomAnchor?: { x: number; y: number };
  markAnchor?: { anchorClass: 'mark_top' | 'mark_bottom'; x: number; y: number };
}

function makeDiamondDot(cx: number, cy: number, size = 34): SampleStrokeSpec {
  const half = Math.round(size * 0.55);
  return {
    pts: [
      { x: cx - half, y: cy + Math.round(half * 0.25), type: 'corner' },
      { x: cx + half, y: cy - Math.round(half * 0.25), type: 'corner' },
    ],
    width: size,
    nibAngleDeg: 38,
    nibMinRatio: 0.72,
    startCap: 'chisel',
    endCap: 'chisel',
    widthMode: 'calligraphic',
  };
}

function buildLiveSpine(
  glyphKey: string,
  index: number,
  spec: SampleStrokeSpec,
): LiveSpineStroke {
  const rawNodes: LiveSpineNode[] = spec.pts.map((p, idx) => ({
    id: `${glyphKey}_sp${index}_n${idx}`,
    x: p.x,
    y: p.y,
    handleIn: p.hi ? { x: p.hi[0], y: p.hi[1] } : null,
    handleOut: p.ho ? { x: p.ho[0], y: p.ho[1] } : null,
    nodeType: p.type ?? (p.hi || p.ho ? 'smooth' : 'corner'),
  }));

  // Collapse coincident closing node on closed loops so no zero-length degenerate closing segment is produced
  const nodes = [...rawNodes];
  if (spec.closed && nodes.length >= 3) {
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (Math.hypot(last.x - first.x, last.y - first.y) < 1e-3) {
      nodes[0] = {
        ...first,
        handleIn: first.handleIn ?? last.handleIn,
      };
      nodes.pop();
    }
  }

  const width = spec.width ?? 68;
  const half = Math.round(width / 2);

  return {
    id: `${glyphKey}_spine_${index}`,
    name: `${glyphKey} stroke ${index + 1}`,
    nodes,
    closed: spec.closed ?? false,
    mode: spec.widthMode ?? 'calligraphic',
    baseWidth: width,
    baseAngleDeg: spec.nibAngleDeg ?? 38,
    baseContrast: spec.nibMinRatio ?? 0.34,
    startCap: spec.startCap ?? 'chisel',
    endCap: spec.endCap ?? 'chisel',
    fitTolerance: 2,
    visible: true,
    locked: false,
    exportable: true,
    widthStops: [
      { id: `${glyphKey}_sp${index}_w0`, position: 0, widthLeft: half, widthRight: half },
      { id: `${glyphKey}_sp${index}_w1`, position: 1, widthLeft: half, widthRight: half },
    ],
  };
}

/**
 * Curated calligraphic Arabic blueprints (1000 UPM, baseline=0, ascender=820, descender=-260).
 * Covers enough connected positional forms, diacritics, and Lam-Alef ligatures to type
 * authentic Arabic proof words ("سلام", "محارف", "نور", "بسم", "كتاب", "لا") right away.
 */
const SAMPLE_GLYPH_BLUEPRINTS: Record<string, SampleGlyphBlueprint> = {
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

function roundExpandedPathsToIntegers(paths: string[]): string[] {
  return paths.map((d) => {
    const parsed = parseSubpaths(d);
    if (parsed.length === 0) return d;
    const rounded = parsed.map((sp) => ({
      startX: Math.round(sp.startX),
      startY: Math.round(sp.startY),
      closed: sp.closed,
      segments: sp.segments.map((seg): PathSegment => {
        if (seg.type === 'L') return { type: 'L', x: Math.round(seg.x), y: Math.round(seg.y) };
        if (seg.type === 'Q') {
          return {
            type: 'Q',
            cx: Math.round(seg.cx),
            cy: Math.round(seg.cy),
            x: Math.round(seg.x),
            y: Math.round(seg.y),
          };
        }
        return {
          type: 'C',
          x1: Math.round(seg.x1),
          y1: Math.round(seg.y1),
          x2: Math.round(seg.x2),
          y2: Math.round(seg.y2),
          x: Math.round(seg.x),
          y: Math.round(seg.y),
        };
      }),
    }));
    return serializeSubpaths(rounded);
  });
}

function polishStarterExpandedOutline(paths: string[]): string[] {
  if (paths.length === 0) return paths;
  let working = paths;

  // Merge overlapping multi-stroke contours cleanly while preserving liveSpines for non-destructive editing
  const windingBefore = analyzeGlyphWinding(working);
  const overlapBefore = windingBefore.overlappingContourCount + windingBefore.selfIntersectingCount;
  if (overlapBefore > 0) {
    const merged = unionNormalizedPaths(working);
    if (merged.normalizedPathData.length > 0) {
      const windingAfter = analyzeGlyphWinding(merged.normalizedPathData);
      const overlapAfter = windingAfter.overlappingContourCount + windingAfter.selfIntersectingCount;
      if (overlapAfter < overlapBefore) {
        working = merged.normalizedPathData;
      }
    }
  }

  const microRemoved = removeMicroContoursFromPaths(working);
  if (microRemoved.removedCount > 0 && microRemoved.normalizedPathData.length > 0) {
    working = microRemoved.normalizedPathData;
  }

  for (let pass = 0; pass < 2; pass += 1) {
    const extrema = insertMissingExtremaOnPaths(working);
    if (extrema.addedExtremaCount > 0 && extrema.normalizedPathData.length > 0) {
      working = roundExpandedPathsToIntegers(extrema.normalizedPathData);
    } else {
      working = roundExpandedPathsToIntegers(working);
      break;
    }
  }

  const prepared = prepareNormalizedPathsForFontExport(working);
  if (prepared.normalizedPathData.length > 0) {
    working = roundExpandedPathsToIntegers(prepared.normalizedPathData);
  }
  return working;
}

function applyBlueprintToGlyph(glyph: GlyphDefinition, bp: SampleGlyphBlueprint): GlyphDefinition {
  const spines = bp.strokes.map((spec, idx) => buildLiveSpine(glyph.productionName, idx, spec));
  const synced = syncGlyphAssetLiveSpines(glyph, spines);
  const anchors: Anchor[] = [];

  if (bp.topAnchor) {
    anchors.push({
      id: `${glyph.id}_anc_top`,
      name: 'top',
      anchorClass: 'top',
      x: bp.topAnchor.x,
      y: bp.topAnchor.y,
    });
  }
  if (bp.bottomAnchor) {
    anchors.push({
      id: `${glyph.id}_anc_bottom`,
      name: 'bottom',
      anchorClass: 'bottom',
      x: bp.bottomAnchor.x,
      y: bp.bottomAnchor.y,
    });
  }
  if (bp.markAnchor) {
    anchors.push({
      id: `${glyph.id}_anc_${bp.markAnchor.anchorClass}`,
      name: bp.markAnchor.anchorClass === 'mark_top' ? '_top' : '_bottom',
      anchorClass: bp.markAnchor.anchorClass,
      x: bp.markAnchor.x,
      y: bp.markAnchor.y,
    });
  }

  let polishedAsset = synced.asset;
  let nextLsb = synced.metrics.leftSideBearing;
  let nextRsb = synced.metrics.rightSideBearing;

  if (polishedAsset && polishedAsset.normalizedPathData.length > 0) {
    const cleanPaths = polishStarterExpandedOutline(polishedAsset.normalizedPathData);
    const cleanBounds = computePathDataBounds(cleanPaths) ?? polishedAsset.boundsInFontUnits;
    polishedAsset = {
      ...polishedAsset,
      normalizedPathData: cleanPaths,
      fillRule: 'nonzero',
      boundsInFontUnits: cleanBounds,
      warnings: [],
    };
    nextLsb = Math.round(cleanBounds.minX);
    nextRsb = Math.round(bp.advanceWidth - cleanBounds.maxX);
  }

  return {
    ...glyph,
    required: true,
    status: 'ready',
    asset: polishedAsset,
    metrics: {
      ...synced.metrics,
      advanceWidth: bp.advanceWidth,
      leftSideBearing: nextLsb,
      rightSideBearing: nextRsb,
    },
    anchors,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Creates a ready-to-explore Arabic Starter Sample project populated with genuine
 * editable Live Spine calligraphic outlines, mark anchors, Lam-Alef ligatures,
 * and kerning pairs so designers can edit, preview with HarfBuzz, and export
 * working OTF/TTF/WOFF2 binaries immediately.
 */
export function createSampleDemoFontProject(): FontProject {
  const coverage = getCoveragePresetConfig('standard_arabic');
  coverage.diacritics = true;
  coverage.ligatures = true;
  coverage.punctuation = true;

  const project = createFontProject({
    familyName: SAMPLE_DEMO_FAMILY_NAME,
    styleName: SAMPLE_DEMO_STYLE_NAME,
    designer: 'MAHARIF Studio',
    foundry: 'MAHARIF',
    version: '1.000',
    unitsPerEm: 1000,
    coverage,
  });

  project.metadata.description =
    'Interactive Arabic starter typeface featuring editable Live Spine outlines, positional forms, Lam-Alef ligatures, mark anchors, and kerning pairs. Try typing "سلام محارف نور كتاب لا" in Shaping & Preview or export OTF/TTF immediately.';
  project.metadata.license = 'SIL Open Font License 1.1 (Sample)';

  project.glyphs = project.glyphs.map((glyph) => {
    const bp = SAMPLE_GLYPH_BLUEPRINTS[glyph.productionName];
    if (!bp) {
      if (glyph.productionName === 'space') {
        return {
          ...glyph,
          required: true,
          status: 'ready',
          metrics: { ...glyph.metrics, advanceWidth: 260 },
        };
      }
      // Keep undrawn showcase slots open for 1-Click Sibling Generation without blocking starter export
      return {
        ...glyph,
        required: false,
      };
    }
    return applyBlueprintToGlyph(glyph, bp);
  });

  project.kerningPairs = [
    { id: 'kern_sample_1', rightGlyph: 'reh', leftGlyph: 'alef', value: -36 },
    { id: 'kern_sample_2', rightGlyph: 'waw', leftGlyph: 'alef', value: -30 },
    { id: 'kern_sample_3', rightGlyph: 'dal', leftGlyph: 'alef', value: -24 },
  ];

  return project;
}

export const SAMPLE_DEMO_GLYPH_NAMES = Object.keys(SAMPLE_GLYPH_BLUEPRINTS);
