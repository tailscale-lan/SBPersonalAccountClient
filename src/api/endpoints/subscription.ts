import { api } from "@/api/client"

export interface SubscriptionCard {
  id: number
  name: string
  status: string
  panel_status: string | null
  expires_at: string | null
  auto_renew: boolean
  allow_auto_renew: boolean
  subscription_url: string
  traffic: { used_bytes: number; limit_bytes: number }
  reset_strategy: string
  next_reset_at: string | null
  device_limit: number | null
  online_at: string | null
  synced_at: string | null
  instructions_md: string
}

export const getSubscription = (usvcId: number) =>
  api.get<SubscriptionCard>(`/plugin/subscription/me/subscriptions/${usvcId}`)

export const resetSubscriptionLink = (usvcId: number) =>
  api.post<SubscriptionCard>(`/plugin/subscription/me/subscriptions/${usvcId}/reset-link`, {})

export interface RoutingOutbound {
  kind: "socks" | "shadowsocks" | "wireguard"
  host: string
  port: number
  auth?: boolean
  method?: string
  address?: string[]
}

export interface RoutingState {
  enabled: boolean
  outbound: RoutingOutbound | null
  rules: string[]
  status: "none" | "pending" | "applied" | "error"
  error: string | null
  applied_at: string | null
  updated_at: string | null
  next_apply_at: string | null
  immediate: boolean
  limits: { max_rules: number; geosite: string[]; geoip: string[] }
}

export const getRouting = (usvcId: number) =>
  api.get<RoutingState>(`/plugin/subscription/me/subscriptions/${usvcId}/routing`)

export const saveRouting = (usvcId: number, body: { outbound?: string | null; rules: string[] }) =>
  api.put<RoutingState>(`/plugin/subscription/me/subscriptions/${usvcId}/routing`, body)

export const deleteRouting = (usvcId: number) =>
  api.delete<RoutingState>(`/plugin/subscription/me/subscriptions/${usvcId}/routing`)
