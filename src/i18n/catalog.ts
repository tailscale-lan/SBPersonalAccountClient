import type { CatalogCategory, CatalogService } from "@/api/types";

// Query data stays canonical even when the user switches languages in flight.
export function localizeCatalogItem<T extends CatalogService | CatalogCategory>(
  item: T,
  locale: string
): T {
  const variants = item.translations;
  const text = variants?.[locale] ?? variants?.[locale.split("-")[0]] ?? variants?.en;
  if (!text) return item;
  return {
    ...item,
    name: text.name || item.name,
    description: text.description || item.description,
  };
}
