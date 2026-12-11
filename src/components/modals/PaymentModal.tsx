import React, { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { ExternalLink, Loader2, RefreshCw, XCircle } from "lucide-react"
import { QRCode } from "@unvislate/sbui-sdk/components/qr/QRCode"
import { ApiError } from "@/api/client"
import { cancelInvoice, getInvoice } from "@/api/endpoints/purchases"
import type { PaymentInvoice } from "@/api/types"
import { Modal } from "@/components/ui/Modal/Modal"
import { Button } from "@/components/ui/Button/Button"
import { formatCurrency } from "@/lib/format"
import styles from "./PaymentModal.module.scss"

// 轮询支付状态的间隔：用户付完钱后几秒内就能看到结果。
const POLL_MS = 3000
// 15 分钟后不再自动查询，改由用户点“检查付款”。
const POLL_LIMIT_MS = 15 * 60 * 1000
const FINAL_FAIL = new Set(["failed", "cancelled", "refunded"])

// 网关告诉我们二维码要用哪个应用扫。
const SCAN_HINTS: Record<string, string> = {
  alipay: "Отсканируйте QR-код в приложении Alipay (支付宝).",
  wxpay: "Отсканируйте QR-код в WeChat (微信).",
  qqpay: "Отсканируйте QR-код в QQ.",
  bank: "Отсканируйте QR-код в приложении банка или UnionPay (云闪付).",
}

export interface PaymentModalProps {
  payment: PaymentInvoice | null
  // 浏览器拦截了新标签页时提示用户手动打开。
  popupBlocked: boolean
  onClose: () => void
  // 付款成功或取消后刷新余额、服务和购买记录。
  onUpdated: () => void
}

export function paymentLink(p: PaymentInvoice): string | null {
  const url = p.payment_url || p.pay_url
  return url && /^https?:\/\//i.test(url) ? url : null
}

function scanHint(app: unknown): string {
  if (typeof app === "string" && SCAN_HINTS[app]) return SCAN_HINTS[app]
  if (typeof app === "string" && app.trim()) return `Отсканируйте QR-код в приложении ${app.trim()}.`
  return "Отсканируйте QR-код в приложении для оплаты."
}

export const PaymentModal: React.FC<PaymentModalProps> = ({ payment, popupBlocked, onClose, onUpdated }) => {
  const [status, setStatus] = useState(payment?.status ?? "pending")
  // 自动查询的截止时间；点“检查付款”后重新计时。
  const [pollUntil, setPollUntil] = useState(() => Date.now() + POLL_LIMIT_MS)
  const [timedOut, setTimedOut] = useState(false)
  const [checking, setChecking] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const id = payment?.id

  const pending = Boolean(id) && status !== "paid" && !FINAL_FAIL.has(status)

  const apply = useCallback(
    (next: PaymentInvoice): boolean => {
      if (next.status === "paid") {
        toast.success("Оплата получена")
        onUpdated()
        onClose()
        return true
      }
      setStatus(next.status)
      return false
    },
    [onUpdated, onClose]
  )

  useEffect(() => {
    if (!id || !pending || timedOut) return
    let alive = true
    const timer = window.setInterval(async () => {
      if (Date.now() > pollUntil) {
        setTimedOut(true)
        return
      }
      try {
        const next = await getInvoice(id)
        if (alive && apply(next)) alive = false
      } catch {
        // 网络抖动时等下一轮再查。
      }
    }, POLL_MS)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [id, pending, timedOut, pollUntil, apply])

  if (!payment) return null
  const qr = payment.payment_qr || null
  const url = paymentLink(payment)
  const failed = FINAL_FAIL.has(status)

  const checkNow = async () => {
    try {
      setChecking(true)
      const next = await getInvoice(payment.id)
      if (!apply(next) && next.status === "pending") {
        toast.info("Оплата пока не поступила")
        setPollUntil(Date.now() + POLL_LIMIT_MS)
        setTimedOut(false)
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Не удалось проверить оплату")
    } finally {
      setChecking(false)
    }
  }

  const cancel = async () => {
    try {
      setCancelling(true)
      await cancelInvoice(payment.id)
      toast.success("Счёт отменён")
      onUpdated()
      onClose()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Не удалось отменить счёт")
      setCancelling(false)
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="ОПЛАТА" subtitle={`Счёт #${payment.id}`} maxWidth={400}>
      <div className={styles.body}>
        <div className={styles.amount}>{formatCurrency(payment.amount, payment.currency)}</div>

        {qr ? (
          <>
            <div className={styles.qr}>
              {qr.startsWith("data:image/") ? (
                <img src={qr} alt="QR" />
              ) : (
                <QRCode
                  value={qr}
                  size={240}
                  errorCorrection="H"
                  plateRadius={16}
                  logo="none"
                  theme="light"
                  color="#09090b"
                  backgroundColor="#ffffff"
                  style={{ color: "#09090b" }}
                />
              )}
            </div>
            <p className={styles.note}>{scanHint(payment.public_data?.qr_app)}</p>
          </>
        ) : (
          <p className={styles.note}>
            {popupBlocked
              ? "Браузер не дал открыть новую вкладку. Откройте страницу оплаты кнопкой ниже."
              : "Страница оплаты открыта в новой вкладке. После оплаты вернитесь сюда — статус обновится сам."}
          </p>
        )}

        {failed ? (
          <div className={`${styles.status} ${styles.failed}`}>
            <XCircle size={16} />
            {status === "cancelled" ? "Счёт отменён." : "Платёж не прошёл. Попробуйте ещё раз."}
          </div>
        ) : timedOut ? (
          <div className={styles.status}>Уже оплатили? Нажмите «Проверить оплату».</div>
        ) : (
          <div className={styles.status}>
            <Loader2 size={16} className={styles.spin} />
            Ожидаем оплату…
          </div>
        )}

        <div className={styles.actions}>
          {!qr && url && !failed && (
            <Button
              variant={popupBlocked ? "gradient" : "outline"}
              icon={<ExternalLink size={16} />}
              onClick={() => window.open(url, "_blank", "noopener")}
            >
              Открыть страницу оплаты
            </Button>
          )}
          {timedOut && !failed && (
            <Button variant="gradient" icon={<RefreshCw size={16} />} loading={checking} onClick={checkNow}>
              Проверить оплату
            </Button>
          )}
          {!failed && (
            <Button variant="ghost" loading={cancelling} onClick={cancel}>
              Отменить счёт
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Закрыть
          </Button>
        </div>
      </div>
    </Modal>
  )
}
