export interface PwaSnapshot {
  needRefresh: boolean
  offlineReady: boolean
  canInstall: boolean
  isStandalone: boolean
  online: boolean
  appVersion: string
}

export interface PlatformCapabilities {
  vibration: boolean
  wakeLock: boolean
  backgroundAlerts: boolean
  share: boolean
  persistStorage: boolean
}

export interface KeepAwakeOptions {
  onRelease?: () => void
}

export type FileShareResult = 'shared' | 'downloaded' | 'cancelled'

export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable'

export interface PwaPlatformPort {
  getSnapshot(): PwaSnapshot
  subscribe(listener: (snapshot: PwaSnapshot) => void): () => void
  start(): void
  install(): Promise<PwaInstallOutcome>
  checkForUpdate(): Promise<boolean>
  applyUpdate(): Promise<void>
  dismissNeedRefresh(): void
  dismissOfflineReady(): void
}

export interface PlatformAdapter {
  readonly capabilities: PlatformCapabilities
  readonly pwa: PwaPlatformPort
  vibrate(pattern: number | number[]): boolean
  keepAwake(options?: KeepAwakeOptions): Promise<() => Promise<void>>
  scheduleRestNotification(endsAt: number, title: string, body: string): Promise<boolean>
  cancelRestNotification(): Promise<void>
  saveOrShareFile(file: File): Promise<FileShareResult>
  isStoragePersisted(): Promise<boolean>
  requestPersistentStorage(): Promise<boolean>
}
