import { translate } from "@/i18n"
// 预置数据（SaviorBill examples/bundle.json 的服务动作）里的文字。数据里只存俄语原文，
// 在界面上翻译：如果由后端按语言替换，后台编辑器保存时会把译文写回数据。
// 键保留原文，读取展示文案时才根据当前语言翻译。
const DATA_TEXT: Record<string, string> = {
  get "Ссылка на подписку"() { return translate("common:subscriptionLink") },
  get "Отсканируйте QR-код в приложении (Hiddify, v2rayNG, Shadowrocket и т. п.) или скопируйте ссылку и добавьте подписку вручную"() { return translate("common:scanTheQRCodeInYourAppHiddify") },
  get "Сбросить подписку"() { return translate("common:resetSubscription") },
  get "Старая ссылка на подписку сразу перестанет работать, новую нужно заново импортировать на каждом устройстве"() { return translate("common:theOldSubscriptionLinkStopsWorkingImmediatelyImport") },
}

export function dataText(text: string): string
export function dataText(text: string | undefined): string | undefined
export function dataText(text: string | undefined): string | undefined {
  return text !== undefined && Object.hasOwn(DATA_TEXT, text) ? DATA_TEXT[text] : text
}
