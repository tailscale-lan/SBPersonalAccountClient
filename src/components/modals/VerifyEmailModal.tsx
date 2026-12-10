import React, { useEffect, useState } from "react"
import { ApiError } from "@/api/client"
import { confirmEmailVerify, requestEmailVerify } from "@/api/endpoints/user"
import { Modal } from "@/components/ui/Modal/Modal"
import { Button } from "@/components/ui/Button/Button"
import { Input } from "@/components/ui/Input/Input"
import { toast } from "sonner"
import { MailCheck, KeyRound } from "lucide-react"
import styles from "./VerifyEmailModal.module.scss"

// 重发验证码的冷却时间，和后端邮件限流配合，避免用户连点。
const RESEND_COOLDOWN_SEC = 60

export interface VerifyEmailModalProps {
  isOpen: boolean
  onClose: () => void
  email: string
  // 注册后自动打开时验证码已经发出，直接显示输入框并开始冷却计时。
  codeSent: boolean
  onVerified: () => void
}

function errText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.detail
  if (err instanceof Error) return err.message
  return fallback
}

export const VerifyEmailModal: React.FC<VerifyEmailModalProps> = ({
  isOpen,
  onClose,
  email,
  codeSent,
  onVerified,
}) => {
  const [sent, setSent] = useState(codeSent)
  const [code, setCode] = useState("")
  const [cooldown, setCooldown] = useState(codeSent ? RESEND_COOLDOWN_SEC : 0)
  const [sending, setSending] = useState(false)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((s) => s - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  const send = async () => {
    try {
      setSending(true)
      await requestEmailVerify()
      setSent(true)
      setCooldown(RESEND_COOLDOWN_SEC)
      toast.success("Код отправлен на почту")
    } catch (err) {
      toast.error(errText(err, "Не удалось отправить код"))
    } finally {
      setSending(false)
    }
  }

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!code.trim()) return
    try {
      setConfirming(true)
      await confirmEmailVerify(code.trim())
      toast.success("Email подтверждён")
      onVerified()
      onClose()
    } catch (err) {
      toast.error(errText(err, "Неверный код"))
    } finally {
      setConfirming(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="ПОДТВЕРЖДЕНИЕ EMAIL"
      subtitle={`Код придёт на ${email}`}
      maxWidth={420}
      variant="sheet"
    >
      <form onSubmit={confirm} className={styles.form}>
        <p className={styles.note}>
          Подтверждённая почта нужна, чтобы восстановить пароль. Если письма нет, проверьте папку «Спам».
          Подтвердить можно и позже — покупки работают без этого.
        </p>

        {sent && (
          <Input
            label="Код из письма"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            placeholder="000000"
            leftIcon={<KeyRound size={17} />}
            autoFocus
          />
        )}

        <div className={styles.actions}>
          {sent ? (
            <Button
              type="submit"
              variant="gradient"
              size="lg"
              loading={confirming}
              disabled={!code.trim()}
              icon={<MailCheck size={17} />}
            >
              Подтвердить
            </Button>
          ) : (
            <Button type="button" variant="gradient" size="lg" loading={sending} onClick={send}>
              Отправить код
            </Button>
          )}
          <div className={styles.row}>
            {sent && (
              <button
                type="button"
                className={styles.link}
                disabled={sending || cooldown > 0}
                onClick={send}
              >
                {cooldown > 0 ? `Отправить ещё раз через ${cooldown} с` : "Отправить ещё раз"}
              </button>
            )}
            <button type="button" className={styles.link} onClick={onClose}>
              Подтвердить позже
            </button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
