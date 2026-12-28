import { z } from 'zod';
import {
  DEFAULT_FOUNDRY_PROFILE,
  DEFAULT_FOUNDRY_PROFILE_ID,
  sanitizeFoundryProfiles,
  type FoundryProfile,
} from './foundryProfiles';
import { KEYBOARD_SHORTCUTS } from './keyboardShortcuts';
import type { LocalFontFormat } from './localFontCompiler';

export const STUDIO_PREFERENCES_STORAGE_KEY = 'maharif_studio_preferences_v1';
export const STUDIO_PREFERENCES_SCHEMA_VERSION = 1 as const;

export type PreferencesSectionId =
  | 'general'
  | 'foundry'
  | 'canvas'
  | 'export'
  | 'preview'
  | 'persistence'
  | 'advanced';

export type UiDensityMode = 'compact' | 'comfortable';
export type CanvasHandleSize = 'compact' | 'standard' | 'large';
export type DefaultGridSpacingOption = 10 | 20 | 50 | 100;
export type DefaultSnapToleranceOption = 4 | 8 | 12 | 16;
export type AutosaveDebounceOption = 280 | 600 | 1200 | 2500;
export type AutoSnapshotIntervalOption = 0 | 10 | 20 | 30;
export type MaxSnapshotsOption = 5 | 10 | 20 | 30;
export type PreviewDefaultFeatureTag = 'calt' | 'clig' | 'liga' | 'dlig' | 'salt';

export const UI_DENSITY_OPTIONS: readonly UiDensityMode[] = ['compact', 'comfortable'] as const;
export const CANVAS_HANDLE_SIZE_OPTIONS: readonly CanvasHandleSize[] = [
  'compact',
  'standard',
  'large',
] as const;
export const DEFAULT_GRID_SPACING_OPTIONS: readonly DefaultGridSpacingOption[] = [
  10, 20, 50, 100,
] as const;
export const DEFAULT_SNAP_TOLERANCE_OPTIONS: readonly DefaultSnapToleranceOption[] = [
  4, 8, 12, 16,
] as const;
export const AUTOSAVE_DEBOUNCE_OPTIONS: readonly AutosaveDebounceOption[] = [
  280, 600, 1200, 2500,
] as const;
export const AUTO_SNAPSHOT_INTERVAL_OPTIONS: readonly AutoSnapshotIntervalOption[] = [
  0, 10, 20, 30,
] as const;
export const MAX_SNAPSHOTS_OPTIONS: readonly MaxSnapshotsOption[] = [5, 10, 20, 30] as const;
export const EXPORT_FORMAT_OPTIONS: readonly LocalFontFormat[] = [
  'otf',
  'ttf',
  'woff',
  'woff2',
] as const;
export const PREVIEW_DEFAULT_FEATURE_OPTIONS: readonly PreviewDefaultFeatureTag[] = [
  'calt',
  'clig',
  'liga',
  'dlig',
  'salt',
] as const;

const SafeShortcutKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z0-9+,\-./?[\]\\ ]+$/, 'Invalid shortcut binding');

const SafeShortcutMapKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(
    (k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype',
    'Forbidden key',
  );

const ExternalEngineUrlSchema = z
  .string()
  .trim()
  .max(240)
  .refine(
    (val) => val === '' || /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(val),
    'Must be a valid http(s) URL or empty',
  );

export const GeneralPreferencesSchema = z.object({
  showWelcomeOnStartup: z.boolean(),
  showTooltips: z.boolean(),
  confirmBeforeDestructiveActions: z.boolean(),
  uiDensity: z.enum(['compact', 'comfortable']),
  reduceMotion: z.boolean(),
  showPreferencesInTopBar: z.boolean(),
});

export const CanvasPreferencesSchema = z.object({
  nudgeSmall: z.number().int().min(1).max(50),
  nudgeMedium: z.number().int().min(1).max(200),
  nudgeLarge: z.number().int().min(5).max(500),
  handleSize: z.enum(['compact', 'standard', 'large']),
  showNodeCoordinatesOnDrag: z.boolean(),
  invertWheelZoom: z.boolean(),
  defaultShowGrid: z.boolean(),
  defaultGridSpacing: z.union([z.literal(10), z.literal(20), z.literal(50), z.literal(100)]),
  roundCoordinatesToIntegers: z.boolean(),
  defaultSnapTolerancePx: z.union([z.literal(4), z.literal(8), z.literal(12), z.literal(16)]),
  defaultShowDirectionArrows: z.boolean(),
  defaultShowOpenContourWarnings: z.boolean(),
  defaultShowContextualNeighbors: z.boolean(),
});

export const ExportPreferencesSchema = z.object({
  defaultFormat: z.enum(['otf', 'ttf', 'woff', 'woff2']),
  preferredFormats: z.array(z.enum(['otf', 'ttf', 'woff', 'woff2'])).min(1).max(4),
  defaultRemoveOverlapsOnExport: z.boolean(),
  autoRunCommercialAuditBeforeExport: z.boolean(),
  blockExportOnCriticalErrors: z.boolean(),
});

export const PreviewPreferencesSchema = z.object({
  defaultSampleText: z.string().max(240),
  defaultFontSize: z.number().int().min(36).max(180),
  defaultOpenTypeFeatures: z.array(z.enum(['calt', 'clig', 'liga', 'dlig', 'salt'])).max(5),
});

export const PersistencePreferencesSchema = z.object({
  autosaveDebounceMs: z.union([
    z.literal(280),
    z.literal(600),
    z.literal(1200),
    z.literal(2500),
  ]),
  autoSnapshotBeforeExport: z.boolean(),
  autoSnapshotIntervalMinutes: z.union([
    z.literal(0),
    z.literal(10),
    z.literal(20),
    z.literal(30),
  ]),
  maxSnapshotsPerProject: z.union([z.literal(5), z.literal(10), z.literal(20), z.literal(30)]),
});

export type DesktopUpdateChannel = 'stable' | 'beta';

export const DESKTOP_UPDATE_CHANNEL_OPTIONS: readonly DesktopUpdateChannel[] = [
  'stable',
  'beta',
] as const;

export const AdvancedPreferencesSchema = z.object({
  customShortcutOverrides: z.record(SafeShortcutMapKeySchema, SafeShortcutKeySchema),
  externalFontEngineUrl: ExternalEngineUrlSchema,
  autoCheckDesktopUpdates: z.boolean(),
  desktopUpdateChannel: z.enum(['stable', 'beta']),
});

export type GeneralPreferences = z.infer<typeof GeneralPreferencesSchema>;
export type CanvasPreferences = z.infer<typeof CanvasPreferencesSchema>;
export type ExportPreferences = z.infer<typeof ExportPreferencesSchema>;
export type PreviewPreferences = z.infer<typeof PreviewPreferencesSchema>;
export type PersistencePreferences = z.infer<typeof PersistencePreferencesSchema>;
export type AdvancedPreferences = z.infer<typeof AdvancedPreferencesSchema>;

export interface FoundryPreferences {
  profiles: FoundryProfile[];
  defaultProfileId: string;
}

export interface StudioPreferences {
  version: typeof STUDIO_PREFERENCES_SCHEMA_VERSION;
  general: GeneralPreferences;
  foundry: FoundryPreferences;
  canvas: CanvasPreferences;
  export: ExportPreferences;
  preview: PreviewPreferences;
  persistence: PersistencePreferences;
  advanced: AdvancedPreferences;
}

export interface StudioPreferencesPatch {
  general?: Partial<GeneralPreferences>;
  foundry?: Partial<FoundryPreferences>;
  canvas?: Partial<CanvasPreferences>;
  export?: Partial<ExportPreferences>;
  preview?: Partial<PreviewPreferences>;
  persistence?: Partial<PersistencePreferences>;
  advanced?: Partial<AdvancedPreferences>;
}

export const DEFAULT_STUDIO_PREFERENCES: StudioPreferences = {
  version: STUDIO_PREFERENCES_SCHEMA_VERSION,
  general: {
    showWelcomeOnStartup: true,
    showTooltips: true,
    confirmBeforeDestructiveActions: true,
    uiDensity: 'comfortable',
    reduceMotion: false,
    showPreferencesInTopBar: false,
  },
  foundry: {
    profiles: [{ ...DEFAULT_FOUNDRY_PROFILE }],
    defaultProfileId: DEFAULT_FOUNDRY_PROFILE_ID,
  },
  canvas: {
    nudgeSmall: 1,
    nudgeMedium: 10,
    nudgeLarge: 100,
    handleSize: 'standard',
    showNodeCoordinatesOnDrag: true,
    invertWheelZoom: false,
    defaultShowGrid: true,
    defaultGridSpacing: 50,
    roundCoordinatesToIntegers: true,
    defaultSnapTolerancePx: 8,
    defaultShowDirectionArrows: true,
    defaultShowOpenContourWarnings: true,
    defaultShowContextualNeighbors: true,
  },
  export: {
    defaultFormat: 'otf',
    preferredFormats: ['otf', 'ttf', 'woff2'],
    defaultRemoveOverlapsOnExport: true,
    autoRunCommercialAuditBeforeExport: true,
    blockExportOnCriticalErrors: false,
  },
  preview: {
    defaultSampleText: '',
    defaultFontSize: 72,
    defaultOpenTypeFeatures: ['calt', 'clig', 'liga'],
  },
  persistence: {
    autosaveDebounceMs: 280,
    autoSnapshotBeforeExport: false,
    autoSnapshotIntervalMinutes: 0,
    maxSnapshotsPerProject: 10,
  },
  advanced: {
    customShortcutOverrides: {},
    externalFontEngineUrl: '',
    autoCheckDesktopUpdates: true,
    desktopUpdateChannel: 'stable',
  },
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickField<T>(schema: z.ZodType<T>, candidate: unknown, fallback: T): T {
  const res = schema.safeParse(candidate);
  return res.success ? res.data : fallback;
}

function parseObjectFields<T extends Record<string, z.ZodTypeAny>>(
  shape: T,
  rawObj: Record<string, unknown>,
  defaults: { [K in keyof T]: z.infer<T[K]> },
): { [K in keyof T]: z.infer<T[K]> } {
  const result = {} as { [K in keyof T]: z.infer<T[K]> };
  for (const key of Object.keys(shape) as Array<keyof T>) {
    const fieldSchema = shape[key] as z.ZodType<z.infer<T[typeof key]>>;
    result[key] = pickField(fieldSchema, rawObj[key as string], defaults[key]);
  }
  return result;
}

/**
 * Parses raw persisted/imported preferences with field-level fault tolerance so a
 * single corrupted or outdated property never wipes out the rest of a designer's setup.
 */
export function parseStudioPreferences(
  raw: unknown,
  legacyWelcomeOnStartup?: boolean,
): StudioPreferences {
  const baseGeneral: GeneralPreferences = {
    ...DEFAULT_STUDIO_PREFERENCES.general,
    ...(typeof legacyWelcomeOnStartup === 'boolean'
      ? { showWelcomeOnStartup: legacyWelcomeOnStartup }
      : {}),
  };

  if (!isPlainRecord(raw)) {
    return {
      version: STUDIO_PREFERENCES_SCHEMA_VERSION,
      general: baseGeneral,
      foundry: {
        profiles: [{ ...DEFAULT_FOUNDRY_PROFILE }],
        defaultProfileId: DEFAULT_FOUNDRY_PROFILE_ID,
      },
      canvas: { ...DEFAULT_STUDIO_PREFERENCES.canvas },
      export: {
        ...DEFAULT_STUDIO_PREFERENCES.export,
        preferredFormats: [...DEFAULT_STUDIO_PREFERENCES.export.preferredFormats],
      },
      preview: {
        ...DEFAULT_STUDIO_PREFERENCES.preview,
        defaultOpenTypeFeatures: [...DEFAULT_STUDIO_PREFERENCES.preview.defaultOpenTypeFeatures],
      },
      persistence: { ...DEFAULT_STUDIO_PREFERENCES.persistence },
      advanced: {
        customShortcutOverrides: {},
        externalFontEngineUrl: DEFAULT_STUDIO_PREFERENCES.advanced.externalFontEngineUrl,
        autoCheckDesktopUpdates: DEFAULT_STUDIO_PREFERENCES.advanced.autoCheckDesktopUpdates,
        desktopUpdateChannel: DEFAULT_STUDIO_PREFERENCES.advanced.desktopUpdateChannel,
      },
    };
  }

  const rawGeneral = isPlainRecord(raw.general) ? raw.general : {};
  const rawFoundry = isPlainRecord(raw.foundry) ? raw.foundry : {};
  const rawCanvas = isPlainRecord(raw.canvas) ? raw.canvas : {};
  const rawExport = isPlainRecord(raw.export) ? raw.export : {};
  const rawPreview = isPlainRecord(raw.preview) ? raw.preview : {};
  const rawPersistence = isPlainRecord(raw.persistence) ? raw.persistence : {};
  const rawAdvanced = isPlainRecord(raw.advanced) ? raw.advanced : {};

  const sanitizedOverrides: Record<string, string> = {};
  if (isPlainRecord(rawAdvanced.customShortcutOverrides)) {
    for (const [k, v] of Object.entries(rawAdvanced.customShortcutOverrides)) {
      if (
        SafeShortcutMapKeySchema.safeParse(k).success &&
        SafeShortcutKeySchema.safeParse(v).success
      ) {
        sanitizedOverrides[k] = String(v).trim();
      }
    }
  }

  const parsedExport = parseObjectFields(
    ExportPreferencesSchema.shape,
    rawExport,
    DEFAULT_STUDIO_PREFERENCES.export,
  );
  const uniquePreferred = Array.from(new Set(parsedExport.preferredFormats));
  const parsedPreview = parseObjectFields(
    PreviewPreferencesSchema.shape,
    rawPreview,
    DEFAULT_STUDIO_PREFERENCES.preview,
  );

  return {
    version: STUDIO_PREFERENCES_SCHEMA_VERSION,
    general: parseObjectFields(GeneralPreferencesSchema.shape, rawGeneral, baseGeneral),
    foundry: sanitizeFoundryProfiles(rawFoundry.profiles, rawFoundry.defaultProfileId),
    canvas: parseObjectFields(
      CanvasPreferencesSchema.shape,
      rawCanvas,
      DEFAULT_STUDIO_PREFERENCES.canvas,
    ),
    export: {
      ...parsedExport,
      preferredFormats:
        uniquePreferred.length > 0
          ? uniquePreferred
          : [...DEFAULT_STUDIO_PREFERENCES.export.preferredFormats],
    },
    preview: {
      ...parsedPreview,
      defaultOpenTypeFeatures: Array.from(new Set(parsedPreview.defaultOpenTypeFeatures)),
    },
    persistence: parseObjectFields(
      PersistencePreferencesSchema.shape,
      rawPersistence,
      DEFAULT_STUDIO_PREFERENCES.persistence,
    ),
    advanced: {
      customShortcutOverrides: sanitizedOverrides,
      externalFontEngineUrl: pickField(
        AdvancedPreferencesSchema.shape.externalFontEngineUrl,
        rawAdvanced.externalFontEngineUrl,
        DEFAULT_STUDIO_PREFERENCES.advanced.externalFontEngineUrl,
      ),
      autoCheckDesktopUpdates: pickField(
        AdvancedPreferencesSchema.shape.autoCheckDesktopUpdates,
        rawAdvanced.autoCheckDesktopUpdates,
        DEFAULT_STUDIO_PREFERENCES.advanced.autoCheckDesktopUpdates,
      ),
      desktopUpdateChannel: pickField(
        AdvancedPreferencesSchema.shape.desktopUpdateChannel,
        rawAdvanced.desktopUpdateChannel,
        DEFAULT_STUDIO_PREFERENCES.advanced.desktopUpdateChannel,
      ),
    },
  };
}

export function mergeStudioPreferences(
  current: StudioPreferences,
  patch: StudioPreferencesPatch,
): StudioPreferences {
  const mergedCandidate = {
    version: STUDIO_PREFERENCES_SCHEMA_VERSION,
    general: { ...current.general, ...(patch.general ?? {}) },
    foundry: {
      profiles: patch.foundry?.profiles
        ? patch.foundry.profiles.map((p) => ({ ...p }))
        : current.foundry.profiles.map((p) => ({ ...p })),
      defaultProfileId: patch.foundry?.defaultProfileId ?? current.foundry.defaultProfileId,
    },
    canvas: { ...current.canvas, ...(patch.canvas ?? {}) },
    export: { ...current.export, ...(patch.export ?? {}) },
    preview: { ...current.preview, ...(patch.preview ?? {}) },
    persistence: { ...current.persistence, ...(patch.persistence ?? {}) },
    advanced: {
      ...current.advanced,
      ...(patch.advanced ?? {}),
      customShortcutOverrides: patch.advanced?.customShortcutOverrides
        ? { ...patch.advanced.customShortcutOverrides }
        : { ...current.advanced.customShortcutOverrides },
    },
  };
  return parseStudioPreferences(mergedCandidate);
}

export function resetPreferencesSection(
  current: StudioPreferences,
  section: PreferencesSectionId,
): StudioPreferences {
  if (section === 'general') {
    return { ...current, general: { ...DEFAULT_STUDIO_PREFERENCES.general } };
  }
  if (section === 'foundry') {
    return {
      ...current,
      foundry: {
        profiles: [{ ...DEFAULT_FOUNDRY_PROFILE }],
        defaultProfileId: DEFAULT_FOUNDRY_PROFILE_ID,
      },
    };
  }
  if (section === 'canvas') {
    return { ...current, canvas: { ...DEFAULT_STUDIO_PREFERENCES.canvas } };
  }
  if (section === 'export') {
    return {
      ...current,
      export: {
        ...DEFAULT_STUDIO_PREFERENCES.export,
        preferredFormats: [...DEFAULT_STUDIO_PREFERENCES.export.preferredFormats],
      },
    };
  }
  if (section === 'preview') {
    return {
      ...current,
      preview: {
        ...DEFAULT_STUDIO_PREFERENCES.preview,
        defaultOpenTypeFeatures: [...DEFAULT_STUDIO_PREFERENCES.preview.defaultOpenTypeFeatures],
      },
    };
  }
  if (section === 'persistence') {
    return { ...current, persistence: { ...DEFAULT_STUDIO_PREFERENCES.persistence } };
  }
  return {
    ...current,
    advanced: {
      customShortcutOverrides: {},
      externalFontEngineUrl: DEFAULT_STUDIO_PREFERENCES.advanced.externalFontEngineUrl,
      autoCheckDesktopUpdates: DEFAULT_STUDIO_PREFERENCES.advanced.autoCheckDesktopUpdates,
      desktopUpdateChannel: DEFAULT_STUDIO_PREFERENCES.advanced.desktopUpdateChannel,
    },
  };
}

export function getCanvasHandleScale(size: CanvasHandleSize): number {
  if (size === 'compact') return 0.82;
  if (size === 'large') return 1.28;
  return 1;
}

export function resolveNudgeStep(
  canvasPrefs: Pick<CanvasPreferences, 'nudgeSmall' | 'nudgeMedium' | 'nudgeLarge'>,
  modifiers: { shiftKey?: boolean; altKey?: boolean },
): number {
  if (modifiers.altKey) return canvasPrefs.nudgeLarge;
  if (modifiers.shiftKey) return canvasPrefs.nudgeMedium;
  return canvasPrefs.nudgeSmall;
}

export function normalizeShortcutBinding(binding: string): string {
  return binding.trim().replace(/\s+/g, '').toLowerCase();
}

export interface ShortcutConflict {
  binding: string;
  shortcutIds: string[];
}

export function detectShortcutConflicts(
  overrides: Record<string, string>,
  baseShortcuts: ReadonlyArray<{ id: string; keys: readonly string[] }> = KEYBOARD_SHORTCUTS,
): ShortcutConflict[] {
  const byBinding = new Map<string, { display: string; ids: string[] }>();

  for (const entry of baseShortcuts) {
    const custom = overrides[entry.id];
    const effective = custom ? custom.trim() : entry.keys.join('+');
    const normalized = normalizeShortcutBinding(effective);
    if (!normalized) continue;
    const existing = byBinding.get(normalized);
    if (existing) {
      existing.ids.push(entry.id);
    } else {
      byBinding.set(normalized, { display: effective, ids: [entry.id] });
    }
  }

  const conflicts: ShortcutConflict[] = [];
  for (const item of byBinding.values()) {
    if (item.ids.length > 1) {
      conflicts.push({ binding: item.display, shortcutIds: item.ids });
    }
  }
  return conflicts;
}

export function validateExternalEngineUrl(url: string): boolean {
  return ExternalEngineUrlSchema.safeParse(url).success;
}

export function serializePreferencesForExport(prefs: StudioPreferences): string {
  return JSON.stringify(parseStudioPreferences(prefs), null, 2);
}
