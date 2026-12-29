import { useCallback, useMemo, useState } from 'react';
import { computeMarkAttachmentPreview } from '../../../domain/anchorEngine';
import type { StackedDiacriticPresetId } from '../../../domain/stackedDiacriticPreview';
import {
  buildGridSubdivisionPreset,
  scaleIntegerGridSpacing,
  type GridScaleAction,
  type GridSubdivisionPreset,
} from '../../../domain/fontUnits';
import type {
  AnchorClass,
  FontProject,
  GlyphDefinition,
  Guide,
  PinnedRuler,
  SnapPreferences,
} from '../../../domain/types';
import {
  convertRulerToGuide,
  DEFAULT_ANGLED_GUIDE_DEG,
  normalizeGuideAngle,
  type WorkspaceSnapshot,
} from '../../../domain/workspaceEngine';
import type { GuideDraft } from '../workspaceTypes';

interface UseGuidesAndAnchorsParams {
  project: FontProject;
  glyph: GlyphDefinition | null;
  effectiveProjectGuides: Guide[];
  tr: (en: string, ar: string) => string;
  recordHistoryPoint: (snapshotBefore?: WorkspaceSnapshot | null) => void;
  onUpdateGlyph: (
    glyphId: string,
    patch: Partial<GlyphDefinition>,
    immediate?: boolean,
  ) => void;
  onUpdateUserGuides: (guides: Guide[]) => void;
  onUpdateSnapPreferences: (snapPreferences: SnapPreferences) => void;
}

export function useGuidesAndAnchors({
  project,
  glyph,
  effectiveProjectGuides,
  tr,
  recordHistoryPoint,
  onUpdateGlyph,
  onUpdateUserGuides,
  onUpdateSnapPreferences,
}: UseGuidesAndAnchorsParams) {
  const [hoveredGuideId, setHoveredGuideId] = useState<string | null>(null);
  const [selectedGuideId, setSelectedGuideId] = useState<string | null>(null);
  const [measurementSegment, setMeasurementSegmentState] = useState<{
    p1: { x: number; y: number };
    p2: { x: number; y: number };
  } | null>(null);
  const [caliperVisible, setCaliperVisible] = useState(true);

  const setMeasurementSegment: typeof setMeasurementSegmentState = useCallback((next) => {
    setMeasurementSegmentState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      if (resolved) setCaliperVisible(true);
      return resolved;
    });
  }, []);

  const toggleCaliperVisible = useCallback(() => {
    setCaliperVisible((prev) => !prev);
  }, []);

  const clearCaliper = useCallback(() => {
    setMeasurementSegmentState(null);
    setCaliperVisible(true);
  }, []);

  const pinnedRulers = useMemo<PinnedRuler[]>(
    () => glyph?.pinnedRulers ?? [],
    [glyph?.pinnedRulers],
  );

  const handleAddPinnedRuler = useCallback(
    (
      p1: { x: number; y: number },
      p2: { x: number; y: number },
      label?: string,
    ) => {
      if (!glyph) return;
      const existing = glyph.pinnedRulers ?? [];
      const nextRuler: PinnedRuler = {
        id: `ruler_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        p1: { x: Number(p1.x.toFixed(1)), y: Number(p1.y.toFixed(1)) },
        p2: { x: Number(p2.x.toFixed(1)), y: Number(p2.y.toFixed(1)) },
        label: label?.trim() || undefined,
        visible: true,
      };
      recordHistoryPoint();
      onUpdateGlyph(glyph.id, { pinnedRulers: [...existing, nextRuler] }, true);
    },
    [glyph, onUpdateGlyph, recordHistoryPoint],
  );

  const handleTogglePinnedRulerVisible = useCallback(
    (rulerId: string) => {
      if (!glyph) return;
      const existing = glyph.pinnedRulers ?? [];
      if (!existing.some((r) => r.id === rulerId)) return;
      recordHistoryPoint();
      onUpdateGlyph(
        glyph.id,
        {
          pinnedRulers: existing.map((r) =>
            r.id === rulerId ? { ...r, visible: !r.visible } : r,
          ),
        },
        true,
      );
    },
    [glyph, onUpdateGlyph, recordHistoryPoint],
  );

  const handleDeletePinnedRuler = useCallback(
    (rulerId: string) => {
      if (!glyph) return;
      const existing = glyph.pinnedRulers ?? [];
      if (!existing.some((r) => r.id === rulerId)) return;
      recordHistoryPoint();
      onUpdateGlyph(
        glyph.id,
        { pinnedRulers: existing.filter((r) => r.id !== rulerId) },
        true,
      );
    },
    [glyph, onUpdateGlyph, recordHistoryPoint],
  );

  const handleClearAllPinnedRulers = useCallback(() => {
    if (!glyph || (glyph.pinnedRulers?.length ?? 0) === 0) return;
    recordHistoryPoint();
    onUpdateGlyph(glyph.id, { pinnedRulers: [] }, true);
    setMeasurementSegmentState(null);
  }, [glyph, onUpdateGlyph, recordHistoryPoint]);

  const handleConvertRulerToGuide = useCallback(
    (
      ruler: Pick<PinnedRuler, 'p1' | 'p2' | 'label'>,
      mode: 'auto' | 'horizontal' | 'vertical' | 'angled' = 'auto',
      scope: 'project' | 'glyph' = 'glyph',
    ) => {
      if (!glyph) return;
      recordHistoryPoint();
      const guide = convertRulerToGuide(ruler, scope, mode);
      if (scope === 'project') {
        onUpdateUserGuides([...project.userGuides, guide]);
      } else {
        onUpdateGlyph(glyph.id, { guides: [...glyph.guides, guide] }, true);
      }
      setSelectedGuideId(guide.id);
    },
    [glyph, onUpdateGlyph, onUpdateUserGuides, project.userGuides, recordHistoryPoint],
  );

  const [selectedAnchorId, setSelectedAnchorId] = useState<string | null>(null);
  const [placementAnchorClass, setPlacementAnchorClass] = useState<AnchorClass>('top');
  const [previewPartnerGlyphId, setPreviewPartnerGlyphId] = useState<string>('');
  const [stackedDiacriticPresetId, setStackedDiacriticPresetId] =
    useState<StackedDiacriticPresetId>('off');

  const [newGuideDraft, setNewGuideDraft] = useState<GuideDraft>({
    orientation: 'vertical',
    position: '250',
    originY: '0',
    angleDeg: String(DEFAULT_ANGLED_GUIDE_DEG),
    scope: 'project',
    label: '',
  });

  const glyphGuidesList = glyph?.guides;
  const allGuides = useMemo(
    () => [...effectiveProjectGuides, ...(glyphGuidesList ?? [])],
    [effectiveProjectGuides, glyphGuidesList],
  );

  const isMarkGlyph = Boolean(glyph && (glyph.category === 'diacritics' || glyph.form === 'mark'));

  const previewPartnerCandidates = useMemo(() => {
    if (!glyph) return [];
    if (isMarkGlyph) {
      return project.glyphs.filter(
        (g) => g.category === 'arabic_letters' && g.id !== glyph.id,
      );
    }
    return project.glyphs.filter(
      (g) => (g.category === 'diacritics' || g.form === 'mark') && g.id !== glyph.id,
    );
  }, [glyph, isMarkGlyph, project.glyphs]);

  const previewPartnerGlyph = useMemo(
    () => project.glyphs.find((g) => g.id === previewPartnerGlyphId) ?? null,
    [previewPartnerGlyphId, project.glyphs],
  );

  const markAttachmentPreview = useMemo(() => {
    if (!glyph || !previewPartnerGlyph) return null;
    if (isMarkGlyph) {
      return computeMarkAttachmentPreview(previewPartnerGlyph, glyph);
    }
    return computeMarkAttachmentPreview(glyph, previewPartnerGlyph);
  }, [glyph, isMarkGlyph, previewPartnerGlyph]);

  const toggleGrid = useCallback(() => {
    onUpdateSnapPreferences({
      ...project.snapPreferences,
      showGrid: !project.snapPreferences.showGrid,
    });
  }, [onUpdateSnapPreferences, project.snapPreferences]);

  const applyGridSubdivisionPreset = useCallback(
    (preset: GridSubdivisionPreset) => {
      const next = buildGridSubdivisionPreset(
        preset,
        project.metrics.unitsPerEm,
        project.snapPreferences.gridSpacing,
      );
      onUpdateSnapPreferences({
        ...project.snapPreferences,
        showGrid: true,
        gridSpacing: next.majorStep,
        gridSubdivisions: next.subdivisions,
      });
    },
    [onUpdateSnapPreferences, project.metrics.unitsPerEm, project.snapPreferences],
  );

  const scaleGridDensity = useCallback(
    (action: GridScaleAction) => {
      const next = scaleIntegerGridSpacing(
        project.snapPreferences.gridSpacing,
        project.snapPreferences.gridSubdivisions,
        action,
        project.metrics.unitsPerEm,
      );
      onUpdateSnapPreferences({
        ...project.snapPreferences,
        showGrid: true,
        gridSpacing: next.majorStep,
        gridSubdivisions: next.subdivisions,
      });
    },
    [onUpdateSnapPreferences, project.metrics.unitsPerEm, project.snapPreferences],
  );

  const toggleMasterSnap = useCallback(() => {
    onUpdateSnapPreferences({
      ...project.snapPreferences,
      enabled: !project.snapPreferences.enabled,
    });
  }, [onUpdateSnapPreferences, project.snapPreferences]);

  const handleToggleSnapTarget = (target: keyof SnapPreferences['targets']) => {
    onUpdateSnapPreferences({
      ...project.snapPreferences,
      targets: {
        ...project.snapPreferences.targets,
        [target]: !project.snapPreferences.targets[target],
      },
    });
  };

  const handleMoveSnapPriority = (idx: number, direction: -1 | 1) => {
    const order = [...project.snapPreferences.priorityOrder];
    const swapIdx = idx + direction;
    if (swapIdx < 0 || swapIdx >= order.length) return;
    [order[idx], order[swapIdx]] = [order[swapIdx], order[idx]];
    onUpdateSnapPreferences({
      ...project.snapPreferences,
      priorityOrder: order,
    });
  };

  const handleAddGuideManual = () => {
    if (!glyph) return;
    const pos = Number(newGuideDraft.position);
    if (!Number.isFinite(pos)) return;
    const isAngled = newGuideDraft.orientation === 'angled';
    const originYNum = isAngled ? Number(newGuideDraft.originY ?? '0') : undefined;
    const angleNum = isAngled
      ? normalizeGuideAngle(Number(newGuideDraft.angleDeg ?? DEFAULT_ANGLED_GUIDE_DEG))
      : undefined;
    if (isAngled && !Number.isFinite(originYNum)) return;

    recordHistoryPoint();
    const rounded = Math.round(pos);
    const guide: Guide = {
      id: `guide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      orientation: newGuideDraft.orientation,
      position: rounded,
      ...(isAngled
        ? {
            originY: Math.round(originYNum ?? 0),
            angleDeg: angleNum,
          }
        : {}),
      label:
        newGuideDraft.label.trim() ||
        (isAngled ? `${tr('Slant', 'ميل')} ${angleNum}°` : tr('Guide', 'دليل')),
      locked: false,
      visible: true,
      scope: newGuideDraft.scope,
    };

    if (guide.scope === 'project') {
      onUpdateUserGuides([...project.userGuides, guide]);
    } else {
      onUpdateGlyph(glyph.id, { guides: [...glyph.guides, guide] });
    }
    setSelectedGuideId(guide.id);
    setNewGuideDraft((prev) => ({ ...prev, label: '' }));
  };

  const handleUpdateGuide = (guide: Guide, patch: Partial<Guide>) => {
    if (!glyph) return;
    const normalizedPatch: Partial<Guide> =
      patch.angleDeg !== undefined
        ? { ...patch, angleDeg: normalizeGuideAngle(patch.angleDeg) }
        : patch;
    recordHistoryPoint();
    if (normalizedPatch.scope && normalizedPatch.scope !== guide.scope) {
      const updatedGuide: Guide = { ...guide, ...normalizedPatch };
      if (guide.scope === 'project') {
        onUpdateUserGuides(project.userGuides.filter((g) => g.id !== guide.id));
        onUpdateGlyph(glyph.id, { guides: [...glyph.guides, updatedGuide] });
      } else {
        onUpdateGlyph(glyph.id, { guides: glyph.guides.filter((g) => g.id !== guide.id) });
        onUpdateUserGuides([...project.userGuides, updatedGuide]);
      }
      return;
    }

    if (guide.scope === 'project') {
      onUpdateUserGuides(
        project.userGuides.map((g) => (g.id === guide.id ? { ...g, ...normalizedPatch } : g)),
      );
    } else {
      onUpdateGlyph(glyph.id, {
        guides: glyph.guides.map((g) => (g.id === guide.id ? { ...g, ...normalizedPatch } : g)),
      });
    }
  };

  const handleDeleteGuide = (guide: Guide) => {
    if (!glyph) return;
    recordHistoryPoint();
    if (guide.scope === 'project') {
      onUpdateUserGuides(project.userGuides.filter((g) => g.id !== guide.id));
    } else {
      onUpdateGlyph(glyph.id, {
        guides: glyph.guides.filter((g) => g.id !== guide.id),
      });
    }
  };

  const addUserGuideAt = (
    orientation: 'horizontal' | 'vertical' | 'angled',
    position: number,
    label = tr('Guide', 'دليل'),
    scope: 'project' | 'glyph' = 'project',
    options?: { angleDeg?: number; originY?: number },
  ) => {
    if (!glyph) return;
    recordHistoryPoint();
    const isAngled = orientation === 'angled';
    const guide: Guide = {
      id: `guide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      orientation,
      position: Math.round(position),
      ...(isAngled
        ? {
            originY: Math.round(options?.originY ?? 0),
            angleDeg: normalizeGuideAngle(options?.angleDeg ?? DEFAULT_ANGLED_GUIDE_DEG),
          }
        : {}),
      label,
      locked: false,
      visible: true,
      scope,
    };
    if (scope === 'project') {
      onUpdateUserGuides([...project.userGuides, guide]);
    } else {
      onUpdateGlyph(glyph.id, { guides: [...glyph.guides, guide] });
    }
    setSelectedGuideId(guide.id);
  };

  return {
    hoveredGuideId,
    setHoveredGuideId,
    selectedGuideId,
    setSelectedGuideId,
    measurementSegment,
    setMeasurementSegment,
    caliperVisible,
    toggleCaliperVisible,
    clearCaliper,
    pinnedRulers,
    handleAddPinnedRuler,
    handleTogglePinnedRulerVisible,
    handleDeletePinnedRuler,
    handleClearAllPinnedRulers,
    handleConvertRulerToGuide,
    selectedAnchorId,
    setSelectedAnchorId,
    placementAnchorClass,
    setPlacementAnchorClass,
    previewPartnerGlyphId,
    setPreviewPartnerGlyphId,
    stackedDiacriticPresetId,
    setStackedDiacriticPresetId,
    newGuideDraft,
    setNewGuideDraft,
    allGuides,
    isMarkGlyph,
    previewPartnerCandidates,
    previewPartnerGlyph,
    markAttachmentPreview,
    toggleGrid,
    applyGridSubdivisionPreset,
    scaleGridDensity,
    toggleMasterSnap,
    handleToggleSnapTarget,
    handleMoveSnapPriority,
    handleAddGuideManual,
    handleUpdateGuide,
    handleDeleteGuide,
    addUserGuideAt,
  };
}
