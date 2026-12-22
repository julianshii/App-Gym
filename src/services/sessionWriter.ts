import { discardSession, NoActiveSessionError, saveSessionDraft, type SessionDraft } from '@/services/sessions'

export const AUTOSAVE_DEBOUNCE_MS = 250

export interface SessionWriterHooks {
  onError?: (error: unknown) => void
}

export class SessionWriter {
  private chain: Promise<void> = Promise.resolve()
  private timer: ReturnType<typeof setTimeout> | null = null
  private pending: SessionDraft | null = null
  private generation = 0
  private hooks: SessionWriterHooks = {}

  get hasPending(): boolean {
    return this.pending !== null || this.timer !== null
  }

  setHooks(hooks: SessionWriterHooks): void {
    this.hooks = hooks
  }

  schedule(draft: SessionDraft): void {
    this.pending = draft
    this.clearTimer()
    const generation = this.generation
    this.timer = setTimeout(() => {
      this.timer = null
      if (generation !== this.generation) return
      this.flush().catch((error) => {
        if (error instanceof NoActiveSessionError) return
        this.hooks.onError?.(error)
      })
    }, AUTOSAVE_DEBOUNCE_MS)
  }

  clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
  }

  cancel(sessionId?: string): void {
    if (sessionId !== undefined && this.pending !== null && this.pending.session.id !== sessionId) return
    this.generation += 1
    this.clearTimer()
    this.pending = null
  }

  async flush(): Promise<void> {
    await this.runExclusive(async () => undefined)
  }

  async retrySave(): Promise<void> {
    await this.flush()
  }

  async runExclusive<T>(work: () => Promise<T>): Promise<T> {
    this.clearTimer()
    this.generation += 1
    const task = this.chain.then(async () => {
      await this.drain()
      return work()
    })
    this.chain = task.then(() => undefined, () => undefined)
    return task
  }

  async discard(id: string): Promise<void> {
    this.cancel(id)
    await this.runExclusive(() => discardSession(id))
  }

  private async drain(): Promise<void> {
    const draft = this.pending
    if (!draft) return
    this.pending = null
    try {
      await saveSessionDraft(draft)
    } catch (error) {
      if (!(error instanceof NoActiveSessionError)) this.pending = draft
      throw error
    }
  }
}

export const sessionWriter = new SessionWriter()
