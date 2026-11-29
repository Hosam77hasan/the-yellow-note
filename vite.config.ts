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
          'cash-dash-icon.png',
          'cd-apple-touch-icon.png',
          'cd-icon-192.png',
          'cd-icon-512.png',
          'cd-icon-maskable-512.png',
        ],
        manifest: {
          id: isGhPages ? './' : '/',
          name: 'Cash Dash',
          short_name: 'Cash Dash',
          description: 'تطبيق Cash Dash لإدارة المبيعات والجملة والآجل والمخزن بحساب سحابي متزامن.',
          theme_color: '#0A110D',
          background_color: '#0A110D',
          display: 'standalone',
          display_override: ['fullscreen', 'standalone'],
          orientation: 'portrait',
          start_url: isGhPages ? './' : '/',
          scope: isGhPages ? './' : '/',
          dir: 'rtl',
          lang: 'ar',
          icons: [
            {
              src: isGhPages ? './cd-icon-192.png' : '/cd-icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: isGhPages ? './cd-icon-512.png' : '/cd-icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: isGhPages ? './cd-icon-maskable-512.png' : '/cd-icon-maskable-512.png',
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
          enabled: false,
          type: 'module',
        },
      }),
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
