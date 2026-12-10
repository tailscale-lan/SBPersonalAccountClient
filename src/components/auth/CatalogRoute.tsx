import React from "react"
import { Navigate } from "react-router-dom"
import { useAuth } from "@/hooks/use-auth"
import { useBranding } from "@/hooks/use-branding"

// 后台关闭“未登录可浏览商店”后，目录页也要先登录。跳到登录页时不带 from，
// 地址里不出现 /catalog，外面看不出有商店。
export const CatalogRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { branding, isLoading: brandingLoading } = useBranding()
  const { user, isLoading: authLoading } = useAuth()

  if (brandingLoading || (!branding.guest_catalog && authLoading)) return null
  if (!branding.guest_catalog && !user) return <Navigate to="/login" replace />

  return <>{children}</>
}
