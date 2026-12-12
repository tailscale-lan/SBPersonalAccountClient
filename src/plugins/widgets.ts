import { useTranslation } from "react-i18next"
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { formatDateTime, getLocale } from "@/i18n"
import { api } from "@/api/client"
import { getPluginEmbeds } from "@/api/endpoints/plugins"
import type { UserService } from "@/api/types"
import { buildMediaUrl } from "@/config/env"
import { type AccountEventListener, subscribeAccountEvents } from "@/lib/account-events"

/**
 * 插件小组件的约定（插件目录 client/ 下的 ES 模块，导入时注册自定义元素）。
 * 元素类上的静态方法：
 *
 * - `prepare(services, ctx)`：服务列表变化时调用，插件可以在这里查询哪些订单归它管；
 * - `serviceActions(service)`：在“管理服务”菜单里追加的项目；
 * - `open(key, service)`：点击菜单项，插件自己打开对话框；
 * - `inline(service)`：返回 true 时在服务卡片里渲染该元素，元素的 `service` 属性是订单。
 *
 * `ctx` 里除了 `api` 和 `locale`，还有 `toast(text)` 显示提示，`formatDateTime(value)`
 * 按站点设置的时区和统一格式显示时间，`subscribe(listener)` 订阅账户实时事件（返回取消订阅的函数）：
 * 订单和账单的 `order.*`、`payment.updated`，以及插件后端用 `publish_account_event` 发的
 * `plugin.event`（data 里 `plugin` 是插件 slug）。实时连接断开时收不到事件，插件要留着低频轮询兜底。
 *
 * 表单小组件（manifest 的 `client_embed.slots` 里声明了 register、login、checkout）见
 * `form-widgets.tsx`：`prepareForm(ctx)`、`formSlot(slot, state)`，元素通过
 * `sb-plugin-fields` 事件把字段交给表单。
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
  formatDateTime: (value: Date | string | number) => string
  subscribe: (listener: AccountEventListener) => () => void
}

export type PluginFormSlot = "register" | "login" | "checkout"

export interface PluginFormState {
  /** 免登录下单。 */
  guest?: boolean
  /** 上次提交被这个插件拒绝了（响应头 X-Guard-Plugin）。 */
  rejected?: boolean
}

export interface PluginWidgetClass extends CustomElementConstructor {
  prepare?: (services: UserService[], ctx: PluginWidgetContext) => Promise<void>
  prepareForm?: (ctx: PluginWidgetContext) => Promise<void>
  formSlot?: (slot: PluginFormSlot, state: PluginFormState) => boolean
  serviceActions?: (service: UserService) => PluginWidgetAction[]
  open?: (key: string, service: UserService) => void
  inline?: (service: UserService) => boolean
}

export interface PluginWidget {
  slug: string
  element: string
  cls: PluginWidgetClass
}

export const widgetContext: PluginWidgetContext = {
  api,
  get locale() { return getLocale() },
  toast: (text) => toast(text),
  formatDateTime: (value) => formatDateTime(value),
  subscribe: subscribeAccountEvents,
}

/** 已启用插件的小组件列表，服务卡片和各个表单共用一次请求。 */
export function fetchPluginEmbeds(queryClient: QueryClient) {
  return queryClient.ensureQueryData({
    queryKey: ["plugin-embeds"],
    queryFn: getPluginEmbeds,
    staleTime: Infinity,
  })
}

export async function loadWidget(slug: string, script: string, element: string): Promise<PluginWidget | null> {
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
  const { i18n } = useTranslation()
  const queryClient = useQueryClient()
  const { data: widgets = [] } = useQuery({
    queryKey: ["plugin-widgets"],
    staleTime: Infinity,
    queryFn: async () => {
      const embeds = await fetchPluginEmbeds(queryClient)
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
        w.cls.prepare?.(services, widgetContext).catch((err: unknown) => console.error(`plugin widget ${w.slug}`, err)),
      ),
    ).then(() => {
      if (!cancelled) setVersion((v) => v + 1)
    })
    return () => {
      cancelled = true
    }
    // 只在订单集合或状态变化时重新准备。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgets, ids, i18n.language])

  return widgets
}
