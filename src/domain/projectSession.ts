import type { NavigationSection } from './types';

export interface ProjectWorkspaceSession {
  openTabGlyphIds: string[];
  lastActiveGlyphId: string | null;
  activeSection?: Exclude<NavigationSection, 'projects'>;
  zoomPercent?: number;
}

export type ProjectSessionMap = Record<string, ProjectWorkspaceSession>;

export const SESSION_STORAGE_KEY = 'maharif:sessionByProject:v1';
const LEGACY_TABS_STORAGE_KEY = 'afstudio:openTabsByProject:v1';

export function loadProjectSessions(): ProjectSessionMap {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    const result: ProjectSessionMap = {};

    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [projectId, entry] of Object.entries(parsed)) {
          if (!entry || typeof entry !== 'object') continue;
          const record = entry as Record<string, unknown>;
          const openTabGlyphIds = Array.isArray(record.openTabGlyphIds)
            ? record.openTabGlyphIds.filter((id): id is string => typeof id === 'string')
            : [];
          const lastActiveGlyphId =
            typeof record.lastActiveGlyphId === 'string' ? record.lastActiveGlyphId : null;
          result[projectId] = {
            openTabGlyphIds,
            lastActiveGlyphId,
            activeSection:
              typeof record.activeSection === 'string'
                ? (record.activeSection as Exclude<NavigationSection, 'projects'>)
                : undefined,
            zoomPercent:
              typeof record.zoomPercent === 'number' && Number.isFinite(record.zoomPercent)
                ? record.zoomPercent
                : undefined,
          };
        }
        return result;
      }
    }

    // Silent one-time migration from legacy open-tabs storage key
    const legacyRaw = window.localStorage.getItem(LEGACY_TABS_STORAGE_KEY);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw);
      if (legacyParsed && typeof legacyParsed === 'object') {
        for (const [projectId, tabs] of Object.entries(legacyParsed)) {
          if (Array.isArray(tabs)) {
            const cleanTabs = tabs.filter((id): id is string => typeof id === 'string');
            result[projectId] = {
              openTabGlyphIds: cleanTabs,
              lastActiveGlyphId: cleanTabs[0] ?? null,
            };
          }
        }
      }
    }

    return result;
  } catch {
    return {};
  }
}

export function saveProjectSessions(sessions: ProjectSessionMap): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    // Non-blocking UI preference storage
  }
}

export function resolveActiveGlyphForSession(
  session: ProjectWorkspaceSession | undefined,
  validGlyphIds: Set<string>,
  fallbackGlyphId: string | null,
): { openTabs: string[]; activeGlyphId: string | null } {
  const openTabs = (session?.openTabGlyphIds ?? []).filter((id) => validGlyphIds.has(id));
  const candidate = session?.lastActiveGlyphId ?? null;
  if (candidate && validGlyphIds.has(candidate)) {
    return {
      openTabs: openTabs.length > 0 ? openTabs : [candidate],
      activeGlyphId: candidate,
    };
  }
  const activeGlyphId = openTabs[0] ?? fallbackGlyphId;
  return {
    openTabs: openTabs.length > 0 ? openTabs : activeGlyphId ? [activeGlyphId] : [],
    activeGlyphId,
  };
}
