import { getLocale } from "@/i18n"
import { errorMessage } from "@/i18n/errors"
import { buildApiUrl } from "@/config/env"

export const AUTH_UNAUTHORIZED_EVENT = "sb:auth:unauthorized"

const LEGACY_TOKEN_KEYS = ["sb_client_token", "sb_client_refresh_token"]

export function purgeLegacyAuthStorage(): void {
  try {
    for (const key of LEGACY_TOKEN_KEYS) {
      localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage access errors
  }
}

export class ApiError extends Error {
  status: number
  code?: string
  detail: string
  /** 拒绝请求的插件（响应头 X-Guard-Plugin），见 src/plugins/widgets.ts。 */
  guard: string | null

  constructor(status: number, detail: string, guard: string | null = null, code?: string) {
    super(errorMessage(detail, code))
    this.code = code
    this.name = "ApiError"
    this.status = status
    this.detail = detail
    this.guard = guard
  }
}

interface RequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined | null>
  _retried?: boolean
  _skipUnauthorizedEvent?: boolean
}

function getCsrfToken(): string | null {
  try {
    const match = document.cookie.match(new RegExp("(^|;\\s*)csrftoken=([^;]+)"))
    return match ? decodeURIComponent(match[2]) : null
  } catch {
    return null
  }
}

// Single-flight refresh promise so concurrent 401s share one refresh rotation.
let refreshPromise: Promise<boolean> | null = null

export async function refreshAccessToken(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const headers: Record<string, string> = {
          Accept: "application/json",
    "X-SB-Locale": getLocale(),
        }
        const csrf = getCsrfToken()
        if (csrf) {
          headers["X-CSRFToken"] = csrf
        }
        const res = await fetch(buildApiUrl("/auth/refresh"), {
          method: "POST",
          credentials: "include",
          headers,
        })
        return res.ok
      } catch {
        return false
      } finally {
        refreshPromise = null
      }
    })()
  }
  return refreshPromise
}

export async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const {
    params,
    _retried = false,
    _skipUnauthorizedEvent = false,
    ...fetchOptions
  } = options
  let url = buildApiUrl(endpoint)

  if (params) {
    const searchParams = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) {
        searchParams.append(k, String(v))
      }
    }
    const qs = searchParams.toString()
    if (qs) {
      url += (url.includes("?") ? "&" : "?") + qs
    }
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-SB-Locale": getLocale(),
    ...((fetchOptions.headers as Record<string, string>) || {}),
  }

  if (fetchOptions.body && !(fetchOptions.body instanceof FormData)) {
    headers["Content-Type"] = "application/json"
  }

  const csrf = getCsrfToken()
  if (csrf && ["POST", "PUT", "PATCH", "DELETE"].includes(fetchOptions.method?.toUpperCase() || "")) {
    headers["X-CSRFToken"] = csrf
  }

  const res = await fetch(url, {
    ...fetchOptions,
    headers,
    credentials: "include",
  })

  if (res.status === 401 && !_retried) {
    const isAuthEndpoint = endpoint.includes("/auth/") || endpoint.includes("/branding")

    if (!isAuthEndpoint) {
      const refreshed = await refreshAccessToken()
      if (refreshed) {
        return request<T>(endpoint, { ...options, _retried: true })
      }
      if (!_skipUnauthorizedEvent) {
        window.dispatchEvent(new CustomEvent(AUTH_UNAUTHORIZED_EVENT))
      }
    }
  }

  if (!res.ok) {
    let code: string | undefined
    let detail = `Request failed (${res.status})`
    try {
      const errJson = await res.json()
      if (typeof errJson.code === "string") code = errJson.code
      if (typeof errJson.detail === "string") {
        detail = errJson.detail
      } else if (Array.isArray(errJson.detail)) {
        detail = errJson.detail
          .map((item: unknown) =>
            typeof item === "object" && item !== null && "msg" in item
              ? String((item as { msg: unknown }).msg)
              : JSON.stringify(item),
          )
          .join("; ")
      } else if (errJson.detail && typeof errJson.detail === "object") {
        detail =
          typeof errJson.detail.message === "string"
            ? errJson.detail.message
            : JSON.stringify(errJson.detail)
      } else if (typeof errJson.message === "string") {
        detail = errJson.message
      }
    } catch {
      // Body is not JSON
    }
    throw new ApiError(res.status, detail, res.headers.get("X-Guard-Plugin") || null, code)
  }

  if (res.status === 204) {
    return {} as T
  }

  return (await res.json()) as T
}

export const api = {
  get: <T>(
    url: string,
    params?: Record<string, string | number | boolean | undefined | null>,
    options?: Pick<RequestOptions, "_skipUnauthorizedEvent">
  ) => request<T>(url, { method: "GET", params, ...options }),
  post: <T>(
    url: string,
    body?: unknown,
    options?: Pick<RequestOptions, "headers">
  ) =>
    request<T>(url, {
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
      ...options,
    }),
  put: <T>(url: string, body?: unknown) =>
    request<T>(url, { method: "PUT", body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(url: string, body?: unknown) =>
    request<T>(url, { method: "PATCH", body: body ? JSON.stringify(body) : undefined }),
  delete: <T>(url: string) => request<T>(url, { method: "DELETE" }),
}
