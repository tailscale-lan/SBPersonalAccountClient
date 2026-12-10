import React from "react"
import { useBranding } from "@/hooks/use-branding"
import { ProtectedRoute } from "@/components/auth/ProtectedRoute"

// 后台关闭“未登录可浏览商店”后，目录页也要先登录，未登录直接去登录页。
export const CatalogRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { branding, isLoading } = useBranding()

  if (isLoading) return null
  if (!branding.guest_catalog) return <ProtectedRoute>{children}</ProtectedRoute>

  return <>{children}</>
}
