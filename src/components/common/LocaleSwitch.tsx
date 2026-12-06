import { getLocale, getLocales, localeName, setLocale } from "virtual:sb-i18n";

/** 语言切换：列出除当前语言以外的所有语言。 */
export function LocaleSwitch({ className }: { className?: string }) {
  const current = getLocale();
  return (
    <>
      {getLocales()
        .filter((l) => l !== current)
        .map((l) => (
          <button key={l} type="button" lang={l} className={className} onClick={() => setLocale(l)}>
            {localeName(l)}
          </button>
        ))}
    </>
  );
}
