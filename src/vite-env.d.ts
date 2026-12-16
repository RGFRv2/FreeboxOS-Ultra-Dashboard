/// <reference types="vite/client" />

// Injected by vite.config.ts from package.json
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  readonly VITE_LOGO_DEV_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '*.svg' {
  const content: string;
  export default content;
}
