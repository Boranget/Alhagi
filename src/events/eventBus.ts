import type { AppEventName, AppEventPayloads, EventCallback, EventBus } from '@/types'
import { AppEvents } from '@shared/types/appEvents'

class EnhancedEventBus implements EventBus {
  private events = new Map<AppEventName, Set<EventCallback>>()

  on<E extends AppEventName>(event: E, callback: EventCallback<AppEventPayloads[E]>): () => void {
    if (!this.events.has(event)) {
      this.events.set(event, new Set())
    }
    this.events.get(event)!.add(callback as EventCallback)

    return () => this.off(event, callback)
  }

  off<E extends AppEventName>(event: E, callback: EventCallback<AppEventPayloads[E]>): void {
    const callbacks = this.events.get(event)
    if (callbacks) {
      callbacks.delete(callback as EventCallback)

      if (callbacks.size === 0) {
        this.events.delete(event)
      }
    }
  }

  emit<E extends AppEventName>(event: E, payload?: AppEventPayloads[E]): void {
    const callbacks = this.events.get(event)
    if (!callbacks) return

    callbacks.forEach(callback => {
      try {
        callback(payload)
      } catch (error) {
        console.error(`[EventBus] Error emitting event "${event}":`, error)
      }
    })
  }

  once<E extends AppEventName>(event: E, callback: EventCallback<AppEventPayloads[E]>): void {
    const wrapper = ((payload: AppEventPayloads[E]) => {
      this.off(event, wrapper)
      callback(payload)
    }) as EventCallback

    this.on(event, wrapper)
  }

  subscribe<E extends AppEventName>(subscriptions: Record<E, EventCallback<AppEventPayloads[E]>>): () => void {
    const unsubscribers: (() => void)[] = []

    Object.entries(subscriptions).forEach(([event, callback]) => {
      unsubscribers.push(this.on(event as E, callback as EventCallback<AppEventPayloads[E]>))
    })

    return () => unsubscribers.forEach(unsubscribe => unsubscribe())
  }

  clear(): void {
    this.events.clear()
  }

  hasListeners(event: AppEventName): boolean {
    return this.events.has(event) && this.events.get(event)!.size > 0
  }

  getListenerCount(event: AppEventName): number {
    return this.events.get(event)?.size ?? 0
  }
}

export const eventBus = new EnhancedEventBus()

// AppEvents 已下沉到 shared 层；此处保留 re-export 以兼容既有导入。
export { AppEvents }

export type { AppEventName, AppEventPayloads, EventCallback }

// Expose for e2e tests (tests run in browser context, can't import modules)
declare global {
  interface Window {
    __eventBus?: typeof eventBus
    __AppEvents?: typeof AppEvents
  }
}
if (typeof window !== 'undefined') {
  window.__eventBus = eventBus
  window.__AppEvents = AppEvents
}
