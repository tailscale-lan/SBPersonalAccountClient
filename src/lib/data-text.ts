// 预置数据（SaviorBill examples/bundle.json 的服务动作）里的文字。数据里只存俄语原文，
// 在界面上翻译：如果由后端按语言替换，后台编辑器保存时会把译文写回数据。
// 键不经过翻译，值在构建时替换成当前语言的译文，所以每项写两遍。
const DATA_TEXT: Record<string, string> = {
  "Ссылка на подписку": "Ссылка на подписку",
  "Отсканируйте QR-код в приложении (Hiddify, v2rayNG, Shadowrocket и т. п.) или скопируйте ссылку и добавьте подписку вручную": "Отсканируйте QR-код в приложении (Hiddify, v2rayNG, Shadowrocket и т. п.) или скопируйте ссылку и добавьте подписку вручную",
  "Сбросить подписку": "Сбросить подписку",
  "Старая ссылка на подписку сразу перестанет работать, новую нужно заново импортировать на каждом устройстве": "Старая ссылка на подписку сразу перестанет работать, новую нужно заново импортировать на каждом устройстве",
};

export function dataText(text: string): string;
export function dataText(text: string | undefined): string | undefined;
export function dataText(text: string | undefined): string | undefined {
  return text !== undefined && Object.hasOwn(DATA_TEXT, text) ? DATA_TEXT[text] : text;
}
