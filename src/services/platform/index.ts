import { createWebPlatform, WebPlatform } from './web'
import type { PlatformAdapter, PlatformCapabilities } from './types'

export { createWebPlatform, WebPlatform }
export type { PlatformAdapter, PlatformCapabilities }

export const platform: PlatformAdapter = createWebPlatform()
