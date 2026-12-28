import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PRIMARY_NAV_GROUPS,
  PRIMARY_NAV_ITEMS,
  computeProjectCompletion,
  formatGlyphTopologySummary,
  formatStatusCoordinates,
  normalizeStudioSection,
  resolveHeaderBreadcrumb,
  resolveNavItemLabels,
} from './studioChromeModel';

describe('studioChromeModel (Chapter 1.1)', () => {
  it('normalizes legacy sub-sections onto primary navigation tabs', () => {
    assert.equal(normalizeStudioSection('kerning'), 'metrics');
    assert.equal(normalizeStudioSection('shaping'), 'preview');
    assert.equal(normalizeStudioSection('validation'), 'build');
    assert.equal(normalizeStudioSection('workspace'), 'workspace');
    assert.equal(normalizeStudioSection('settings'), 'settings');
  });

  it('provides concise bilingual compact labels for all 4 navigation groups', () => {
    assert.equal(PRIMARY_NAV_GROUPS.length, 4);
    assert.equal(PRIMARY_NAV_ITEMS.length, 7);

    const metricsItem = PRIMARY_NAV_ITEMS.find((item) => item.id === 'metrics');
    assert.ok(metricsItem);
    assert.deepEqual(resolveNavItemLabels(metricsItem, 'en'), {
      fullLabel: 'Metrics & Kerning',
      compactLabel: 'Metrics',
      hasCompactVariant: true,
    });
    assert.deepEqual(resolveNavItemLabels(metricsItem, 'ar'), {
      fullLabel: 'المقاييس والتقارب',
      compactLabel: 'المقاييس',
      hasCompactVariant: true,
    });

    const workspaceItem = PRIMARY_NAV_ITEMS.find((item) => item.id === 'workspace');
    assert.ok(workspaceItem);
    assert.deepEqual(resolveNavItemLabels(workspaceItem, 'ar'), {
      fullLabel: 'الرسم',
      compactLabel: 'الرسم',
      hasCompactVariant: false,
    });
  });

  it('resolves symmetric EN/AR header breadcrumbs without duplicating Arabic brand wordmark', () => {
    const sampleProject = {
      metadata: {
        familyName: 'Noor Naskh',
        styleName: 'Regular',
      } as never,
    };

    const enProjects = resolveHeaderBreadcrumb({
      locale: 'en',
      activeProject: sampleProject,
      activeSection: 'projects',
    });
    assert.equal(enProjects.brandText, 'MAHARIF');
    assert.equal(enProjects.showVisibleBrandText, true);
    assert.equal(enProjects.contextLabel, 'Projects');
    assert.equal(enProjects.isProjectContext, false);
    assert.equal(enProjects.secondaryHint, null);

    const arWorkspace = resolveHeaderBreadcrumb({
      locale: 'ar',
      activeProject: sampleProject,
      activeSection: 'workspace',
    });
    assert.equal(arWorkspace.brandText, 'محارف');
    assert.equal(arWorkspace.showVisibleBrandText, false);
    assert.equal(arWorkspace.contextLabel, 'Noor Naskh Regular');
    assert.equal(arWorkspace.isProjectContext, true);
    assert.equal(arWorkspace.secondaryHint, null);

    const arSettings = resolveHeaderBreadcrumb({
      locale: 'ar',
      activeProject: sampleProject,
      activeSection: 'settings',
    });
    assert.equal(arSettings.secondaryHint, 'إعدادات المشروع');
  });

  it('computes safe glyph completion metrics and status telemetry readouts', () => {
    assert.deepEqual(computeProjectCompletion(0, 0), {
      outlinedCount: 0,
      totalGlyphs: 0,
      percent: 0,
      remaining: 0,
    });
    assert.deepEqual(computeProjectCompletion(77, 154), {
      outlinedCount: 77,
      totalGlyphs: 154,
      percent: 50,
      remaining: 77,
    });
    assert.deepEqual(computeProjectCompletion(200, 154), {
      outlinedCount: 154,
      totalGlyphs: 154,
      percent: 100,
      remaining: 0,
    });

    assert.equal(formatStatusCoordinates(null), 'X —  Y —');
    assert.equal(formatStatusCoordinates({ x: 142.6, y: -18.2 }), 'X 143  Y -18');
    assert.equal(formatGlyphTopologySummary(null, 10, 2), null);
    assert.equal(formatGlyphTopologySummary(2, 14, 1), '2c · 14n · 1a');
  });
});
