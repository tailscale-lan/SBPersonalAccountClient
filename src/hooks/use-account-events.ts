import { useEffect, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { buildApiUrl } from "@/config/env"
import { useAuth } from "@/hooks/use-auth"
import {
  addNotification,
  notificationFromAccountEvent,
} from "@/lib/notifications"
import { emitAccountEvent } from "@/lib/account-events"

const EVENT_NAMES = [
  "order.created",
  "order.updated",
  "payment.updated",
  "operation.updated",
] as const
// 插件自己的事件（data.plugin 是插件 slug）只转给订阅方，不刷新订单和账单列表。
const PLUGIN_EVENT = "plugin.event"
const RECONNECT_MIN_MS = 3000
const RECONNECT_MAX_MS = 30000

function parseEventData(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "string" || !raw.trim()) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/**
 * One authorized account SSE stream per app tab.
 *
 * SSE is an accelerator only: on every (re)connect we invalidate the profile
 * queries so REST remains the source of truth and polling is the fallback.
 * The same stream feeds the temporary localStorage notification list.
 */
export function useAccountEvents(): { connected: boolean } {
  const { isAuthenticated, user } = useAuth()
  const qc = useQueryClient()
  const [connected, setConnected] = useState(false)
  const accountId = user?.id ?? null

  useEffect(() => {
    if (!isAuthenticated || !accountId) {
      return
    }

    let stopped = false
    let source: EventSource | null = null
    let retryTimer: number | null = null
    let retryDelay = RECONNECT_MIN_MS
    let listeners: Array<[string, (event: Event) => void]> = []

    const reconcile = () => {
      void qc.invalidateQueries({ queryKey: ["user-services"] })
      void qc.invalidateQueries({ queryKey: ["user-purchases"] })
      void qc.invalidateQueries({ queryKey: ["user-service"] })
      void qc.invalidateQueries({ queryKey: ["user-payment"] })
      void qc.invalidateQueries({ queryKey: ["user-operation"] })
      void qc.invalidateQueries({ queryKey: ["client-me"] })
    }

    const closeSource = () => {
      if (!source) return
      source.onopen = null
      source.onerror = null
      for (const [event, handler] of listeners) {
        source.removeEventListener(event, handler)
      }
      listeners = []
      source.close()
      source = null
    }

    const scheduleReconnect = () => {
      if (stopped) return
      const delay = retryDelay
      retryDelay = Math.min(retryDelay * 2, RECONNECT_MAX_MS)
      retryTimer = window.setTimeout(() => {
        retryTimer = null
        connect()
      }, delay)
    }

    const connect = () => {
      if (stopped) return
      const es = new EventSource(buildApiUrl("/user/events/stream"), {
        withCredentials: true,
      })
      source = es
      es.onopen = () => {
        retryDelay = RECONNECT_MIN_MS
        setConnected(true)
        // Reconnects may miss events while the tab was asleep.
        reconcile()
      }
      es.onerror = () => {
        setConnected(false)
        closeSource()
        scheduleReconnect()
      }
      listeners = []
      const relay = (event: Event) => emitAccountEvent(PLUGIN_EVENT, (event as MessageEvent<string>).data)
      es.addEventListener(PLUGIN_EVENT, relay)
      listeners.push([PLUGIN_EVENT, relay])
      for (const eventName of EVENT_NAMES) {
        const handler = (event: Event) => {
          const raw = (event as MessageEvent<string>).data
          emitAccountEvent(eventName, raw)
          const data = parseEventData(raw) ?? {}
          if (eventName === "payment.updated") {
            const paymentId = Number(data.payment_id)
            if (Number.isFinite(paymentId)) {
              void qc.invalidateQueries({ queryKey: ["user-payment", paymentId] })
            }
            const svcId = Number(data.user_svc_id)
            if (Number.isFinite(svcId)) {
              void qc.invalidateQueries({ queryKey: ["user-service", svcId] })
              void qc.invalidateQueries({ queryKey: ["user-services"] })
            }
            void qc.invalidateQueries({ queryKey: ["user-purchases"] })
            void qc.invalidateQueries({ queryKey: ["client-me"] })
          } else if (eventName === "order.updated" || eventName === "order.created") {
            const orderId = Number(data.order_id)
            if (Number.isFinite(orderId)) {
              void qc.invalidateQueries({ queryKey: ["user-service", orderId] })
            }
            void qc.invalidateQueries({ queryKey: ["user-services"] })
          } else if (eventName === "operation.updated") {
            const opId = Number(data.operation_id)
            if (Number.isFinite(opId)) {
              void qc.invalidateQueries({ queryKey: ["user-operation", opId] })
            }
          }

          const notification = notificationFromAccountEvent(eventName, data)
          if (notification) {
            addNotification(accountId, notification)
          }
        }
        es.addEventListener(eventName, handler)
        listeners.push([eventName, handler])
      }
    }

    connect()

    return () => {
      stopped = true
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer)
      }
      closeSource()
      setConnected(false)
    }
  }, [isAuthenticated, accountId, qc])

  return { connected }
}
