import { translate } from "@/i18n"
export type NotificationCategory = "payment" | "order" | "operation" | "system"

export interface AppNotification {
  id: string
  accountId: number
  category: NotificationCategory
  title: string
  body: string
  createdAt: number
  read: boolean
  link: string | null
}

export interface NotificationInput {
  id: string
  category: NotificationCategory
  title: string
  body: string
  link?: string | null
}

const STORAGE_PREFIX = "sb:notifications:v1:"
export const NOTIFICATIONS_CHANGED_EVENT = "sb:notifications:changed"
export const MAX_NOTIFICATIONS = 50

const EMPTY_NOTIFICATIONS: AppNotification[] = []
const notificationsCache = new Map<number, AppNotification[]>()

export function getNotificationsSnapshot(
  accountId: number | null | undefined
): AppNotification[] {
  if (!accountId) return EMPTY_NOTIFICATIONS
  const cached = notificationsCache.get(accountId)
  if (cached) return cached
  const loaded = loadNotifications(accountId)
  notificationsCache.set(accountId, loaded)
  return loaded
}

export function invalidateNotificationsCache(accountId: number): void {
  notificationsCache.delete(accountId)
}

export function notificationsStorageKey(accountId: number): string {
  return `${STORAGE_PREFIX}${accountId}`
}

function normalizeItems(raw: unknown, accountId: number): AppNotification[] {
  if (!Array.isArray(raw)) return []
  const items: AppNotification[] = []
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const rec = item as Record<string, unknown>
    if (
      typeof rec.id !== "string" ||
      typeof rec.title !== "string" ||
      typeof rec.body !== "string"
    ) {
      continue
    }
    const category = rec.category
    items.push({
      id: rec.id,
      accountId,
      category:
        category === "payment" ||
        category === "order" ||
        category === "operation" ||
        category === "system"
          ? category
          : "system",
      title: rec.title,
      body: rec.body,
      createdAt:
        typeof rec.createdAt === "number" && Number.isFinite(rec.createdAt)
          ? rec.createdAt
          : Date.now(),
      read: Boolean(rec.read),
      link: typeof rec.link === "string" ? rec.link : null,
    })
  }
  return items.slice(0, MAX_NOTIFICATIONS)
}

export function loadNotifications(accountId: number): AppNotification[] {
  try {
    const raw = localStorage.getItem(notificationsStorageKey(accountId))
    if (!raw) return []
    return normalizeItems(JSON.parse(raw), accountId)
  } catch {
    return []
  }
}

function emitChanged(accountId: number) {
  try {
    window.dispatchEvent(
      new CustomEvent(NOTIFICATIONS_CHANGED_EVENT, { detail: { accountId } })
    )
  } catch {
    // Ignore dispatch errors in non-browser environments.
  }
}

function persist(accountId: number, items: AppNotification[]) {
  const next = items.slice(0, MAX_NOTIFICATIONS)
  notificationsCache.set(accountId, next)
  try {
    localStorage.setItem(
      notificationsStorageKey(accountId),
      JSON.stringify(next)
    )
  } catch {
    // Storage can be unavailable (private mode/quota) — notifications are best effort.
  }
  emitChanged(accountId)
}

export function addNotification(
  accountId: number,
  input: NotificationInput
): AppNotification | null {
  const items = loadNotifications(accountId)
  if (items.some((item) => item.id === input.id)) {
    return items.find((item) => item.id === input.id) ?? null
  }
  const next: AppNotification = {
    id: input.id,
    accountId,
    category: input.category,
    title: input.title,
    body: input.body,
    createdAt: Date.now(),
    read: false,
    link: input.link ?? null,
  }
  persist(accountId, [next, ...items])
  return next
}

export function markNotificationRead(accountId: number, id: string): void {
  const items = loadNotifications(accountId)
  let changed = false
  const next = items.map((item) => {
    if (item.id === id && !item.read) {
      changed = true
      return { ...item, read: true }
    }
    return item
  })
  if (changed) persist(accountId, next)
}

export function clearNotifications(accountId: number): void {
  notificationsCache.set(accountId, EMPTY_NOTIFICATIONS)
  try {
    localStorage.removeItem(notificationsStorageKey(accountId))
  } catch {
    // Ignore storage errors.
  }
  emitChanged(accountId)
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value)
    if (Number.isFinite(n)) return n
  }
  return null
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null
}

function paymentLink(paymentId: number, userSvcId: number | null): string {
  return userSvcId
    ? `/profile/order?id=${paymentId}`
    : `/profile/payments?id=${paymentId}`
}

export function notificationFromAccountEvent(
  eventName: string,
  data: Record<string, unknown>
): NotificationInput | null {
  if (eventName === "payment.updated") {
    const paymentId = asNumber(data.payment_id)
    const status = asString(data.status)
    if (!paymentId || !status) return null
    const target = asString(data.target)
    const userSvcId = asNumber(data.user_svc_id)
    const link = paymentLink(paymentId, userSvcId)
    const id = `payment:${paymentId}:${status}`
    if (status === "paid") {
      return {
        id,
        category: "payment",
        title: target === "balance" ? translate("profile:balanceToppedUp") : translate("profile:paymentPaid"),
        body:
          target === "balance"
            ? translate("profile:notifBalancePaid", { arg0: paymentId })
            : translate("profile:notifOrderPaid", { arg0: paymentId }),
        link,
      }
    }
    if (status === "failed") {
      return {
        id,
        category: "payment",
        title: translate("profile:paymentError"),
        body: translate("profile:notifPaymentFailed", { arg0: paymentId }),
        link,
      }
    }
    if (status === "cancelled") {
      return {
        id,
        category: "payment",
        title: translate("profile:paymentCancelled"),
        body: translate("profile:notifPaymentCancelled", { arg0: paymentId }),
        link,
      }
    }
    if (status === "review") {
      return {
        id,
        category: "payment",
        title: translate("profile:paymentInReview"),
        body: translate("profile:notifPaymentReview", { arg0: paymentId }),
        link,
      }
    }
    if (status === "refunding") {
      return {
        id,
        category: "payment",
        title: translate("profile:refundInProgress"),
        body: translate("profile:notifRefunding", { arg0: paymentId }),
        link,
      }
    }
    if (status === "refunded") {
      return {
        id,
        category: "payment",
        title: translate("profile:refundCompleted"),
        body: translate("profile:notifRefunded", { arg0: paymentId }),
        link,
      }
    }
    return null
  }

  if (eventName === "order.updated") {
    const orderId = asNumber(data.order_id)
    const status = asString(data.status)
    if (!orderId || !status) return null
    const link = `/profile/services?id=${orderId}`
    const id = `order:${orderId}:${status}`
    if (status === "active") {
      return {
        id,
        category: "order",
        title: translate("profile:serviceReady"),
        body: translate("profile:notifOrderActive", { arg0: orderId }),
        link,
      }
    }
    if (status === "failed") {
      return {
        id,
        category: "order",
        title: translate("profile:deliveryError"),
        body: translate("profile:notifOrderFailed", { arg0: orderId }),
        link,
      }
    }
    if (status === "frozen") {
      return {
        id,
        category: "order",
        title: translate("profile:serviceFrozen"),
        body: translate("profile:notifOrderFrozen", { arg0: orderId }),
        link,
      }
    }
    if (status === "stopped") {
      return {
        id,
        category: "order",
        title: translate("profile:serviceStopped"),
        body: translate("profile:notifOrderStopped", { arg0: orderId }),
        link,
      }
    }
    if (status === "expired") {
      return {
        id,
        category: "order",
        title: translate("profile:serviceExpiredTitle"),
        body: translate("profile:notifOrderExpired", { arg0: orderId }),
        link,
      }
    }
    if (status === "cancelled") {
      return {
        id,
        category: "order",
        title: translate("profile:orderCancelled"),
        body: translate("profile:notifOrderCancelled", { arg0: orderId }),
        link,
      }
    }
    return null
  }

  if (eventName === "operation.updated") {
    const operationId = asNumber(data.operation_id)
    const status = asString(data.status)
    if (!operationId || !status) return null
    if (!["failed", "review", "cancelled"].includes(status)) return null
    const targetType = asString(data.target_type)
    const targetId = asNumber(data.target_id)
    const errorMessage = asString(data.error_message)
    const errorCode = asString(data.error_code)
    const link =
      targetId && targetType === "payment"
        ? `/profile/order?id=${targetId}`
        : targetId && targetType === "user_service"
          ? `/profile/services?id=${targetId}`
          : null
    const title =
      status === "review"
        ? translate("profile:operationInReview")
        : status === "cancelled"
          ? translate("profile:operationCancelled")
          : translate("profile:operationFailed")
    return {
      id: `operation:${operationId}:${status}`,
      category: "operation",
      title,
      body: errorMessage || errorCode || translate("profile:tryLaterOrSupport"),
      link,
    }
  }

  return null
}
