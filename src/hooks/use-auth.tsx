import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  api,
  ApiError,
  AUTH_UNAUTHORIZED_EVENT,
  purgeLegacyAuthStorage,
} from "@/api/client"
import { resolveAssetUrl } from "@/config/env"
import type { UserProfile } from "@/api/types"
import { setVerifyPrompt } from "@/lib/user"
import type { PluginFields } from "@/plugins/form-widgets"

interface AuthContextValue {
  user: UserProfile | null
  isLoading: boolean
  isAuthenticated: boolean
  // pluginFields：表单里插件小组件（如人机验证）给出的字段。
  login: (login: string, password: string, totp?: string, pluginFields?: PluginFields) => Promise<UserProfile | null>
  // login 为 null 时由后端按邮箱生成。
  register: (
    login: string | null,
    email: string,
    password: string,
    pluginFields?: PluginFields
  ) => Promise<UserProfile | null>
  requestGuestClaim: (email: string) => Promise<{ claim_token: string; ttl_seconds: number }>
  claimGuestAccount: (claim_token: string, code: string, password: string) => Promise<UserProfile | null>
  logout: () => Promise<void>
  refreshUser: () => Promise<UserProfile | null>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function normalizeUserProfile(profile: UserProfile): UserProfile {
  return {
    ...profile,
    avatar_url: resolveAssetUrl(profile.avatar_url) ?? profile.avatar_url,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const wasAuthenticatedRef = useRef(false)

  useEffect(() => {
    purgeLegacyAuthStorage()
  }, [])

  const {
    data: user = null,
    isLoading,
    refetch,
  } = useQuery<UserProfile | null>({
    queryKey: ["client-me"],
    queryFn: async () => {
      // 登录 cookie 是 httpOnly，先问服务端有没有；都没有就是未登录，
      // 不再请求 /user/me 和 /auth/refresh 收两个 401。接口不可用（旧版后端）时照原来的方式检查。
      const session = await api
        .get<{ access: boolean; refresh: boolean }>("/auth/session")
        .catch(() => null)
      if (session && !session.access && !session.refresh) {
        wasAuthenticatedRef.current = false
        return null
      }
      try {
        const profile = await api.get<UserProfile>("/user/me", undefined, {
          _skipUnauthorizedEvent: !wasAuthenticatedRef.current,
        })
        wasAuthenticatedRef.current = true
        return normalizeUserProfile(profile)
      } catch (err: unknown) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          wasAuthenticatedRef.current = false
          return null
        }
        throw err
      }
    },
    retry: false,
    staleTime: 10_000,
  })

  useEffect(() => {
    wasAuthenticatedRef.current = Boolean(user)
  }, [user])

  useEffect(() => {
    // Capture ?ref= from URL and persist referral attribution cleanly
    try {
      const params = new URLSearchParams(window.location.search)
      const refCode = params.get("ref")
      if (refCode && refCode.trim()) {
        localStorage.setItem("sb_ref_code", refCode.trim().toUpperCase())
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, [])

  useEffect(() => {
    const onUnauthorized = () => {
      const hadSession = wasAuthenticatedRef.current
      wasAuthenticatedRef.current = false
      qc.setQueryData(["client-me"], null)
      if (
        hadSession &&
        !window.location.pathname.startsWith("/login") &&
        !window.location.pathname.startsWith("/register") &&
        !window.location.pathname.startsWith("/claim")
      ) {
        const from = encodeURIComponent(window.location.pathname + window.location.search)
        window.location.href = `/login?from=${from}`
      }
    }

    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized)
  }, [qc])

  const refreshUser = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const raw = await api.get<UserProfile>("/user/me", undefined, {
        _skipUnauthorizedEvent: true,
      })
      const profile = normalizeUserProfile(raw)
      wasAuthenticatedRef.current = true
      qc.setQueryData(["client-me"], profile)
      return profile
    } catch {
      const res = await refetch()
      return res.data ?? null
    }
  }, [qc, refetch])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      async login(login: string, password: string, totp?: string, pluginFields?: PluginFields) {
        await api.post("/auth/login", { login, password, totp, plugin_fields: pluginFields })
        return await refreshUser()
      },
      async register(login: string | null, email: string, password: string, pluginFields?: PluginFields) {
        let ref_code: string | undefined
        try {
          ref_code = localStorage.getItem("sb_ref_code") || undefined
        } catch {
          ref_code = undefined
        }
        const res = await api.post<{ verification_sent?: boolean | null }>("/auth/register", {
          login: login ?? undefined,
          email,
          password,
          ref_code,
          plugin_fields: pluginFields,
        })
        // 必须在 refreshUser 之前记下：拿到用户后 GuestRoute 会立刻跳到个人中心。
        if (res?.verification_sent === true) setVerifyPrompt(true)
        return await refreshUser()
      },
      async requestGuestClaim(email: string) {
        return await api.post<{ claim_token: string; ttl_seconds: number }>(
          "/auth/claim-guest-account/request",
          { email }
        )
      },
      async claimGuestAccount(claim_token: string, code: string, password: string) {
        await api.post("/auth/claim-guest-account/verify", { claim_token, code, password })
        return await refreshUser()
      },
      async logout() {
        try {
          await api.post("/auth/logout")
        } catch {
          // Ignore network errors on logout
        }
        wasAuthenticatedRef.current = false
        qc.setQueryData(["client-me"], null)
        qc.clear()
        window.location.href = "/login"
      },
      refreshUser,
    }),
    [user, isLoading, qc, refreshUser]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider")
  return ctx
}
