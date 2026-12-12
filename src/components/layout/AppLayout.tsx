import { useTranslation } from "react-i18next"
import React, { createContext, useCallback, useContext, useState } from "react"
import { Outlet, useLocation, useNavigate } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { Header } from "./Header/Header"
import { TopUpModal } from "@/components/modals/TopUpModal"
import { PromoModal } from "@/components/modals/PromoModal"
import { VerifyEmailModal } from "@/components/modals/VerifyEmailModal"
import { PaymentModal, paymentLink } from "@/components/modals/PaymentModal"
import type { PaymentInvoice } from "@/api/types"
import { PageTransition } from "@/components/motion/PageTransition"
import { useAuth } from "@/hooks/use-auth"
import { useAccountEvents } from "@/hooks/use-account-events"
import { useBranding } from "@/hooks/use-branding"
import { useSmoothScroll } from "@/hooks/use-smooth-scroll"
import { hasVerifyPrompt, setVerifyPrompt } from "@/lib/user"
import { MailWarning } from "lucide-react"
import styles from "./AppLayout.module.scss"

interface ClientLayoutContextType {
  openTopUp: () => void
  openPromo: () => void
  eventsConnected: boolean
  // 打开支付窗口：待支付时有二维码就显示二维码，否则在新标签页打开支付页面；
  // 其他状态只显示状态说明。title 是买的东西，调用方不知道时省略。
  // 返回 false 表示这笔待支付的单既没有二维码也没有可用的支付链接。
  showPayment: (payment: PaymentInvoice, title?: string) => boolean
}

const ClientLayoutContext = createContext<ClientLayoutContextType>({
  openTopUp: () => {},
  openPromo: () => {},
  eventsConnected: false,
  showPayment: () => false,
})

function transitionGroupKey(pathname: string): string {
  if (pathname === "/catalog" || pathname.startsWith("/catalog/")) return "catalog";
  if (pathname === "/profile" || pathname.startsWith("/profile/")) return "profile";
  return pathname;
}

export const useClientLayout = () => useContext(ClientLayoutContext)

export const AppLayout: React.FC = () => {
  const { t: tr } = useTranslation()
  const [topUpOpen, setTopUpOpen] = useState(false)
  const [promoOpen, setPromoOpen] = useState(false)
  const qc = useQueryClient()
  const { user, refreshUser } = useAuth()
  const { connected: eventsConnected } = useAccountEvents()
  const { branding, isLoading: brandingLoading } = useBranding()
  const location = useLocation()
  // 页脚的 SaviorBill 链接和版本号等后台设置加载完再显示，避免刷新时先出现再消失。
  const version = branding.show_version && (import.meta.env.VITE_APP_VERSION || branding.version)
  const showCredit = !brandingLoading && (branding.powered_by || Boolean(version))
  useSmoothScroll()

  // 刚注册且验证码已发出：直接弹出验证窗口。
  const [justRegistered] = useState(hasVerifyPrompt)
  const [verifyOpen, setVerifyOpen] = useState(justRegistered)
  // 每次打开换一个 key，让弹窗按当前状态重新初始化（验证码输入、倒计时）。
  const [verifyKey, setVerifyKey] = useState(0)
  const needsVerify = branding.email_required && Boolean(user?.email) && user?.is_verified === false

  const closeVerify = () => {
    setVerifyOpen(false)
    setVerifyPrompt(false)
  }

  const handleRefresh = useCallback(() => {
    refreshUser()
    void qc.invalidateQueries({ queryKey: ["user-services"] })
    void qc.invalidateQueries({ queryKey: ["user-purchases"] })
  }, [refreshUser, qc])

  const [payment, setPayment] = useState<{
    invoice: PaymentInvoice
    title?: string
    blocked: boolean
  } | null>(null)
  const closePayment = useCallback(() => setPayment(null), [])
  const navigate = useNavigate()

  const reorder = useCallback(
    (invoice: PaymentInvoice) => {
      if (invoice.target === "balance") setTopUpOpen(true)
      else if (invoice.target === "service" || !invoice.user_svc_id) navigate("/catalog")
      else navigate(`/profile/services/${invoice.user_svc_id}`)
    },
    [navigate]
  )

  const showPayment = (invoice: PaymentInvoice, title?: string): boolean => {
    if (invoice.status !== "pending") {
      setPayment({ invoice, title, blocked: false })
      return true
    }
    const url = paymentLink(invoice)
    if (!invoice.payment_qr && !url) return false
    let blocked = false
    if (!invoice.payment_qr && url) {
      // 在点击后的同一次操作里打开；被浏览器拦截时窗口里给出手动打开的按钮。
      const tab = window.open(url, "_blank")
      if (tab) tab.opener = null
      else blocked = true
    }
    setPayment({ invoice, title, blocked })
    return true
  }

  return (
    <ClientLayoutContext.Provider
      value={{
        openTopUp: () => setTopUpOpen(true),
        openPromo: () => setPromoOpen(true),
        eventsConnected,
        showPayment,
      }}
    >
      <div className={styles.layout}>
        <Header
          onOpenTopUp={() => setTopUpOpen(true)}
          onOpenPromo={() => setPromoOpen(true)}
        />

        {needsVerify && (
          <div className={styles.verifyBar}>
            <MailWarning size={16} aria-hidden="true" />
            <span>{tr("layout:verifyYourEmail")} {user?.email}{tr("layout:soYouCanRecoverYourPasswordIfNeeded")}</span>
            <button type="button" className={styles.verifyBtn} onClick={() => {
                setVerifyKey((k) => k + 1)
                setVerifyOpen(true)
              }}>{tr("common:confirm")}</button>
          </div>
        )}

        <main className={styles.main}>
          <PageTransition routeKey={transitionGroupKey(location.pathname)}>
            <Outlet />
          </PageTransition>
        </main>

        <footer className={styles.footerWrap}>
          <div className={styles.footerCard}>
            <div className={styles.footerBrand}>
              {branding.name && (
                <div className={styles.copyright}>
                  © {new Date().getFullYear()} {branding.name}{tr("layout:allRightsReserved")}</div>
              )}
              {showCredit && (
                <>
                  {branding.name && <span className={styles.footerSep} aria-hidden="true">·</span>}
                  {branding.powered_by ? (
                    <a
                      href="https://saviorbill.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.poweredBy}
                    >
                      <span>{tr("layout:poweredBy")}</span>
                      <span className={styles.poweredUnderline}>
                        <span className={styles.poweredBrand}>SaviorBill</span>
                      </span>
                      {version && <span className={styles.versionTag}>{version}</span>}
                    </a>
                  ) : (
                    <span className={styles.versionTag}>{version}</span>
                  )}
                </>
              )}
            </div>
            <div className={styles.footerLinks}>
              {branding.telegram_channel && (
                <a
                  href={branding.telegram_channel}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.supportLink}
                >{tr("layout:telegramChannel")}</a>
              )}
              {branding.telegram_chat && (
                <a
                  href={branding.telegram_chat}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.supportLink}
                >{tr("layout:chat")}</a>
              )}
              {branding.discord_link && (
                <a
                  href={branding.discord_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.supportLink}
                >{tr("layout:discord")}</a>
              )}
              {branding.support_link && (
                <a
                  href={branding.support_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.supportLink}
                >{tr("layout:support")}</a>
              )}
            </div>
          </div>
        </footer>

        {user?.email && (
          <VerifyEmailModal
            key={verifyKey}
            isOpen={verifyOpen && needsVerify}
            onClose={closeVerify}
            email={user.email}
            codeSent={justRegistered}
            onVerified={() => void refreshUser()}
          />
        )}

        <PaymentModal
          key={payment?.invoice.id}
          payment={payment?.invoice ?? null}
          title={payment?.title}
          popupBlocked={payment?.blocked ?? false}
          onClose={closePayment}
          onUpdated={handleRefresh}
          onReorder={reorder}
          eventsConnected={eventsConnected}
        />

        <TopUpModal
          isOpen={topUpOpen}
          onClose={() => setTopUpOpen(false)}
          onSuccess={handleRefresh}
          onPayment={showPayment}
        />

        <PromoModal
          isOpen={promoOpen}
          onClose={() => setPromoOpen(false)}
          onSuccess={handleRefresh}
        />
      </div>
    </ClientLayoutContext.Provider>
  )
}
