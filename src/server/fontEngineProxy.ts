import express from 'express';
import {
  FontBuildRequestSchema,
  FontProjectSchema,
  SafeResourceIdSchema,
  ShapeTestRequestSchema,
  SvgInspectRequestSchema,
} from '../domain/schemas.ts';
import type { FontProject } from '../domain/types.ts';
import { validateProject } from '../domain/validation.ts';
import type { FontEngineServiceStatus } from '../services/fontEngineClient.ts';
import { MockFontEngineSimulator } from './mockFontEngine.ts';

export interface FontEngineProxyConfig {
  serviceUrl?: string;
  apiToken?: string;
  devMockEnabled?: boolean;
  fetchImpl?: typeof fetch;
  requestTimeoutMs?: number;
}

const ENGINE_STACK = 'FontTools · ufoLib2 · fontmake · HarfBuzz (External Python Service)';
const API_VERSION = 'v1';
const MAX_ARTIFACT_DOWNLOAD_BYTES = 50 * 1024 * 1024;

function parseSafeServiceUrl(rawUrl: string | undefined): {
  valid: boolean;
  baseUrl: string | null;
  error?: string;
} {
  const trimmed = rawUrl?.trim() ?? '';
  if (!trimmed) {
    return { valid: false, baseUrl: null };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        baseUrl: null,
        error: 'FONT_ENGINE_SERVICE_URL must use http:// or https://.',
      };
    }
    return {
      valid: true,
      baseUrl: parsed.toString().replace(/\/+$/, ''),
    };
  } catch {
    return {
      valid: false,
      baseUrl: null,
      error: 'FONT_ENGINE_SERVICE_URL is not a valid URL.',
    };
  }
}

function sanitizeDownloadFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? 'font-artifact.otf';
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned.length > 0 ? cleaned : 'font-artifact.otf';
}

function buildUpstreamHeaders(apiToken: string | undefined, contentType?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Font-Engine-API-Version': API_VERSION,
  };
  if (contentType) {
    headers['Content-Type'] = contentType;
  }
  if (apiToken && apiToken.trim().length > 0) {
    headers.Authorization = `Bearer ${apiToken.trim()}`;
  }
  return headers;
}

export function createFontEngineRouter(options: FontEngineProxyConfig = {}): express.Router {
  const router = express.Router();
  const mockSimulator = new MockFontEngineSimulator();

  const resolveConfig = () => {
    const rawUrl = options.serviceUrl ?? process.env.FONT_ENGINE_SERVICE_URL;
    const apiToken = options.apiToken ?? process.env.FONT_ENGINE_API_TOKEN;
    const devMockEnabled =
      options.devMockEnabled ?? process.env.FONT_ENGINE_DEV_MOCK === 'true';
    const fetchImpl = options.fetchImpl ?? fetch;
    const timeoutMs = options.requestTimeoutMs ?? 15_000;
    const parsedUrl = parseSafeServiceUrl(rawUrl);

    return {
      parsedUrl,
      apiToken,
      devMockEnabled,
      fetchImpl,
      timeoutMs,
    };
  };

  const forwardJson = async (
    upstreamUrl: string,
    init: RequestInit,
    fetchImpl: typeof fetch,
    timeoutMs: number,
  ): Promise<{ status: number; body: unknown }> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(upstreamUrl, {
        ...init,
        signal: controller.signal,
      });
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        parsed = {
          error: response.ok
            ? 'Invalid JSON returned by Font Engine Service.'
            : `Font Engine Service returned HTTP ${response.status}`,
        };
      }
      return { status: response.status, body: parsed };
    } finally {
      clearTimeout(timer);
    }
  };

  // 1. Service Health / Status
  router.get('/engine/status', async (_req, res) => {
    const { parsedUrl, apiToken, devMockEnabled, fetchImpl, timeoutMs } = resolveConfig();
    const checkedAt = new Date().toISOString();

    if (parsedUrl.error) {
      const status: FontEngineServiceStatus = {
        available: false,
        mode: 'unreachable',
        apiVersion: API_VERSION,
        serviceConfigured: true,
        mockModeActive: false,
        engineStack: ENGINE_STACK,
        reason: parsedUrl.error,
        checkedAt,
      };
      return res.json(status);
    }

    if (parsedUrl.baseUrl) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 5000));
        const upstream = await fetchImpl(`${parsedUrl.baseUrl}/health`, {
          method: 'GET',
          headers: buildUpstreamHeaders(apiToken),
          signal: controller.signal,
        }).finally(() => clearTimeout(timer));

        if (upstream.ok) {
          const status: FontEngineServiceStatus = {
            available: true,
            mode: 'connected',
            apiVersion: API_VERSION,
            serviceConfigured: true,
            mockModeActive: false,
            engineStack: ENGINE_STACK,
            reason: 'Connected to external Python Font Engineering Service.',
            checkedAt,
          };
          return res.json(status);
        }

        const status: FontEngineServiceStatus = {
          available: false,
          mode: 'unreachable',
          apiVersion: API_VERSION,
          serviceConfigured: true,
          mockModeActive: false,
          engineStack: ENGINE_STACK,
          reason: `External Font Engineering Service responded with HTTP ${upstream.status}.`,
          checkedAt,
        };
        return res.json(status);
      } catch {
        const status: FontEngineServiceStatus = {
          available: false,
          mode: 'unreachable',
          apiVersion: API_VERSION,
          serviceConfigured: true,
          mockModeActive: false,
          engineStack: ENGINE_STACK,
          reason: 'Unable to connect to configured FONT_ENGINE_SERVICE_URL.',
          checkedAt,
        };
        return res.json(status);
      }
    }

    if (devMockEnabled) {
      const status: FontEngineServiceStatus = {
        available: true,
        mode: 'mock_ui_dev',
        apiVersion: API_VERSION,
        serviceConfigured: false,
        mockModeActive: true,
        engineStack: `${ENGINE_STACK} [UI DEV MOCK]`,
        reason:
          'UI Development Mock Mode active (FONT_ENGINE_DEV_MOCK=true). Pipeline stages are simulated for UI testing; no real OTF/TTF binaries are compiled.',
        checkedAt,
      };
      return res.json(status);
    }

    const status: FontEngineServiceStatus = {
      available: false,
      mode: 'unconfigured',
      apiVersion: API_VERSION,
      serviceConfigured: false,
      mockModeActive: false,
      engineStack: ENGINE_STACK,
      reason:
        'External Python Font Engineering Service is not configured (FONT_ENGINE_SERVICE_URL is unset). Set FONT_ENGINE_SERVICE_URL and FONT_ENGINE_API_TOKEN on the Node server to enable real OTF/TTF builds and HarfBuzz verification.',
      checkedAt,
    };
    return res.json(status);
  });

  // 2. SVG Inspection
  router.post('/import/inspect', async (req, res) => {
    const parsed = SvgInspectRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid SVG inspection payload.',
        code: 'INVALID_REQUEST',
      });
    }

    const { parsedUrl, apiToken, devMockEnabled, fetchImpl, timeoutMs } = resolveConfig();

    if (parsedUrl.baseUrl) {
      try {
        const result = await forwardJson(
          `${parsedUrl.baseUrl}/api/v1/import/inspect`,
          {
            method: 'POST',
            headers: buildUpstreamHeaders(apiToken, 'application/json'),
            body: JSON.stringify(parsed.data),
          },
          fetchImpl,
          timeoutMs,
        );
        return res.status(result.status).json(result.body);
      } catch {
        return res.status(502).json({
          error: 'Failed to reach external Font Engineering Service during SVG inspection.',
          code: 'UPSTREAM_UNREACHABLE',
        });
      }
    }

    if (devMockEnabled) {
      return res.json(mockSimulator.inspectSvg(parsed.data.svgContent));
    }

    return res.status(503).json({
      error:
        'External Python Font Engineering Service is unavailable (FONT_ENGINE_SERVICE_URL is not configured).',
      code: 'COMPILER_SERVICE_UNAVAILABLE',
      available: false,
    });
  });

  // 3. Remote Project Validation
  router.post('/projects/validate', async (req, res) => {
    const projectInput = (req.body as { project?: unknown } | undefined)?.project;
    const parsedProject = FontProjectSchema.safeParse(projectInput);
    if (!parsedProject.success) {
      return res.status(400).json({
        error: parsedProject.error.issues[0]?.message ?? 'Invalid project payload.',
        code: 'INVALID_PROJECT',
      });
    }

    const { parsedUrl, apiToken, devMockEnabled, fetchImpl, timeoutMs } = resolveConfig();

    if (parsedUrl.baseUrl) {
      try {
        const result = await forwardJson(
          `${parsedUrl.baseUrl}/api/v1/projects/validate`,
          {
            method: 'POST',
            headers: buildUpstreamHeaders(apiToken, 'application/json'),
            body: JSON.stringify({ project: parsedProject.data }),
          },
          fetchImpl,
          timeoutMs,
        );
        return res.status(result.status).json(result.body);
      } catch {
        return res.status(502).json({
          error: 'Failed to reach external Font Engineering Service for remote validation.',
          code: 'UPSTREAM_UNREACHABLE',
        });
      }
    }

    if (devMockEnabled) {
      return res.json(mockSimulator.validateProject(parsedProject.data as FontProject));
    }

    return res.status(503).json({
      error:
        'External Python Font Engineering Service is unavailable (FONT_ENGINE_SERVICE_URL is not configured).',
      code: 'COMPILER_SERVICE_UNAVAILABLE',
      available: false,
    });
  });

  // 4. Submit Font Build Job
  router.post('/fonts/build', async (req, res) => {
    const rawBody = (req.body ?? {}) as { project?: unknown; formats?: unknown };
    const parsedBuild = FontBuildRequestSchema.safeParse({ formats: rawBody.formats });
    if (!parsedBuild.success) {
      return res.status(400).json({
        error: parsedBuild.error.issues[0]?.message ?? 'Invalid build format options.',
        code: 'INVALID_BUILD_REQUEST',
      });
    }

    const parsedProject = FontProjectSchema.safeParse(rawBody.project);
    if (!parsedProject.success) {
      return res.status(400).json({
        error: parsedProject.error.issues[0]?.message ?? 'Invalid project payload.',
        code: 'INVALID_PROJECT',
      });
    }

    // Server-side blocking validation gate: reject incomplete projects before calling compiler.
    const project = parsedProject.data as FontProject;
    const blockingIssues = validateProject(project).filter((i) => i.severity === 'error');
    if (blockingIssues.length > 0) {
      return res.status(422).json({
        error: `Build blocked by ${blockingIssues.length} validation error${blockingIssues.length === 1 ? '' : 's'}. First issue: ${blockingIssues[0].message}`,
        code: 'VALIDATION_BLOCKED',
        issues: blockingIssues,
      });
    }

    const { parsedUrl, apiToken, devMockEnabled, fetchImpl, timeoutMs } = resolveConfig();

    if (parsedUrl.baseUrl) {
      try {
        const result = await forwardJson(
          `${parsedUrl.baseUrl}/api/v1/fonts/build`,
          {
            method: 'POST',
            headers: buildUpstreamHeaders(apiToken, 'application/json'),
            body: JSON.stringify({
              project,
              formats: parsedBuild.data.formats,
            }),
          },
          fetchImpl,
          timeoutMs,
        );
        return res.status(result.status).json(result.body);
      } catch {
        return res.status(502).json({
          error: 'Failed to submit build job to the external Font Engineering Service.',
          code: 'UPSTREAM_UNREACHABLE',
        });
      }
    }

    if (devMockEnabled) {
      const mockJob = mockSimulator.submitBuildJob(project, parsedBuild.data.formats);
      return res.status(202).json(mockJob);
    }

    return res.status(503).json({
      error:
        'Production font compilation requires an external Python Font Engineering Service (FONT_ENGINE_SERVICE_URL is unset).',
      code: 'COMPILER_SERVICE_UNAVAILABLE',
      available: false,
    });
  });

  // 5. Retrieve Build Job Progress
  router.get('/jobs/:jobId', async (req, res) => {
    const parsedId = SafeResourceIdSchema.safeParse(req.params.jobId);
    if (!parsedId.success) {
      return res.status(400).json({ error: 'Invalid job ID.', code: 'INVALID_JOB_ID' });
    }

    const { parsedUrl, apiToken, devMockEnabled, fetchImpl, timeoutMs } = resolveConfig();

    if (parsedUrl.baseUrl) {
      try {
        const result = await forwardJson(
          `${parsedUrl.baseUrl}/api/v1/jobs/${encodeURIComponent(parsedId.data)}`,
          {
            method: 'GET',
            headers: buildUpstreamHeaders(apiToken),
          },
          fetchImpl,
          timeoutMs,
        );
        return res.status(result.status).json(result.body);
      } catch {
        return res.status(502).json({
          error: 'Failed to fetch build job status from external Font Engineering Service.',
          code: 'UPSTREAM_UNREACHABLE',
        });
      }
    }

    if (devMockEnabled) {
      const job = mockSimulator.getJob(parsedId.data);
      if (!job) {
        return res.status(404).json({ error: 'Mock job not found.', code: 'JOB_NOT_FOUND' });
      }
      return res.json(job);
    }

    return res.status(503).json({
      error: 'External Python Font Engineering Service is unavailable.',
      code: 'COMPILER_SERVICE_UNAVAILABLE',
      available: false,
    });
  });

  // 6. List Job Artifacts
  router.get('/jobs/:jobId/artifacts', async (req, res) => {
    const parsedId = SafeResourceIdSchema.safeParse(req.params.jobId);
    if (!parsedId.success) {
      return res.status(400).json({ error: 'Invalid job ID.', code: 'INVALID_JOB_ID' });
    }

    const { parsedUrl, apiToken, devMockEnabled, fetchImpl, timeoutMs } = resolveConfig();

    if (parsedUrl.baseUrl) {
      try {
        const result = await forwardJson(
          `${parsedUrl.baseUrl}/api/v1/jobs/${encodeURIComponent(parsedId.data)}/artifacts`,
          {
            method: 'GET',
            headers: buildUpstreamHeaders(apiToken),
          },
          fetchImpl,
          timeoutMs,
        );
        return res.status(result.status).json(result.body);
      } catch {
        return res.status(502).json({
          error: 'Failed to retrieve job artifacts from external Font Engineering Service.',
          code: 'UPSTREAM_UNREACHABLE',
        });
      }
    }

    if (devMockEnabled) {
      const artifacts = mockSimulator.listArtifacts(parsedId.data);
      if (artifacts === null) {
        return res.status(404).json({ error: 'Mock job not found.', code: 'JOB_NOT_FOUND' });
      }
      return res.json({ artifacts, isMock: true });
    }

    return res.status(503).json({
      error: 'External Python Font Engineering Service is unavailable.',
      code: 'COMPILER_SERVICE_UNAVAILABLE',
      available: false,
    });
  });

  // 7. Download Compiled Font Artifact
  router.get('/artifacts/:artifactId/download', async (req, res) => {
    const parsedId = SafeResourceIdSchema.safeParse(req.params.artifactId);
    if (!parsedId.success) {
      return res.status(400).json({ error: 'Invalid artifact ID.', code: 'INVALID_ARTIFACT_ID' });
    }

    const { parsedUrl, apiToken, devMockEnabled, fetchImpl, timeoutMs } = resolveConfig();

    if (parsedUrl.baseUrl) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const upstream = await fetchImpl(
          `${parsedUrl.baseUrl}/api/v1/artifacts/${encodeURIComponent(parsedId.data)}/download`,
          {
            method: 'GET',
            headers: buildUpstreamHeaders(apiToken),
            signal: controller.signal,
          },
        );
        if (!upstream.ok) {
          return res.status(upstream.status).json({
            error: `Artifact download failed with HTTP ${upstream.status}`,
            code: 'ARTIFACT_DOWNLOAD_FAILED',
          });
        }

        const contentLengthRaw = upstream.headers.get('content-length');
        if (contentLengthRaw) {
          const parsedLen = Number(contentLengthRaw);
          if (Number.isFinite(parsedLen) && parsedLen > MAX_ARTIFACT_DOWNLOAD_BYTES) {
            return res.status(502).json({
              error: 'Upstream font artifact exceeds maximum allowed size.',
              code: 'ARTIFACT_TOO_LARGE',
            });
          }
        }

        let buffer: Buffer;
        if (upstream.body) {
          const reader = upstream.body.getReader();
          const chunks: Uint8Array[] = [];
          let totalBytes = 0;
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                totalBytes += value.byteLength;
                if (totalBytes > MAX_ARTIFACT_DOWNLOAD_BYTES) {
                  await reader.cancel();
                  return res.status(502).json({
                    error: 'Upstream font artifact exceeds maximum allowed size.',
                    code: 'ARTIFACT_TOO_LARGE',
                  });
                }
                chunks.push(value);
              }
            }
          } finally {
            reader.releaseLock();
          }
          buffer = Buffer.concat(chunks);
        } else {
          const ab = await upstream.arrayBuffer();
          if (ab.byteLength > MAX_ARTIFACT_DOWNLOAD_BYTES) {
            return res.status(502).json({
              error: 'Upstream font artifact exceeds maximum allowed size.',
              code: 'ARTIFACT_TOO_LARGE',
            });
          }
          buffer = Buffer.from(ab);
        }

        const contentDisposition = upstream.headers.get('content-disposition');
        const filenameMatch = contentDisposition?.match(/filename="?([^";]+)"?/i);
        const safeName = sanitizeDownloadFilename(
          filenameMatch?.[1] ?? `${parsedId.data}.otf`,
        );

        res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).send(buffer);
      } catch {
        return res.status(502).json({
          error: 'Failed to stream compiled font artifact from external service.',
          code: 'UPSTREAM_UNREACHABLE',
        });
      } finally {
        clearTimeout(timer);
      }
    }

    if (devMockEnabled) {
      return res.status(409).json({
        error:
          'UI Development Mock Mode never generates or serves fake OTF/TTF binaries.',
        code: 'MOCK_ARTIFACT_UNAVAILABLE',
        isMock: true,
      });
    }

    return res.status(503).json({
      error: 'External Python Font Engineering Service is unavailable.',
      code: 'COMPILER_SERVICE_UNAVAILABLE',
      available: false,
    });
  });

  // 8. HarfBuzz Shape Test Against Compiled Font Artifact
  router.post('/fonts/shape-test', async (req, res) => {
    const parsed = ShapeTestRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid shape-test payload.',
        code: 'INVALID_SHAPE_TEST',
      });
    }

    const { parsedUrl, apiToken, devMockEnabled, fetchImpl, timeoutMs } = resolveConfig();

    if (parsedUrl.baseUrl) {
      try {
        const result = await forwardJson(
          `${parsedUrl.baseUrl}/api/v1/fonts/shape-test`,
          {
            method: 'POST',
            headers: buildUpstreamHeaders(apiToken, 'application/json'),
            body: JSON.stringify(parsed.data),
          },
          fetchImpl,
          timeoutMs,
        );
        return res.status(result.status).json(result.body);
      } catch {
        return res.status(502).json({
          error: 'Failed to reach external Font Engineering Service for HarfBuzz shape test.',
          code: 'UPSTREAM_UNREACHABLE',
        });
      }
    }

    if (devMockEnabled) {
      return res.json(mockSimulator.shapeTest(parsed.data));
    }

    return res.status(503).json({
      error:
        'HarfBuzz shaping verification requires an external Python Font Engineering Service.',
      code: 'COMPILER_SERVICE_UNAVAILABLE',
      available: false,
    });
  });

  router.use((_req, res) => {
    res.status(404).json({ error: 'Unknown Font Engine API endpoint.', code: 'API_NOT_FOUND' });
  });

  return router;
}
