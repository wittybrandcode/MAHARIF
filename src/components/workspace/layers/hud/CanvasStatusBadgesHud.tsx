import type {
  LiveJoiningDiagnostics,
  MarkCloudResult,
} from '../../../../domain/arabicSmartTools';
import type { GlyphWindingReport } from '../../../../domain/pathGeometry';
import type { GlyphDefinition } from '../../../../domain/types';
import type { CaliperMeasurement, SnapResult } from '../../../../domain/workspaceEngine';
import { useUiLocale } from '../../../../i18n/uiLocale';
import type { TransientDragBadgeModel } from '../../hooks/dragReadoutModel';
import type { DragInteraction } from '../../workspaceTypes';
import { PathHygieneAlertBanner } from './PathHygieneAlertBanner';

export interface CanvasStatusBadgesHudProps {
  glyph: GlyphDefinition;
  isDraggingSvg: boolean;
  hasContextToolbar: boolean;
  transientBadge: TransientDragBadgeModel | null;
  activeSnapX: SnapResult | null;
  activeSnapY: SnapResult | null;
  activeCaliper: CaliperMeasurement | null;
  altPressed: boolean;
  shiftPressed: boolean;
  dragState: DragInteraction | null;
  showMarkCloud: boolean;
  markCloudOverlay: MarkCloudResult | null;
  showContextPreview: boolean;
  joiningDiagnostics: LiveJoiningDiagnostics | null;
  windingReport?: GlyphWindingReport | null;
  onFixPathHygiene?: () => void;
}

export function CanvasStatusBadgesHud({
  glyph,
  isDraggingSvg,
  hasContextToolbar,
  transientBadge,
  activeSnapX,
  activeSnapY,
  activeCaliper,
  altPressed,
  shiftPressed,
  dragState,
  showMarkCloud,
  markCloudOverlay,
  showContextPreview,
  joiningDiagnostics,
  windingReport = null,
  onFixPathHygiene,
}: CanvasStatusBadgesHudProps) {
  const { locale, tr } = useUiLocale();

  return (
    <>
      {isDraggingSvg && (
        <div
          data-testid="workspace-file-drop-overlay"
          className="absolute inset-4 z-20 border-2 border-accent-primary bg-accent-surface/90 rounded-none flex items-center justify-center pointer-events-none"
        >
          <div dir={locale === 'ar' ? 'rtl' : 'ltr'} className="text-center space-y-1 px-4">
            <div className="text-sm font-semibold text-accent-primary">
              {tr('Drop .svg, .otf/.ttf font, or tracing image into', 'أفلت .svg أو ملف خط .otf/.ttf أو صورة شفّ في')}{' '}
              <span dir="ltr" className="font-mono text-ink-primary">
                {glyph.productionName}
              </span>
            </div>
            <div className="text-xs text-ink-secondary">
              {tr(
                '1 SVG imports to slot · Multi-SVG opens Batch · OTF/TTF opens Font Importer · PNG/JPG loads Tracing',
                'ملف SVG واحد للخانة الحالية · عدة ملفات للاستيراد المجمّع · OTF/TTF لمستورد الخطوط · PNG/JPG لطبقة الشفّ',
              )}
            </div>
          </div>
        </div>
      )}

      {transientBadge && (
        <div
          dir="ltr"
          data-testid="transient-drag-badge"
          style={{ left: `${transientBadge.screenX}px`, top: `${transientBadge.screenY}px` }}
          className="absolute z-30 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-none bg-surface-well border border-accent-primary/85 text-[11px] font-mono tabular-nums text-ink-primary shadow-lg pointer-events-none whitespace-nowrap"
        >
          <span>{transientBadge.primaryText}</span>
          {transientBadge.kind === 'handle' && transientBadge.axisAligned && (
            <span
              data-testid="transient-drag-ortho-flag"
              className="text-accent-primary font-bold"
              title="Orthogonal (0° / 90°)"
            >
              ⊥
            </span>
          )}
          {transientBadge.kind === 'handle' &&
            !transientBadge.axisAligned &&
            transientBadge.diagonal45 && (
              <span className="text-accent-primary" title="45° Diagonal">
                ◇
              </span>
            )}
        </div>
      )}

      {!altPressed && (activeSnapX?.snapped || activeSnapY?.snapped) && (
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          data-testid="workspace-snap-badge"
          className={`absolute right-3 px-2.5 py-1 rounded-none bg-accent-surface border border-accent-primary text-[11px] font-mono text-accent-primary pointer-events-none shadow-lg ${
            hasContextToolbar ? 'top-12' : 'top-3'
          }`}
        >
          {tr('Snap:', 'التقاط:')}{' '}
          <span dir="ltr" className="text-ink-primary">
            {[activeSnapX?.label, activeSnapY?.label].filter(Boolean).join(' · ')}
          </span>
        </div>
      )}

      {(activeCaliper || altPressed || (shiftPressed && dragState?.kind === 'scale_outline')) && (
        <div
          dir="ltr"
          className="absolute bottom-3 left-3 px-2.5 py-1 rounded-none bg-surface-raised border border-line-default text-[11px] font-mono tabular-nums text-ink-secondary flex items-center gap-3 pointer-events-none"
        >
          {activeCaliper && <span className="text-accent-primary">D {activeCaliper.distance}u</span>}
          {altPressed && (
            <span className="text-ink-primary">{tr('Alt: Snap Bypassed', 'Alt: تجاوز الالتقاط')}</span>
          )}
          {shiftPressed && dragState?.kind === 'scale_outline' && (
            <span className="text-accent-primary">
              {tr('Shift: Aspect Toggle', 'Shift: تبديل تقييد النسبة')}
            </span>
          )}
        </div>
      )}

      {((showMarkCloud && markCloudOverlay?.applicable) ||
        (showContextPreview && joiningDiagnostics?.applicable)) && (
        <div
          dir={locale === 'ar' ? 'rtl' : 'ltr'}
          className="absolute bottom-3 right-3 z-20 flex flex-col items-end gap-1 pointer-events-none"
        >
          {showMarkCloud && markCloudOverlay?.applicable && (
            <div
              data-testid="workspace-mark-cloud-hud"
              data-collisions={markCloudOverlay.collisionCount}
              className={`px-2 py-1 rounded-none border text-[10.5px] font-mono tabular-nums shadow-md flex items-center gap-2 ${
                markCloudOverlay.collisionCount > 0
                  ? 'bg-status-danger-surface/95 border-status-danger text-status-danger-soft'
                  : markCloudOverlay.tightCount > 0
                    ? 'bg-status-warn-surface/95 border-status-warn text-status-warn-soft'
                    : 'bg-[#17232B]/95 border-status-info text-status-info-soft'
              }`}
            >
              <span className="font-sans font-semibold">{tr('Mark Cloud', 'تشكيل جماعي')}</span>
              <span dir="ltr">
                {markCloudOverlay.collisionCount > 0
                  ? `${markCloudOverlay.collisionCount} ${tr('collision', 'تصادم')}${markCloudOverlay.minClearance !== null ? ` (${markCloudOverlay.minClearance}u)` : ''}`
                  : `${markCloudOverlay.items.length} ${tr('clear', 'سليم')}${markCloudOverlay.minClearance !== null ? ` (+${markCloudOverlay.minClearance}u)` : ''}`}
              </span>
            </div>
          )}

          {showContextPreview && joiningDiagnostics?.applicable && (
            <div
              data-testid="workspace-joining-hud"
              data-joining-status={joiningDiagnostics.overallStatus}
              className={`px-2 py-1 rounded-none border text-[10.5px] font-mono tabular-nums shadow-md flex items-center gap-2 ${
                joiningDiagnostics.overallStatus === 'gap'
                  ? 'bg-status-danger-surface/95 border-status-danger text-status-danger-soft'
                  : joiningDiagnostics.overallStatus === 'step_mismatch'
                    ? 'bg-status-warn-surface/95 border-status-warn text-status-warn-soft'
                    : joiningDiagnostics.overallStatus === 'ok'
                      ? 'bg-accent-surface/95 border-accent-primary text-accent-bright'
                      : 'bg-surface-raised/95 border-line-default text-ink-secondary'
              }`}
            >
              <span className="font-sans font-semibold">{tr('Joining', 'الوصل')}</span>
              <span dir="ltr">
                {[
                  joiningDiagnostics.rightSeam
                    ? `R:${joiningDiagnostics.rightSeam.status === 'ok' ? '✓' : joiningDiagnostics.rightSeam.status === 'gap' ? `${joiningDiagnostics.rightSeam.overlapUnits}u` : joiningDiagnostics.rightSeam.status === 'step_mismatch' ? `Δ${joiningDiagnostics.rightSeam.verticalStepDelta}u` : '—'}`
                    : null,
                  joiningDiagnostics.leftSeam
                    ? `L:${joiningDiagnostics.leftSeam.status === 'ok' ? '✓' : joiningDiagnostics.leftSeam.status === 'gap' ? `${joiningDiagnostics.leftSeam.overlapUnits}u` : joiningDiagnostics.leftSeam.status === 'step_mismatch' ? `Δ${joiningDiagnostics.leftSeam.verticalStepDelta}u` : '—'}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          )}
        </div>
      )}

      <PathHygieneAlertBanner
        glyphId={glyph.id}
        windingReport={windingReport}
        hiddenWhileDragging={dragState !== null}
        onFixPathHygiene={onFixPathHygiene}
      />
    </>
  );
}
