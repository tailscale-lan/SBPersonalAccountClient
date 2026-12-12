import type { NodeTranslations } from "@unvislate/sbui-sdk/components/locale"
// ==========================================
// API DATA TYPES & INTERFACES
// ==========================================

export interface PageResponse<T> {
  items: T[]
  total: number
  limit: number
  offset: number
  has_more: boolean
}

export interface UserProfile {
  locale?: string | null
  id: number
  login: string
  email: string | null
  is_verified?: boolean
  role: string | null
  balance: number
  bonus_balance: number
  referral_bonus_earned?: number
  avatar_url: string | null
  created_at: string
  totp_enabled: boolean
  has_pass?: boolean
  is_active: boolean
  ref_code?: string | null
  referred_by_login?: string | null
  referral_count?: number
}

export type ServiceStatus =
  | "active"
  | "expired"
  | "suspended"
  | "pending"
  | "provisioning"
  | "frozen"
  | "stopped"
  | "failed"
  | "cancelled"

export interface CustomServiceAction {
  i18n?: NodeTranslations
  key: string
  label: string
  variant?: "default" | "primary" | "danger"
  allowed_statuses?: string[]
  confirm_text?: string | null
  verify?: "none" | "2fa" | "email" | "2fa_or_email"
}

export interface UserService {
  id: number
  service_id: number
  payment_id?: number | null
  operation_id?: number | null
  name?: string
  service_name?: string
  status: ServiceStatus | string
  category?: string
  price?: number | string
  discount?: number | string
  currency?: string
  expires_at: string | null
  created_at: string
  delivered_at?: string | null
  auto_renew?: boolean
  allow_early_renew?: boolean
  allow_auto_renew?: boolean
  allow_renew_config_change?: boolean
  allow_instant_upgrade?: boolean
  auto_renew_last_error?: string | null
  pending_order_config?: Record<string, unknown> | null
  pending_apply_at?: string | null
  cost?: number
  order_config?: Record<string, unknown>
  public_data?: Record<string, unknown>
  product_key?: string | null
  product_kind?: string | null
  custom_actions?: CustomServiceAction[]
  error?: string | null
  secret_key?: string
  instruction_md?: string | null
  config?: Record<string, unknown>
  credentials?: {
    login?: string
    password?: string
    host?: string
    port?: number
    config_url?: string
    details?: string
  }
}

export interface UserDigitalKey {
  id: number
  service_id: number
  service_name: string
  token: string
  key_value: string
  status: "issued" | "revoked" | "expired"
  created_at: string
  instruction_md?: string | null
}

export interface PaymentInvoice {
  id: number
  amount: number | string
  currency: string
  base_amount?: number | string | null
  base_currency?: string | null
  fx_rate?: number | string | null
  provider: string
  status: "pending" | "paid" | "failed" | "cancelled" | "review" | "refunding" | "refunded" | string
  target: "balance" | "service" | "renew" | "upgrade" | string
  user_svc_id?: number | null
  operation_id?: number | null
  public_data?: Record<string, unknown>
  created_at: string
  paid_at?: string | null
  payment_url?: string | null
  pay_url?: string | null
  // 网关给的是二维码时，这里是二维码内容（链接、weixin:// 或 data:image/ 图片）。
  payment_qr?: string | null
  description?: string | null
}

export type OperationStatus =
  | "pending"
  | "processing"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "review"

export interface Operation {
  id: number
  kind: string
  status: OperationStatus | string
  target_type: string
  target_id?: number | null
  result?: Record<string, unknown> | null
  error_code?: string | null
  error_message?: string | null
  created_at: string
  started_at?: string | null
  finished_at?: string | null
  updated_at: string
}

export interface IdempotencyResolution {
  payment_id: number | null
  order_id: number | null
  operation_id: number | null
  target_type: string | null
  target_id: number | null
  status: string | null
}

export interface PaymentProvider {
  id?: number
  slug: string
  title?: string | null
  name?: string
  currency: string
  currencies?: string[]
  available_currencies?: string[]
  icon_url?: string | null
  is_recommended?: boolean
  fee_enabled?: boolean
  fee_percent?: number
  add_fee_to_amount?: boolean
  fx_rates?: Record<string, number>
  fx_markup_percent?: number
  // 单笔金额上下限（基础货币，不含手续费）；后端以字符串返回，null 表示不限。
  min_amount?: number | string | null
  max_amount?: number | string | null
}

export interface AuthSession {
  session_id: string
  ip: string | null
  user_agent: string | null
  created_at: string
  last_seen_at: string
  expires_at?: string
  is_current: boolean
}

export interface StoreBranding {
  name: string
  shop_name?: string
  logo_url?: string | null
  favicon_url?: string | null
  mascot_url?: string | null
  mascot_not_found_url?: string | null
  catalog_banner_url?: string | null
  currency: string
  currencies?: string[]
  support_link?: string | null
  telegram_channel?: string | null
  telegram_chat?: string | null
  discord_link?: string | null
  description?: string | null
  theme?: Record<string, unknown>
  settings?: Record<string, unknown>
}

export interface CatalogCategory {
  translations?: Record<string, { name?: string; description?: string }>
  id: number
  name: string
  slug: string
  parent_id: number | null
  description: string | null
  icon: string | null
  sort: number
  is_active: boolean
}

export interface ServiceAttachment {
  id: number
  media_id: number
  token: string
  kind: "image" | "video" | string
  tag?: string | null
  position: number
  mime?: string | null
  status: string
  url: string
  name?: string | null
  thumb?: { url: string; mime?: string | null; size?: number | null } | null
  previews?: { url: string; mime?: string | null; size?: number | null }[]
}

export interface UserReferral {
  id: number
  login: string
  created_at: string
  avatar_url?: string | null
  email_masked?: string | null
}

export interface CatalogService {
  translations?: Record<string, { name?: string; description?: string }>
  id: number
  slug?: string
  name: string
  description?: string | null
  catalog_id?: number | null
  price: string
  currency: string
  price_type?: string
  pricing_config?: Record<string, unknown>
  manifest?: Record<string, unknown>
  settings?: Record<string, unknown>
  delivery?: "key" | "auto" | "manual" | string
  out_of_stock?: boolean
  is_recommended?: boolean
  allow_promotions?: boolean
  full_bonus_only?: boolean
  is_active?: boolean
  orders_count?: number
  attachments?: ServiceAttachment[]
  image_url?: string | null
  promo_quote?: { discount_amount?: number | string; new_price?: number | string } | null
}
