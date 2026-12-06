import { LanguagePicker, type LanguagePickerProps } from "@unvislate/sbui-sdk";
import { getLocale, getLocales, localeName, setLocale } from "virtual:sb-i18n";

/** 界面语言选择器：接到构建期翻译运行时上，切换语言会刷新页面。 */
export function LocaleSwitch(props: Pick<LanguagePickerProps, "align" | "className">) {
  return (
    <LanguagePicker
      locales={getLocales()}
      value={getLocale()}
      onChange={setLocale}
      getName={localeName}
      {...props}
    />
  );
}
