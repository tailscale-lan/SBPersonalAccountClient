import { translate } from "@/i18n"
import { getOperation, getPaymentById } from "@/api/endpoints/user"
import type { Operation, PaymentInvoice } from "@/api/types"

const TERMINAL_OPERATION_STATUSES = new Set([
  "succeeded",
  "failed",
  "cancelled",
  "review",
])

export function newIdemKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID()
  }
  const rand = Math.random().toString(36).slice(2, 12)
  return `idem-${Date.now()}-${rand}`
}

export type ReturnUrlPage = "/profile/order" | "/profile/payments" | "/profile/services"

export function buildIdemReturnUrl(path: ReturnUrlPage, key: string): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : ""
  return `${origin}${path}?idem=${encodeURIComponent(key)}`
}

export interface PaymentWaitOptions {
  timeoutMs?: number
  intervalMs?: number
  onPreparing?: () => void
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function paymentFailureMessage(payment: PaymentInvoice): Promise<string> {
  if (payment.status === "cancelled") {
    return translate("profile:paymentCancelledShort")
  }
  if (payment.operation_id) {
    try {
      const op = await getOperation(payment.operation_id)
      if (op.error_message) return op.error_message
      if (op.error_code) return op.error_code
    } catch {
      // Fall back to the generic payment creation failure message.
    }
  }
  return translate("profile:failedToCreatePayment")
}

export async function waitForPaymentUrl(
  paymentId: number,
  initial?: PaymentInvoice | null,
  options: PaymentWaitOptions = {}
): Promise<PaymentInvoice> {
  const timeoutMs = options.timeoutMs ?? 30000
  const intervalMs = options.intervalMs ?? 500
  const deadline = Date.now() + timeoutMs
  let payment: PaymentInvoice | null =
    initial && initial.id === paymentId ? initial : null

  options.onPreparing?.()

  let lastError: unknown = null
  while (true) {
    if (!payment) {
      try {
        payment = await getPaymentById(paymentId)
        lastError = null
      } catch (err) {
        lastError = err
      }
    }

    if (payment) {
      if (payment.payment_url || payment.payment_qr) {
        return payment
      }
      if (payment.status === "failed" || payment.status === "cancelled") {
        throw new Error(await paymentFailureMessage(payment))
      }
    }

    if (Date.now() >= deadline) {
      if (lastError instanceof Error) {
        throw new Error(
          lastError.message || translate("profile:failedToGetPaymentLink")
        )
      }
      throw new Error(
        translate("profile:failedToPreparePaymentLink")
      )
    }

    await sleep(intervalMs)
    payment = null
  }
}

export interface OperationWaitOptions {
  timeoutMs?: number
  intervalMs?: number
}

export async function waitForOperation(
  operationId: number,
  options: OperationWaitOptions = {}
): Promise<Operation | null> {
  const timeoutMs = options.timeoutMs ?? 30000
  const intervalMs = options.intervalMs ?? 600
  const deadline = Date.now() + timeoutMs

  while (true) {
    let pollError: unknown = null
    try {
      const op = await getOperation(operationId)
      if (TERMINAL_OPERATION_STATUSES.has(op.status)) {
        return op
      }
    } catch (err) {
      pollError = err
    }

    if (Date.now() >= deadline) {
      if (pollError instanceof Error) {
        throw pollError
      }
      return null
    }
    await sleep(intervalMs)
  }
}

export function operationFailureText(
  op: Operation | null,
  fallback: string
): string {
  if (!op) return fallback
  if (op.error_message) return op.error_message
  if (op.error_code) return op.error_code
  if (op.status === "review") return translate("profile:operationSentToReview")
  if (op.status === "cancelled") return translate("profile:operationCancelled")
  return fallback
}

export function isTerminalOperationStatus(status: string): boolean {
  return TERMINAL_OPERATION_STATUSES.has(status)
}
