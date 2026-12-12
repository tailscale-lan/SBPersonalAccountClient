import React, { useCallback, useEffect, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  Check,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from "lucide-react"
import { QRCode } from "@unvislate/sbui-sdk/components/qr/QRCode"
import { ApiError } from "@/api/client"
import { checkInvoice, getInvoice, getProviders } from "@/api/endpoints/purchases"
import type { PaymentInvoice, PaymentProvider } from "@/api/types"
import { Modal } from "@/components/ui/Modal/Modal"
import { Button } from "@/components/ui/Button/Button"
import { useBranding } from "@/hooks/use-branding"
import { payDevice } from "@/lib/device"
import { formatCurrency } from "@/lib/format"
import styles from "./PaymentModal.module.scss"

// 轮询支付状态的间隔：用户付完钱后几秒内就能看到结果。
const POLL_MS = 3000
// wait 表示系统还在等网关确认，慢一点查。
const WAIT_POLL_MS = 15000
// 每隔这么久让后端去网关查一次单：回调地址不通时也能尽快到账。
const GATEWAY_CHECK_MS = 20000
const SUCCESS_MS = 1500

// 网关告诉我们二维码要用哪个应用扫；付款方式标签按它取名称和品牌色。
const APPS: Record<string, { name: string; tone: string }> = {
  alipay: { name: "Alipay (支付宝)", tone: "alipay" },
  wxpay: { name: "WeChat Pay (微信支付)", tone: "wxpay" },
  qqpay: { name: "QQ Pay", tone: "qqpay" },
  bank: { name: "UnionPay (云闪付)", tone: "bank" },
}

export interface PaymentModalProps {
  payment: PaymentInvoice | null
  // 调用方知道买的是什么时传入，否则按用途生成。
  title?: string
  // 浏览器拦截了新标签页时提示用户手动打开。
  popupBlocked: boolean
  onClose: () => void
  // 付款成功或取消后刷新余额、服务和购买记录。
  onUpdated: () => void
  // 二维码过期或支付失败后重新下单。
  onReorder: (payment: PaymentInvoice) => void
}

export function paymentLink(p: PaymentInvoice): string | null {
  const url = p.payment_url || p.pay_url
  return url && /^https?:\/\//i.test(url) ? url : null
}

export function paymentTitle(p: PaymentInvoice): string {
  if (p.description) return p.description
  if (p.target === "balance") return "Пополнение баланса"
  if (p.target === "renew") return "Продление услуги"
  return p.user_svc_id ? `Оплата заказа #${p.user_svc_id}` : `Счёт #${p.id}`
}

function formatLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

// 把二维码存成图片：手机上没法用同一部手机扫屏幕，只能存图后在支付应用里从相册识别。
async function saveQr(holder: HTMLElement | null, qr: string, id: number) {
  const name = `payment-${id}.png`
  const download = (href: string) => {
    const a = document.createElement("a")
    a.href = href
    a.download = name
    a.click()
  }
  if (qr.startsWith("data:image/")) {
    download(qr)
    return
  }
  const svg = holder?.querySelector("svg")
  if (!svg) throw new Error("qr svg missing")
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
  const img = new Image()
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error("qr image failed"))
    img.src = src
  })
  const pad = 48
  const side = 720
  const canvas = document.createElement("canvas")
  canvas.width = side + pad * 2
  canvas.height = side + pad * 2
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("canvas unavailable")
  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, pad, pad, side, side)
  download(canvas.toDataURL("image/png"))
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  payment,
  title,
  popupBlocked,
  onClose,
  onUpdated,
  onReorder,
}) => {
  const [status, setStatus] = useState(payment?.status ?? "pending")
  const [now, setNow] = useState(() => Date.now())
  const [checking, setChecking] = useState(false)
  const qrRef = useRef<HTMLDivElement>(null)
  const id = payment?.id

  const { data: providers = [] } = useQuery<PaymentProvider[]>({
    queryKey: ["payment-providers"],
    queryFn: async () => {
      try {
        return await getProviders()
      } catch {
        return []
      }
    },
    enabled: Boolean(payment),
  })

  // 和后端自动取消未付款账单用同一个时限；过期后改由用户点“检查付款”。
  const timeoutMin = useBranding().branding.payment_timeout_min
  const createdAt = payment ? Date.parse(payment.created_at) : NaN
  const expiresAt =
    Number.isNaN(createdAt) || timeoutMin <= 0 ? Infinity : createdAt + timeoutMin * 60 * 1000
  const expired = now >= expiresAt
  const paid = status === "paid"

  const apply = useCallback(
    (next: PaymentInvoice): boolean => {
      setStatus(next.status)
      if (next.status !== "paid") return false
      onUpdated()
      return true
    },
    [onUpdated]
  )

  // 付款成功：先给一个打勾动画，再关窗。
  useEffect(() => {
    if (!paid) return
    const timer = window.setTimeout(onClose, SUCCESS_MS)
    return () => window.clearTimeout(timer)
  }, [paid, onClose])

  useEffect(() => {
    if (status !== "pending" || expiresAt === Infinity) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [status, expiresAt])

  const pollMs = status === "pending" && !expired ? POLL_MS : status === "wait" ? WAIT_POLL_MS : 0

  useEffect(() => {
    if (!id || !pollMs) return
    let alive = true
    let lastGatewayCheck = Date.now()
    const poll = async (gateway: boolean) => {
      try {
        if (gateway) lastGatewayCheck = Date.now()
        const next = await (gateway ? checkInvoice(id) : getInvoice(id))
        if (alive && apply(next)) alive = false
      } catch {
        // 网络抖动时等下一轮再查。
      }
    }
    const timer = window.setInterval(
      () => void poll(Date.now() - lastGatewayCheck >= GATEWAY_CHECK_MS),
      pollMs
    )
    // 用户从支付页切回来时立刻去网关查一次。
    const onFocus = () => void poll(true)
    window.addEventListener("focus", onFocus)
    return () => {
      alive = false
      window.clearInterval(timer)
      window.removeEventListener("focus", onFocus)
    }
  }, [id, pollMs, apply])

  if (!payment) return null
  const qr = payment.payment_qr || null
  const url = paymentLink(payment)
  const qrApp = typeof payment.public_data?.qr_app === "string" ? payment.public_data.qr_app.trim() : ""
  const provider = providers.find((p) => p.slug === payment.provider)
  const app = APPS[qrApp] ?? APPS[payment.provider]
  const methodName = provider?.title || provider?.name || app?.name || payment.provider
  const mobile = payDevice() === "mobile"
  // 支付宝能直接打开扫码结果：手机上省去存图再识别。
  const alipayLink =
    qr && qrApp === "alipay" && /^https?:\/\//i.test(qr)
      ? `alipays://platformapi/startapp?saId=10000007&qrcode=${encodeURIComponent(qr)}`
      : null

  const checkNow = async () => {
    try {
      setChecking(true)
      const next = await checkInvoice(payment.id)
      if (!apply(next) && next.status === "pending") toast.info("Оплата пока не поступила")
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Не удалось проверить оплату")
    } finally {
      setChecking(false)
    }
  }

  const save = async () => {
    try {
      await saveQr(qrRef.current, qr ?? "", payment.id)
    } catch {
      toast.error("Не удалось сохранить QR-код")
    }
  }

  const reorder = () => {
    onClose()
    onReorder(payment)
  }

  const pending = status === "pending"

  const renderState = () => {
    if (paid) {
      return (
        <div className={styles.success}>
          <span className={styles.successIcon}>
            <Check size={32} strokeWidth={3} />
          </span>
          Оплата получена
        </div>
      )
    }
    if (status === "wait") {
      return (
        <div className={`${styles.notice} ${styles.warn}`}>
          <Loader2 size={18} className={styles.spin} />
          <div>
            <b>Подтверждаем оплату</b>
            <p>
              Платёжная система ещё не прислала результат. Если вы уже оплатили, повторно платить не нужно:
              средства зачислятся автоматически. Если вопрос не решится, напишите в поддержку.
            </p>
          </div>
        </div>
      )
    }
    if (status === "review") {
      return (
        <div className={`${styles.notice} ${styles.warn}`}>
          <ShieldAlert size={18} />
          <div>
            <b>Платёж на проверке</b>
            <p>
              Оплата поступила, но сумма или валюта не совпали со счётом. Администратор проверит платёж
              вручную. Пожалуйста, не оплачивайте повторно; при вопросах напишите в поддержку.
            </p>
          </div>
        </div>
      )
    }
    if (status === "refunding" || status === "refunded") {
      return (
        <div className={styles.notice}>
          <RefreshCw size={18} />
          <div>
            <b>{status === "refunding" ? "Идёт возврат" : "Средства возвращены"}</b>
            <p>Деньги вернутся тем же способом, которым была произведена оплата.</p>
          </div>
        </div>
      )
    }
    if (status === "failed" || status === "cancelled") {
      return (
        <div className={`${styles.notice} ${styles.danger}`}>
          <XCircle size={18} />
          <div>
            <b>{status === "cancelled" ? "Счёт отменён" : "Платёж не прошёл"}</b>
            <p>
              {status === "cancelled"
                ? "По этому счёту оплата больше не принимается."
                : "Деньги не списаны. Создайте новый счёт и попробуйте ещё раз, можно другим способом оплаты."}
            </p>
          </div>
        </div>
      )
    }
    if (!pending) return null

    return (
      <>
        {qr ? (
          <>
            <div className={`${styles.qr} ${expired ? styles.qrExpired : ""}`} ref={qrRef}>
              {qr.startsWith("data:image/") ? (
                <img src={qr} alt="QR" className={styles.qrImage} />
              ) : (
                <QRCode
                  value={qr}
                  size={220}
                  errorCorrection="H"
                  plateRadius={16}
                  logo="none"
                  theme="light"
                  color="#09090b"
                  backgroundColor="#ffffff"
                  style={{ color: "#09090b" }}
                />
              )}
              {expired && <span className={styles.qrOverlay}>QR-код устарел</span>}
            </div>
            {!expired && mobile && (
              <div className={styles.mobileActions}>
                {alipayLink && (
                  <Button variant="gradient" icon={<ExternalLink size={16} />} onClick={() => (window.location.href = alipayLink)}>
                    Открыть в Alipay
                  </Button>
                )}
                <Button variant="outline" icon={<Download size={16} />} onClick={save}>
                  Сохранить QR-код
                </Button>
              </div>
            )}
          </>
        ) : (
          !expired && (
            <p className={styles.note}>
              {popupBlocked
                ? "Браузер не дал открыть новую вкладку. Откройте страницу оплаты кнопкой ниже."
                : "Страница оплаты открыта в новой вкладке. После оплаты вернитесь сюда — статус обновится сам."}
            </p>
          )
        )}

        {expired ? (
          <div className={`${styles.notice} ${styles.warn}`}>
            <Clock size={18} />
            <div>
              <b>Время на оплату истекло</b>
              <p>Если вы уже оплатили, нажмите «Проверить оплату». Иначе создайте новый счёт.</p>
            </div>
          </div>
        ) : (
          <div className={styles.status}>
            <Loader2 size={16} className={styles.spin} />
            Ожидаем оплату
            {expiresAt !== Infinity && <span className={styles.timer}>· {formatLeft(expiresAt - now)}</span>}
          </div>
        )}
      </>
    )
  }

  return (
    <Modal isOpen onClose={onClose} title="ОПЛАТА" subtitle={`${title || paymentTitle(payment)} · Счёт #${payment.id}`} maxWidth={400}>
      <div className={styles.body}>
        <div className={`${styles.method} ${app ? styles[app.tone] : ""}`}>
          {provider?.icon_url ? <img src={provider.icon_url} alt="" /> : <span className={styles.methodDot} />}
          {methodName}
        </div>
        <div className={styles.amount}>{formatCurrency(payment.amount, payment.currency)}</div>

        {renderState()}

        {!paid && (
          <div className={styles.actions}>
            {pending && !expired && !qr && url && (
              <Button
                variant={popupBlocked ? "gradient" : "outline"}
                icon={<ExternalLink size={16} />}
                onClick={() => window.open(url, "_blank", "noopener")}
              >
                Открыть страницу оплаты
              </Button>
            )}
            {pending && expired && (
              <Button variant="gradient" icon={<RefreshCw size={16} />} loading={checking} onClick={checkNow}>
                Проверить оплату
              </Button>
            )}
            {((pending && expired) || status === "failed") && (
              <Button variant="outline" onClick={reorder}>
                Создать новый счёт
              </Button>
            )}
          </div>
        )}

      </div>
    </Modal>
  )
}
