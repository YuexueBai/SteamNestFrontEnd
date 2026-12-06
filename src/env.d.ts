/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string
  readonly VITE_AWARD_IMAGE_BASE?: string
  readonly VITE_AWARD_IMAGE_VERSION?: string
  readonly VITE_AVATAR_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
