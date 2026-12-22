import { z } from 'zod';
import { KEYBOARD_SHORTCUTS } from './keyboardShortcuts';

export const STUDIO_PREFERENCES_STORAGE_KEY = 'maharif_studio_preferences_v1';
export const STUDIO_PREFERENCES_SCHEMA_VERSION = 1 as const;

export type PreferencesSectionId = 'general' | 'canvas' | 'persistence' | 'advanced';
export type UiDensityMode = 'compact' | 'comfortable';
export type CanvasHandleSize = 'compact' | 'standard' | 'large';
export type DefaultGridSpacingOption = 10 | 20 | 50 | 100;
export type AutosaveDebounceOption = 280 | 600 | 1200 | 2500;
export type AutoSnapshotIntervalOption = 0 | 10 | 20 | 30;
export type MaxSnapshotsOption = 5 | 10 | 20 | 30;

export const UI_DENSITY_OPTIONS: readonly UiDensityMode[] = ['compact', 'comfortable'] as const;
export const CANVAS_HANDLE_SIZE_OPTIONS: readonly CanvasHandleSize[] = [
  'compact',
  'standard',
  'large',
] as const;
export const DEFAULT_GRID_SPACING_OPTIONS: readonly DefaultGridSpacingOption[] = [
  10, 20, 50, 100,
] as const;
export const AUTOSAVE_DEBOUNCE_OPTIONS: readonly AutosaveDebounceOption[] = [
  280, 600, 1200, 2500,
] as const;
export const AUTO_SNAPSHOT_INTERVAL_OPTIONS: readonly AutoSnapshotIntervalOption[] = [
  0, 10, 20, 30,
] as const;
export const MAX_SNAPSHOTS_OPTIONS: readonly MaxSnapshotsOption[] = [5, 10, 20, 30] as const;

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

export const AdvancedPreferencesSchema = z.object({
  customShortcutOverrides: z.record(SafeShortcutMapKeySchema, SafeShortcutKeySchema),
  externalFontEngineUrl: ExternalEngineUrlSchema,
});

export const StudioPreferencesSchema = z.object({
  version: z.literal(STUDIO_PREFERENCES_SCHEMA_VERSION),
  general: GeneralPreferencesSchema,
  canvas: CanvasPreferencesSchema,
  persistence: PersistencePreferencesSchema,
  advanced: AdvancedPreferencesSchema,
});

export type GeneralPreferences = z.infer<typeof GeneralPreferencesSchema>;
export type CanvasPreferences = z.infer<typeof CanvasPreferencesSchema>;
export type PersistencePreferences = z.infer<typeof PersistencePreferencesSchema>;
export type AdvancedPreferences = z.infer<typeof AdvancedPreferencesSchema>;
export type StudioPreferences = z.infer<typeof StudioPreferencesSchema>;

export interface StudioPreferencesPatch {
  general?: Partial<GeneralPreferences>;
  canvas?: Partial<CanvasPreferences>;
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
  },
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickField<T>(schema: z.ZodType<T>, candidate: unknown, fallback: T): T {
  const res = schema.safeParse(candidate);
  return res.success ? res.data : fallback;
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
      canvas: { ...DEFAULT_STUDIO_PREFERENCES.canvas },
      persistence: { ...DEFAULT_STUDIO_PREFERENCES.persistence },
      advanced: {
        customShortcutOverrides: {},
        externalFontEngineUrl: DEFAULT_STUDIO_PREFERENCES.advanced.externalFontEngineUrl,
      },
    };
  }

  const rawGeneral = isPlainRecord(raw.general) ? raw.general : {};
  const rawCanvas = isPlainRecord(raw.canvas) ? raw.canvas : {};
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

  return {
    version: STUDIO_PREFERENCES_SCHEMA_VERSION,
    general: {
      showWelcomeOnStartup: pickField(
        GeneralPreferencesSchema.shape.showWelcomeOnStartup,
        rawGeneral.showWelcomeOnStartup,
        baseGeneral.showWelcomeOnStartup,
      ),
      showTooltips: pickField(
        GeneralPreferencesSchema.shape.showTooltips,
        rawGeneral.showTooltips,
        DEFAULT_STUDIO_PREFERENCES.general.showTooltips,
      ),
      confirmBeforeDestructiveActions: pickField(
        GeneralPreferencesSchema.shape.confirmBeforeDestructiveActions,
        rawGeneral.confirmBeforeDestructiveActions,
        DEFAULT_STUDIO_PREFERENCES.general.confirmBeforeDestructiveActions,
      ),
      uiDensity: pickField(
        GeneralPreferencesSchema.shape.uiDensity,
        rawGeneral.uiDensity,
        DEFAULT_STUDIO_PREFERENCES.general.uiDensity,
      ),
    },
    canvas: {
      nudgeSmall: pickField(
        CanvasPreferencesSchema.shape.nudgeSmall,
        rawCanvas.nudgeSmall,
        DEFAULT_STUDIO_PREFERENCES.canvas.nudgeSmall,
      ),
      nudgeMedium: pickField(
        CanvasPreferencesSchema.shape.nudgeMedium,
        rawCanvas.nudgeMedium,
        DEFAULT_STUDIO_PREFERENCES.canvas.nudgeMedium,
      ),
      nudgeLarge: pickField(
        CanvasPreferencesSchema.shape.nudgeLarge,
        rawCanvas.nudgeLarge,
        DEFAULT_STUDIO_PREFERENCES.canvas.nudgeLarge,
      ),
      handleSize: pickField(
        CanvasPreferencesSchema.shape.handleSize,
        rawCanvas.handleSize,
        DEFAULT_STUDIO_PREFERENCES.canvas.handleSize,
      ),
      showNodeCoordinatesOnDrag: pickField(
        CanvasPreferencesSchema.shape.showNodeCoordinatesOnDrag,
        rawCanvas.showNodeCoordinatesOnDrag,
        DEFAULT_STUDIO_PREFERENCES.canvas.showNodeCoordinatesOnDrag,
      ),
      invertWheelZoom: pickField(
        CanvasPreferencesSchema.shape.invertWheelZoom,
        rawCanvas.invertWheelZoom,
        DEFAULT_STUDIO_PREFERENCES.canvas.invertWheelZoom,
      ),
      defaultShowGrid: pickField(
        CanvasPreferencesSchema.shape.defaultShowGrid,
        rawCanvas.defaultShowGrid,
        DEFAULT_STUDIO_PREFERENCES.canvas.defaultShowGrid,
      ),
      defaultGridSpacing: pickField(
        CanvasPreferencesSchema.shape.defaultGridSpacing,
        rawCanvas.defaultGridSpacing,
        DEFAULT_STUDIO_PREFERENCES.canvas.defaultGridSpacing,
      ),
    },
    persistence: {
      autosaveDebounceMs: pickField(
        PersistencePreferencesSchema.shape.autosaveDebounceMs,
        rawPersistence.autosaveDebounceMs,
        DEFAULT_STUDIO_PREFERENCES.persistence.autosaveDebounceMs,
      ),
      autoSnapshotBeforeExport: pickField(
        PersistencePreferencesSchema.shape.autoSnapshotBeforeExport,
        rawPersistence.autoSnapshotBeforeExport,
        DEFAULT_STUDIO_PREFERENCES.persistence.autoSnapshotBeforeExport,
      ),
      autoSnapshotIntervalMinutes: pickField(
        PersistencePreferencesSchema.shape.autoSnapshotIntervalMinutes,
        rawPersistence.autoSnapshotIntervalMinutes,
        DEFAULT_STUDIO_PREFERENCES.persistence.autoSnapshotIntervalMinutes,
      ),
      maxSnapshotsPerProject: pickField(
        PersistencePreferencesSchema.shape.maxSnapshotsPerProject,
        rawPersistence.maxSnapshotsPerProject,
        DEFAULT_STUDIO_PREFERENCES.persistence.maxSnapshotsPerProject,
      ),
    },
    advanced: {
      customShortcutOverrides: sanitizedOverrides,
      externalFontEngineUrl: pickField(
        AdvancedPreferencesSchema.shape.externalFontEngineUrl,
        rawAdvanced.externalFontEngineUrl,
        DEFAULT_STUDIO_PREFERENCES.advanced.externalFontEngineUrl,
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
    canvas: { ...current.canvas, ...(patch.canvas ?? {}) },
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
  if (section === 'canvas') {
    return { ...current, canvas: { ...DEFAULT_STUDIO_PREFERENCES.canvas } };
  }
  if (section === 'persistence') {
    return { ...current, persistence: { ...DEFAULT_STUDIO_PREFERENCES.persistence } };
  }
  return {
    ...current,
    advanced: {
      customShortcutOverrides: {},
      externalFontEngineUrl: DEFAULT_STUDIO_PREFERENCES.advanced.externalFontEngineUrl,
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
  return binding
    .trim()
    .replace(/\s+/g, '')
    .toLowerCase();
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
