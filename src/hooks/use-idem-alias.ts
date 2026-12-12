import { useTranslation } from "react-i18next"
import { useEffect, useState } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { ApiError } from "@/api/client"
import { resolveIdempotencyKey } from "@/api/endpoints/user"

export type IdemAliasMode = "order" | "payments" | "services"

interface AliasTarget {
  path: "/profile/order" | "/profile/payments" | "/profile/services"
  id: number
}

interface AliasOutcome {
  idem: string
  error: string
}

function resolveTarget(
  mode: IdemAliasMode,
  res: {
    payment_id: number | null
    order_id: number | null
  }
): AliasTarget | null {
  if (mode === "order") {
    if (res.payment_id) return { path: "/profile/order", id: res.payment_id }
    if (res.order_id) return { path: "/profile/services", id: res.order_id }
    return null
  }
  if (mode === "payments") {
    if (res.payment_id) return { path: "/profile/payments", id: res.payment_id }
    if (res.order_id) return { path: "/profile/services", id: res.order_id }
    return null
  }
  if (res.order_id) return { path: "/profile/services", id: res.order_id }
  if (res.payment_id) return { path: "/profile/order", id: res.payment_id }
  return null
}

/**
 * Resolves the single `idem` query alias into a canonical `?id=<N>` URL.
 *
 * `id` always wins; once it is present the alias is removed. While the alias is
 * being resolved, pages should show a loading state instead of empty content.
 */
export function useIdemAlias(mode: IdemAliasMode, hasId: boolean) {
  const { t: tr } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [outcome, setOutcome] = useState<AliasOutcome | null>(null)

  const idem = (searchParams.get("idem") || "").trim()

  useEffect(() => {
    if (!hasId || !searchParams.has("idem")) return
    const next = new URLSearchParams(searchParams)
    next.delete("idem")
    setSearchParams(next, { replace: true })
  }, [hasId, searchParams, setSearchParams])

  useEffect(() => {
    if (hasId || !idem) return

    let cancelled = false
    resolveIdempotencyKey(idem)
      .then((res) => {
        if (cancelled) return
        const target = resolveTarget(mode, res)
        if (!target) {
          setOutcome({ idem, error: tr("common:linkExpiredOrNotFound") })
          return
        }
        const next =
          target.path === location.pathname
            ? new URLSearchParams(searchParams)
            : new URLSearchParams()
        next.delete("idem")
        next.set("id", String(target.id))
        navigate(`${target.path}?${next.toString()}`, { replace: true })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const message =
          err instanceof ApiError && (err.status === 404 || err.status === 400)
            ? tr("common:linkExpiredOrNotFound")
            : tr("common:failedToOpenLinkRefresh")
        setOutcome({ idem, error: message })
      })

    return () => {
      cancelled = true
    }
  }, [hasId, idem, mode, location.pathname, navigate, searchParams, tr])

  const error =
    !hasId && idem && outcome?.idem === idem ? outcome.error : null
  const resolving = !hasId && Boolean(idem) && !error

  return { resolving, error }
}
