/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TRX_ORDERS_ATOMIC_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
