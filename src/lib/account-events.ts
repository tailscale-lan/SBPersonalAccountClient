// 账户实时事件（SSE）的页面内转发：useAccountEvents 收到事件后在这里广播，
// 支付窗口、插件挂件等按需订阅，不必各自再连一条 SSE。

export type AccountEventListener = (event: string, data: Record<string, unknown>) => void

const listeners = new Set<AccountEventListener>()

export function subscribeAccountEvents(listener: AccountEventListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function emitAccountEvent(event: string, raw: string): void {
  let data: Record<string, unknown> = {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === "object") data = parsed as Record<string, unknown>
  } catch {
    // 数据坏了也照样广播事件名，订阅方会去接口重新拉取。
  }
  for (const listener of listeners) listener(event, data)
}
