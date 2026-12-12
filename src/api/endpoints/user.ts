import { translate } from "@/i18n"
import { api, refreshAccessToken } from "@/api/client"
import { buildMediaUrl, resolveAssetUrl } from "@/config/env"
import type {
  UserProfile,
  AuthSession,
  UserService,
  PaymentInvoice,
  UserReferral,
  PageResponse,
  Operation,
  IdempotencyResolution,
} from "@/api/types"

export const getMe = () => api.get<UserProfile>("/user/me")

// 邮箱验证：发验证码、用验证码确认。
export const requestEmailVerify = () => api.post<{ status: string }>("/user/me/verify/email/request")

export const confirmEmailVerify = (code: string) =>
  api.post<UserProfile>("/user/me/verify/email/confirm", { code })

export const getSessions = () => api.get<AuthSession[]>("/user/me/sessions")

export const revokeSession = (sessionId: string | number) =>
  api.delete<void>(`/user/me/sessions/${sessionId}`)

export const get2faStatus = () =>
  api.get<{ enabled: boolean; required: boolean; recovery_codes_left: number; email_configured?: boolean }>("/user/me/2fa")

export const setup2fa = () =>
  api.post<{ secret: string; otpauth_url: string }>("/user/me/2fa/setup")

export const enable2fa = (code: string) =>
  api.post<{ recovery_codes: string[] }>("/user/me/2fa/enable", { code })

export const disable2fa = (payload: { password?: string; code?: string }) =>
  api.post<void>("/user/me/2fa/disable", payload)

export const changeNickname = (login: string) => api.patch<UserProfile>("/user/me", { login })

export interface ChangeEmailPayload {
  email: string
  current_password?: string
  totp_code?: string
}

export const changeEmail = (payload: ChangeEmailPayload) =>
  api.patch<UserProfile>("/user/me", payload)

export const changePassword = (current_password: string, new_password: string) =>
  api.post<void>("/user/me/password", { current_password, new_password })

export const uploadAvatar = async (file: File): Promise<void> => {
  const tokenRes = await api.post<{ upload_token: string; upload_url: string }>(
    "/api/media/upload?tag=avatar"
  )
  const rawUploadUrl = tokenRes.upload_url || `/api/media/upload/${tokenRes.upload_token}`
  const uploadUrl = /^https?:\/\//i.test(rawUploadUrl) ? rawUploadUrl : buildMediaUrl(rawUploadUrl)

  const doUpload = async () =>
    fetch(uploadUrl, {
      method: "POST",
      body: file,
      credentials: "include",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
      },
    })

  let upRes = await doUpload()
  if (upRes.status === 401) {
    const refreshed = await refreshAccessToken()
    if (refreshed) {
      upRes = await doUpload()
    }
  }
  if (!upRes.ok) throw new Error(`Upload error: ${upRes.statusText}`)
  const uploaded = (await upRes.json()) as { token?: string }

  if (uploaded?.token) {
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      const st = await api.get<{ state: string; error?: string }>(
        `/media/status/${uploaded.token}`
      )
      if (st.state === "ready") break
      if (st.state === "error" || st.state === "failed") {
        throw new Error(st.error || translate("common:avatarProcessingError"))
      }
      await new Promise((r) => setTimeout(r, 600))
    }
  } else {
    await new Promise((r) => setTimeout(r, 1000))
  }

  const mediaList = await api.get<{ items: Array<{ id: number; token: string }> }>(
    "/user/media?limit=10"
  )
  const match = uploaded?.token
    ? mediaList.items?.find((m) => m.token === uploaded.token)
    : mediaList.items?.[0]
  if (!match) throw new Error(translate("common:avatarNotFoundAfterUpload"))
  await api.put("/user/me/avatar", { media_id: match.id })
}

export const getReferrals = async (): Promise<UserReferral[]> => {
  const res = await api.get<UserReferral[] | { items: UserReferral[] }>("/user/me/referrals")
  const list = Array.isArray(res) ? res : res?.items || []
  return list.map((ref) => ({
    ...ref,
    avatar_url: resolveAssetUrl(ref.avatar_url) ?? ref.avatar_url,
  }))
}

export const getServices = (
  paramsOrLimit: number | { limit?: number; offset?: number; q?: string } = 50
) => {
  const params =
    typeof paramsOrLimit === "number" ? { limit: paramsOrLimit } : paramsOrLimit
  return api.get<PageResponse<UserService>>("/user/services", params)
}

export const getInvoices = (
  paramsOrLimit: number | { limit?: number; offset?: number; hide_cancelled?: boolean } = 50
) => {
  const params =
    typeof paramsOrLimit === "number" ? { limit: paramsOrLimit } : paramsOrLimit
  return api.get<PageResponse<PaymentInvoice>>("/user/purchases", params)
}

export const getServiceById = (id: number) =>
  api.get<UserService>(`/user/services/${id}`)

export const getPaymentById = (id: number) =>
  api.get<PaymentInvoice>(`/user/purchases/${id}`)

export const getOperation = (id: number) =>
  api.get<Operation>(`/user/operations/${id}`)

export const resolveIdempotencyKey = (key: string) =>
  api.get<IdempotencyResolution>(`/user/idempotency/${encodeURIComponent(key)}`)

export const request2faEmailReset = () =>
  api.post<{ status: string }>("/user/me/2fa/email-reset/request")

export const confirm2faEmailReset = (code: string) =>
  api.post<void>("/user/me/2fa/email-reset/confirm", { code })

export interface GdprStatus {
  enabled: boolean
  export_enabled: boolean
  erasure_enabled: boolean
  cooldown_remaining_sec: number
  rate_limit_remaining_sec: number
  allow_cooldown_bypass_with_2fa: boolean
}

export const getGdprStatus = () => api.get<GdprStatus>("/user/me/gdpr/status")

export const exportGdprData = (totp_code?: string) =>
  api.post<Record<string, unknown>>("/user/me/gdpr/export", totp_code ? { totp_code } : {})

export const deleteGdprAccount = (payload: {
  confirm: boolean
  totp_code?: string
  password?: string
}) => api.post<void>("/user/me/gdpr/delete", payload)
