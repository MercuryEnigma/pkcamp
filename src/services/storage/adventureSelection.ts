import type { Gen3GameId } from '../saveLibrary'
import type {
  Adventure,
  AdventureListing,
  AdventureStore,
} from './adventureStore'

export interface SelectionSnapshot {
  refreshing: boolean
  listing: AdventureListing | null
  active: Adventure | null
  error: Error | null
}

export const emptySelection: SelectionSnapshot = {
  refreshing: false,
  listing: null,
  active: null,
  error: null,
}

/** One selection per AdventureStore and game. Only the persisted index decides
 * which row is active. Other documents signal changes without sending save data. */
export class AdventureSelection {
  private snapshot = emptySelection
  private listeners = new Set<() => void>()
  private pending?: Promise<AdventureListing>
  private writes = Promise.resolve()
  private channel?: BroadcastChannel

  private readonly store: AdventureStore
  readonly gameId: Gen3GameId
  constructor(store: AdventureStore, gameId: Gen3GameId) {
    this.store = store
    this.gameId = gameId
  }

  getSnapshot = () => this.snapshot

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    if (this.listeners.size === 1) {
      if (
        typeof window !== 'undefined' &&
        typeof BroadcastChannel !== 'undefined'
      ) {
        this.channel = new BroadcastChannel('pkcamp-adventures')
        this.channel.onmessage = ({ data }) => {
          if (data === this.gameId) this.invalidate()
        }
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('focus', this.resume)
        window.addEventListener('pageshow', this.resume)
        document.addEventListener('visibilitychange', this.resume)
      }
      this.refresh()
    }
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size) return
      this.channel?.close()
      this.channel = undefined
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', this.resume)
        window.removeEventListener('pageshow', this.resume)
        document.removeEventListener('visibilitychange', this.resume)
      }
    }
  }

  private resume = () => {
    if (!document.hidden) this.refresh()
  }

  private publish(snapshot: SelectionSnapshot) {
    this.snapshot = snapshot
    for (const notify of this.listeners) notify()
  }

  refresh = () => {
    if (this.pending) return this.pending
    const request = this.store.list(this.gameId)
    this.pending = request
    // Retain the list for display, but suspend compatibility decisions until
    // the provider confirms which adventure is still active.
    if (this.snapshot.listing && !this.snapshot.refreshing)
      this.publish({ ...this.snapshot, refreshing: true })
    void request.then(
      (listing) => {
        if (this.pending !== request) return
        this.pending = undefined
        const active =
          listing.adventures.find((row) => row.id === listing.activeId) ?? null
        this.publish({ listing, active, error: null, refreshing: false })
      },
      (cause) => {
        if (this.pending !== request) return
        this.pending = undefined
        this.publish({
          ...this.snapshot,
          refreshing: false,
          error: cause instanceof Error ? cause : new Error(String(cause)),
        })
      }
    )
    return request
  }

  private invalidate() {
    // A read started before this commit must never replace the new selection.
    this.pending = undefined
    if (this.listeners.size) this.refresh()
    else this.snapshot = emptySelection
  }

  committed() {
    this.invalidate()
    if (
      typeof window === 'undefined' ||
      typeof BroadcastChannel === 'undefined'
    )
      return
    const channel = this.channel ?? new BroadcastChannel('pkcamp-adventures')
    channel.postMessage(this.gameId)
    if (channel !== this.channel) channel.close()
  }

  select(id: string) {
    const write = this.writes.then(async () => {
      await this.store.setActive({ gameId: this.gameId, adventureId: id })
      await this.refresh()
    })
    this.writes = write.catch(() => {})
    return write
  }
}
