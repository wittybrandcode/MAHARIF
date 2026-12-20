import type { GlyphActionsBaseParams } from './glyphActions/types';
import { useGlyphComponentRootActions } from './glyphActions/useGlyphComponentRootActions';
import { useGlyphInventoryTemplateActions } from './glyphActions/useGlyphInventoryTemplateActions';
import { useGlyphLayerMasterActions } from './glyphActions/useGlyphLayerMasterActions';
import { useGlyphMetricsAnchorActions } from './glyphActions/useGlyphMetricsAnchorActions';
import { useGlyphOutlineActions } from './glyphActions/useGlyphOutlineActions';

export type UseGlyphSlotActionsParams = GlyphActionsBaseParams;

/**
 * Lightweight Facade composing the 5 focused glyph-action domain hooks (Wave 3).
 * Preserves the exact public API consumed by `useStudioStore` with zero breaking changes.
 */
export function useGlyphSlotActions(params: UseGlyphSlotActionsParams) {
  const outlineActions = useGlyphOutlineActions(params);
  const metricsAnchorActions = useGlyphMetricsAnchorActions(params);
  const componentRootActions = useGlyphComponentRootActions(params);
  const layerMasterActions = useGlyphLayerMasterActions(params);
  const inventoryTemplateActions = useGlyphInventoryTemplateActions(params);

  return {
    ...outlineActions,
    ...metricsAnchorActions,
    ...componentRootActions,
    ...layerMasterActions,
    ...inventoryTemplateActions,
  };
}
