import { useQuery } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { getLocale } from "virtual:sb-i18n"
import { api } from "@/api/client"
import { getPluginEmbeds } from "@/api/endpoints/plugins"
import type { UserService } from "@/api/types"
import { buildMediaUrl } from "@/config/env"

/**
 * 插件小组件的约定（插件目录 client/ 下的 ES 模块，导入时注册自定义元素）。
 * 元素类上的静态方法：
 *
 * - `prepare(services, ctx)`：服务列表变化时调用，插件可以在这里查询哪些订单归它管；
 * - `serviceActions(service)`：在“管理服务”菜单里追加的项目；
 * - `open(key, service)`：点击菜单项，插件自己打开对话框；
 * - `inline(service)`：返回 true 时在服务卡片里渲染该元素，元素的 `service` 属性是订单。
 *
 * `ctx` 里除了 `api` 和 `locale`，还有 `toast(text)` 显示提示；订单有订阅链接时，
 * `showSubscriptionQr(service)` 打开订阅二维码（服务列表未挂载时为空）。
 */
export interface PluginWidgetAction {
  key: string
  label: string
  variant?: "default" | "danger"
  /** 图标：route、devices、list，其他值显示拼图图标。 */
  icon?: string
}

export interface PluginWidgetContext {
  api: typeof api
  locale: string
  toast: (text: string) => void
  showSubscriptionQr?: (service: UserService) => void
}

export interface PluginWidgetClass extends CustomElementConstructor {
  prepare?: (services: UserService[], ctx: PluginWidgetContext) => Promise<void>
  serviceActions?: (service: UserService) => PluginWidgetAction[]
  open?: (key: string, service: UserService) => void
  inline?: (service: UserService) => boolean
}

export interface PluginWidget {
  slug: string
  element: string
  cls: PluginWidgetClass
}

const ctx: PluginWidgetContext = { api, locale: getLocale(), toast: (text) => toast(text) }

/** 服务列表挂载时登记打开订阅二维码的方法，卸载时传 undefined。 */
export function setSubscriptionQrHandler(handler: ((service: UserService) => void) | undefined): void {
  ctx.showSubscriptionQr = handler
}

async function loadWidget(slug: string, script: string, element: string): Promise<PluginWidget | null> {
  try {
    await import(/* @vite-ignore */ buildMediaUrl(script))
    const cls = (await customElements.whenDefined(element)) as PluginWidgetClass
    return { slug, element, cls }
  } catch (err) {
    console.error(`plugin widget ${slug} failed to load`, err)
    return null
  }
}

/** 加载插件小组件，并在服务列表变化时让它们准备好菜单项。 */
export function usePluginWidgets(services: UserService[]): PluginWidget[] {
  const { data: widgets = [] } = useQuery({
    queryKey: ["plugin-widgets"],
    staleTime: Infinity,
    queryFn: async () => {
      const embeds = await getPluginEmbeds().catch(() => [])
      const loaded = await Promise.all(embeds.map((e) => loadWidget(e.slug, e.script, e.element)))
      return loaded.filter((w): w is PluginWidget => w !== null)
    },
  })
  // prepare 完成后加一，让卡片按插件的新状态重新渲染。
  const [, setVersion] = useState(0)
  const ids = services.map((s) => `${s.id}:${s.status}`).join(",")

  useEffect(() => {
    if (!widgets.length || !ids) return
    let cancelled = false
    void Promise.all(
      widgets.map((w) =>
        w.cls.prepare?.(services, ctx).catch((err: unknown) => console.error(`plugin widget ${w.slug}`, err)),
      ),
    ).then(() => {
      if (!cancelled) setVersion((v) => v + 1)
    })
    return () => {
      cancelled = true
    }
    // 只在订单集合或状态变化时重新准备。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgets, ids])

  return widgets
}
