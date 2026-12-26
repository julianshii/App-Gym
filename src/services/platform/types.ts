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

export interface PlatformAdapter {
  readonly capabilities: PlatformCapabilities
  vibrate(pattern: number | number[]): boolean
  keepAwake(options?: KeepAwakeOptions): Promise<() => Promise<void>>
  scheduleRestNotification(endsAt: number, title: string, body: string): Promise<boolean>
  cancelRestNotification(): Promise<void>
  saveOrShareFile(file: File): Promise<FileShareResult>
  isStoragePersisted(): Promise<boolean>
  requestPersistentStorage(): Promise<boolean>
}
