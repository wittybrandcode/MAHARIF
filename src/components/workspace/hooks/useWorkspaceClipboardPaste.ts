import { useEffect } from 'react';
import {
  extractSvgFromClipboardText,
  parseClipboardSvgForGlyph,
} from '../../../domain/bridge/clipboardSvgParser';
import { isTypingTarget } from '../../../domain/domUtils';
import type { FontMetrics, GlyphDefinition } from '../../../domain/types';

export interface UseWorkspaceClipboardPasteParams {
  activeGlyph: GlyphDefinition | null;
  hasOpenTabs: boolean;
  fontMetrics: FontMetrics;
  recordHistoryPoint: () => void;
  onUpdateGlyph: (glyphId: string, patch: Partial<GlyphDefinition>, immediate?: boolean) => void;
  onNotify?: (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => void;
  tr: (en: string, ar: string) => string;
}

/**
 * Handles instant Ctrl/Cmd+V SVG vector paste from Illustrator/Figma into the active glyph.
 */
export function useWorkspaceClipboardPaste({
  activeGlyph,
  hasOpenTabs,
  fontMetrics,
  recordHistoryPoint,
  onUpdateGlyph,
  onNotify,
  tr,
}: UseWorkspaceClipboardPasteParams): void {
  useEffect(() => {
    if (!activeGlyph || !hasOpenTabs) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const dt = e.clipboardData;
      if (!dt) return;
      const rawSvg = dt.getData('image/svg+xml') || dt.getData('text/plain') || '';
      if (!extractSvgFromClipboardText(rawSvg)) return;

      const parsed = parseClipboardSvgForGlyph(rawSvg, activeGlyph, fontMetrics, 'auto');
      if (!parsed.ok || parsed.normalizedPathData.length === 0) {
        onNotify?.(
          'warning',
          parsed.error ??
            tr(
              'Clipboard SVG could not be parsed as vector outlines.',
              'تعذر تحليل كود SVG من الحافظة كمسارات فيكتور.',
            ),
        );
        return;
      }

      e.preventDefault();
      recordHistoryPoint();
      const nowIso = new Date().toISOString();
      const bounds = parsed.boundsInFontUnits ?? {
        minX: 0,
        minY: 0,
        maxX: activeGlyph.metrics.advanceWidth,
        maxY: fontMetrics.arabicBodyHeight,
        width: activeGlyph.metrics.advanceWidth,
        height: fontMetrics.arabicBodyHeight,
      };
      const nextAdvance =
        parsed.usedMode === 'exact_1to1' && parsed.suggestedAdvanceWidth !== null
          ? parsed.suggestedAdvanceWidth
          : activeGlyph.metrics.advanceWidth;

      onUpdateGlyph(
        activeGlyph.id,
        {
          asset: {
            id: `clipboard_${Date.now()}`,
            originalFilename: 'illustrator_clipboard.svg',
            rawSvg,
            normalizedPathData: parsed.normalizedPathData,
            fillRule: parsed.fillRule,
            viewBox: {
              x: bounds.minX,
              y: bounds.minY,
              width: Math.max(1, bounds.width),
              height: Math.max(1, bounds.height),
            },
            boundsInFontUnits: bounds,
            warnings: parsed.warnings,
            importedAt: nowIso,
          },
          metrics: {
            ...activeGlyph.metrics,
            advanceWidth: nextAdvance,
            offsetX: 0,
            offsetY: 0,
            scaleX: 1,
            scaleY: 1,
          },
          status: activeGlyph.status === 'empty' ? 'imported' : activeGlyph.status,
          updatedAt: nowIso,
        },
        true,
      );

      const modeLabel =
        parsed.usedMode === 'exact_1to1'
          ? tr('1:1 Artboard Coordinates', 'إحداثيات اللوح 1:1')
          : tr('Smart Baseline Fit', 'مواءمة ذكية لخط الأساس');
      onNotify?.(
        'success',
        tr(
          `Pasted vector outline from clipboard into ${activeGlyph.productionName} (${modeLabel}).`,
          `تم لصق المسار من الحافظة داخل ${activeGlyph.arabicName} (${modeLabel}).`,
        ),
      );
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [activeGlyph, fontMetrics, hasOpenTabs, onNotify, onUpdateGlyph, recordHistoryPoint, tr]);
}
