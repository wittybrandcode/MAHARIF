import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function readPackageVersion(): string {
  const pkgPath = path.resolve(__dirname, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {version?: string};
  return (pkg.version ?? '1.0.0').trim().replace(/^v/i, '');
}

export default defineConfig(() => {
  const appVersion = readPackageVersion();
  const appVersionTag = `v${appVersion}`;

  return {
    define: {
      __MAHARIF_APP_VERSION__: JSON.stringify(appVersion),
      __MAHARIF_APP_VERSION_TAG__: JSON.stringify(appVersionTag),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'maharif-inject-html-version',
        transformIndexHtml(html: string): string {
          return html
            .replace(/%MAHARIF_VERSION_TAG%/g, appVersionTag)
            .replace(/%MAHARIF_VERSION%/g, appVersion);
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    worker: {
      format: 'es' as const,
    },
    optimizeDeps: {
      exclude: ['harfbuzzjs'],
    },
    build: {
      target: 'es2022',
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/harfbuzzjs/')) {
              return 'vendor-harfbuzz';
            }
            if (id.includes('node_modules/woff2-encoder/')) {
              return 'vendor-woff2';
            }
            if (id.includes('node_modules/opentype.js/')) {
              return 'vendor-opentype';
            }
            if (id.includes('node_modules/fflate/')) {
              return 'vendor-fflate';
            }
            if (id.includes('node_modules/zod/')) {
              return 'vendor-zod';
            }
            if (id.includes('node_modules/@phosphor-icons/')) {
              return 'vendor-icons';
            }
            if (id.includes('/src/domain/vector/')) {
              return 'domain-vector';
            }
            if (id.includes('/src/domain/nodeTool/')) {
              return 'domain-nodetool';
            }
            if (id.includes('/src/domain/arabic')) {
              return 'domain-arabic';
            }
            if (id.includes('/src/components/workspace/layers/')) {
              return 'workspace-canvas-layers';
            }
            if (id.includes('/src/components/workspace/hooks/')) {
              return 'workspace-interaction';
            }
            if (
              id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
