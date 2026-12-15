import { defineConfig, loadEnv } from 'vite';
import { validateBuildApiBase } from './src/utils/deploymentConfig';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

import fs from 'node:fs';

const parentEnvPath = fileURLToPath(new URL('../.env', import.meta.url));
const envDir = fs.existsSync(parentEnvPath) ? '../' : '.';
const frontendRoot = fileURLToPath(new URL('.', import.meta.url));
const phosphorIconsRoot = fs.realpathSync(
  fileURLToPath(new URL('./node_modules/@phosphor-icons/web', import.meta.url)),
);

function phosphorWoff2OnlyPlugin() {
  return {
    name: 'phosphor-woff2-only',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      if (!/[\\/]@phosphor-icons[\\/]web[\\/]src[\\/].+\.css(?:\?.*)?$/.test(id)) return null;
      const updated = code.replace(
        /url\(["']?\.\/([^)"']+\.woff2)["']?\)\s*format\(["']?woff2["']?\)\s*,[\s\S]*?;/g,
        'url("./$1") format("woff2");',
      );
      return updated === code ? null : { code: updated, map: null };
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, envDir, 'VITE_');
  if (command === 'build') validateBuildApiBase(env.VITE_API_URL || env.VITE_API_BASE_URL || '/api');
  return {
    envDir,
    plugins: [phosphorWoff2OnlyPlugin(), react()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    build: {
      manifest: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('commonjsHelpers.js')) return 'react-vendor';
            if (!id.includes('node_modules')) return;
            if (/\/(?:leaflet|react-leaflet|@react-leaflet)\//.test(id)) return 'map-vendor';
            if (/\/(?:react|react-dom|scheduler)\//.test(id)) return 'react-vendor';
          },
        },
      },
    },
    server: {
      host: '0.0.0.0',
      port: 5173,
      fs: {
        allow: [frontendRoot, phosphorIconsRoot],
      },
      watch: {
        usePolling: true,
      },
      proxy: {
        '/api': {
          target: process.env.VITE_BACKEND_TARGET || 'http://localhost:8000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
  };
});

