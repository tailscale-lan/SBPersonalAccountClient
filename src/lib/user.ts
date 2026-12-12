import type { UserProfile } from "@/api/types"

// 邮箱注册模式下登录名来自邮箱前缀、对用户隐藏，界面上改用邮箱称呼用户。
export function displayName(user: Pick<UserProfile, "login" | "email">, emailMode: boolean): string {
  return emailMode && user.email ? user.email : user.login
}

// 带 @ 的称呼只用于登录名，邮箱本身已经带 @。
export function displayHandle(user: Pick<UserProfile, "login" | "email">, emailMode: boolean): string {
  return emailMode && user.email ? user.email : `@${user.login}`
}

// 注册后已发出验证码的标记：注册请求和个人中心挂载之间隔着一次路由跳转，放在 sessionStorage 里传递。
const VERIFY_PROMPT_KEY = "sb_verify_prompt"

export function setVerifyPrompt(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(VERIFY_PROMPT_KEY, "1")
    else sessionStorage.removeItem(VERIFY_PROMPT_KEY)
  } catch {
    // 隐私模式下 sessionStorage 不可用，只是不自动弹窗，横幅仍会提示验证。
  }
}

export function hasVerifyPrompt(): boolean {
  try {
    return sessionStorage.getItem(VERIFY_PROMPT_KEY) === "1"
  } catch {
    return false
  }
}
