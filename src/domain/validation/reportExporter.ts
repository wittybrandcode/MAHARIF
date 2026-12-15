import type { FontProject } from '../types';
import type { BinarySmokeReport, ProjectReadinessReport } from './types';

/**
 * Generates a structured JSON QA readiness report suitable for archiving or CI inspection.
 */
export function buildValidationReportJson(
  project: FontProject,
  readiness: ProjectReadinessReport,
  smokeReport: BinarySmokeReport | null = null,
): string {
  const payload = {
    reportVersion: 1,
    generatedAt: new Date().toISOString(),
    project: {
      id: project.id,
      familyName: project.metadata.familyName,
      styleName: project.metadata.styleName,
      version: project.metadata.version,
      unitsPerEm: project.metrics.unitsPerEm,
      glyphCount: project.glyphs.length,
    },
    readiness: {
      profile: readiness.profile,
      score: readiness.score,
      grade: readiness.grade,
      counts: readiness.counts,
      fixableIssueCount: readiness.fixableIssueCount,
      pillars: readiness.pillars,
    },
    groups: readiness.groups.map((g) => ({
      code: g.code,
      severity: g.severity,
      category: g.category,
      title: g.title,
      count: g.count,
      fixAction: g.fixAction ?? null,
      glyphs: g.issues
        .map((i) => i.productionName)
        .filter((name): name is string => Boolean(name)),
    })),
    binarySmokeAudit: smokeReport
      ? {
          checkedAt: smokeReport.checkedAt,
          format: smokeReport.formatLabel,
          shaperVersion: smokeReport.shaperVersion,
          elapsedMs: smokeReport.elapsedMs,
          passCount: smokeReport.passCount,
          warningCount: smokeReport.warningCount,
          failCount: smokeReport.failCount,
          skippedCount: smokeReport.skippedCount,
          checks: smokeReport.checks,
        }
      : null,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Generates a clean human-readable Markdown QA readiness report (Arabic or English).
 */
export function buildValidationReportMarkdown(
  project: FontProject,
  readiness: ProjectReadinessReport,
  smokeReport: BinarySmokeReport | null = null,
  locale: 'en' | 'ar' = 'ar',
): string {
  const tr = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const lines: string[] = [];

  lines.push(
    `# ${tr('Pre-Flight Font Readiness Report', 'تقرير جاهزية الخط قبل البناء')} — ${project.metadata.familyName} ${project.metadata.styleName}`,
  );
  lines.push('');
  lines.push(
    `- **${tr('Version', 'الإصدار')}**: ${project.metadata.version} · **UPM**: ${project.metrics.unitsPerEm}`,
  );
  lines.push(
    `- **${tr('Profile', 'ملف الفحص')}**: \`${readiness.profile}\` · **${tr('Readiness Score', 'درجة الجاهزية')}**: **${readiness.score}%** (${readiness.grade})`,
  );
  lines.push(
    `- **${tr('Summary', 'الملخص')}**: ${readiness.counts.error} ${tr('errors', 'أخطاء')} · ${readiness.counts.warning} ${tr('warnings', 'تحذيرات')} · ${readiness.counts.info} ${tr('info', 'معلومات')} · ${readiness.counts.muted} ${tr('muted', 'متجاهَلة')}`,
  );
  lines.push('');

  lines.push(`## ${tr('Readiness Pillars', 'محاور الجاهزية')}`);
  lines.push('');
  lines.push(
    `| ${tr('Pillar', 'المحور')} | ${tr('Status', 'الحالة')} | ${tr('Score', 'النتيجة')} | ${tr('Errors', 'أخطاء')} | ${tr('Warnings', 'تحذيرات')} |`,
  );
  lines.push('| --- | --- | ---: | ---: | ---: |');
  for (const p of readiness.pillars) {
    lines.push(
      `| ${locale === 'ar' ? p.labelAr : p.labelEn} | \`${p.status}\` | ${p.score}% | ${p.errorCount} | ${p.warningCount} |`,
    );
  }
  lines.push('');

  if (smokeReport) {
    lines.push(`## ${tr('HarfBuzz & SFNT Binary Smoke Gate', 'بوابة فحص HarfBuzz والملف المبني')}`);
    lines.push('');
    lines.push(
      `- **${tr('Format', 'الصيغة')}**: ${smokeReport.formatLabel} · **${tr('Shaper', 'محرك التشكيل')}**: ${smokeReport.shaperVersion ?? 'SFNT'} (${smokeReport.elapsedMs}ms)`,
    );
    lines.push('');
    for (const chk of smokeReport.checks) {
      const title = locale === 'ar' ? chk.titleAr : chk.titleEn;
      const detail = locale === 'ar' ? chk.detailAr : chk.detailEn;
      const sample = chk.sampleText ? ` — \`${chk.sampleText}\`` : '';
      lines.push(`- **[${chk.status.toUpperCase()}]** ${title}${sample}: ${detail}`);
    }
    lines.push('');
  }

  lines.push(`## ${tr('Grouped Findings', 'الملاحظات المجمّعة حسب القاعدة')}`);
  lines.push('');
  if (readiness.groups.length === 0) {
    lines.push(tr('No active findings. Font project is ready for release.', 'لا توجد أي ملاحظات نشطة. المشروع جاهز للإصدار.'));
  } else {
    for (const group of readiness.groups) {
      lines.push(`### [${group.severity.toUpperCase()}] ${group.title} (\`${group.code}\` × ${group.count})`);
      lines.push(`> ${group.remediation}`);
      lines.push('');
      for (const issue of group.issues.slice(0, 25)) {
        const tag = issue.productionName ? `\`${issue.productionName}\`: ` : '';
        lines.push(`- ${tag}${issue.message}`);
      }
      if (group.issues.length > 25) {
        lines.push(`- … (+${group.issues.length - 25} ${tr('more', 'أخرى')})`);
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}
