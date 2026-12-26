import { z } from 'zod';
import { LICENSE_PRESETS } from './commercialMetadata';
import type { FontEmbeddingPermission, FontProject, UnitsPerEm } from './types';

export type FoundryLicensePreset = 'ofl' | 'commercial' | 'apache' | 'custom';

export const FOUNDRY_LICENSE_PRESETS: readonly FoundryLicensePreset[] = [
  'ofl',
  'commercial',
  'apache',
  'custom',
] as const;

const OptionalUrlSchema = z
  .string()
  .trim()
  .max(240)
  .refine(
    (val) => val === '' || /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(val),
    'Must be a valid http(s) URL or empty',
  );

export const FoundryProfileSchema = z.object({
  id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  designer: z.string().trim().max(80),
  manufacturer: z.string().trim().max(80),
  vendorId: z
    .string()
    .trim()
    .max(4)
    .transform((v) => v.replace(/[^\x20-\x7E]/g, '').toUpperCase().slice(0, 4)),
  copyright: z.string().trim().max(240),
  trademark: z.string().trim().max(200),
  licensePreset: z.enum(['ofl', 'commercial', 'apache', 'custom']),
  licenseDescription: z.string().trim().max(320),
  licenseUrl: OptionalUrlSchema,
  manufacturerUrl: OptionalUrlSchema,
  designerUrl: OptionalUrlSchema,
  embeddingPermission: z.enum(['installable', 'editable', 'preview_print', 'restricted']),
  defaultUpm: z.union([z.literal(1000), z.literal(2048)]),
});

export type FoundryProfile = z.infer<typeof FoundryProfileSchema>;

export const DEFAULT_FOUNDRY_PROFILE_ID = 'foundry_default_maharif';

export function resolveLicensePresetDefaults(preset: FoundryLicensePreset): {
  licenseDescription: string;
  licenseUrl: string;
  embeddingPermission: FontEmbeddingPermission;
} {
  const match = LICENSE_PRESETS.find((p) => p.id === preset);
  if (match) {
    return {
      licenseDescription: match.licenseText,
      licenseUrl: match.licenseUrl,
      embeddingPermission: match.recommendedEmbedding,
    };
  }
  return {
    licenseDescription: '',
    licenseUrl: '',
    embeddingPermission: 'installable',
  };
}

export const DEFAULT_FOUNDRY_PROFILE: FoundryProfile = {
  id: DEFAULT_FOUNDRY_PROFILE_ID,
  name: 'MAHARIF Studio',
  designer: 'MAHARIF',
  manufacturer: 'MAHARIF Studio',
  vendorId: 'MHRF',
  copyright: `Copyright © ${new Date().getFullYear()} MAHARIF Studio. All rights reserved.`,
  trademark: '',
  licensePreset: 'ofl',
  licenseDescription: 'SIL Open Font License, Version 1.1',
  licenseUrl: 'https://openfontlicense.org',
  manufacturerUrl: '',
  designerUrl: '',
  embeddingPermission: 'installable',
  defaultUpm: 1000,
};

export function createFoundryProfile(
  partial?: Partial<Omit<FoundryProfile, 'id'>> & { id?: string },
): FoundryProfile {
  const id =
    partial?.id?.trim() ||
    `foundry_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const preset: FoundryLicensePreset = partial?.licensePreset ?? 'ofl';
  const presetDefaults = resolveLicensePresetDefaults(preset);
  const candidate = {
    id,
    name: partial?.name?.trim() || 'New Foundry Profile',
    designer: partial?.designer ?? '',
    manufacturer: partial?.manufacturer ?? '',
    vendorId: partial?.vendorId ?? 'MHRF',
    copyright: partial?.copyright ?? '',
    trademark: partial?.trademark ?? '',
    licensePreset: preset,
    licenseDescription:
      partial?.licenseDescription !== undefined
        ? partial.licenseDescription
        : presetDefaults.licenseDescription,
    licenseUrl:
      partial?.licenseUrl !== undefined ? partial.licenseUrl : presetDefaults.licenseUrl,
    manufacturerUrl: partial?.manufacturerUrl ?? '',
    designerUrl: partial?.designerUrl ?? '',
    embeddingPermission: partial?.embeddingPermission ?? presetDefaults.embeddingPermission,
    defaultUpm: (partial?.defaultUpm === 2048 ? 2048 : 1000) as UnitsPerEm,
  };
  const parsed = FoundryProfileSchema.safeParse(candidate);
  return parsed.success ? parsed.data : { ...DEFAULT_FOUNDRY_PROFILE, id };
}

export function sanitizeFoundryProfiles(
  rawProfiles: unknown,
  rawDefaultId: unknown,
): { profiles: FoundryProfile[]; defaultProfileId: string } {
  const profiles: FoundryProfile[] = [];
  const seenIds = new Set<string>();

  if (Array.isArray(rawProfiles)) {
    for (const item of rawProfiles.slice(0, 24)) {
      const normalized =
        item && typeof item === 'object'
          ? {
              manufacturerUrl: '',
              designerUrl: '',
              embeddingPermission: 'installable',
              ...item,
            }
          : item;
      const parsed = FoundryProfileSchema.safeParse(normalized);
      if (parsed.success && !seenIds.has(parsed.data.id)) {
        seenIds.add(parsed.data.id);
        profiles.push(parsed.data);
      }
    }
  }

  if (profiles.length === 0) {
    profiles.push({ ...DEFAULT_FOUNDRY_PROFILE });
  }

  const candidateId = typeof rawDefaultId === 'string' ? rawDefaultId.trim() : '';
  const defaultProfileId = profiles.some((p) => p.id === candidateId)
    ? candidateId
    : profiles[0].id;

  return { profiles, defaultProfileId };
}

export function resolveFoundryProfile(
  profiles: readonly FoundryProfile[],
  profileId?: string | null,
  fallbackDefaultId?: string,
): FoundryProfile | null {
  if (!profiles.length) return null;
  if (profileId) {
    const exact = profiles.find((p) => p.id === profileId);
    if (exact) return exact;
  }
  if (fallbackDefaultId) {
    const def = profiles.find((p) => p.id === fallbackDefaultId);
    if (def) return def;
  }
  return profiles[0] ?? null;
}

/**
 * Non-destructively stamps a Foundry Profile onto a FontProject's metadata for export
 * or new-project initialization without altering typeface-specific fields or outlines.
 */
export function applyFoundryProfileToProject(
  project: FontProject,
  profile: FoundryProfile | null | undefined,
): FontProject {
  if (!profile) return project;
  const resolvedManufacturer =
    profile.manufacturer.trim() || profile.name.trim() || project.metadata.foundry;
  const resolvedDesigner = profile.designer.trim() || project.metadata.designer;
  const resolvedVendorId =
    profile.vendorId.trim().toUpperCase().slice(0, 4) || project.metadata.vendorId || 'MHRF';
  const resolvedCopyright = profile.copyright.trim() || project.metadata.copyright;
  const resolvedLicense = profile.licenseDescription.trim() || project.metadata.license;

  return {
    ...project,
    metadata: {
      ...project.metadata,
      designer: resolvedDesigner,
      foundry: resolvedManufacturer,
      vendorId: resolvedVendorId,
      copyright: resolvedCopyright,
      license: resolvedLicense,
      trademark: profile.trademark.trim() || project.metadata.trademark,
      licenseUrl: profile.licenseUrl.trim() || project.metadata.licenseUrl,
      manufacturerUrl: profile.manufacturerUrl.trim() || project.metadata.manufacturerUrl,
      designerUrl: profile.designerUrl.trim() || project.metadata.designerUrl,
      embeddingPermission: profile.embeddingPermission,
    },
  };
}
