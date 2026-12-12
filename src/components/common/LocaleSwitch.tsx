import { useTranslation } from "react-i18next"
import { LanguagePicker, type LanguagePickerProps } from "@unvislate/sbui-sdk"
import { getLocale, getLocales, localeName, setLocale } from "@/i18n"

/** 界面语言选择器：切换 i18next 语言并保留当前页面状态。 */
export function LocaleSwitch(props: Pick<LanguagePickerProps, "align" | "className">) {
  useTranslation()
  return (
    <LanguagePicker
      locales={getLocales()}
      value={getLocale()}
      onChange={setLocale}
      getName={localeName}
      {...props}
    />
  )
}
