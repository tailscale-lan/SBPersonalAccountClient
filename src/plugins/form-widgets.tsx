import { useTranslation } from "react-i18next"
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query"
import React, { useCallback, useEffect, useRef, useState } from "react"
import { ApiError } from "@/api/client"
import {
  fetchPluginEmbeds,
  loadWidget,
  widgetContext,
  type PluginFormSlot,
  type PluginFormState,
  type PluginWidget,
} from "./widgets"

/** 请求体里的 plugin_fields：按插件 slug 分组。 */
export type PluginFields = Record<string, Record<string, unknown>>

async function loadFormWidgets(queryClient: QueryClient, slot: PluginFormSlot): Promise<PluginWidget[]> {
  const embeds = (await fetchPluginEmbeds(queryClient)).filter((e) => e.slots?.includes(slot))
  const loaded = await Promise.all(embeds.map((e) => loadWidget(e.slug, e.script, e.element)))
  const widgets = loaded.filter((w): w is PluginWidget => w !== null)
  await Promise.all(
    widgets.map((w) =>
      w.cls.prepareForm?.(widgetContext).catch((err: unknown) => console.error(`plugin form ${w.slug}`, err)),
    ),
  )
  return widgets
}

// 把插件的自定义元素放进表单，并把它发出的 sb-plugin-fields 交给上层。
// 元素上的 data-slot、data-guest、data-rejected 告诉插件当前表单和状态。
const WidgetHost: React.FC<{
  element: string
  slot: PluginFormSlot
  state: PluginFormState
  onFields: (fields: Record<string, unknown>) => void
}> = ({ element, slot, state, onFields }) => {
  const { guest, rejected } = state
  const hostRef = useRef<HTMLDivElement>(null)
  const onFieldsRef = useRef(onFields)
  useEffect(() => {
    onFieldsRef.current = onFields
  }, [onFields])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const el = document.createElement(element)
    el.dataset.slot = slot
    if (guest) el.dataset.guest = "1"
    if (rejected) el.dataset.rejected = "1"
    const handle = (e: Event) => onFieldsRef.current(((e as CustomEvent).detail ?? {}) as Record<string, unknown>)
    el.addEventListener("sb-plugin-fields", handle)
    host.appendChild(el)
    return () => {
      el.removeEventListener("sb-plugin-fields", handle)
      el.remove()
    }
  }, [element, slot, guest, rejected])

  return <div ref={hostRef} />
}

/**
 * 表单里的插件小组件（如人机验证）。
 *
 * - `node`：放在表单里的位置；
 * - `pluginFields`：提交时放进请求体；
 * - `ready`：所有显示中的小组件都给出了字段，之前不让提交；
 * - `afterSubmit(err)`：每次提交后调用。插件字段大多只能用一次，这里让小组件重新生成；
 *   如果是插件拒绝了请求（如登录输错几次后要求人机验证），开始显示该插件的小组件；
 *   小组件之前没加载成功的话，重新加载。
 */
export function usePluginForm(slot: PluginFormSlot, state: Omit<PluginFormState, "rejected"> = {}) {
  const queryClient = useQueryClient()
  const { i18n } = useTranslation()
  const { data: widgets = [], refetch } = useQuery({
    queryKey: ["plugin-form-widgets", slot, i18n.language],
    staleTime: Infinity,
    queryFn: () => loadFormWidgets(queryClient, slot),
  })
  const [rejected, setRejected] = useState<string[]>([])
  const [fields, setFields] = useState<PluginFields>({})
  const [round, setRound] = useState(0)

  const active = widgets.filter(
    (w) => w.cls.formSlot?.(slot, { ...state, rejected: rejected.includes(w.slug) }) ?? true,
  )
  const ready = active.every((w) => Object.keys(fields[w.slug] ?? {}).length > 0)
  const activeFields = Object.fromEntries(
    active.filter((w) => fields[w.slug]).map((w) => [w.slug, fields[w.slug]]),
  ) as PluginFields

  const afterSubmit = useCallback(
    (err?: unknown) => {
      const guard = err instanceof ApiError ? err.guard : null
      if (guard) {
        setRejected((prev) => (prev.includes(guard) ? prev : [...prev, guard]))
        if (!widgets.some((w) => w.slug === guard)) void refetch()
      }
      setFields({})
      setRound((r) => r + 1)
    },
    [widgets, refetch]
  )

  const node =
    active.length > 0 ? (
      <>
        {active.map((w) => (
          <WidgetHost
            key={`${w.slug}:${round}`}
            element={w.element}
            slot={slot}
            state={{ ...state, rejected: rejected.includes(w.slug) }}
            onFields={(value) => setFields((prev) => ({ ...prev, [w.slug]: value }))}
          />
        ))}
      </>
    ) : null

  return {
    node,
    ready,
    pluginFields: Object.keys(activeFields).length > 0 ? activeFields : undefined,
    afterSubmit,
  }
}
