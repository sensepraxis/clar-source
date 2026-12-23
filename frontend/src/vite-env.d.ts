/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 后端 API 前缀，默认 `/api` */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
