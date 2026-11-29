import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Build-time Offline PWA plugin: injects a content-hashed CACHE_NAME and a minimal critical
 * shell precache list (< 1.5 MB) into `dist/sw.js`. Heavy textures/HDRI/3D chunks cache on demand.
 */
function atelierOfflinePwaPlugin(): Plugin {
  let outDir = 'dist';

  return {
    name: 'atelier3d-offline-pwa',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = path.join(outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      // Minimal critical shell precache ONLY (< 1.5 MB): HTML, manifest, primary icons, and entry JS/CSS.
      // Heavy PBR textures, 1.5 MB HDRI, TTF fonts, and lazy Three.js/PDF chunks are cached on demand at runtime.
      const indexHtmlPath = path.join(outDir, 'index.html');
      const indexHtml = fs.existsSync(indexHtmlPath)
        ? fs.readFileSync(indexHtmlPath, 'utf8')
        : '';
      const entryAssets: string[] = [];
      const assetHrefRe = /(?:src|href)="(\/assets\/[^"]+)"/g;
      let match: RegExpExecArray | null = null;
      while ((match = assetHrefRe.exec(indexHtml)) !== null) {
        entryAssets.push(match[1]);
      }

      const criticalShell = [
        '/',
        '/index.html',
        '/manifest.webmanifest',
        '/icons/apple-touch-icon-180.png',
        '/icons/icon-192.png',
        ...entryAssets,
      ].filter((u) => u === '/' || fs.existsSync(path.join(outDir, u.replace(/^\//, ''))));

      const precacheList = Array.from(new Set(criticalShell)).sort();
      const hash = crypto
        .createHash('sha256')
        .update(precacheList.join('\n'))
        .digest('hex')
        .slice(0, 10);

      let swSource = fs.readFileSync(swPath, 'utf8');
      swSource = swSource.replace(
        "const CACHE_NAME = 'atelier3d-pwa-v1';",
        `const CACHE_NAME = 'atelier3d-pwa-${hash}';`
      );
      swSource = swSource.replace(
        /const PRECACHE_URLS = \[[\s\S]*?\];/,
        `const PRECACHE_URLS = ${JSON.stringify(precacheList, null, 2)};`
      );
      fs.writeFileSync(swPath, swSource, 'utf8');
    },
  };
}

const emptyOptionalDepPath = fileURLToPath(
  new URL('./src/utils/emptyOptionalDep.ts', import.meta.url)
);

export default defineConfig({
  plugins: [react(), tailwindcss(), atelierOfflinePwaPlugin()],
  resolve: {
    dedupe: ['react', 'react-dom', 'three'],
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      html2canvas: emptyOptionalDepPath,
      canvg: emptyOptionalDepPath,
      dompurify: emptyOptionalDepPath,
    },
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'zustand',
      'zundo',
      'lucide-react',
      'three',
      '@react-three/fiber',
      '@react-three/drei',
    ],
  },
});
