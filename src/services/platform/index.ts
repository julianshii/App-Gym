import { createWebPlatform, WebPlatform } from './web'
import type {
  FileShareResult,
  PlatformAdapter,
  PlatformCapabilities,
  PwaInstallOutcome,
  PwaPlatformPort,
  PwaSnapshot,
} from './types'

export { createWebPlatform, WebPlatform }
export type {
  FileShareResult,
  PlatformAdapter,
  PlatformCapabilities,
  PwaInstallOutcome,
  PwaPlatformPort,
  PwaSnapshot,
}

export const platform: PlatformAdapter = createWebPlatform()
