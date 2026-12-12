import { useEffect } from "react"
import { useQuery } from "@tanstack/react-query"
import { setTimeZone } from "@/i18n"
import { api } from "@/api/client"
import {
  FAVICON_URL_OVERRIDE,
  LOGO_URL_OVERRIDE,
  SITE_TITLE_OVERRIDE,
  resolveAssetUrl,
} from "@/config/env"

export interface StoreBranding {
  name: string
  logo_url: string | null
  favicon_url: string | null
  mascot_url: string | null
  mascot_not_found_url: string | null
  catalog_banner_url: string | null
  login_notices?: Record<string, string>
  login_notice?: string | null
  theme?: Record<string, unknown>
  settings?: Record<string, unknown>
  currency: string
  timezone?: string | null
  version?: string
  registration_enabled?: boolean
  // 邮箱注册：登录名不展示，邮箱后缀从白名单里选（空数组为不限制）。
  email_required: boolean
  email_domains: string[]
  // 后台关闭“未登录可浏览商店”后，目录页只对已登录用户开放。
  guest_catalog: boolean
  support_link?: string
  // 后台“社区链接与客服”里的两个开关：页脚的 SaviorBill 链接、版本号。
  powered_by: boolean
  show_version: boolean
  telegram_channel?: string
  telegram_chat?: string
  discord_link?: string
  topup_presets: number[]
  topup_default: number
  // 未付款账单自动取消的时限（分钟），0 表示不自动取消；支付窗口按它倒计时。
  payment_timeout_min: number
}

// 后台品牌信息加载前不显示任何默认名称和 Logo，避免刷新时先露出程序本身的名字。
export const DEFAULT_BRANDING: StoreBranding = {
  name: SITE_TITLE_OVERRIDE || "",
  logo_url: resolveAssetUrl(LOGO_URL_OVERRIDE) || null,
  favicon_url: resolveAssetUrl(FAVICON_URL_OVERRIDE) || null,
  mascot_url: null,
  mascot_not_found_url: null,
  catalog_banner_url: null,
  login_notice: null,
  currency: "CNY",
  registration_enabled: true,
  email_required: false,
  email_domains: [],
  guest_catalog: false,
  powered_by: false,
  show_version: false,
  topup_presets: [10, 20, 50, 100, 200, 500],
  topup_default: 100,
  payment_timeout_min: 30,
}

// 后台“个人中心”设置里的充值快捷金额（逗号分隔）；没填或都无效时用默认值。
function parseAmounts(raw: unknown): number[] {
  if (typeof raw !== "string" && typeof raw !== "number") return []
  const out: number[] = []
  for (const part of String(raw).split(/[,，\s]+/)) {
    const n = Number(part)
    if (Number.isFinite(n) && n > 0 && !out.includes(n)) out.push(n)
  }
  return out
}

function hexToRgba(hex: string, alpha: number): string {
  const cleanHex = hex.replace("#", "").trim()
  if (cleanHex.length === 3) {
    const r = parseInt(cleanHex[0] + cleanHex[0], 16)
    const g = parseInt(cleanHex[1] + cleanHex[1], 16)
    const b = parseInt(cleanHex[2] + cleanHex[2], 16)
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
  if (cleanHex.length === 6) {
    const r = parseInt(cleanHex.substring(0, 2), 16)
    const g = parseInt(cleanHex.substring(2, 4), 16)
    const b = parseInt(cleanHex.substring(4, 6), 16)
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
  return hex
}

interface BrandingApiResponse {
  name?: string
  shop_name?: string
  logo_url?: string | null
  favicon_url?: string | null
  mascot_url?: string | null
  mascot_not_found_url?: string | null
  catalog_banner_url?: string | null
  login_notices?: Record<string, string>
  login_notice?: string | null
  theme?: Record<string, unknown>
  settings?: Record<string, unknown>
  currency?: string
  timezone?: string | null
  version?: string
  registration_enabled?: boolean
  email_required?: boolean
  email_domains?: string[]
  guest_catalog?: boolean
  payment_timeout_min?: number
}

export function useBranding() {
  const { data, isLoading } = useQuery<StoreBranding>({
    queryKey: ["store-branding"],
    queryFn: async () => {
      try {
        const res = await api.get<BrandingApiResponse>("/branding/client")
        const s = res.settings || {}

        return {
          name: SITE_TITLE_OVERRIDE || res.name || res.shop_name || DEFAULT_BRANDING.name,
          logo_url:
            resolveAssetUrl(LOGO_URL_OVERRIDE) ||
            resolveAssetUrl(res.logo_url) ||
            DEFAULT_BRANDING.logo_url,
          favicon_url:
            resolveAssetUrl(FAVICON_URL_OVERRIDE) ||
            resolveAssetUrl(res.favicon_url) ||
            DEFAULT_BRANDING.favicon_url,
          mascot_url: resolveAssetUrl(res.mascot_url) || DEFAULT_BRANDING.mascot_url,
          mascot_not_found_url:
            resolveAssetUrl(res.mascot_not_found_url) || DEFAULT_BRANDING.mascot_not_found_url,
          catalog_banner_url: resolveAssetUrl(res.catalog_banner_url) || null,
          login_notices: res.login_notices,
          login_notice: res.login_notice ?? null,
          theme: res.theme || {},
          settings: s,
          currency: res.currency || DEFAULT_BRANDING.currency,
          timezone: res.timezone ?? null,
          version: res.version,
          registration_enabled:
            res.registration_enabled !== undefined
              ? res.registration_enabled
              : DEFAULT_BRANDING.registration_enabled,
          email_required: res.email_required === true,
          email_domains: Array.isArray(res.email_domains)
            ? res.email_domains.filter((d): d is string => typeof d === "string")
            : [],
          guest_catalog: res.guest_catalog === true,
          payment_timeout_min:
            typeof res.payment_timeout_min === "number" && res.payment_timeout_min >= 0
              ? res.payment_timeout_min
              : DEFAULT_BRANDING.payment_timeout_min,
          // 客服链接没填就不显示。
          support_link:
            typeof s.support_link === "string" && s.support_link.trim()
              ? s.support_link.trim()
              : undefined,
          // 只有明确关闭时才隐藏。
          powered_by: s.powered_by === true || s.powered_by === "true",
          show_version: s.show_version === true || s.show_version === "true",
          telegram_channel:
            typeof s.telegram_channel === "string" && s.telegram_channel.trim()
              ? s.telegram_channel.trim()
              : undefined,
          telegram_chat:
            typeof s.telegram_chat === "string" && s.telegram_chat.trim()
              ? s.telegram_chat.trim()
              : undefined,
          discord_link:
            typeof s.discord_link === "string" && s.discord_link.trim()
              ? s.discord_link.trim()
              : undefined,
          topup_presets: parseAmounts(s.topup_presets).length
            ? parseAmounts(s.topup_presets)
            : DEFAULT_BRANDING.topup_presets,
          topup_default: parseAmounts(s.topup_default)[0] ?? DEFAULT_BRANDING.topup_default,
        }
      } catch {
        return DEFAULT_BRANDING
      }
    },
    staleTime: 60_000,
  })

  const branding = data || DEFAULT_BRANDING

  useEffect(() => {
    if (branding.timezone) setTimeZone(branding.timezone)
  }, [branding.timezone])

  useEffect(() => {
    if (SITE_TITLE_OVERRIDE) {
      document.title = SITE_TITLE_OVERRIDE
    } else if (branding.name) {
      // 与容器启动时写进 index.html 的标题一致，加载完成后标题不再变化。
      document.title = branding.name
    }

    if (branding.favicon_url) {
      let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null
      if (!link) {
        link = document.createElement("link")
        link.rel = "icon"
        document.head.appendChild(link)
      }
      link.href = branding.favicon_url
    }

    if (branding.theme && typeof branding.theme === "object") {
      const root = document.documentElement
      const theme = branding.theme as Record<string, string>

      const primary = theme.primary || theme.accent || theme.primaryColor
      if (primary && typeof primary === "string") {
        root.style.setProperty("--color-accent", primary)
        root.style.setProperty("--primary", primary)
        root.style.setProperty("--color-accent-subtle", hexToRgba(primary, 0.14))
        root.style.setProperty("--color-accent-glow", hexToRgba(primary, 0.36))

        const hoverColor = theme.accentHover || theme.primaryDark
        if (hoverColor && typeof hoverColor === "string") {
          root.style.setProperty("--color-accent-hover", hoverColor)
          root.style.setProperty("--primary-hover", hoverColor)
        } else {
          root.style.setProperty("--color-accent-hover", primary)
        }

        if (theme.primaryDark && typeof theme.primaryDark === "string") {
          root.style.setProperty("--color-accent-deep", theme.primaryDark)
        }
      }

      if (theme.background && typeof theme.background === "string") {
        root.style.setProperty("--color-bg", theme.background)
      }

      if (theme.surface && typeof theme.surface === "string") {
        root.style.setProperty("--color-card", hexToRgba(theme.surface, 0.88))
        root.style.setProperty("--color-card-hover", hexToRgba(theme.surface, 0.96))
      }
    }
  }, [branding])

  return {
    branding,
    data: branding,
    isLoading,
  }
}
