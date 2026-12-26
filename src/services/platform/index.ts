import { createWebPlatform, WebPlatform } from './web'
import type { FileShareResult, PlatformAdapter, PlatformCapabilities } from './types'

export { createWebPlatform, WebPlatform }
export type { FileShareResult, PlatformAdapter, PlatformCapabilities }

export const platform: PlatformAdapter = createWebPlatform()
