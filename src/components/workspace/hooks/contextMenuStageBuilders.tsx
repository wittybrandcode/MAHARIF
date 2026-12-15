import { type Dispatch, type SetStateAction } from 'react';
import {
  ArrowsClockwise,
  ArrowsLeftRight,
  ArrowsOutSimple,
  ArrowUUpLeft,
  ArrowUUpRight,
  ClipboardText,
  Copy,
  CopySimple,
  Crosshair,
  Eye,
  EyeSlash,
  GridFour,
  Lock,
  LockOpen,
  Plus,
  Ruler,
  Scissors,
  SelectionAll,
  Target,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react';
import type { ContextMenuEntry } from '../../StudioContextMenu';
import type { CanvasSelectableObject } from '../../../domain/vector/canvasObjectSelection';
import { ANCHOR_CLASS_META, createRecommendedAnchor } from '../../../domain/anchorEngine';
import {
  buildGridSubdivisionPreset,
  getDefaultGridMajorSpacing,
  GRID_SUBDIVISION_PRESETS,
  resolveIntegerGridMetrics,
  type GridScaleAction,
  type GridSubdivisionPreset,
} from '../../../domain/fontUnits';
import type {
  AnchorClass,
  FontMetrics,
  FontProject,
  GlyphDefinition,
  Guide,
  PinnedRuler,
} from '../../../domain/types';
import {
  DEFAULT_ANGLED_GUIDE_DEG,
  getAngledGuideAngleDeg,
  type WorkspaceHistoryState,
  type WorkspaceSnapshot,
} from '../../../domain/workspaceEngine';
import type { InspectorTab, WorkspaceContextTarget } from '../workspaceTypes';

export interface StageContextMenuDeps {
  project: FontProject;
  glyph: GlyphDefinition;
  m: FontMetrics;
  allGuides: Guide[];
  showCrosshair: boolean;
  setShowCrosshair: Dispatch<SetStateAction<boolean>>;
  showDimensions: boolean;
  setShowDimensions: Dispatch<SetStateAction<boolean>>;
  showNodes: boolean;
  setShowNodes: Dispatch<SetStateAction<boolean>>;
  wireframeMode: boolean;
  setWireframeMode: Dispatch<SetStateAction<boolean>>;
  showContextPreview: boolean;
  setShowContextPreview: Dispatch<SetStateAction<boolean>>;
  showMarkCloud: boolean;
  setShowMarkCloud: Dispatch<SetStateAction<boolean>>;
  showReferenceGhost: boolean;
  setShowReferenceGhost: Dispatch<SetStateAction<boolean>>;
  placementAnchorClass: AnchorClass;
  setSelectedAnchorId: Dispatch<SetStateAction<string | null>>;
  setInspectorTab: Dispatch<SetStateAction<InspectorTab>>;
  setMeasurementSegment: Dispatch<
    SetStateAction<{ p1: { x: number; y: number }; p2: { x: number; y: number } } | null>
  >;
  history: WorkspaceHistoryState;
  tr: (en: string, ar: string) => string;
  recordHistoryPoint: (snapshotBefore?: WorkspaceSnapshot | null) => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  onUpdateUserGuides: (guides: Guide[]) => void;
  onOpenImportModal: (glyphId: string, initialFile?: File | null) => void;
  toggleGrid: () => void;
  applyGridSubdivisionPreset?: (preset: GridSubdivisionPreset) => void;
  scaleGridDensity?: (action: GridScaleAction) => void;
  toggleMasterSnap: () => void;
  handleFitGlyph: () => void;
  handleFitWidth: () => void;
  handleZoomHundredPercent: () => void;
  handleZoomByFactor: (factor: number) => void;
  handleUndo: () => void;
  handleRedo: () => void;
  addUserGuideAt: (
    orientation: 'horizontal' | 'vertical' | 'angled',
    position: number,
    label?: string,
    scope?: 'project' | 'glyph',
    options?: { angleDeg?: number; originY?: number },
  ) => void;
  handleUpdateGuide: (guide: Guide, patch: Partial<Guide>) => void;
  handleDeleteGuide: (guide: Guide) => void;
  pinnedRulers?: PinnedRuler[];
  handleConvertRulerToGuide?: (
    ruler: Pick<PinnedRuler, 'p1' | 'p2' | 'label'>,
    mode?: 'auto' | 'horizontal' | 'vertical' | 'angled',
    scope?: 'project' | 'glyph',
  ) => void;
  handleTogglePinnedRulerVisible?: (rulerId: string) => void;
  handleDeletePinnedRuler?: (rulerId: string) => void;
  handleClearAllPinnedRulers?: () => void;
  canvasObjects?: CanvasSelectableObject[];
  selectedObjectIds?: string[];
  hasClipboard?: boolean;
  clipboardItemCount?: number;
  onCutObjects?: (overrideObjectIds?: string[]) => void;
  onCopyObjects?: (overrideObjectIds?: string[]) => void;
  onPasteObjects?: (mode?: 'offset' | 'in_place' | { x: number; y: number }) => void;
  onDuplicateObjects?: (overrideObjectIds?: string[]) => void;
  onDeleteObjects?: (overrideObjectIds?: string[]) => void;
  onFlipObjects?: (axis: 'horizontal' | 'vertical', overrideObjectIds?: string[]) => void;
  onSelectAllObjects?: () => void;
}

export function buildRulerMenuEntries(
  t: Extract<WorkspaceContextTarget, { kind: 'ruler' }>,
  d: StageContextMenuDeps,
): ContextMenuEntry[] {
  const { tr, glyph, m, allGuides, project, recordHistoryPoint, onUpdateUserGuides, onUpdateGlyph, addUserGuideAt } = d;
  const presets =
    t.orientation === 'vertical'
      ? [
          { label: tr('Advance Center (AW/2)', 'منتصف العرض (AW/2)'), pos: Math.round(glyph.metrics.advanceWidth / 2) },
          { label: tr('LSB Boundary', 'حد الهامش الأيسر (LSB)'), pos: glyph.metrics.leftSideBearing },
          {
            label: tr('RSB Boundary', 'حد الهامش الأيمن (RSB)'),
            pos: glyph.metrics.advanceWidth - glyph.metrics.rightSideBearing,
          },
          { label: tr('Default Margin', 'الهامش الافتراضي'), pos: m.defaultSideBearing },
        ]
      : [
          { label: tr('Baseline', 'خط الأساس'), pos: m.baseline },
          { label: tr('Arabic Body', 'جسم الحرف العربي'), pos: m.arabicBodyHeight },
          { label: tr('Ascender', 'الخط الصاعد'), pos: m.ascender },
          { label: tr('Descender', 'الخط الهابط'), pos: m.descender },
        ];

  const entries: ContextMenuEntry[] = [
    {
      type: 'header',
      label: t.orientation === 'vertical' ? tr('Vertical Guides', 'الأدلة العمودية') : tr('Horizontal Guides', 'الأدلة الأفقية'),
      badge: `${t.fontPosition}u`,
    },
    {
      type: 'item',
      id: 'ruler-add-at-cursor',
      label: t.orientation === 'vertical' ? tr('Add vertical guide', 'إضافة دليل عمودي') : tr('Add horizontal guide', 'إضافة دليل أفقي'),
      rightValue: `${t.fontPosition}u`,
      icon: <Plus weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => addUserGuideAt(t.orientation, t.fontPosition, tr('Guide', 'دليل'), 'project'),
    },
    { type: 'separator' },
    { type: 'header', label: tr('Metric Guide Presets', 'إعدادات الأدلة المسبقة') },
    ...presets.map(
      (preset): ContextMenuEntry => ({
        type: 'item',
        id: `ruler-preset-${preset.label}`,
        label: preset.label,
        rightValue: `${preset.pos}u`,
        icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
        onSelect: () => addUserGuideAt(t.orientation, preset.pos, preset.label, 'project'),
      }),
    ),
  ];

  if (allGuides.length > 0) {
    const anyHidden = allGuides.some((g) => !g.visible);
    entries.push(
      { type: 'separator' },
      {
        type: 'item',
        id: 'ruler-toggle-all-guides',
        label: anyHidden ? tr('Show All Guides', 'إظهار جميع الأدلة') : tr('Hide All Guides', 'إخفاء جميع الأدلة'),
        icon: anyHidden ? <Eye weight="fill" className="w-3.5 h-3.5" /> : <EyeSlash weight="fill" className="w-3.5 h-3.5" />,
        onSelect: () => {
          recordHistoryPoint();
          onUpdateUserGuides(project.userGuides.map((g) => ({ ...g, visible: anyHidden })));
          onUpdateGlyph(glyph.id, { guides: glyph.guides.map((g) => ({ ...g, visible: anyHidden })) });
        },
      },
      {
        type: 'item',
        id: 'ruler-clear-all-guides',
        label: tr('Clear All User Guides', 'مسح جميع الأدلة اليدوية'),
        icon: <Trash weight="fill" className="w-3.5 h-3.5" />,
        danger: true,
        onSelect: () => {
          recordHistoryPoint();
          onUpdateUserGuides([]);
          onUpdateGlyph(glyph.id, { guides: [] });
        },
      },
    );
  }
  return entries;
}

function buildGridSubdivisionsSubmenu(
  id: string,
  d: StageContextMenuDeps,
): ContextMenuEntry {
  const { tr, m, project, toggleGrid, applyGridSubdivisionPreset, scaleGridDensity } = d;
  const resolved = resolveIntegerGridMetrics(
    project.snapPreferences.gridSpacing,
    project.snapPreferences.gridSubdivisions,
  );
  const defaultMajor = getDefaultGridMajorSpacing(m.unitsPerEm);
  const presetLabels: Record<GridSubdivisionPreset, string> = {
    4: tr('4×4 · Quarters', '4 تقسيمات (أرباع)'),
    6: tr('6×6 · Halves & 3rds', '6 تقسيمات (نصف/ثلث)'),
    8: tr('8×8 · Eighths', '8 تقسيمات (أثمان)'),
    10: tr('10×10 · Decimal', '10 تقسيمات (عشري)'),
  };

  return {
    type: 'submenu',
    id,
    label: tr('Grid Subdivisions', 'تقسيمات الشبكة'),
    icon: <GridFour weight="fill" className="w-3.5 h-3.5" />,
    items: [
      {
        type: 'header',
        label: tr('Exact Integer Grid', 'شبكة بوحدات صحيحة'),
        badge: `${resolved.minorStep}u · ${resolved.majorStep}÷${resolved.subdivisions}`,
      },
      ...GRID_SUBDIVISION_PRESETS.map((preset) => {
        const metrics = buildGridSubdivisionPreset(preset, m.unitsPerEm, resolved.majorStep);
        return {
          type: 'item' as const,
          id: `grid-preset-${preset}`,
          label: presetLabels[preset],
          rightValue: `${metrics.minorStep}u · ${metrics.majorStep}u`,
          checked: project.snapPreferences.showGrid && resolved.subdivisions === preset,
          disabled: !applyGridSubdivisionPreset,
          onSelect: () => applyGridSubdivisionPreset?.(preset),
        };
      }),
      { type: 'separator' },
      {
        type: 'item',
        id: 'grid-scale-halve',
        label: tr('Finer Grid', 'تصغير المربع'),
        rightValue: '÷2',
        disabled: !scaleGridDensity || resolved.minorStep <= 1,
        onSelect: () => scaleGridDensity?.('halve'),
      },
      {
        type: 'item',
        id: 'grid-scale-double',
        label: tr('Coarser Grid', 'تكبير المربع'),
        rightValue: '×2',
        disabled: !scaleGridDensity || resolved.majorStep * 2 > 512,
        onSelect: () => scaleGridDensity?.('double'),
      },
      {
        type: 'item',
        id: 'grid-scale-unit',
        label: tr('1u Precision Grid', 'شبكة دقة 1u'),
        rightValue: `1u · ${resolved.subdivisions}u`,
        checked: project.snapPreferences.showGrid && resolved.minorStep === 1,
        disabled: !scaleGridDensity,
        onSelect: () => scaleGridDensity?.('unit'),
      },
      {
        type: 'item',
        id: 'grid-scale-reset',
        label: tr('Reset Default Grid', 'استعادة الافتراضي'),
        rightValue: `${defaultMajor}u`,
        disabled: !scaleGridDensity || resolved.majorStep === defaultMajor,
        onSelect: () => scaleGridDensity?.('reset'),
      },
      { type: 'separator' },
      {
        type: 'item',
        id: `${id}-toggle-grid`,
        label: project.snapPreferences.showGrid
          ? tr('Hide Grid', 'إخفاء الشبكة')
          : tr('Show Grid', 'إظهار الشبكة'),
        shortcut: 'G',
        checked: project.snapPreferences.showGrid,
        onSelect: toggleGrid,
      },
    ],
  };
}

export function buildRulerCornerMenuEntries(d: StageContextMenuDeps): ContextMenuEntry[] {
  const { tr, m, showCrosshair, setShowCrosshair, project, toggleGrid, showDimensions, setShowDimensions, handleFitGlyph, handleZoomHundredPercent } = d;
  return [
    { type: 'header', label: tr('Canvas Origin & Rulers', 'أصل اللوحة والمساطر'), badge: `${m.unitsPerEm} UPM` },
    {
      type: 'item',
      id: 'corner-crosshair',
      label: tr('Live Crosshair', 'المؤشر المتقاطع'),
      shortcut: 'C',
      checked: showCrosshair,
      icon: <Crosshair weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => setShowCrosshair((prev) => !prev),
    },
    {
      type: 'item',
      id: 'corner-grid',
      label: tr('Font-Unit Grid', 'شبكة وحدات الخط'),
      shortcut: 'G',
      checked: project.snapPreferences.showGrid,
      icon: <GridFour weight="fill" className="w-3.5 h-3.5" />,
      onSelect: toggleGrid,
    },
    buildGridSubdivisionsSubmenu('corner-grid-subdivisions-sub', d),
    {
      type: 'item',
      id: 'corner-dimensions',
      label: tr('Dimension Brackets', 'أقواس الأبعاد'),
      shortcut: 'D',
      checked: showDimensions,
      icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => setShowDimensions((prev) => !prev),
    },
    { type: 'separator' },
    {
      type: 'item',
      id: 'corner-fit',
      label: tr('Fit Glyph', 'ملاءمة الحرف'),
      shortcut: '0',
      icon: <ArrowsOutSimple weight="fill" className="w-3.5 h-3.5" />,
      onSelect: handleFitGlyph,
    },
    {
      type: 'item',
      id: 'corner-100',
      label: tr('100% Scale', 'مقياس 100%'),
      shortcut: '1',
      onSelect: handleZoomHundredPercent,
    },
  ];
}

export function buildGuideMenuEntries(
  t: Extract<WorkspaceContextTarget, { kind: 'guide' }>,
  d: StageContextMenuDeps,
): ContextMenuEntry[] {
  const { tr, handleUpdateGuide, addUserGuideAt, handleDeleteGuide } = d;
  const g = t.guide;
  const scopeLabel = g.scope === 'project' ? tr('project', 'المشروع') : tr('glyph', 'الحرف');
  const badgeText =
    g.orientation === 'angled'
      ? `∠${getAngledGuideAngleDeg(g)}° · ${scopeLabel}`
      : `${g.position}u · ${scopeLabel}`;
  return [
    { type: 'header', label: g.label, badge: badgeText },
    {
      type: 'item',
      id: 'guide-lock',
      label: g.locked ? tr('Unlock Guide', 'فتح قفل الدليل') : tr('Lock Guide', 'قفل الدليل'),
      icon: g.locked ? <LockOpen weight="fill" className="w-3.5 h-3.5" /> : <Lock weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => handleUpdateGuide(g, { locked: !g.locked }),
    },
    {
      type: 'item',
      id: 'guide-scope',
      label: g.scope === 'project' ? tr('Move to Glyph Scope', 'نقل إلى نطاق الحرف') : tr('Move to Project Scope', 'نقل إلى نطاق المشروع'),
      icon: <ArrowsLeftRight weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => handleUpdateGuide(g, { scope: g.scope === 'project' ? 'glyph' : 'project' }),
    },
    {
      type: 'item',
      id: 'guide-duplicate',
      label: tr('Duplicate Guide (+20u)', 'تكرار الدليل (+20u)'),
      icon: <Copy weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () =>
        addUserGuideAt(
          g.orientation,
          g.position + 20,
          tr(`${g.label} Copy`, `نسخة ${g.label}`),
          g.scope,
          g.orientation === 'angled'
            ? { angleDeg: getAngledGuideAngleDeg(g), originY: g.originY ?? 0 }
            : undefined,
        ),
    },
    {
      type: 'item',
      id: 'guide-hide',
      label: tr('Hide Guide', 'إخفاء الدليل'),
      icon: <EyeSlash weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => handleUpdateGuide(g, { visible: false }),
    },
    { type: 'separator' },
    {
      type: 'item',
      id: 'guide-delete',
      label: tr('Delete Guide', 'حذف الدليل'),
      icon: <Trash weight="fill" className="w-3.5 h-3.5" />,
      danger: true,
      onSelect: () => handleDeleteGuide(g),
    },
  ];
}

export function buildCaliperMenuEntries(
  t: Extract<WorkspaceContextTarget, { kind: 'caliper' }>,
  d: StageContextMenuDeps,
): ContextMenuEntry[] {
  const {
    tr,
    addUserGuideAt,
    setMeasurementSegment,
    pinnedRulers,
    handleConvertRulerToGuide,
    handleTogglePinnedRulerVisible,
    handleDeletePinnedRuler,
    handleClearAllPinnedRulers,
  } = d;
  const mx = Math.round(t.midpoint.x);
  const my = Math.round(t.midpoint.y);
  const matchedRuler = t.rulerId
    ? pinnedRulers?.find((r) => r.id === t.rulerId) ?? null
    : null;
  const segmentForConvert = matchedRuler
    ? matchedRuler
    : t.p1 && t.p2
      ? { p1: t.p1, p2: t.p2 }
      : null;

  const entries: ContextMenuEntry[] = [
    { type: 'header', label: tr('Pinned Ruler', 'مسطرة قياس'), badge: `${mx}, ${my}u` },
  ];

  if (segmentForConvert && handleConvertRulerToGuide) {
    entries.push({
      type: 'item',
      id: 'caliper-convert-guide',
      label: tr('Convert Ruler to Guide', 'تحويل المسطرة إلى دليل'),
      icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => handleConvertRulerToGuide(segmentForConvert, 'auto', 'glyph'),
    });
  }

  entries.push(
    {
      type: 'item',
      id: 'caliper-guide-v',
      label: tr(`Add Vertical Guide at Midpoint (${mx}u)`, `إضافة دليل عمودي بالمنتصف (${mx}u)`),
      icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => addUserGuideAt('vertical', mx, tr('Ruler Mid X', 'منتصف القياس X'), 'project'),
    },
    {
      type: 'item',
      id: 'caliper-guide-h',
      label: tr(`Add Horizontal Guide at Midpoint (${my}u)`, `إضافة دليل أفقي بالمنتصف (${my}u)`),
      icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => addUserGuideAt('horizontal', my, tr('Ruler Mid Y', 'منتصف القياس Y'), 'project'),
    },
    { type: 'separator' },
  );

  if (matchedRuler && handleTogglePinnedRulerVisible && handleDeletePinnedRuler) {
    entries.push(
      {
        type: 'item',
        id: 'caliper-hide',
        label: tr('Hide Ruler', 'إخفاء المسطرة'),
        icon: <EyeSlash weight="fill" className="w-3.5 h-3.5" />,
        onSelect: () => handleTogglePinnedRulerVisible(matchedRuler.id),
      },
      {
        type: 'item',
        id: 'caliper-delete',
        label: tr('Delete Ruler', 'حذف المسطرة'),
        icon: <Trash weight="fill" className="w-3.5 h-3.5" />,
        danger: true,
        onSelect: () => handleDeletePinnedRuler(matchedRuler.id),
      },
    );
    if ((pinnedRulers?.length ?? 0) > 1 && handleClearAllPinnedRulers) {
      entries.push({
        type: 'item',
        id: 'caliper-clear-all',
        label: tr('Clear All Rulers', 'حذف كل المساطر'),
        icon: <Trash weight="fill" className="w-3.5 h-3.5" />,
        danger: true,
        onSelect: handleClearAllPinnedRulers,
      });
    }
  } else {
    entries.push({
      type: 'item',
      id: 'caliper-clear',
      label: tr('Clear Measurement', 'مسح القياس'),
      shortcut: 'Esc',
      icon: <Trash weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => setMeasurementSegment(null),
    });
  }

  return entries;
}

export function buildCanvasMenuEntries(
  t: Extract<WorkspaceContextTarget, { kind: 'canvas' }>,
  d: StageContextMenuDeps,
): ContextMenuEntry[] {
  const {
    tr, glyph, project, placementAnchorClass, recordHistoryPoint, onUpdateGlyph,
    setSelectedAnchorId, setInspectorTab, addUserGuideAt, toggleGrid, toggleMasterSnap,
    showNodes, setShowNodes, showDimensions, setShowDimensions, wireframeMode, setWireframeMode,
    showCrosshair, setShowCrosshair, showContextPreview, setShowContextPreview,
    showMarkCloud, setShowMarkCloud,
    showReferenceGhost, setShowReferenceGhost, handleFitGlyph, handleFitWidth,
    handleZoomHundredPercent, handleZoomByFactor, history, handleUndo, handleRedo, onOpenImportModal,
    canvasObjects = [],
    selectedObjectIds = [],
    hasClipboard = false,
    clipboardItemCount = 0,
    onCutObjects,
    onCopyObjects,
    onPasteObjects,
    onDuplicateObjects,
    onDeleteObjects,
    onSelectAllObjects,
  } = d;
  const fx = Math.round(t.fontPos.x);
  const fy = Math.round(t.fontPos.y);
  const selectableCount = canvasObjects.filter((o) => o.visible && !o.locked).length;
  const hasSelection = selectedObjectIds.length > 0;
  const pasteBadge = clipboardItemCount > 1 ? `(${clipboardItemCount})` : '';

  const editEntries: ContextMenuEntry[] = [];
  if (hasSelection && onCutObjects && onCopyObjects && onDuplicateObjects && onDeleteObjects) {
    editEntries.push(
      {
        type: 'item',
        id: 'canvas-cut',
        label: tr('Cut', 'قص'),
        shortcut: 'Ctrl+X',
        icon: <Scissors weight="fill" className="w-3.5 h-3.5" />,
        onSelect: () => onCutObjects(),
      },
      {
        type: 'item',
        id: 'canvas-copy',
        label: tr('Copy', 'نسخ'),
        shortcut: 'Ctrl+C',
        icon: <Copy weight="fill" className="w-3.5 h-3.5" />,
        onSelect: () => onCopyObjects(),
      },
    );
  }
  if (onPasteObjects) {
    editEntries.push(
      {
        type: 'item',
        id: 'canvas-paste-here',
        label: pasteBadge ? tr(`Paste Here ${pasteBadge}`, `لصق هنا ${pasteBadge}`) : tr('Paste Here', 'لصق هنا'),
        shortcut: 'Ctrl+V',
        icon: <ClipboardText weight="fill" className="w-3.5 h-3.5" />,
        disabled: !hasClipboard,
        onSelect: () => onPasteObjects({ x: fx, y: fy }),
      },
      {
        type: 'item',
        id: 'canvas-paste-in-place',
        label: tr('Paste in Place', 'لصق في نفس المكان'),
        shortcut: 'Ctrl+Shift+V',
        icon: <ClipboardText weight="regular" className="w-3.5 h-3.5" />,
        disabled: !hasClipboard,
        onSelect: () => onPasteObjects('in_place'),
      },
    );
  }
  if (hasSelection && onDuplicateObjects && onDeleteObjects) {
    editEntries.push(
      {
        type: 'item',
        id: 'canvas-duplicate',
        label: tr('Duplicate', 'تكرار'),
        shortcut: 'Ctrl+D',
        icon: <CopySimple weight="fill" className="w-3.5 h-3.5" />,
        onSelect: () => onDuplicateObjects(),
      },
      {
        type: 'item',
        id: 'canvas-delete-selected',
        label:
          selectedObjectIds.length > 1
            ? tr(`Delete ${selectedObjectIds.length} Objects`, `حذف ${selectedObjectIds.length} عناصر`)
            : tr('Delete Selected', 'حذف المحدد'),
        shortcut: 'Del',
        icon: <Trash weight="fill" className="w-3.5 h-3.5" />,
        danger: true,
        onSelect: () => onDeleteObjects(),
      },
    );
  }
  if (onSelectAllObjects) {
    editEntries.push({
      type: 'item',
      id: 'canvas-select-all',
      label: tr('Select All', 'تحديد الكل'),
      shortcut: 'Ctrl+A',
      icon: <SelectionAll weight="fill" className="w-3.5 h-3.5" />,
      disabled: selectableCount === 0,
      onSelect: onSelectAllObjects,
    });
  }

  return [
    { type: 'header', label: glyph.productionName, badge: `${fx}, ${fy}u` },
    ...editEntries,
    ...(editEntries.length > 0 ? [{ type: 'separator' as const }] : []),
    {
      type: 'item',
      id: 'canvas-add-vguide',
      label: tr('Add Vertical Guide Here', 'إضافة دليل عمودي هنا'),
      rightValue: `${fx}u`,
      icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => addUserGuideAt('vertical', fx, tr('Guide', 'دليل'), 'project'),
    },
    {
      type: 'item',
      id: 'canvas-add-hguide',
      label: tr('Add Horizontal Guide Here', 'إضافة دليل أفقي هنا'),
      rightValue: `${fy}u`,
      icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => addUserGuideAt('horizontal', fy, tr('Guide', 'دليل'), 'project'),
    },
    {
      type: 'item',
      id: 'canvas-add-aguide',
      label: tr(`Add Angled Guide Here (${DEFAULT_ANGLED_GUIDE_DEG}°)`, `إضافة دليل مائل هنا (${DEFAULT_ANGLED_GUIDE_DEG}°)`),
      rightValue: `${fx}, ${fy}u`,
      icon: <Ruler weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () =>
        addUserGuideAt('angled', fx, `${tr('Slant', 'ميل')} ${DEFAULT_ANGLED_GUIDE_DEG}°`, 'project', {
          angleDeg: DEFAULT_ANGLED_GUIDE_DEG,
          originY: fy,
        }),
    },
    {
      type: 'item',
      id: 'canvas-add-anchor',
      label: tr(
        `Add ${ANCHOR_CLASS_META[placementAnchorClass].defaultName} Anchor Here`,
        `إضافة أنكور ${ANCHOR_CLASS_META[placementAnchorClass].defaultName} هنا`,
      ),
      icon: <Target weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => {
        recordHistoryPoint();
        const newAnchor = createRecommendedAnchor(
          glyph,
          placementAnchorClass,
          project.metrics,
          glyph.anchors,
          { x: fx, y: fy },
        );
        onUpdateGlyph(glyph.id, { anchors: [...glyph.anchors, newAnchor] });
        setSelectedAnchorId(newAnchor.id);
        setInspectorTab('anchors');
      },
    },
    { type: 'separator' },
    buildGridSubdivisionsSubmenu('canvas-grid-subdivisions-sub', d),
    {
      type: 'submenu',
      id: 'canvas-overlays-sub',
      label: tr('View Overlays', 'طبقات العرض'),
      icon: <Eye weight="fill" className="w-3.5 h-3.5" />,
      items: [
        { type: 'item', id: 'overlay-grid', label: tr('Font-Unit Grid', 'شبكة وحدات الخط'), shortcut: 'G', checked: project.snapPreferences.showGrid, onSelect: toggleGrid },
        { type: 'item', id: 'overlay-snap', label: tr('Master Snapping', 'الالتقاط الرئيسي'), shortcut: 'S', checked: project.snapPreferences.enabled, onSelect: toggleMasterSnap },
        { type: 'item', id: 'overlay-nodes', label: tr('Nodes & Handles', 'العقد والأذرع'), shortcut: 'N', checked: showNodes, onSelect: () => setShowNodes((prev) => !prev) },
        { type: 'item', id: 'overlay-dimensions', label: tr('Dimension Brackets', 'أقواس الأبعاد'), shortcut: 'D', checked: showDimensions, onSelect: () => setShowDimensions((prev) => !prev) },
        { type: 'item', id: 'overlay-wireframe', label: tr('Outline Wireframe', 'وضع الخطوط الهيكلية'), shortcut: 'W', checked: wireframeMode, onSelect: () => setWireframeMode((prev) => !prev) },
        { type: 'item', id: 'overlay-crosshair', label: tr('Live Crosshair', 'المؤشر المتقاطع'), shortcut: 'C', checked: showCrosshair, onSelect: () => setShowCrosshair((prev) => !prev) },
        { type: 'item', id: 'overlay-context', label: tr('Arabic Joining Context', 'معاينة سياق الربط العربي'), shortcut: 'J', checked: showContextPreview, onSelect: () => setShowContextPreview((prev) => !prev) },
        { type: 'item', id: 'overlay-mark-cloud', label: tr('Mark Cloud Overlay', 'معاينة التشكيل الجماعي'), shortcut: 'Shift+M', checked: showMarkCloud, onSelect: () => setShowMarkCloud((prev) => !prev) },
        { type: 'item', id: 'overlay-ghost', label: tr('Arabic Reference Ghost', 'المرجع العربي الشفاف'), checked: showReferenceGhost, onSelect: () => setShowReferenceGhost((prev) => !prev) },
      ],
    },
    {
      type: 'submenu',
      id: 'canvas-zoom-sub',
      label: tr('Zoom & Navigation', 'التكبير والتنقل'),
      icon: <ArrowsOutSimple weight="fill" className="w-3.5 h-3.5" />,
      items: [
        { type: 'item', id: 'zoom-fit-glyph', label: tr('Fit Glyph', 'ملاءمة الحرف'), shortcut: '0', onSelect: handleFitGlyph },
        { type: 'item', id: 'zoom-fit-aw', label: tr('Fit Advance Width', 'ملاءمة عرض التقدم'), onSelect: handleFitWidth },
        { type: 'item', id: 'zoom-100', label: tr('100% Scale', 'مقياس 100%'), shortcut: '1', onSelect: handleZoomHundredPercent },
        { type: 'separator' },
        { type: 'item', id: 'zoom-in', label: tr('Zoom In', 'تكبير'), shortcut: '+', onSelect: () => handleZoomByFactor(1.25) },
        { type: 'item', id: 'zoom-out', label: tr('Zoom Out', 'تصغير'), shortcut: '-', onSelect: () => handleZoomByFactor(0.8) },
      ],
    },
    { type: 'separator' },
    { type: 'item', id: 'canvas-undo', label: tr('Undo', 'تراجع'), shortcut: 'Ctrl+Z', icon: <ArrowUUpLeft weight="fill" className="w-3.5 h-3.5" />, disabled: history.past.length === 0, onSelect: handleUndo },
    { type: 'item', id: 'canvas-redo', label: tr('Redo', 'إعادة'), shortcut: 'Ctrl+Shift+Z', icon: <ArrowUUpRight weight="fill" className="w-3.5 h-3.5" />, disabled: history.future.length === 0, onSelect: handleRedo },
    { type: 'separator' },
    {
      type: 'item',
      id: 'canvas-import-svg',
      label: glyph.asset ? tr('Replace SVG…', 'استبدال SVG…') : tr('Import SVG…', 'استيراد SVG…'),
      icon: glyph.asset ? <ArrowsClockwise weight="fill" className="w-3.5 h-3.5" /> : <UploadSimple weight="fill" className="w-3.5 h-3.5" />,
      onSelect: () => onOpenImportModal(glyph.id),
    },
  ];
}
