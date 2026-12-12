import { api } from "@/api/client"

/** 已启用插件给个人中心的小组件（脚本地址和自定义元素名）。 */
export interface PluginEmbed {
  slug: string
  script: string
  element: string
  /** 小组件要出现在哪些表单里：register、login、checkout。 */
  slots?: string[]
}

export const getPluginEmbeds = () => api.get<PluginEmbed[]>("/public/plugins/embeds")
