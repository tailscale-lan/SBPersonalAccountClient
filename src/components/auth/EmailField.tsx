import { useTranslation } from "react-i18next"
import React from "react"
import { Mail } from "lucide-react"
import { Input } from "@/components/ui/Input/Input"
import styles from "./EmailField.module.scss"

export interface EmailFieldProps {
  label: string
  value: string
  onChange: (email: string) => void
  // 后台配置的允许后缀；为空时退回普通邮箱输入框。
  domains: string[]
  autoFocus?: boolean
}

// 邮箱输入：左边填 @ 前面的部分，右边从白名单里选后缀，下方提示完整地址供用户核对。
export const EmailField: React.FC<EmailFieldProps> = ({ label, value, onChange, domains, autoFocus }) => {
  const { t: tr } = useTranslation()
  if (domains.length === 0) {
    return (
      <Input
        label={label}
        type="email"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={tr("auth:nameExampleCom")}
        leftIcon={<Mail size={17} />}
        autoComplete="email"
        autoFocus={autoFocus}
        required
      />
    )
  }

  const at = value.indexOf("@")
  const local = at >= 0 ? value.slice(0, at) : value
  const picked = at >= 0 ? value.slice(at + 1) : ""
  const domain = domains.includes(picked) ? picked : domains[0]

  return (
    <Input
      label={label}
      type="text"
      inputMode="email"
      value={local}
      // 用户粘贴完整地址时只保留 @ 前面的部分，后缀以下拉框为准。
      onChange={(e) => onChange(`${e.target.value.split("@")[0].trim()}@${domain}`)}
      placeholder={tr("auth:name")}
      leftIcon={<Mail size={17} />}
      autoComplete="username"
      autoFocus={autoFocus}
      required
      className={styles.local}
      hint={local ? tr("auth:checkTheAddress", { arg0: local, arg1: domain }) : undefined}
      rightSlot={
        <select
          className={styles.domain}
          value={domain}
          onChange={(e) => onChange(`${local}@${e.target.value}`)}
          aria-label={tr("auth:emailDomain")}
        >
          {domains.map((d) => (
            <option key={d} value={d}>
              @{d}
            </option>
          ))}
        </select>
      }
    />
  )
}
