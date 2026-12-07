/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MSS_RECOGNITION_DEMO?: 'true' | 'false';
  /** Enables an unauthenticated, local-only Studio preview in Vite development builds. */
  readonly VITE_STUDIO_LOCAL_DEMO?: 'true' | 'false';
  readonly VITE_ALEX_LOCAL_REASONING_URL?: string;
  readonly VITE_ALEX_LOCAL_MODEL_ID?: string;
}
