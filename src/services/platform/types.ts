export interface PlatformCapabilities {
  vibration: boolean
  wakeLock: boolean
  backgroundAlerts: boolean
  share: boolean
}

export interface KeepAwakeOptions {
  onRelease?: () => void
}

export interface PlatformAdapter {
  readonly capabilities: PlatformCapabilities
  vibrate(pattern: number | number[]): boolean
  keepAwake(options?: KeepAwakeOptions): Promise<() => Promise<void>>
  scheduleRestNotification(endsAt: number, title: string, body: string): Promise<boolean>
  cancelRestNotification(): Promise<void>
  saveOrShareFile(file: File): Promise<void>
}
