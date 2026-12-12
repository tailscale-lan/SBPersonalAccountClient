import { useTranslation } from "react-i18next"
import React, { createContext, useContext, useState } from "react"
import { Outlet, useLocation } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { Header } from "./Header/Header"
import { TopUpModal } from "@/components/modals/TopUpModal"
import { PromoModal } from "@/components/modals/PromoModal"
import { VerifyEmailModal } from "@/components/modals/VerifyEmailModal"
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
}

const ClientLayoutContext = createContext<ClientLayoutContextType>({
  openTopUp: () => {},
  openPromo: () => {},
  eventsConnected: false,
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

  const handleRefresh = () => {
    refreshUser()
    void qc.invalidateQueries({ queryKey: ["user-services"] })
    void qc.invalidateQueries({ queryKey: ["user-purchases"] })
  }

  return (
    <ClientLayoutContext.Provider
      value={{
        openTopUp: () => setTopUpOpen(true),
        openPromo: () => setPromoOpen(true),
        eventsConnected,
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

        <TopUpModal
          isOpen={topUpOpen}
          onClose={() => setTopUpOpen(false)}
          onSuccess={handleRefresh}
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
