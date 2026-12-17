import { readFileSync } from 'fs';
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version)
  },
  server: {
    port: parseInt(process.env.VITE_PORT || '3000', 10),
    // SECURITY: dev server (and its /api proxy) stays on localhost unless VITE_HOST is set
    host: process.env.VITE_HOST || '127.0.0.1',
    // SECURITY: never serve local secrets/state files from the project root
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '.freebox_token', 'freebox_token.json',
        'dashboard_password', '.reboot_schedule.json', '.outage_*', 'data/**']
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
});