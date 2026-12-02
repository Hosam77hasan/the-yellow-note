import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const isGhPages = process.env.GITHUB_PAGES === 'true';
  return {
    base: isGhPages ? './' : '/',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        includeAssets: [
          'cd-emblem-apple.png',
          'cd-emblem-192.png',
          'cd-emblem-512.png',
          'cd-emblem-maskable-512.png',
          'cd-share-card.png',
          'cd-share-card.jpg',
          'rep-emblem-apple.png',
          'rep-emblem-192.png',
          'rep-emblem-512.png',
          'rep-emblem-maskable-512.png',
          'rep-share-card.jpg',
        ],
        manifest: {
          id: isGhPages ? './' : '/',
          name: 'Cash Dash',
          short_name: 'Cash Dash',
          description: 'بيع براحتك — تطبيق Cash Dash لإدارة المبيعات والجملة والمديونية والمخزن بحساب سحابي متزامن.',
          theme_color: '#0A110D',
          background_color: '#2D5435',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'portrait',
          start_url: isGhPages ? './' : '/',
          scope: isGhPages ? './' : '/',
          dir: 'rtl',
          lang: 'ar',
          icons: [
            {
              src: isGhPages ? './cd-emblem-192.png' : '/cd-emblem-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: isGhPages ? './cd-emblem-512.png' : '/cd-emblem-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: isGhPages ? './cd-emblem-maskable-512.png' : '/cd-emblem-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        injectManifest: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,jpeg,woff,woff2}'],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      {
        name: 'cashdash-ghp-og-image',
        transformIndexHtml(html: string) {
          if (!isGhPages) return html;
          return html.replace(
            /https:\/\/ais-pre-4dgxkjwinn57xker4l4ht4-227194756454\.europe-west2\.run\.app/g,
            'https://hosam77hasan.github.io/the-yellow-note'
          );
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
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
