import { translate } from "@/i18n"
export type NotificationCategory = "payment" | "order" | "operation" | "system"

/**
 * 通知文字存 i18n 键和参数，显示时再按当前语言翻译，切换语言后旧通知也跟着变。
 * 后端给的错误原文（没有对应的键）存成 text。
 */
export type NotificationText =
  | { key: string; args?: Record<string, string | number> }
  | { text: string }

export function notificationText(value: NotificationText): string {
  return "key" in value ? translate(value.key, value.args) : value.text
}

export interface AppNotification {
  id: string
  accountId: number
  category: NotificationCategory
  title: NotificationText
  body: NotificationText
  createdAt: number
  read: boolean
  link: string | null
}

export interface NotificationInput {
  id: string
  category: NotificationCategory
  title: NotificationText
  body: NotificationText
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
    const title = asText(rec.title)
    const body = asText(rec.body)
    if (typeof rec.id !== "string" || !title || !body) continue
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
      title,
      body,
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

function asText(value: unknown): NotificationText | null {
  // 旧版本存的是已经翻译好的字符串，原样显示。
  if (typeof value === "string") return { text: value }
  if (!value || typeof value !== "object") return null
  const rec = value as Record<string, unknown>
  if (typeof rec.key === "string") {
    const args = rec.args && typeof rec.args === "object" ? (rec.args as Record<string, string | number>) : undefined
    return { key: rec.key, args }
  }
  if (typeof rec.text === "string") return { text: rec.text }
  return null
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
        title: target === "balance" ? { key: "profile:balanceToppedUp" } : { key: "profile:paymentPaid" },
        body:
          target === "balance"
            ? { key: "profile:notifBalancePaid", args: { arg0: paymentId } }
            : { key: "profile:notifOrderPaid", args: { arg0: paymentId } },
        link,
      }
    }
    if (status === "failed") {
      return {
        id,
        category: "payment",
        title: { key: "profile:paymentError" },
        body: { key: "profile:notifPaymentFailed", args: { arg0: paymentId } },
        link,
      }
    }
    if (status === "cancelled") {
      return {
        id,
        category: "payment",
        title: { key: "profile:paymentCancelled" },
        body: { key: "profile:notifPaymentCancelled", args: { arg0: paymentId } },
        link,
      }
    }
    if (status === "review") {
      return {
        id,
        category: "payment",
        title: { key: "profile:paymentInReview" },
        body: { key: "profile:notifPaymentReview", args: { arg0: paymentId } },
        link,
      }
    }
    if (status === "refunding") {
      return {
        id,
        category: "payment",
        title: { key: "profile:refundInProgress" },
        body: { key: "profile:notifRefunding", args: { arg0: paymentId } },
        link,
      }
    }
    if (status === "refunded") {
      return {
        id,
        category: "payment",
        title: { key: "profile:refundCompleted" },
        body: { key: "profile:notifRefunded", args: { arg0: paymentId } },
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
        title: { key: "profile:serviceReady" },
        body: { key: "profile:notifOrderActive", args: { arg0: orderId } },
        link,
      }
    }
    if (status === "failed") {
      return {
        id,
        category: "order",
        title: { key: "profile:deliveryError" },
        body: { key: "profile:notifOrderFailed", args: { arg0: orderId } },
        link,
      }
    }
    if (status === "frozen") {
      return {
        id,
        category: "order",
        title: { key: "profile:serviceFrozen" },
        body: { key: "profile:notifOrderFrozen", args: { arg0: orderId } },
        link,
      }
    }
    if (status === "stopped") {
      return {
        id,
        category: "order",
        title: { key: "profile:serviceStopped" },
        body: { key: "profile:notifOrderStopped", args: { arg0: orderId } },
        link,
      }
    }
    if (status === "expired") {
      return {
        id,
        category: "order",
        title: { key: "profile:serviceExpiredTitle" },
        body: { key: "profile:notifOrderExpired", args: { arg0: orderId } },
        link,
      }
    }
    if (status === "cancelled") {
      return {
        id,
        category: "order",
        title: { key: "profile:orderCancelled" },
        body: { key: "profile:notifOrderCancelled", args: { arg0: orderId } },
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
        ? { key: "profile:operationInReview" }
        : status === "cancelled"
          ? { key: "profile:operationCancelled" }
          : { key: "profile:operationFailed" }
    return {
      id: `operation:${operationId}:${status}`,
      category: "operation",
      title,
      body: errorMessage || errorCode
        ? { text: (errorMessage || errorCode) as string }
        : { key: "profile:tryLaterOrSupport" },
      link,
    }
  }

  return null
}
