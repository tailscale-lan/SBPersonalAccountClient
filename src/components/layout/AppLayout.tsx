import { useTranslation } from "react-i18next"
import React, { createContext, useContext, useState } from "react"
import { Outlet, useLocation } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { Header } from "./Header/Header"
import { TopUpModal } from "@/components/modals/TopUpModal"
import { PromoModal } from "@/components/modals/PromoModal"
import { PageTransition } from "@/components/motion/PageTransition"
import { useAuth } from "@/hooks/use-auth"
import { useAccountEvents } from "@/hooks/use-account-events"
import { useBranding } from "@/hooks/use-branding"
import { useSmoothScroll } from "@/hooks/use-smooth-scroll"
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
  const { refreshUser } = useAuth()
  const { connected: eventsConnected } = useAccountEvents()
  const { branding } = useBranding()
  const location = useLocation()
  useSmoothScroll()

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

        <main className={styles.main}>
          <PageTransition routeKey={transitionGroupKey(location.pathname)}>
            <Outlet />
          </PageTransition>
        </main>

        <footer className={styles.footerWrap}>
          <div className={styles.footerCard}>
            <div className={styles.footerBrand}>
              <div className={styles.copyright}>
                © {new Date().getFullYear()} {branding.name}{tr("layout:allRightsReserved")}</div>
              <span className={styles.footerSep} aria-hidden="true">·</span>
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
                {(import.meta.env.VITE_APP_VERSION || branding.version) && (
                  <span className={styles.versionTag}>
                    {import.meta.env.VITE_APP_VERSION || branding.version}
                  </span>
                )}
              </a>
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
