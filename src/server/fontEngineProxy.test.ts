import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { createStarterProject } from '../domain/projectFactory.ts';
import { createFontEngineRouter } from './fontEngineProxy.ts';

function createReadyProject() {
  const project = createStarterProject();
  project.glyphs = project.glyphs.map((g) => ({
    ...g,
    required: false,
    status: g.required ? 'ready' : g.status,
  }));
  return project;
}

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

test('unconfigured Font Engine proxy returns truthful 503 unavailable states and never fakes builds', async () => {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/v1', createFontEngineRouter({ serviceUrl: '', devMockEnabled: false }));

  await withServer(app, async (baseUrl) => {
    const statusRes = await fetch(`${baseUrl}/api/v1/engine/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      available: boolean;
      mode: string;
      mockModeActive: boolean;
    };
    assert.equal(statusJson.available, false);
    assert.equal(statusJson.mode, 'unconfigured');
    assert.equal(statusJson.mockModeActive, false);

    const readyProject = createReadyProject();
    const buildRes = await fetch(`${baseUrl}/api/v1/fonts/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: readyProject, formats: ['otf'] }),
    });
    assert.equal(buildRes.status, 503);
    const buildJson = (await buildRes.json()) as { code: string; available: boolean };
    assert.equal(buildJson.code, 'COMPILER_SERVICE_UNAVAILABLE');
    assert.equal(buildJson.available, false);

    const shapeRes = await fetch(`${baseUrl}/api/v1/fonts/shape-test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        artifactId: 'art_1',
        text: 'بسم الله',
        script: 'arab',
        direction: 'rtl',
      }),
    });
    assert.equal(shapeRes.status, 503);
  });
});

test('server enforces validation gate (422) and rejects unsafe resource IDs (400)', async () => {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/v1', createFontEngineRouter({ serviceUrl: '', devMockEnabled: true }));

  await withServer(app, async (baseUrl) => {
    // Starter project has required empty glyphs -> must return 422 VALIDATION_BLOCKED
    const incompleteProject = createStarterProject();
    const buildRes = await fetch(`${baseUrl}/api/v1/fonts/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: incompleteProject, formats: ['otf', 'ttf'] }),
    });
    assert.equal(buildRes.status, 422);
    const errJson = (await buildRes.json()) as { code: string };
    assert.equal(errJson.code, 'VALIDATION_BLOCKED');

    // Path traversal attempt on job lookup must be rejected with 400
    const traversalRes = await fetch(`${baseUrl}/api/v1/jobs/${encodeURIComponent('../etc/passwd')}`);
    assert.equal(traversalRes.status, 400);
  });
});

test('UI Dev Mock simulator labels every mock response and refuses fake OTF/TTF downloads (409)', async () => {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/v1', createFontEngineRouter({ serviceUrl: '', devMockEnabled: true }));

  await withServer(app, async (baseUrl) => {
    const statusRes = await fetch(`${baseUrl}/api/v1/engine/status`);
    const statusJson = (await statusRes.json()) as { mode: string; mockModeActive: boolean };
    assert.equal(statusJson.mode, 'mock_ui_dev');
    assert.equal(statusJson.mockModeActive, true);

    const readyProject = createReadyProject();
    const valRes = await fetch(`${baseUrl}/api/v1/projects/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: readyProject }),
    });
    assert.equal(valRes.status, 200);
    const valJson = (await valRes.json()) as { isMock: boolean };
    assert.equal(valJson.isMock, true);

    const buildRes = await fetch(`${baseUrl}/api/v1/fonts/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: readyProject, formats: ['otf'] }),
    });
    assert.equal(buildRes.status, 202);
    const job = (await buildRes.json()) as { id: string; isMock: boolean; artifacts: unknown[] };
    assert.equal(job.isMock, true);
    assert.equal(job.artifacts.length, 0);

    const dlRes = await fetch(`${baseUrl}/api/v1/artifacts/mock_art_1/download`);
    assert.equal(dlRes.status, 409);

    const shapeRes = await fetch(`${baseUrl}/api/v1/fonts/shape-test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        artifactId: 'mock_art_1',
        text: 'لا',
        script: 'arab',
        direction: 'rtl',
      }),
    });
    assert.equal(shapeRes.status, 200);
    const shapeJson = (await shapeRes.json()) as {
      verifiedByHarfBuzz: boolean;
      isMock: boolean;
    };
    assert.equal(shapeJson.verifiedByHarfBuzz, false);
    assert.equal(shapeJson.isMock, true);
  });
});

test('connected Font Engine proxy forwards Bearer auth, build jobs, binary downloads, and HarfBuzz tests', async () => {
  const seenAuthHeaders: string[] = [];

  // Simulated external Python Font Engineering Service
  const upstreamApp = express();
  upstreamApp.use(express.json({ limit: '5mb' }));
  upstreamApp.use((req, res, next) => {
    const auth = req.headers.authorization ?? '';
    seenAuthHeaders.push(auth);
    if (auth !== 'Bearer super-secret-compiler-token') {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
  });

  upstreamApp.get('/health', (_req, res) => {
    res.json({ ok: true, stack: 'fontmake+harfbuzz' });
  });

  upstreamApp.post('/api/v1/fonts/build', (req, res) => {
    const body = req.body as { project: { id: string }; formats: Array<'otf' | 'ttf'> };
    res.status(202).json({
      id: 'job_py_101',
      projectId: body.project.id,
      status: 'completed',
      requestedFormats: body.formats,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      progressPercent: 100,
      message: 'Compiled by Python FontTools + HarfBuzz',
      errors: [],
      artifacts: [
        {
          id: 'art_otf_101',
          format: 'otf',
          filename: 'NoorNaskh-Regular.otf',
          sizeBytes: 12,
          sha256: 'abc123',
          createdAt: new Date().toISOString(),
          downloadUrl: '/api/v1/artifacts/art_otf_101/download',
        },
      ],
    });
  });

  upstreamApp.get('/api/v1/artifacts/art_otf_101/download', (_req, res) => {
    res.setHeader('Content-Type', 'font/otf');
    res.setHeader('Content-Disposition', 'attachment; filename="NoorNaskh-Regular.otf"');
    res.send(Buffer.from('OTTO_TEST_01'));
  });

  upstreamApp.post('/api/v1/fonts/shape-test', (_req, res) => {
    res.json({
      verifiedByHarfBuzz: true,
      shaperVersion: 'HarfBuzz 9.0.0',
      glyphs: [{ glyphName: 'lam_alef', cluster: 0, xAdvance: 820, yAdvance: 0, xOffset: 0, yOffset: 0 }],
    });
  });

  await withServer(upstreamApp, async (upstreamUrl) => {
    const proxyApp = express();
    proxyApp.use(express.json({ limit: '5mb' }));
    proxyApp.use(
      '/api/v1',
      createFontEngineRouter({
        serviceUrl: upstreamUrl,
        apiToken: 'super-secret-compiler-token',
        devMockEnabled: false,
      }),
    );

    await withServer(proxyApp, async (proxyBaseUrl) => {
      const statusRes = await fetch(`${proxyBaseUrl}/api/v1/engine/status`);
      const statusJson = (await statusRes.json()) as { available: boolean; mode: string };
      assert.equal(statusJson.available, true);
      assert.equal(statusJson.mode, 'connected');

      const readyProject = createReadyProject();
      const buildRes = await fetch(`${proxyBaseUrl}/api/v1/fonts/build`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: readyProject, formats: ['otf'] }),
      });
      assert.equal(buildRes.status, 202);
      const job = (await buildRes.json()) as { id: string; status: string; artifacts: Array<{ id: string }> };
      assert.equal(job.id, 'job_py_101');
      assert.equal(job.status, 'completed');

      const dlRes = await fetch(`${proxyBaseUrl}/api/v1/artifacts/art_otf_101/download`);
      assert.equal(dlRes.status, 200);
      assert.equal(dlRes.headers.get('content-disposition'), 'attachment; filename="NoorNaskh-Regular.otf"');
      const dlBytes = await dlRes.text();
      assert.equal(dlBytes, 'OTTO_TEST_01');

      const shapeRes = await fetch(`${proxyBaseUrl}/api/v1/fonts/shape-test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          artifactId: 'art_otf_101',
          text: 'لا',
          script: 'arab',
          direction: 'rtl',
        }),
      });
      assert.equal(shapeRes.status, 200);
      const shapeJson = (await shapeRes.json()) as { verifiedByHarfBuzz: boolean; glyphs: unknown[] };
      assert.equal(shapeJson.verifiedByHarfBuzz, true);
      assert.equal(shapeJson.glyphs.length, 1);
    });
  });

  assert(seenAuthHeaders.length >= 4);
  assert(seenAuthHeaders.every((h) => h === 'Bearer super-secret-compiler-token'));
});

test('Font Engine proxy returns 404 JSON for unknown routes and rejects >50MB artifact downloads with 502', async () => {
  const upstreamApp = express();
  upstreamApp.get('/api/v1/artifacts/art_huge/download', (_req, res) => {
    res.setHeader('Content-Type', 'font/otf');
    res.setHeader('Content-Length', String(60 * 1024 * 1024));
    res.status(200).end();
  });

  await withServer(upstreamApp, async (upstreamUrl) => {
    const proxyApp = express();
    proxyApp.use(express.json({ limit: '5mb' }));
    proxyApp.use(
      '/api/v1',
      createFontEngineRouter({
        serviceUrl: upstreamUrl,
        devMockEnabled: false,
      }),
    );

    await withServer(proxyApp, async (proxyBaseUrl) => {
      const unknownRes = await fetch(`${proxyBaseUrl}/api/v1/does-not-exist`);
      assert.equal(unknownRes.status, 404);
      const unknownJson = (await unknownRes.json()) as { code: string };
      assert.equal(unknownJson.code, 'API_NOT_FOUND');

      const hugeRes = await fetch(`${proxyBaseUrl}/api/v1/artifacts/art_huge/download`);
      assert.equal(hugeRes.status, 502);
      const hugeJson = (await hugeRes.json()) as { code: string };
      assert.equal(hugeJson.code, 'ARTIFACT_TOO_LARGE');
    });
  });
});
