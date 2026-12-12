import React from "react"
import { Navigate } from "react-router-dom"
import { useAuth } from "@/hooks/use-auth"
import { useBranding } from "@/hooks/use-branding"

// 后台关闭“未登录可浏览商店”后，整个站点（页头、页脚、目录）都要先登录。
// 设置和登录状态确定之前什么都不渲染，未登录直接去登录页且不带 from，
// 界面和地址里都看不出有商店。
export const CatalogRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { branding, isLoading: brandingLoading } = useBranding()
  const { user, isLoading: authLoading } = useAuth()

  if (brandingLoading || (!branding.guest_catalog && authLoading)) return null
  if (!branding.guest_catalog && !user) return <Navigate to="/login" replace />

  return <>{children}</>
}
