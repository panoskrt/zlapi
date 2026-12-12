/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MOCKS?: string;
  /** Link to the atrapos project; empty hides it (see src/lib/config.ts). */
  readonly VITE_ATRAPOS_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
