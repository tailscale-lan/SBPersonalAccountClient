import type { CatalogCategory, CatalogService } from "@/api/types";

// Query data stays canonical even when the user switches languages in flight.
export function localizeCatalogItem<T extends CatalogService | CatalogCategory>(
  item: T,
  locale: string
): T {
  const variants = item.translations;
  // 没有当前语言的译文时显示原文：原文就是站点语言写的。
  const text = variants?.[locale] ?? variants?.[locale.split("-")[0]];
  if (!text) return item;
  return {
    ...item,
    name: text.name || item.name,
    description: text.description || item.description,
  };
}
