/// <reference types="vite/client" />
import type { EndorfinaBridgeApi } from '../electron/preload';

declare global {
  interface Window {
    endorfinaApi: EndorfinaBridgeApi;
  }
}
