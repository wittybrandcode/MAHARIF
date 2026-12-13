import type { BuildArtifact, BuildJob, FontProject } from '../domain/types.ts';
import { validateProject } from '../domain/validation.ts';
import type {
  RemoteValidationResponse,
  ShapeTestRequest,
  ShapeTestResponse,
  SvgInspectResponse,
} from '../services/fontEngineClient.ts';

interface MockJobRecord {
  job: BuildJob;
  createdAtMs: number;
}

/**
 * Local-only UI Development Mock Simulator.
 * Activated strictly when FONT_ENGINE_DEV_MOCK=true and FONT_ENGINE_SERVICE_URL is unset.
 *
 * Truthfulness guarantees:
 * - Every response is explicitly flagged `isMock: true`.
 * - Never returns a fake OTF/TTF binary or reports a completed font build.
 * - Never claims HarfBuzz verification (`verifiedByHarfBuzz` is always `false`).
 */
export class MockFontEngineSimulator {
  private readonly jobs = new Map<string, MockJobRecord>();

  inspectSvg(svgContent: string): SvgInspectResponse {
    const hasPath = /<path\b/i.test(svgContent);
    return {
      accepted: hasPath,
      normalizedPathData: [],
      warnings: [
        '[UI DEV MOCK] Simulated SVG inspection only — connect the Python FontTools service for real UFO contour validation.',
      ],
      errors: hasPath ? [] : ['[UI DEV MOCK] No <path> geometry detected in uploaded SVG.'],
      isMock: true,
    };
  }

  validateProject(project: FontProject): RemoteValidationResponse {
    const issues = validateProject(project);
    const hasError = issues.some((i) => i.severity === 'error');
    return {
      valid: !hasError,
      issues,
      isMock: true,
      checkedBy: 'UI Development Mock Simulator (Not Python FontTools)',
    };
  }

  submitBuildJob(project: FontProject, formats: Array<'otf' | 'ttf'>): BuildJob {
    const issues = validateProject(project);
    const errorCount = issues.filter((i) => i.severity === 'error').length;
    const warningCount = issues.filter((i) => i.severity === 'warning').length;
    const now = new Date().toISOString();
    const id = `mock_job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const job: BuildJob = {
      id,
      projectId: project.id,
      status: 'queued',
      requestedFormats: formats,
      createdAt: now,
      updatedAt: now,
      progressPercent: 10,
      message: '[UI DEV MOCK] Pipeline dry-run queued (no external Python compiler attached).',
      errors: [],
      artifacts: [],
      isMock: true,
      validationSummary: { errorCount, warningCount },
      logs: [
        `[${now}] [UI DEV MOCK] Accepted dry-run job ${id} for ${project.metadata.familyName} ${project.metadata.styleName} (${formats.join(', ').toUpperCase()})`,
      ],
    };

    this.jobs.set(id, { job, createdAtMs: Date.now() });
    return job;
  }

  getJob(jobId: string): BuildJob | null {
    const record = this.jobs.get(jobId);
    if (!record) return null;

    const elapsedMs = Date.now() - record.createdAtMs;
    const now = new Date().toISOString();
    const baseLogs = record.job.logs ?? [];

    if (elapsedMs < 400) {
      return {
        ...record.job,
        status: 'validating',
        progressPercent: 35,
        updatedAt: now,
        message: '[UI DEV MOCK] Simulating UFO & OpenType inventory check…',
        logs: [...baseLogs, `[${now}] [UI DEV MOCK] Stage 1/3: Structural validation dry-run`],
      };
    }

    if (elapsedMs < 850) {
      return {
        ...record.job,
        status: 'compiling',
        progressPercent: 70,
        updatedAt: now,
        message: '[UI DEV MOCK] Simulating fontmake OTF/TTF compilation stage…',
        logs: [
          ...baseLogs,
          `[${now}] [UI DEV MOCK] Stage 1/3: Structural validation dry-run`,
          `[${now}] [UI DEV MOCK] Stage 2/3: Mock compile pipeline progression`,
        ],
      };
    }

    // Final dry-run state: explicitly ends as 'unavailable' with zero fake artifacts.
    const finalized: BuildJob = {
      ...record.job,
      status: 'unavailable',
      progressPercent: 100,
      updatedAt: now,
      message:
        '[UI DEV MOCK] Dry-run finished. No OTF/TTF files were generated because the real Python Font Engineering Service is not connected.',
      errors: [
        'UI Development Mock Mode never generates OTF/TTF binaries. Connect FONT_ENGINE_SERVICE_URL to compile real fonts.',
      ],
      artifacts: [],
      isMock: true,
      logs: [
        ...baseLogs,
        `[${now}] [UI DEV MOCK] Stage 1/3: Structural validation dry-run`,
        `[${now}] [UI DEV MOCK] Stage 2/3: Mock compile pipeline progression`,
        `[${now}] [UI DEV MOCK] Stage 3/3: Stopped truthfully — real Python compiler unavailable`,
      ],
    };
    record.job = finalized;
    return finalized;
  }

  listArtifacts(jobId: string): BuildArtifact[] | null {
    const job = this.getJob(jobId);
    if (!job) return null;
    return [];
  }

  shapeTest(request: ShapeTestRequest): ShapeTestResponse {
    return {
      verifiedByHarfBuzz: false,
      isMock: true,
      shaperVersion: 'UI-DEV-MOCK (HarfBuzz not connected)',
      glyphs: [],
      note: `Dry-run received "${request.text}" (${request.direction.toUpperCase()}). Real HarfBuzz shaping requires a compiled OTF/TTF from the Python service.`,
    };
  }
}
