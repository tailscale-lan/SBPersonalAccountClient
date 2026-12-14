import { translate } from "@/i18n"
import { useTranslation } from "react-i18next"
import React, { useState, useEffect, useRef } from "react"
import { NavLink, Link, useLocation, useNavigate } from "react-router-dom"
import { AnimatePresence, motion } from "motion/react"
import { useAuth } from "@/hooks/use-auth"
import { useBranding } from "@/hooks/use-branding"
import { useNotifications } from "@/hooks/use-notifications"
import { displayName } from "@/lib/user"
import { Logo } from "@/components/ui/Logo/Logo"
import { formatCurrency } from "@/lib/format"
import type { AppNotification } from "@/lib/notifications"
import { NotificationsPanel, type NotificationsTab } from "./NotificationsPanel"
import { GlobalSearchModal } from "@/components/search/GlobalSearchModal"
import {
  Bell,
  Search,
  ShoppingBag,
  User,
  Plus,
  LogOut,
  LogIn,
  Menu,
  X,
  Wallet,
  Sparkles,
  Tag,
  Languages,
  Check,
} from "lucide-react"
import clsx from "clsx"
import styles from "./Header.module.scss"
import { getLocale, getLocales, localeName, setLocale } from "@/i18n"

export interface HeaderProps {
  onOpenTopUp: () => void
  onOpenPromo: () => void
}

interface NavItem {
  to: string
  /** 路径以它开头时也算当前入口 */
  section?: string
  label: string
  icon: React.ReactNode
  authOnly?: boolean
}

const NAV_LINKS: NavItem[] = [
  { to: "/catalog", get label() { return translate("common:catalog") }, icon: <ShoppingBag size={16} /> },
  // 个人中心默认打开「我的服务」，其它标签页也算在这个入口下。
  { to: "/profile/services", section: "/profile", get label() { return translate("layout:profile") }, icon: <User size={16} />, authOnly: true },
]

export const Header: React.FC<HeaderProps> = ({ onOpenTopUp, onOpenPromo }) => {
  const { t: tr } = useTranslation()
  const { user, isAuthenticated, logout } = useAuth()
  const { branding } = useBranding()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notificationsTab, setNotificationsTab] = useState<NotificationsTab>("unread")
  const [searchOpen, setSearchOpen] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const langRef = useRef<HTMLDivElement>(null)
  const locale = getLocale()
  const notificationsWrapRef = useRef<HTMLDivElement>(null)
  const { items: notifications, unreadCount, markRead } = useNotifications(
    user?.id ?? null
  )

  const balance = Number(user?.balance ?? 0)
  const bonusBalance = Number(user?.bonus_balance ?? 0)
  const currency = branding.currency || "RUB"
  const userName = user ? displayName(user, branding.email_required) : ""

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangOpen(false)
      }
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [])

  // Close notifications panel on outside click / Escape
  useEffect(() => {
    if (!notificationsOpen) return
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (!notificationsWrapRef.current?.contains(target)) {
        setNotificationsOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNotificationsOpen(false)
    }
    document.addEventListener("mousedown", onMouseDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onMouseDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [notificationsOpen])

  const handleNotificationClick = (item: AppNotification) => {
    markRead(item.id)
    setNotificationsOpen(false)
    if (item.link) navigate(item.link)
  }

  // Global search hotkeys: Ctrl/Cmd+K toggles, "/" opens when not typing.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setSearchOpen((v) => !v)
        return
      }
      if (e.key === "/" && !searchOpen) {
        const target = e.target as HTMLElement | null
        const tag = target?.tagName?.toLowerCase()
        if (tag === "input" || tag === "textarea" || target?.isContentEditable) return
        e.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [searchOpen])

  // Lock scroll when mobile menu open
  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : ""
    return () => { document.body.style.overflow = "" }
  }, [menuOpen])

  const handleLogout = async () => {
    setDropdownOpen(false)
    setMenuOpen(false)
    await logout()
  }

  const visibleLinks = NAV_LINKS.filter((l) => !l.authOnly || isAuthenticated)
  const { pathname } = useLocation()
  const inSection = (link: NavItem) => Boolean(link.section && pathname.startsWith(link.section))

  return (
    <>
      <div className={styles.headerWrap}>
        <header className={styles.header}>
          <div className={styles.container}>
          {/* Brand */}
          <Link to="/catalog" className={styles.brand} onClick={() => setMenuOpen(false)}>
            <Logo src={branding.logo_url} size={30} className={styles.logo} />
            <span className={styles.brandName}>{branding.name}</span>
          </Link>

          {/* Desktop Nav */}
          <nav className={styles.nav} aria-label={tr("layout:mainNavigation")}>
            {visibleLinks.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  clsx(styles.navLink, (isActive || inSection(link)) && styles.navLinkActive)
                }
              >
                {link.icon}
                <span>{link.label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Right Actions */}
          <div className={styles.right}>
            <button
              type="button"
              className={styles.searchBtn}
              onClick={() => {
                setDropdownOpen(false)
                setLangOpen(false)
                setNotificationsOpen(false)
                setSearchOpen(true)
              }}
              aria-label={tr("catalog:searchCatalogShort")}
              title={tr("catalog:searchShortcut")}
            >
              <Search size={17} />
            </button>

            {/* 语言菜单：外观和交互与右侧账户菜单一致 */}
            <div className={styles.avatarWrap} ref={langRef}>
              <button
                type="button"
                className={styles.avatarBtn}
                onClick={() => {
                  setDropdownOpen(false)
                  setLangOpen((v) => !v)
                }}
                aria-label={tr("layout:interfaceLanguage")}
                aria-expanded={langOpen}
              >
                <div className={styles.avatar}>
                  <Languages size={15} className={styles.langIcon} />
                </div>
                <span className={styles.avatarLogin} lang={locale}>{localeName(locale)}</span>
              </button>

              <AnimatePresence>
                {langOpen && (
                  <motion.div
                    className={styles.dropdown}
                    initial={{ opacity: 0, y: -8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.97 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  >
                    {getLocales().map((l) => (
                      <button
                        key={l}
                        type="button"
                        lang={l}
                        className={clsx(styles.dropdownItem, l === locale && styles.dropdownItemActive)}
                        onClick={() => {
                          setLangOpen(false)
                          setLocale(l)
                        }}
                      >
                        <span>{localeName(l)}</span>
                        {l === locale && <Check size={15} className={styles.dropdownCheck} />}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {isAuthenticated && user ? (
              <>
                {/* Notifications */}
                <div className={styles.notificationsWrap} ref={notificationsWrapRef}>
                  <button
                    type="button"
                    className={clsx(
                      styles.bellBtn,
                      notificationsOpen && styles.bellBtnActive
                    )}
                    onClick={() => {
                      setDropdownOpen(false)
                      setLangOpen(false)
                      setNotificationsOpen((v) => !v)
                    }}
                    aria-label={tr("layout:notifications")}
                    aria-expanded={notificationsOpen}
                    title={tr("layout:notifications")}
                  >
                    <Bell size={17} />
                    {unreadCount > 0 && (
                      <span className={styles.bellBadge} aria-hidden="true">
                        {unreadCount > 9 ? "9+" : unreadCount}
                      </span>
                    )}
                  </button>
                  <NotificationsPanel
                    isOpen={notificationsOpen && isAuthenticated}
                    items={notifications}
                    unreadCount={unreadCount}
                    tab={notificationsTab}
                    onTabChange={setNotificationsTab}
                    onClose={() => setNotificationsOpen(false)}
                    onItemClick={handleNotificationClick}
                  />
                </div>

                {/* Balance + Bonus + TopUp */}
                <div
                  className={styles.balanceChip}
                  title={
                    bonusBalance > 0
                      ? tr("layout:balanceBonuses", { arg0: formatCurrency(balance, currency), arg1: formatCurrency(bonusBalance, currency) })
                      : tr("layout:balance", { arg0: formatCurrency(balance, currency) })
                  }
                >
                  <Wallet size={14} className={styles.walletIcon} />
                  <span className={styles.balanceAmt}>
                    {formatCurrency(balance, currency)}
                  </span>
                  {bonusBalance > 0 && (
                    <span className={styles.bonusAmt}>
                      <Sparkles size={11} />
                      +{bonusBalance.toFixed(0)} {tr("common:bonus")}</span>
                  )}
                  <button
                    type="button"
                    className={styles.plusBtn}
                    onClick={onOpenTopUp}
                    title={tr("common:topUpBalance")}
                  >
                    <Plus size={13} />
                  </button>
                </div>

                {/* Avatar Dropdown */}
                <div className={styles.avatarWrap} ref={dropdownRef}>
                  <button
                    type="button"
                    className={styles.avatarBtn}
                    onClick={() => {
                      setLangOpen(false)
                      setDropdownOpen((v) => !v)
                    }}
                    aria-label={tr("layout:profileMenu")}
                    aria-expanded={dropdownOpen}
                  >
                    <div className={styles.avatar}>
                      {user.avatar_url ? (
                        <img src={user.avatar_url} alt={userName} className={styles.avatarImg} />
                      ) : (
                        <span className={styles.avatarInitials}>
                          {userName.slice(0, 2).toUpperCase() || "U"}
                        </span>
                      )}
                    </div>
                    <span className={styles.avatarLogin}>{userName}</span>
                  </button>

                  <AnimatePresence>
                    {dropdownOpen && (
                      <motion.div
                        className={styles.dropdown}
                        initial={{ opacity: 0, y: -8, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.97 }}
                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      >
                        <Link
                          to="/profile"
                          className={styles.dropdownItem}
                          onClick={() => setDropdownOpen(false)}
                        >
                          <User size={15} />
                          <span>{tr("common:myProfile")}</span>
                        </Link>
                        <button
                          type="button"
                          className={clsx(styles.dropdownItem, styles.dropdownItemDanger)}
                          onClick={handleLogout}
                        >
                          <LogOut size={15} />
                          <span>{tr("layout:signOut")}</span>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </>
            ) : (
              <Link to="/login" className={styles.loginBtn}>
                <LogIn size={15} />
                <span>{tr("layout:signIn")}</span>
              </Link>
            )}

            {/* Hamburger (mobile only) */}
            <button
              type="button"
              className={styles.hamburger}
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? tr("layout:closeMenu") : tr("layout:openMenu")}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
          </div>
        </header>
      </div>

      {/* Mobile Full-Screen Overlay Menu */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            className={styles.mobileOverlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            {/* Mobile Overlay Top Bar */}
            <div className={styles.mobileTopBar}>
              <Link to="/catalog" className={styles.brand} onClick={() => setMenuOpen(false)}>
                <Logo src={branding.logo_url} size={28} className={styles.logo} />
                <span className={styles.brandName}>{branding.name}</span>
              </Link>
              <button
                type="button"
                className={styles.hamburger}
                onClick={() => setMenuOpen(false)}
                aria-label={tr("layout:closeMenu")}
              >
                <X size={22} />
              </button>
            </div>

            {/* Nav Links */}
            <nav className={styles.mobileNav}>
              {visibleLinks.map((link, i) => (
                <motion.div
                  key={link.to}
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.28, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }}
                >
                  <NavLink
                    to={link.to}
                    className={({ isActive }) =>
                      clsx(styles.mobileNavLink, (isActive || inSection(link)) && styles.mobileNavLinkActive)
                    }
                    onClick={() => setMenuOpen(false)}
                  >
                    {link.icon}
                    <span>{link.label}</span>
                  </NavLink>
                </motion.div>
              ))}

              {/* Auth actions in mobile menu */}
              {isAuthenticated ? (
                <motion.div
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.28, delay: visibleLinks.length * 0.06, ease: [0.16, 1, 0.3, 1] }}
                  className={styles.mobileActions}
                >
                  <button type="button" className={styles.mobileActionBtn} onClick={() => { setMenuOpen(false); onOpenTopUp() }}>
                    <Plus size={16} />
                    <span>{tr("common:topUpBalance")}</span>
                  </button>
                  <button type="button" className={styles.mobileActionBtn} onClick={() => { setMenuOpen(false); onOpenPromo() }}>
                    <Tag size={16} />
                    <span>{tr("common:promoCode")}</span>
                  </button>
                  <button type="button" className={clsx(styles.mobileActionBtn, styles.mobileLogout)} onClick={handleLogout}>
                    <LogOut size={16} />
                    <span>{tr("layout:signOut")}</span>
                  </button>
                </motion.div>
              ) : (
                <motion.div
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.28, delay: visibleLinks.length * 0.06 }}
                >
                  <Link to="/login" className={styles.mobileLoginBtn} onClick={() => setMenuOpen(false)}>
                    <LogIn size={16} />
                    <span>{tr("layout:signIn2")}</span>
                  </Link>
                </motion.div>
              )}

              {/* 手机上语言放在菜单里，和账户操作一样 */}
              <motion.div
                initial={{ opacity: 0, x: -24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.28, delay: (visibleLinks.length + 1) * 0.06, ease: [0.16, 1, 0.3, 1] }}
                className={styles.mobileActions}
              >
                {getLocales().map((l) => (
                  <button
                    key={l}
                    type="button"
                    lang={l}
                    className={clsx(styles.mobileActionBtn, l === locale && styles.mobileActionActive)}
                    onClick={() => {
                      setMenuOpen(false)
                      setLocale(l)
                    }}
                  >
                    <Languages size={16} />
                    <span>{localeName(l)}</span>
                    {l === locale && <Check size={16} className={styles.dropdownCheck} />}
                  </button>
                ))}
              </motion.div>
            </nav>

            {/* Bottom brand strip */}
            <div className={styles.mobileFooter}>
              <span>{branding.name}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {searchOpen && (
        <GlobalSearchModal onClose={() => setSearchOpen(false)} />
      )}
    </>
  )
}
