import { readFileSync } from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { publicLogoToken } from './src/utils/logoDev';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig(({ mode }) => ({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    'import.meta.env.VITE_LOGO_DEV_TOKEN': JSON.stringify(
      publicLogoToken(loadEnv(mode, process.cwd(), 'VITE_LOGO_DEV_TOKEN').VITE_LOGO_DEV_TOKEN)
    ),
  },
  server: {
    port: parseInt(process.env.VITE_PORT || '3000', 10),
    // SECURITY: dev server (and its /api proxy) stays on localhost unless VITE_HOST is set
    host: process.env.VITE_HOST || '127.0.0.1',
    // SECURITY: never serve local secrets/state files from the project root
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '.freebox_token', 'freebox_token.json',
        'dashboard_password', '.reboot_schedule.json', '.outage_*', '.device-logos.json*', 'data/**']
    },
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.PORT || '3001'}`,
        // Keep the page's Host header: the backend compares it with Origin
        changeOrigin: false
      },
      '/ws': {
        target: `ws://localhost:${process.env.PORT || '3001'}`,
        ws: true,
        changeOrigin: false
      }
    }
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    }
  }
}));