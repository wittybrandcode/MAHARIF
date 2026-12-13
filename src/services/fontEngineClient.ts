import type { BuildArtifact, BuildJob, FontProject, ValidationIssue } from '../domain/types';

export const FONT_ENGINE_API_VERSION = 'v1';

export type ServiceConnectionMode =
  | 'connected'
  | 'mock_ui_dev'
  | 'unconfigured'
  | 'unreachable';

export interface FontEngineServiceStatus {
  available: boolean;
  mode: ServiceConnectionMode;
  apiVersion: string;
  serviceConfigured: boolean;
  mockModeActive: boolean;
  engineStack: string;
  reason: string;
  checkedAt: string;
}

export interface SvgInspectResponse {
  accepted: boolean;
  normalizedPathData: string[];
  warnings: string[];
  errors: string[];
  isMock?: boolean;
}

export interface RemoteValidationResponse {
  valid: boolean;
  issues: ValidationIssue[];
  isMock?: boolean;
  checkedBy: string;
}

export interface ShapeTestRequest {
  artifactId: string;
  text: string;
  script: 'arab';
  direction: 'rtl';
  features?: string[];
}

export interface ShapeTestGlyphRun {
  glyphName: string;
  cluster: number;
  xAdvance: number;
  yAdvance: number;
  xOffset: number;
  yOffset: number;
}

export interface ShapeTestResponse {
  verifiedByHarfBuzz: boolean;
  isMock?: boolean;
  shaperVersion: string;
  glyphs: ShapeTestGlyphRun[];
  note?: string;
}

export class FontEngineClientError extends Error {
  readonly httpStatus: number;
  readonly code: string;
  readonly available: boolean;

  constructor(message: string, httpStatus: number, code = 'FONT_ENGINE_ERROR', available = false) {
    super(message);
    this.name = 'FontEngineClientError';
    this.httpStatus = httpStatus;
    this.code = code;
    this.available = available;
  }
}

/**
 * Versioned contract for the separate Python Font Engineering Service
 * (FontTools / ufoLib2 / fontmake / HarfBuzz) accessed strictly via
 * the authenticated Node server proxy (`/api/v1/*`).
 */
export interface FontEngineClient {
  getServiceStatus(): Promise<FontEngineServiceStatus>;
  inspectSvg(svgContent: string, unitsPerEm: 1000 | 2048): Promise<SvgInspectResponse>;
  validateProjectRemote(project: FontProject): Promise<RemoteValidationResponse>;
  submitBuildJob(
    project: FontProject,
    formats: Array<'otf' | 'ttf'>,
  ): Promise<BuildJob>;
  getBuildJob(jobId: string): Promise<BuildJob>;
  listJobArtifacts(jobId: string): Promise<BuildArtifact[]>;
  getArtifactDownloadUrl(artifactId: string): string;
  shapeTest(request: ShapeTestRequest): Promise<ShapeTestResponse>;
}

async function parseErrorResponse(res: Response): Promise<FontEngineClientError> {
  try {
    const payload = (await res.json()) as {
      error?: string;
      message?: string;
      code?: string;
      available?: boolean;
    };
    const msg =
      payload.error ??
      payload.message ??
      `Font Engine request failed with HTTP ${res.status}`;
    return new FontEngineClientError(
      msg,
      res.status,
      payload.code ?? 'FONT_ENGINE_ERROR',
      Boolean(payload.available),
    );
  } catch {
    return new FontEngineClientError(
      `Font Engine request failed with HTTP ${res.status}`,
      res.status,
    );
  }
}

export class HttpFontEngineClient implements FontEngineClient {
  private readonly basePath: string;

  constructor(basePath = '/api/v1') {
    this.basePath = basePath.replace(/\/+$/, '');
  }

  async getServiceStatus(): Promise<FontEngineServiceStatus> {
    try {
      const res = await fetch(`${this.basePath}/engine/status`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        const err = await parseErrorResponse(res);
        return {
          available: false,
          mode: 'unreachable',
          apiVersion: FONT_ENGINE_API_VERSION,
          serviceConfigured: false,
          mockModeActive: false,
          engineStack: 'FontTools · ufoLib2 · fontmake · HarfBuzz (External Python Service)',
          reason: err.message,
          checkedAt: new Date().toISOString(),
        };
      }
      return (await res.json()) as FontEngineServiceStatus;
    } catch {
      return {
        available: false,
        mode: 'unreachable',
        apiVersion: FONT_ENGINE_API_VERSION,
        serviceConfigured: false,
        mockModeActive: false,
        engineStack: 'FontTools · ufoLib2 · fontmake · HarfBuzz (External Python Service)',
        reason:
          'Unable to reach the local Node Font Engine API adapter (/api/v1/engine/status).',
        checkedAt: new Date().toISOString(),
      };
    }
  }

  async inspectSvg(svgContent: string, unitsPerEm: 1000 | 2048): Promise<SvgInspectResponse> {
    const res = await fetch(`${this.basePath}/import/inspect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ svgContent, unitsPerEm }),
    });
    if (!res.ok) throw await parseErrorResponse(res);
    return (await res.json()) as SvgInspectResponse;
  }

  async validateProjectRemote(project: FontProject): Promise<RemoteValidationResponse> {
    const res = await fetch(`${this.basePath}/projects/validate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ project }),
    });
    if (!res.ok) throw await parseErrorResponse(res);
    return (await res.json()) as RemoteValidationResponse;
  }

  async submitBuildJob(
    project: FontProject,
    formats: Array<'otf' | 'ttf'>,
  ): Promise<BuildJob> {
    const res = await fetch(`${this.basePath}/fonts/build`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ project, formats }),
    });
    if (!res.ok) throw await parseErrorResponse(res);
    return (await res.json()) as BuildJob;
  }

  async getBuildJob(jobId: string): Promise<BuildJob> {
    const res = await fetch(`${this.basePath}/jobs/${encodeURIComponent(jobId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw await parseErrorResponse(res);
    return (await res.json()) as BuildJob;
  }

  async listJobArtifacts(jobId: string): Promise<BuildArtifact[]> {
    const res = await fetch(
      `${this.basePath}/jobs/${encodeURIComponent(jobId)}/artifacts`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      },
    );
    if (!res.ok) throw await parseErrorResponse(res);
    const data = (await res.json()) as { artifacts?: BuildArtifact[] };
    return Array.isArray(data.artifacts) ? data.artifacts : [];
  }

  getArtifactDownloadUrl(artifactId: string): string {
    return `${this.basePath}/artifacts/${encodeURIComponent(artifactId)}/download`;
  }

  async shapeTest(request: ShapeTestRequest): Promise<ShapeTestResponse> {
    const res = await fetch(`${this.basePath}/fonts/shape-test`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(request),
    });
    if (!res.ok) throw await parseErrorResponse(res);
    return (await res.json()) as ShapeTestResponse;
  }
}

export const fontEngineClient: FontEngineClient = new HttpFontEngineClient();
