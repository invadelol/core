import { sameContent, type PlayerTierList, type TierContent } from './player_tiers.js'

/**
 * Keeps a tier list saved while it is edited, and never loses what was typed: every change is
 * written to this device at once, then sent. One request at a time; whatever changed meanwhile
 * goes in the next one. The copy on the device goes away when the account has the same thing.
 *
 * Saved somewhere else since: nothing is overwritten, the person chooses (`conflict`).
 */
export type SaveState =
  /** Nothing to send. */
  | 'idle'
  | 'saving'
  /** The network or the server did not answer: tried again by itself. */
  | 'waiting'
  /** Changed somewhere else: `theirs` has that version. */
  | 'conflict'
  /** Refused, with the reason in `message`: sent again with the next change. */
  | 'refused'

/** A failed request, as the saver reads it. `status` 0: no answer at all. */
export interface SaveFailure {
  status: number
  message: string
}

export interface SaveTransport {
  create(key: string, content: TierContent): Promise<PlayerTierList>
  save(id: string, revision: number, content: TierContent): Promise<PlayerTierList>
  read(id: string): Promise<PlayerTierList>
  /** What went wrong with a rejected call. */
  failure(error: unknown): SaveFailure
}

export interface SaveStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** What waits on this device: the content, and what it was made from. */
interface Kept {
  key: string
  revision: number
  content: TierContent
}

const DELAY_MS = 700
const RETRY_MS = [2000, 5000, 15_000, 30_000]

export class TierSaver {
  state: SaveState = 'idle'
  message = ''
  /** The other version, while `state` is `conflict`. */
  theirs: PlayerTierList | null = null
  list: PlayerTierList | null

  #key: string
  #revision: number
  /** The newest content the account does not have yet. */
  #next: TierContent | null = null
  #timer: ReturnType<typeof setTimeout> | null = null
  #sending: Promise<void> | null = null
  #tries = 0
  #ended = false

  constructor(
    private readonly options: {
      userId: string
      list: PlayerTierList | null
      transport: SaveTransport
      store: SaveStore | null
      newKey: () => string
      /** After every change of state, and after every save. */
      changed: () => void
    }
  ) {
    this.list = options.list
    this.#revision = options.list?.revision ?? 0
    this.#key = options.newKey()
  }

  #slot() {
    return `invade:tier-list:${this.options.userId}:${this.list?.id ?? 'new'}`
  }

  #kept(): Kept | null {
    try {
      const kept = JSON.parse(this.options.store?.getItem(this.#slot()) ?? 'null') as Kept | null
      return kept && Array.isArray(kept.content?.rows) && typeof kept.key === 'string' ? kept : null
    } catch {
      return null
    }
  }

  #keep(content: TierContent | null) {
    try {
      if (!content) this.options.store?.removeItem(this.#slot())
      else {
        const kept: Kept = { key: this.#key, revision: this.#revision, content }
        this.options.store?.setItem(this.#slot(), JSON.stringify(kept))
      }
    } catch {
      // No room or no storage: the account still gets it.
    }
  }

  /** What this device still had to send when it was last closed: shown, and sent now. */
  restore(): TierContent | null {
    const kept = this.#kept()
    if (!kept) return null
    if (this.list && sameContent(kept.content, this.list)) {
      this.#keep(null)
      return null
    }
    this.#key = kept.key
    this.#revision = this.list ? kept.revision : 0
    this.#next = kept.content
    if (this.list && kept.revision !== this.list.revision) {
      this.theirs = this.list
      this.#set('conflict')
    } else {
      this.#schedule(0)
    }
    return kept.content
  }

  /** The board changed. */
  change(content: TierContent) {
    if (this.#ended) return
    if (
      !this.#sending &&
      this.state !== 'conflict' &&
      this.list &&
      sameContent(content, this.list)
    ) {
      // Back to what the account has.
      this.#next = null
      this.#keep(null)
      this.#clear()
      this.#set('idle')
      return
    }
    this.#next = content
    this.#keep(content)
    if (this.state === 'conflict') return
    this.#tries = 0
    if (!this.#sending) {
      this.#set('saving')
      this.#schedule(DELAY_MS)
    }
  }

  /** Whether something is not on the account yet. */
  get pending() {
    return this.#next !== null || this.#sending !== null
  }

  /** Sends what waits, now, and says whether the account has everything. */
  async flush(): Promise<boolean> {
    this.#clear()
    for (let i = 0; i < 4 && this.pending && this.state !== 'conflict'; i++) {
      await (this.#sending ?? this.#send())
      if (this.state === 'waiting' || this.state === 'refused') break
    }
    return !this.pending
  }

  /** The other version was chosen: this device's is dropped. */
  takeTheirs(): PlayerTierList | null {
    const theirs = this.theirs
    if (!theirs) return null
    this.list = theirs
    this.#revision = theirs.revision
    this.#next = null
    this.theirs = null
    this.#keep(null)
    this.#set('idle')
    return theirs
  }

  /** This one was chosen: saved over the other version. */
  keepMine() {
    if (!this.theirs) return
    this.#revision = this.theirs.revision
    this.theirs = null
    this.#keep(this.#next)
    this.#set('saving')
    this.#schedule(0)
  }

  /**
   * Reads the list again (the window came back, or the page came out of the browser's history):
   * a newer version is taken when nothing waits here. That version, or null when nothing moved.
   */
  async refresh(): Promise<PlayerTierList | null> {
    if (!this.list || this.pending || this.#ended || this.state === 'conflict') return null
    const now = await this.options.transport.read(this.list.id).catch(() => null)
    if (!now || this.pending || this.#ended) return null
    const moved = now.revision !== this.#revision
    this.list = now
    this.#revision = now.revision
    this.options.changed()
    return moved ? now : null
  }

  /** Who sees it and the pin come from other requests: the content here stays as it is. */
  settle(list: PlayerTierList) {
    if (!this.list) return
    this.list = { ...this.list, visibility: list.visibility, pinned: list.pinned }
    this.options.changed()
  }

  /** The list is gone, or its editor is: nothing more is sent. `forget` drops the device's copy. */
  end(forget = false) {
    this.#ended = true
    this.#clear()
    if (forget) this.#keep(null)
  }

  #set(state: SaveState, message = '') {
    this.state = state
    this.message = message
    this.options.changed()
  }

  #clear() {
    if (this.#timer) clearTimeout(this.#timer)
    this.#timer = null
  }

  #schedule(ms: number) {
    this.#clear()
    if (this.#ended) return
    this.#timer = setTimeout(() => void this.#send(), ms)
  }

  #send(): Promise<void> {
    this.#clear()
    if (this.#sending) return this.#sending
    const content = this.#next
    if (!content || this.#ended) return Promise.resolve()
    if (this.state !== 'waiting') this.#set('saving')
    this.#sending = this.#request(content).finally(() => {
      this.#sending = null
      // `pending` moved: whoever shows it reads it again.
      this.options.changed()
    })
    return this.#sending
  }

  async #request(content: TierContent) {
    const { transport } = this.options
    try {
      const saved = this.list
        ? await transport.save(this.list.id, this.#revision, content)
        : await transport.create(this.#key, content)
      const wasNew = !this.list
      if (wasNew) this.#keep(null)
      this.list = this.list
        ? { ...saved, visibility: this.list.visibility, pinned: this.list.pinned }
        : saved
      this.#revision = saved.revision
      this.#tries = 0
      if (this.#next && !sameContent(this.#next, saved)) {
        this.#keep(this.#next)
        this.#set('saving')
        // After `#sending` is cleared.
        this.#schedule(wasNew ? 0 : DELAY_MS)
        return
      }
      this.#next = null
      this.#keep(null)
      this.#set('idle')
    } catch (error) {
      const { status, message } = transport.failure(error)
      if (status === 409 && this.list) return this.#clash()
      if (status === 0 || status >= 500 || status === 429 || status === 408) return this.#wait()
      this.#set('refused', message)
    }
  }

  #wait() {
    this.#set('waiting')
    this.#schedule(RETRY_MS[Math.min(this.#tries++, RETRY_MS.length - 1)])
  }

  async #clash() {
    try {
      const theirs = await this.options.transport.read(this.list!.id)
      if (this.#next && sameContent(this.#next, theirs)) {
        this.list = theirs
        this.#revision = theirs.revision
        this.#next = null
        this.#keep(null)
        this.#set('idle')
        return
      }
      this.theirs = theirs
      this.#set('conflict')
    } catch (error) {
      const { status, message } = this.options.transport.failure(error)
      if (status >= 400 && status < 500 && status !== 429) this.#set('refused', message)
      else this.#wait()
    }
  }
}
