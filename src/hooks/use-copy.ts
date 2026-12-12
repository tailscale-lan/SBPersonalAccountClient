import { useTranslation } from "react-i18next"
import { useState } from "react"
import { toast } from "sonner"

export function useCopy(timeout = 2000) {
  const { t: tr } = useTranslation()
  const [copiedText, setCopiedText] = useState<string | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const copy = async (text: string, keyOrLabel = tr("common:copiedToClipboard")) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedText(text)
      setCopiedKey(keyOrLabel)
      toast.success(keyOrLabel.includes(" ") ? keyOrLabel : tr("common:copiedToClipboard"))
      setTimeout(() => {
        setCopiedText(null)
        setCopiedKey(null)
      }, timeout)
      return true
    } catch {
      toast.error(tr("common:failedToCopy"))
      return false
    }
  }

  return {
    copy,
    copiedText,
    copiedKey,
    isCopied: (val: string) => copiedText === val,
  }
}
