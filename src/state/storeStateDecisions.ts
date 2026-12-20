import { realignDependentSmartDots } from '../domain/arabicSmartTools';
import {
  buildGlyphLookupMap,
  glyphHasResolvedArtwork,
  syncDependentGlyphMetrics,
} from '../domain/componentResolver';
import { propagateLinkedMetrics } from '../domain/metricsLinking';
import { buildGlyphAssetForOutline } from '../domain/nodeToolEngine';
import type { FontProject, GlyphDefinition, GlyphStatus, ProjectSnapshot } from '../domain/types';
import {
  createEmptyHistory,
  pushWorkspaceHistory,
  stepRedoHistory,
  stepUndoHistory,
  type WorkspaceHistoryState,
  type WorkspaceSnapshot,
} from '../domain/workspaceEngine';

export function buildWorkspaceHistoryKey(projectId: string, glyphId: string): string {
  return `${projectId}:${glyphId}`;
}

export function canPersistOrMutateProject(
  projectId: string | null | undefined,
  deletedProjectIds: ReadonlySet<string>,
): projectId is string {
  return Boolean(projectId) && !deletedProjectIds.has(projectId!);
}

export function resolveFallbackActiveProjectAfterDelete(
  projects: readonly FontProject[],
  deletedProjectId: string,
  currentActiveProjectId: string | null,
): { remaining: FontProject[]; nextActiveProject: FontProject | null } {
  const remaining = projects.filter((p) => p.id !== deletedProjectId);
  if (currentActiveProjectId !== deletedProjectId) {
    return {
      remaining,
      nextActiveProject: remaining.find((p) => p.id === currentActiveProjectId) ?? null,
    };
  }
  const nextActiveProject = remaining.find((p) => !p.archived) ?? remaining[0] ?? null;
  return { remaining, nextActiveProject };
}

export function shouldLoadSnapshotsForProject(
  snapshotsByProject: Readonly<Record<string, ProjectSnapshot[] | undefined>>,
  projectId: string | null,
  forceRefresh = false,
): boolean {
  if (!projectId) return false;
  if (forceRefresh) return true;
  return snapshotsByProject[projectId] === undefined;
}

export function pushWorkspaceHistoryRecord(
  historyByKey: Readonly<Record<string, WorkspaceHistoryState>>,
  projectId: string | null,
  glyphId: string,
  snapshot: WorkspaceSnapshot,
): Record<string, WorkspaceHistoryState> {
  if (!projectId) return historyByKey as Record<string, WorkspaceHistoryState>;
  const key = buildWorkspaceHistoryKey(projectId, glyphId);
  return {
    ...historyByKey,
    [key]: pushWorkspaceHistory(historyByKey[key] ?? createEmptyHistory(), snapshot),
  };
}

export function undoWorkspaceHistoryRecord(
  historyByKey: Readonly<Record<string, WorkspaceHistoryState>>,
  projectId: string | null,
  glyphId: string,
  currentSnapshot: WorkspaceSnapshot,
): {
  nextHistoryByKey: Record<string, WorkspaceHistoryState>;
  restored: WorkspaceSnapshot | null;
} {
  if (!projectId) {
    return { nextHistoryByKey: historyByKey as Record<string, WorkspaceHistoryState>, restored: null };
  }
  const key = buildWorkspaceHistoryKey(projectId, glyphId);
  const existing = historyByKey[key] ?? createEmptyHistory();
  const res = stepUndoHistory(existing, currentSnapshot);
  if (!res.restored) {
    return { nextHistoryByKey: historyByKey as Record<string, WorkspaceHistoryState>, restored: null };
  }
  return {
    nextHistoryByKey: { ...historyByKey, [key]: res.nextHistory },
    restored: res.restored,
  };
}

export function redoWorkspaceHistoryRecord(
  historyByKey: Readonly<Record<string, WorkspaceHistoryState>>,
  projectId: string | null,
  glyphId: string,
  currentSnapshot: WorkspaceSnapshot,
): {
  nextHistoryByKey: Record<string, WorkspaceHistoryState>;
  restored: WorkspaceSnapshot | null;
} {
  if (!projectId) {
    return { nextHistoryByKey: historyByKey as Record<string, WorkspaceHistoryState>, restored: null };
  }
  const key = buildWorkspaceHistoryKey(projectId, glyphId);
  const existing = historyByKey[key] ?? createEmptyHistory();
  const res = stepRedoHistory(existing, currentSnapshot);
  if (!res.restored) {
    return { nextHistoryByKey: historyByKey as Record<string, WorkspaceHistoryState>, restored: null };
  }
  return {
    nextHistoryByKey: { ...historyByKey, [key]: res.nextHistory },
    restored: res.restored,
  };
}

export function clearProjectWorkspaceHistoryMap(
  historyByKey: Readonly<Record<string, WorkspaceHistoryState>>,
  projectId: string,
): Record<string, WorkspaceHistoryState> {
  const prefix = `${projectId}:`;
  let changed = false;
  const next: Record<string, WorkspaceHistoryState> = {};
  for (const [key, val] of Object.entries(historyByKey)) {
    if (key.startsWith(prefix)) {
      changed = true;
    } else {
      next[key] = val;
    }
  }
  return changed ? next : (historyByKey as Record<string, WorkspaceHistoryState>);
}

export function getModifiedGlyphIdsForProject(
  historyByKey: Readonly<Record<string, WorkspaceHistoryState>>,
  projectId: string | null | undefined,
): Set<string> {
  const out = new Set<string>();
  if (!projectId) return out;
  const prefix = `${projectId}:`;
  for (const [key, hist] of Object.entries(historyByKey)) {
    if (key.startsWith(prefix) && hist.past.length > 0) {
      out.add(key.slice(prefix.length));
    }
  }
  return out;
}

export function applyWorkspaceSnapshotToProject(
  project: FontProject,
  snapshot: WorkspaceSnapshot,
): FontProject {
  const preById = buildGlyphLookupMap(project.glyphs);
  const updatedGlyphs = project.glyphs.map((g) => {
    if (g.id !== snapshot.glyphId) return g;
    const hasPathData =
      Array.isArray(snapshot.normalizedPathData) && snapshot.normalizedPathData.length > 0;
    const hasLiveSpines =
      Array.isArray(snapshot.liveSpines) && snapshot.liveSpines.length > 0;
    const nextAsset =
      hasPathData || hasLiveSpines
        ? buildGlyphAssetForOutline(
            g,
            snapshot.normalizedPathData ?? [],
            snapshot.boundsInFontUnits,
            snapshot.cornerNodeKeys,
            snapshot.contourMetadata ?? null,
            snapshot.liveSpines ?? null,
          )
        : null;
    const nextComponents = snapshot.glyphComponents
      ? snapshot.glyphComponents.map((c) => ({ ...c }))
      : g.components ?? [];
    const candidateGlyph = {
      ...g,
      asset: nextAsset,
      backgroundLayer: snapshot.backgroundLayer
        ? {
            pathData: [...snapshot.backgroundLayer.pathData],
            visible: snapshot.backgroundLayer.visible,
            opacity: snapshot.backgroundLayer.opacity,
            tracingImage: snapshot.backgroundLayer.tracingImage
              ? { ...snapshot.backgroundLayer.tracingImage }
              : undefined,
          }
        : undefined,
      components: nextComponents,
      metrics: { ...snapshot.glyphMetrics },
      guides: snapshot.glyphGuides.map((guide) => ({ ...guide })),
      pinnedRulers: snapshot.glyphPinnedRulers
        ? snapshot.glyphPinnedRulers.map((r) => ({
            ...r,
            p1: { ...r.p1 },
            p2: { ...r.p2 },
          }))
        : g.pinnedRulers,
      anchors: snapshot.glyphAnchors.map((anc) => ({ ...anc })),
      updatedAt: new Date().toISOString(),
    };
    const nextStatus: typeof g.status = glyphHasResolvedArtwork(candidateGlyph, preById)
      ? g.status === 'empty'
        ? 'imported'
        : g.status
      : 'empty';
    return {
      ...candidateGlyph,
      status: nextStatus,
    };
  });

  const syncedGlyphs = syncDependentGlyphMetrics(updatedGlyphs, [snapshot.glyphId]);
  const propagatedGlyphs = propagateLinkedMetrics(syncedGlyphs).glyphs;
  const realignedGlyphs = realignDependentSmartDots(
    propagatedGlyphs,
    [snapshot.glyphId],
    project.metrics,
  );
  return {
    ...project,
    userGuides: snapshot.projectGuides.map((g) => ({ ...g })),
    glyphs: realignedGlyphs,
  };
}

/**
 * Removes a glyph's own vector `asset` while preserving valid status when the glyph
 * still renders resolved artwork via linked components.
 */
export function removeOwnArtworkFromGlyph(
  glyph: GlyphDefinition,
  glyphsById: ReadonlyMap<string, GlyphDefinition>,
  updatedAt = new Date().toISOString(),
): GlyphDefinition {
  const candidate: GlyphDefinition = {
    ...glyph,
    asset: null,
    validationIssues: [],
    updatedAt,
  };
  const hasResolved = glyphHasResolvedArtwork(candidate, glyphsById);
  const nextStatus: GlyphStatus = hasResolved
    ? glyph.status === 'empty'
      ? 'imported'
      : glyph.status
    : 'empty';
  return {
    ...candidate,
    status: nextStatus,
  };
}

// ---------------------------------------------------------------------------
// Unified Project-Level Transaction & Undo/Redo History Decisions (Wave 2)
// ---------------------------------------------------------------------------

export type ProjectCacheInvalidationScope = 'none' | 'compile' | 'all';

export interface ProjectHistoryEntry {
  label: string;
  beforeProject: FontProject;
  coalesceKey?: string;
  timestamp: number;
}

export interface ProjectHistoryStack {
  past: ProjectHistoryEntry[];
  future: ProjectHistoryEntry[];
}

export const MAX_PROJECT_HISTORY_DEPTH = 40;
export const DEFAULT_COALESCE_WINDOW_MS = 1200;

export function createEmptyProjectHistory(): ProjectHistoryStack {
  return { past: [], future: [] };
}

/**
 * Pure recipe evaluator: returns null if the recipe produced a strict reference no-op,
 * otherwise returns an immutable updated project stamped with `updatedAt`.
 */
export function resolveNextProjectOnMutation(
  current: FontProject,
  recipe: (project: FontProject) => FontProject,
  nowIso: string = new Date().toISOString(),
): FontProject | null {
  const next = recipe(current);
  if (next === current) {
    return null;
  }
  return {
    ...next,
    updatedAt: nowIso,
  };
}

/**
 * Pushes a project-level undo entry for `projectId`.
 * Consecutive mutations sharing the same `coalesceKey` within `coalesceWindowMs`
 * collapse into a single undo step while preserving the original `beforeProject`.
 */
export function pushProjectHistoryEntry(
  historyByProject: Readonly<Record<string, ProjectHistoryStack>>,
  projectId: string | null | undefined,
  entry: ProjectHistoryEntry,
  maxDepth: number = MAX_PROJECT_HISTORY_DEPTH,
  coalesceWindowMs: number = DEFAULT_COALESCE_WINDOW_MS,
): Record<string, ProjectHistoryStack> {
  if (!projectId) {
    return historyByProject as Record<string, ProjectHistoryStack>;
  }
  const existing = historyByProject[projectId] ?? createEmptyProjectHistory();
  const prevPast = existing.past;
  const last = prevPast[prevPast.length - 1];

  const canCoalesce =
    Boolean(entry.coalesceKey) &&
    Boolean(last?.coalesceKey) &&
    last.coalesceKey === entry.coalesceKey &&
    entry.timestamp - last.timestamp <= coalesceWindowMs;

  let nextPast: ProjectHistoryEntry[];
  if (canCoalesce && last) {
    nextPast = [
      ...prevPast.slice(0, -1),
      {
        ...last,
        label: entry.label,
        timestamp: entry.timestamp,
      },
    ];
  } else {
    nextPast = [...prevPast, entry];
    if (nextPast.length > maxDepth) {
      nextPast = nextPast.slice(nextPast.length - maxDepth);
    }
  }

  return {
    ...historyByProject,
    [projectId]: {
      past: nextPast,
      future: [],
    },
  };
}

export function stepUndoProjectHistory(
  historyByProject: Readonly<Record<string, ProjectHistoryStack>>,
  projectId: string | null | undefined,
  currentProject: FontProject,
  nowMs: number = Date.now(),
  maxDepth: number = MAX_PROJECT_HISTORY_DEPTH,
): {
  nextHistoryByProject: Record<string, ProjectHistoryStack>;
  restoredProject: FontProject | null;
  undoneLabel: string | null;
} {
  if (!projectId) {
    return {
      nextHistoryByProject: historyByProject as Record<string, ProjectHistoryStack>,
      restoredProject: null,
      undoneLabel: null,
    };
  }
  const existing = historyByProject[projectId];
  if (!existing || existing.past.length === 0) {
    return {
      nextHistoryByProject: historyByProject as Record<string, ProjectHistoryStack>,
      restoredProject: null,
      undoneLabel: null,
    };
  }

  const popped = existing.past[existing.past.length - 1];
  const nextPast = existing.past.slice(0, -1);
  let nextFuture: ProjectHistoryEntry[] = [
    ...existing.future,
    {
      label: popped.label,
      beforeProject: currentProject,
      timestamp: nowMs,
    },
  ];
  if (nextFuture.length > maxDepth) {
    nextFuture = nextFuture.slice(nextFuture.length - maxDepth);
  }

  return {
    nextHistoryByProject: {
      ...historyByProject,
      [projectId]: {
        past: nextPast,
        future: nextFuture,
      },
    },
    restoredProject: popped.beforeProject,
    undoneLabel: popped.label,
  };
}

export function stepRedoProjectHistory(
  historyByProject: Readonly<Record<string, ProjectHistoryStack>>,
  projectId: string | null | undefined,
  currentProject: FontProject,
  nowMs: number = Date.now(),
  maxDepth: number = MAX_PROJECT_HISTORY_DEPTH,
): {
  nextHistoryByProject: Record<string, ProjectHistoryStack>;
  restoredProject: FontProject | null;
  redoneLabel: string | null;
} {
  if (!projectId) {
    return {
      nextHistoryByProject: historyByProject as Record<string, ProjectHistoryStack>,
      restoredProject: null,
      redoneLabel: null,
    };
  }
  const existing = historyByProject[projectId];
  if (!existing || existing.future.length === 0) {
    return {
      nextHistoryByProject: historyByProject as Record<string, ProjectHistoryStack>,
      restoredProject: null,
      redoneLabel: null,
    };
  }

  const popped = existing.future[existing.future.length - 1];
  const nextFuture = existing.future.slice(0, -1);
  let nextPast: ProjectHistoryEntry[] = [
    ...existing.past,
    {
      label: popped.label,
      beforeProject: currentProject,
      timestamp: nowMs,
    },
  ];
  if (nextPast.length > maxDepth) {
    nextPast = nextPast.slice(nextPast.length - maxDepth);
  }

  return {
    nextHistoryByProject: {
      ...historyByProject,
      [projectId]: {
        past: nextPast,
        future: nextFuture,
      },
    },
    restoredProject: popped.beforeProject,
    redoneLabel: popped.label,
  };
}

export function clearProjectHistoryForProject(
  historyByProject: Readonly<Record<string, ProjectHistoryStack>>,
  projectId: string,
): Record<string, ProjectHistoryStack> {
  if (!(projectId in historyByProject)) {
    return historyByProject as Record<string, ProjectHistoryStack>;
  }
  const next = { ...historyByProject };
  delete next[projectId];
  return next;
}

