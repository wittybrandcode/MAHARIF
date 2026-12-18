import type { FontMetrics } from '../types';
import type {
  FontMaster,
  NamedVariationInstance,
  VariableFontConfig,
  VariationAxis,
} from './variableTypes';

export const VARIATION_AXIS_TAG_REGEX = /^[\x20-\x7e]{4}$/;

export const DEFAULT_WGHT_AXIS: VariationAxis = {
  tag: 'wght',
  nameEn: 'Weight',
  nameAr: 'الوزن',
  minValue: 300,
  defaultValue: 400,
  maxValue: 900,
};

export const DEFAULT_CNTR_AXIS: VariationAxis = {
  tag: 'CNTR',
  nameEn: 'Contrast',
  nameAr: 'تباين القلم',
  minValue: 0,
  defaultValue: 50,
  maxValue: 100,
};

export const DEFAULT_WGHT_INSTANCES: readonly NamedVariationInstance[] = [
  {
    id: 'inst_light',
    nameEn: 'Light',
    nameAr: 'خفيف',
    postScriptSuffix: 'Light',
    coordinates: { wght: 300 },
    weightClass: 300,
  },
  {
    id: 'inst_regular',
    nameEn: 'Regular',
    nameAr: 'عادي',
    postScriptSuffix: 'Regular',
    coordinates: { wght: 400 },
    weightClass: 400,
    isDefault: true,
  },
  {
    id: 'inst_medium',
    nameEn: 'Medium',
    nameAr: 'متوسط',
    postScriptSuffix: 'Medium',
    coordinates: { wght: 500 },
    weightClass: 500,
  },
  {
    id: 'inst_semibold',
    nameEn: 'SemiBold',
    nameAr: 'نصف عريض',
    postScriptSuffix: 'SemiBold',
    coordinates: { wght: 600 },
    weightClass: 600,
  },
  {
    id: 'inst_bold',
    nameEn: 'Bold',
    nameAr: 'عريض',
    postScriptSuffix: 'Bold',
    coordinates: { wght: 700 },
    weightClass: 700,
  },
  {
    id: 'inst_black',
    nameEn: 'Black',
    nameAr: 'سميك جداً',
    postScriptSuffix: 'Black',
    coordinates: { wght: 900 },
    weightClass: 900,
  },
] as const;

export const DEFAULT_MASTER_IDS = {
  light: 'master_wght_300',
  regular: 'master_wght_400',
  bold: 'master_wght_700',
  black: 'master_wght_900',
} as const;

export const CONTRAST_MASTER_IDS = {
  monoline: 'master_wght_400_cntr_0',
  highContrast: 'master_wght_400_cntr_100',
  lightMonoline: 'master_wght_300_cntr_0',
  lightHighContrast: 'master_wght_300_cntr_100',
  blackMonoline: 'master_wght_900_cntr_0',
  blackHighContrast: 'master_wght_900_cntr_100',
} as const;

/** Calligraphic nib thin/thick ratio targets for the CNTR (0..100) axis. */
export const CONTRAST_AXIS_NIB_RATIOS = {
  monoline: 0.96,
  highContrast: 0.1,
} as const;

export const DEFAULT_WGHT_CNTR_INSTANCES: readonly NamedVariationInstance[] = [
  {
    id: 'inst_light',
    nameEn: 'Light',
    nameAr: 'خفيف',
    postScriptSuffix: 'Light',
    coordinates: { wght: 300, CNTR: 50 },
    weightClass: 300,
  },
  {
    id: 'inst_regular',
    nameEn: 'Regular',
    nameAr: 'عادي',
    postScriptSuffix: 'Regular',
    coordinates: { wght: 400, CNTR: 50 },
    weightClass: 400,
    isDefault: true,
  },
  {
    id: 'inst_medium',
    nameEn: 'Medium',
    nameAr: 'متوسط',
    postScriptSuffix: 'Medium',
    coordinates: { wght: 500, CNTR: 50 },
    weightClass: 500,
  },
  {
    id: 'inst_semibold',
    nameEn: 'SemiBold',
    nameAr: 'نصف عريض',
    postScriptSuffix: 'SemiBold',
    coordinates: { wght: 600, CNTR: 50 },
    weightClass: 600,
  },
  {
    id: 'inst_bold',
    nameEn: 'Bold',
    nameAr: 'عريض',
    postScriptSuffix: 'Bold',
    coordinates: { wght: 700, CNTR: 50 },
    weightClass: 700,
  },
  {
    id: 'inst_black',
    nameEn: 'Black',
    nameAr: 'سميك جداً',
    postScriptSuffix: 'Black',
    coordinates: { wght: 900, CNTR: 50 },
    weightClass: 900,
  },
  {
    id: 'inst_monoline',
    nameEn: 'Monoline',
    nameAr: 'أحادي السماكة',
    postScriptSuffix: 'Monoline',
    coordinates: { wght: 400, CNTR: 0 },
    weightClass: 400,
  },
  {
    id: 'inst_high_contrast',
    nameEn: 'High Contrast',
    nameAr: 'تباين عالٍ',
    postScriptSuffix: 'HighContrast',
    coordinates: { wght: 400, CNTR: 100 },
    weightClass: 400,
  },
  {
    id: 'inst_bold_monoline',
    nameEn: 'Bold Monoline',
    nameAr: 'عريض أحادي',
    postScriptSuffix: 'BoldMonoline',
    coordinates: { wght: 700, CNTR: 0 },
    weightClass: 700,
  },
  {
    id: 'inst_bold_high_contrast',
    nameEn: 'Bold High Contrast',
    nameAr: 'عريض بتباين عالٍ',
    postScriptSuffix: 'BoldHighContrast',
    coordinates: { wght: 700, CNTR: 100 },
    weightClass: 700,
  },
] as const;

export function hasContrastAxis(config: VariableFontConfig | undefined | null): boolean {
  return Boolean(config?.axes.some((a) => a.tag === 'CNTR'));
}

/**
 * Creates a clean 1-axis (`wght`: 300..900) 4-master DesignSpace aligned with
 * MAHARIF's Live Variable Spine weight multipliers (`0.72 / 1.00 / 1.38 / 1.62`).
 */
export function createDefaultWeightVariableConfig(
  baseMetrics: FontMetrics,
  enabled = true,
): VariableFontConfig {
  const cloneMetrics = (): FontMetrics => ({ ...baseMetrics });

  const masters: FontMaster[] = [
    {
      id: DEFAULT_MASTER_IDS.light,
      nameEn: 'Light',
      nameAr: 'خفيف',
      location: { wght: 300 },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 0.72,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: DEFAULT_MASTER_IDS.regular,
      nameEn: 'Regular',
      nameAr: 'عادي',
      location: { wght: 400 },
      isDefault: true,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 1.0,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: DEFAULT_MASTER_IDS.bold,
      nameEn: 'Bold',
      nameAr: 'عريض',
      location: { wght: 700 },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 1.38,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: DEFAULT_MASTER_IDS.black,
      nameEn: 'Black',
      nameAr: 'سميك جداً',
      location: { wght: 900 },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 1.62,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
  ];

  return {
    enabled,
    axes: [{ ...DEFAULT_WGHT_AXIS }],
    masters,
    instances: DEFAULT_WGHT_INSTANCES.map((inst) => ({
      ...inst,
      coordinates: { ...inst.coordinates },
    })),
    activeMasterId: DEFAULT_MASTER_IDS.regular,
    previewCoordinates: { wght: DEFAULT_WGHT_AXIS.defaultValue },
  };
}

/**
 * Creates a full 2-axis (`wght`: 300..900 × `CNTR`: 0..100) 10-master DesignSpace
 * with 4 on-axis Weight masters, 2 on-axis Qalam Contrast masters, and 4 corner masters
 * so bilinear `(Weight × Contrast)` interpolation stays exact across all extremes.
 */
export function createWeightAndContrastVariableConfig(
  baseMetrics: FontMetrics,
  enabled = true,
): VariableFontConfig {
  const cloneMetrics = (): FontMetrics => ({ ...baseMetrics });
  const cDef = DEFAULT_CNTR_AXIS.defaultValue;

  const masters: FontMaster[] = [
    {
      id: DEFAULT_MASTER_IDS.light,
      nameEn: 'Light',
      nameAr: 'خفيف',
      location: { wght: 300, CNTR: cDef },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 0.72,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: DEFAULT_MASTER_IDS.regular,
      nameEn: 'Regular',
      nameAr: 'عادي',
      location: { wght: 400, CNTR: cDef },
      isDefault: true,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 1.0,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: DEFAULT_MASTER_IDS.bold,
      nameEn: 'Bold',
      nameAr: 'عريض',
      location: { wght: 700, CNTR: cDef },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 1.38,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: DEFAULT_MASTER_IDS.black,
      nameEn: 'Black',
      nameAr: 'سميك جداً',
      location: { wght: 900, CNTR: cDef },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 1.62,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: CONTRAST_MASTER_IDS.monoline,
      nameEn: 'Monoline',
      nameAr: 'أحادي السماكة',
      location: { wght: 400, CNTR: 0 },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 1.0,
      spineContrastOverride: CONTRAST_AXIS_NIB_RATIOS.monoline,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: CONTRAST_MASTER_IDS.highContrast,
      nameEn: 'High Contrast',
      nameAr: 'تباين عالٍ',
      location: { wght: 400, CNTR: 100 },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 1.0,
      spineContrastOverride: CONTRAST_AXIS_NIB_RATIOS.highContrast,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: CONTRAST_MASTER_IDS.lightMonoline,
      nameEn: 'Light Mono',
      nameAr: 'خفيف أحادي',
      location: { wght: 300, CNTR: 0 },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 0.72,
      spineContrastOverride: CONTRAST_AXIS_NIB_RATIOS.monoline,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: CONTRAST_MASTER_IDS.lightHighContrast,
      nameEn: 'Light Contrast',
      nameAr: 'خفيف متباين',
      location: { wght: 300, CNTR: 100 },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 0.72,
      spineContrastOverride: CONTRAST_AXIS_NIB_RATIOS.highContrast,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: CONTRAST_MASTER_IDS.blackMonoline,
      nameEn: 'Black Mono',
      nameAr: 'سميك أحادي',
      location: { wght: 900, CNTR: 0 },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 1.62,
      spineContrastOverride: CONTRAST_AXIS_NIB_RATIOS.monoline,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
    {
      id: CONTRAST_MASTER_IDS.blackHighContrast,
      nameEn: 'Black Contrast',
      nameAr: 'سميك متباين',
      location: { wght: 900, CNTR: 100 },
      isDefault: false,
      sourceMode: 'auto_spine',
      spineWeightMultiplier: 1.62,
      spineContrastOverride: CONTRAST_AXIS_NIB_RATIOS.highContrast,
      metrics: cloneMetrics(),
      glyphLayers: {},
      kerningDeltas: {},
    },
  ];

  return {
    enabled,
    axes: [{ ...DEFAULT_WGHT_AXIS }, { ...DEFAULT_CNTR_AXIS }],
    masters,
    instances: DEFAULT_WGHT_CNTR_INSTANCES.map((inst) => ({
      ...inst,
      coordinates: { ...inst.coordinates },
    })),
    activeMasterId: DEFAULT_MASTER_IDS.regular,
    previewCoordinates: {
      wght: DEFAULT_WGHT_AXIS.defaultValue,
      CNTR: DEFAULT_CNTR_AXIS.defaultValue,
    },
  };
}

/**
 * Cleanly upgrades an existing VariableFontConfig to include the `CNTR` Qalam Contrast axis
 * (with corner masters) or downgrades it back to 1-axis `wght`, preserving existing
 * `manual_override` master layers on shared weight masters.
 */
export function toggleContrastAxisInVariableConfig(
  existing: VariableFontConfig | undefined | null,
  baseMetrics: FontMetrics,
  enableContrast: boolean,
): VariableFontConfig {
  if (!existing) {
    return enableContrast
      ? createWeightAndContrastVariableConfig(baseMetrics, true)
      : createDefaultWeightVariableConfig(baseMetrics, true);
  }

  const template = enableContrast
    ? createWeightAndContrastVariableConfig(baseMetrics, existing.enabled)
    : createDefaultWeightVariableConfig(baseMetrics, existing.enabled);

  const existingById = new Map(existing.masters.map((m) => [m.id, m]));
  const mergedMasters = template.masters.map((tmplMaster) => {
    const prev = existingById.get(tmplMaster.id);
    if (!prev) return tmplMaster;
    return {
      ...tmplMaster,
      sourceMode: prev.sourceMode,
      glyphLayers: structuredClone(prev.glyphLayers),
      kerningDeltas: prev.kerningDeltas ? { ...prev.kerningDeltas } : {},
    };
  });

  const validActiveMasterId =
    existing.activeMasterId && mergedMasters.some((m) => m.id === existing.activeMasterId)
      ? existing.activeMasterId
      : DEFAULT_MASTER_IDS.regular;

  const previewCoordinates: Record<string, number> = {
    wght: existing.previewCoordinates?.wght ?? DEFAULT_WGHT_AXIS.defaultValue,
  };
  if (enableContrast) {
    previewCoordinates.CNTR = existing.previewCoordinates?.CNTR ?? DEFAULT_CNTR_AXIS.defaultValue;
  }

  return {
    ...template,
    enabled: true,
    masters: mergedMasters,
    activeMasterId: validActiveMasterId,
    previewCoordinates,
  };
}

/**
 * Clamps and completes a location coordinate map against declared axes.
 */
export function normalizeLocationForAxes(
  location: Record<string, number> | undefined | null,
  axes: readonly VariationAxis[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const axis of axes) {
    const raw = location && typeof location[axis.tag] === 'number' ? location[axis.tag] : axis.defaultValue;
    const safe = Number.isFinite(raw) ? raw : axis.defaultValue;
    out[axis.tag] = Math.max(axis.minValue, Math.min(axis.maxValue, safe));
  }
  return out;
}

export function getDefaultMaster(config: VariableFontConfig | undefined | null): FontMaster | null {
  if (!config || config.masters.length === 0) return null;
  return config.masters.find((m) => m.isDefault) ?? config.masters[0] ?? null;
}

export function getActiveMaster(config: VariableFontConfig | undefined | null): FontMaster | null {
  if (!config || config.masters.length === 0) return null;
  if (config.activeMasterId) {
    const found = config.masters.find((m) => m.id === config.activeMasterId);
    if (found) return found;
  }
  return getDefaultMaster(config);
}

export function buildLocationKey(
  location: Record<string, number>,
  axes: readonly VariationAxis[],
): string {
  return axes
    .map((axis) => {
      const val = location[axis.tag] ?? axis.defaultValue;
      return `${axis.tag}=${Math.round(val * 1000) / 1000}`;
    })
    .join(';');
}

export interface VariableDesignSpaceValidationResult {
  ok: boolean;
  errors: string[];
}

/**
 * Validates OpenType DesignSpace invariants required before interpolation or compilation.
 */
export function validateVariableFontConfig(
  config: VariableFontConfig,
): VariableDesignSpaceValidationResult {
  const errors: string[] = [];
  const axisTags = new Set<string>();

  for (const axis of config.axes) {
    if (!VARIATION_AXIS_TAG_REGEX.test(axis.tag)) {
      errors.push(`Invalid axis tag "${axis.tag}": must be 4 printable ASCII characters.`);
    }
    if (axisTags.has(axis.tag)) {
      errors.push(`Duplicate variation axis tag "${axis.tag}".`);
    }
    axisTags.add(axis.tag);

    if (!(axis.minValue <= axis.defaultValue && axis.defaultValue <= axis.maxValue)) {
      errors.push(
        `Axis "${axis.tag}" bounds must satisfy min (${axis.minValue}) <= default (${axis.defaultValue}) <= max (${axis.maxValue}).`,
      );
    }
    if (axis.minValue >= axis.maxValue) {
      errors.push(`Axis "${axis.tag}" must have minValue < maxValue.`);
    }

    if (axis.axisMap && axis.axisMap.length > 0) {
      for (let i = 1; i < axis.axisMap.length; i += 1) {
        if (axis.axisMap[i].userValue <= axis.axisMap[i - 1].userValue) {
          errors.push(`Axis "${axis.tag}" axisMap userValue entries must be strictly increasing.`);
          break;
        }
        if (axis.axisMap[i].designValue < axis.axisMap[i - 1].designValue) {
          errors.push(`Axis "${axis.tag}" axisMap designValue entries must be non-decreasing.`);
          break;
        }
      }
    }
  }

  if (config.enabled) {
    if (config.axes.length === 0) {
      errors.push('Enabled variable font must define at least one variation axis.');
    }
    if (config.masters.length < 2) {
      errors.push('Enabled variable font requires at least 2 masters.');
    }
    const defaults = config.masters.filter((m) => m.isDefault);
    if (defaults.length !== 1) {
      errors.push(`Enabled variable font must have exactly 1 default master (found ${defaults.length}).`);
    } else {
      const def = defaults[0];
      for (const axis of config.axes) {
        const coord = def.location[axis.tag];
        if (typeof coord !== 'number' || Math.abs(coord - axis.defaultValue) > 1e-4) {
          errors.push(
            `Default master "${def.id}" must sit at axis "${axis.tag}" defaultValue (${axis.defaultValue}), got ${String(coord)}.`,
          );
        }
      }
    }
  }

  const masterIds = new Set<string>();
  const masterLocKeys = new Set<string>();
  for (const master of config.masters) {
    if (masterIds.has(master.id)) {
      errors.push(`Duplicate master id "${master.id}".`);
    }
    masterIds.add(master.id);

    for (const axis of config.axes) {
      const coord = master.location[axis.tag];
      if (typeof coord !== 'number' || !Number.isFinite(coord)) {
        errors.push(`Master "${master.id}" is missing coordinate for axis "${axis.tag}".`);
      } else if (coord < axis.minValue || coord > axis.maxValue) {
        errors.push(
          `Master "${master.id}" coordinate ${coord} for "${axis.tag}" is out of range [${axis.minValue}, ${axis.maxValue}].`,
        );
      }
    }

    if (config.axes.length > 0) {
      const locKey = buildLocationKey(master.location, config.axes);
      if (masterLocKeys.has(locKey)) {
        errors.push(`Duplicate master location (${locKey}) on master "${master.id}".`);
      }
      masterLocKeys.add(locKey);
    }
  }

  const instanceIds = new Set<string>();
  for (const inst of config.instances) {
    if (instanceIds.has(inst.id)) {
      errors.push(`Duplicate named instance id "${inst.id}".`);
    }
    instanceIds.add(inst.id);
    if (inst.weightClass < 1 || inst.weightClass > 1000) {
      errors.push(`Named instance "${inst.id}" has invalid weightClass ${inst.weightClass}.`);
    }
    for (const axis of config.axes) {
      const coord = inst.coordinates[axis.tag];
      if (typeof coord !== 'number' || coord < axis.minValue || coord > axis.maxValue) {
        errors.push(
          `Named instance "${inst.id}" coordinate for "${axis.tag}" must be within [${axis.minValue}, ${axis.maxValue}].`,
        );
      }
    }
  }

  return { ok: errors.length === 0, errors };
}
