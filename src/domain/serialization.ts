import { FontProjectSchema, ProjectArchiveSchema } from './schemas';
import { PROJECT_SCHEMA_VERSION, type FontProject, type ProjectArchive } from './types';

export interface ArchiveImportResult {
  ok: true;
  project: FontProject;
  migratedFromVersion: number | null;
}

export interface ArchiveImportError {
  ok: false;
  error: string;
  details?: string[];
}

/**
 * Runs forward schema migrations on persisted or imported project payloads.
 * Currently at schemaVersion = 1; structured so future schema versions upgrade safely.
 */
export function migrateProjectPayload(raw: unknown): {
  migrated: unknown;
  migratedFromVersion: number | null;
} {
  if (!raw || typeof raw !== 'object') {
    return { migrated: raw, migratedFromVersion: null };
  }

  const record = raw as Record<string, unknown>;
  const version = typeof record.schemaVersion === 'number' ? record.schemaVersion : 1;

  if (version > PROJECT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported project schema version ${version}. This build supports up to version ${PROJECT_SCHEMA_VERSION}.`,
    );
  }

  // Ensure backward compatibility for stored schemaVersion = 1 projects
  const rawExportConfig =
    record.exportConfig && typeof record.exportConfig === 'object'
      ? (record.exportConfig as Record<string, unknown>)
      : null;
  const removeOverlapsOnExport =
    rawExportConfig && typeof rawExportConfig.removeOverlapsOnExport === 'boolean'
      ? rawExportConfig.removeOverlapsOnExport
      : true;

  const rawGlyphs = Array.isArray(record.glyphs) ? record.glyphs : [];
  const migratedGlyphs = rawGlyphs.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const g = entry as Record<string, unknown>;
    return {
      ...g,
      components: Array.isArray(g.components) ? g.components : [],
      pinnedRulers: Array.isArray(g.pinnedRulers) ? g.pinnedRulers : [],
    };
  });

  const rawShaping =
    record.shapingConfig && typeof record.shapingConfig === 'object'
      ? (record.shapingConfig as Record<string, unknown>)
      : {};

  const migratedRecord: Record<string, unknown> = {
    ...record,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    shapingConfig: {
      ...rawShaping,
      enableContextualAlternates:
        typeof rawShaping.enableContextualAlternates === 'boolean'
          ? rawShaping.enableContextualAlternates
          : true,
      enableDiscretionaryLigatures:
        typeof rawShaping.enableDiscretionaryLigatures === 'boolean'
          ? rawShaping.enableDiscretionaryLigatures
          : true,
      customLigatures: Array.isArray(rawShaping.customLigatures) ? rawShaping.customLigatures : [],
      contextualRules: Array.isArray(rawShaping.contextualRules) ? rawShaping.contextualRules : [],
      stylisticSetLabels:
        rawShaping.stylisticSetLabels && typeof rawShaping.stylisticSetLabels === 'object'
          ? rawShaping.stylisticSetLabels
          : {},
    },
    exportConfig: { removeOverlapsOnExport },
    validationConfig:
      record.validationConfig && typeof record.validationConfig === 'object'
        ? {
            profile:
              (record.validationConfig as Record<string, unknown>).profile === 'draft' ||
              (record.validationConfig as Record<string, unknown>).profile === 'strict'
                ? ((record.validationConfig as Record<string, unknown>).profile as
                    | 'draft'
                    | 'strict')
                : 'webfont',
            mutedKeys: Array.isArray(
              (record.validationConfig as Record<string, unknown>).mutedKeys,
            )
              ? ((record.validationConfig as Record<string, unknown>).mutedKeys as unknown[]).filter(
                  (v): v is string => typeof v === 'string' && v.length > 0,
                )
              : [],
          }
        : { profile: 'webfont', mutedKeys: [] },
    kerningPairs: Array.isArray(record.kerningPairs) ? record.kerningPairs : [],
    kerningClasses: Array.isArray(record.kerningClasses) ? record.kerningClasses : [],
    pinnedPartIds: Array.isArray(record.pinnedPartIds)
      ? (record.pinnedPartIds as unknown[]).filter(
          (v): v is string => typeof v === 'string' && v.length > 0,
        )
      : [],
    glyphs: migratedGlyphs,
  };

  return {
    migrated: migratedRecord,
    migratedFromVersion: version < PROJECT_SCHEMA_VERSION ? version : null,
  };
}

export function serializeProjectArchive(project: FontProject): string {
  const archive: ProjectArchive = {
    format: 'arabic-font-studio-archive',
    schemaVersion: PROJECT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    project,
  };
  return JSON.stringify(archive, null, 2);
}

export function parseProjectArchive(
  jsonText: string,
): ArchiveImportResult | ArchiveImportError {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return {
      ok: false,
      error: 'The selected file is not valid JSON. Please choose a .afstudio.json project archive.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      ok: false,
      error: 'Invalid project archive structure.',
    };
  }

  const record = parsed as Record<string, unknown>;
  if (record.format !== 'arabic-font-studio-archive') {
    return {
      ok: false,
      error: 'Unrecognized archive format. Expected an Arabic Font Studio archive file.',
    };
  }

  try {
    const { migrated, migratedFromVersion } = migrateProjectPayload(record.project);
    const candidateArchive = {
      ...record,
      schemaVersion: PROJECT_SCHEMA_VERSION,
      project: migrated,
    };

    const result = ProjectArchiveSchema.safeParse(candidateArchive);
    if (!result.success) {
      return {
        ok: false,
        error: 'Project archive failed schema validation.',
        details: result.error.issues
          .slice(0, 5)
          .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`),
      };
    }

    return {
      ok: true,
      project: result.data.project,
      migratedFromVersion,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to migrate project archive.',
    };
  }
}

export function validateStoredProject(raw: unknown): FontProject | null {
  try {
    const { migrated } = migrateProjectPayload(raw);
    const parsed = FontProjectSchema.safeParse(migrated);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function buildArchiveFilename(project: FontProject): string {
  const slug = `${project.metadata.familyName}-${project.metadata.styleName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'arabic-font-project'}.afstudio.json`;
}
