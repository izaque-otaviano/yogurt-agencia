/// <reference types="vite/client" />
// Build-time values for the main process (electron-vite replaces MAIN_VITE_* at build; GitHub secrets in mac-teste.yml)
interface ImportMetaEnv {
  readonly MAIN_VITE_GOOGLE_CLIENT_ID?: string
  readonly MAIN_VITE_GOOGLE_CLIENT_SECRET?: string
}
interface ImportMeta { readonly env: ImportMetaEnv }
