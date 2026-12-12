// 买家设备：易支付等网关据此给手机 H5 跳转，给电脑二维码。
export type PayDevice = "pc" | "mobile"

interface NavigatorUAData {
  mobile?: boolean
}

export function payDevice(): PayDevice {
  if (typeof navigator === "undefined") return "pc"
  const uaData = (navigator as Navigator & { userAgentData?: NavigatorUAData }).userAgentData
  if (uaData?.mobile) return "mobile"
  const ua = navigator.userAgent || ""
  if (/Android|iPhone|iPad|iPod|HarmonyOS|Mobile/i.test(ua)) return "mobile"
  // iPadOS 默认伪装成 Mac。
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return "mobile"
  return "pc"
}
