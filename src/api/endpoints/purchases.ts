import { api } from "@/api/client"
import { resolveAssetUrl } from "@/config/env"
import type { PaymentInvoice, PaymentProvider } from "@/api/types"
import { payDevice } from "@/lib/device"

export interface CreateInvoiceBody {
  amount?: number
  provider: string
  target: "balance" | "service" | "renew"
  currency?: string
  amount_in_payment_currency?: boolean
  service_id?: number
  user_svc_id?: number
  custom_amount?: number
  tier_code?: string
  components?: Record<string, unknown>
  form?: Record<string, unknown>
  promocode?: string
  return_url?: string
}

export const getProviders = async (): Promise<PaymentProvider[]> => {
  const res = await api.get<PaymentProvider[]>("/user/purchases/providers")
  return (res || []).map((p) => ({
    ...p,
    icon_url: resolveAssetUrl(p.icon_url) ?? p.icon_url,
  }))
}

export const createInvoice = (body: CreateInvoiceBody) =>
  api.post<PaymentInvoice>("/user/purchases/create", { ...body, device: payDevice() })

export const getInvoice = (id: number) => api.get<PaymentInvoice>(`/user/purchases/${id}`)

export const cancelInvoice = (id: number) =>
  api.post<PaymentInvoice>(`/user/purchases/${id}/cancel`)
