import { localizeCatalogItem } from "@/i18n/catalog";
import { getLocale } from "@/i18n"
import { useTranslation } from "react-i18next"
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getCategories, getServices } from "@/api/endpoints/catalog";
import type { CatalogCategory, CatalogService } from "@/api/types";
import { useBranding } from "@/hooks/use-branding";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { catalogPathUrl, servicePathUrl } from "@/lib/catalog-paths";
import { formatCurrency } from "@/lib/format";
import { Skeleton } from "@/components/motion";
import { ArrowRight, FolderTree, Search, X } from "lucide-react";
import clsx from "clsx";
import styles from "./GlobalSearchModal.module.scss";

export interface GlobalSearchModalProps {
  onClose: () => void;
}

interface SearchNavItem {
  key: string;
  href: string;
}

const EMPTY_PRODUCTS: CatalogService[] = [];

const HighlightedText: React.FC<{ text: string; query: string }> = ({
  text,
  query,
}) => {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  let index = lower.indexOf(needle);
  if (index === -1) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let partKey = 0;
  while (index !== -1) {
    if (index > cursor) parts.push(text.slice(cursor, index));
    parts.push(
      <mark key={partKey} className={styles.mark}>
        {text.slice(index, index + q.length)}
      </mark>
    );
    partKey += 1;
    cursor = index + q.length;
    index = lower.indexOf(needle, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
};

function productThumbUrl(service: CatalogService): string | null {
  const attachments = service.attachments ?? [];
  const media =
    attachments.find((a) => a.tag === "card") ??
    attachments.find((a) => a.tag === "gallery") ??
    attachments[0];
  if (!media) return service.image_url ?? null;
  return (
    media.thumb?.url ||
    media.previews?.[0]?.url ||
    media.url ||
    service.image_url ||
    null
  );
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({ onClose }) => {
  const { t: tr } = useTranslation()
  const locale = getLocale();
  const navigate = useNavigate();
  const { branding } = useBranding();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const trimmedQuery = query.trim();
  const debouncedQuery = useDebouncedValue(trimmedQuery, 280);
  const searchTerm =
    trimmedQuery.length < 2 ? "" : debouncedQuery.length >= 2 ? debouncedQuery : "";
  const isDebouncing =
    trimmedQuery.length >= 2 && debouncedQuery !== trimmedQuery;
  const isSearchActive = searchTerm.length >= 2;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const { data: categories = [] } = useQuery({
    queryKey: ["catalog-categories"],
    select: (items) => items.map((item) => localizeCatalogItem(item, locale)),
    queryFn: async () => {
      try {
        return await getCategories();
      } catch {
        return [];
      }
    },
    staleTime: 60_000,
  });

  const productsQuery = useQuery({
    queryKey: ["global-search-services", searchTerm, locale],
    queryFn: () => getServices({ q: searchTerm, limit: 8 }),
    select: (page) => ({
      ...page,
      items: page.items.map((item) => localizeCatalogItem(item, locale)),
    }),
    enabled: isSearchActive,
    staleTime: 15_000,
  });

  const categoriesById = useMemo(() => {
    const map = new Map<number, CatalogCategory>();
    for (const cat of categories) map.set(cat.id, cat);
    return map;
  }, [categories]);

  const categoryMatches = useMemo(() => {
    if (!isSearchActive) return [];
    const needle = searchTerm.toLowerCase();
    return categories
      .filter(
        (cat) =>
          cat.name.toLowerCase().includes(needle) ||
          cat.slug.toLowerCase().includes(needle)
      )
      .slice(0, 8);
  }, [categories, isSearchActive, searchTerm]);

  const rootCategories = useMemo(
    () =>
      categories
        .filter((cat) => cat.parent_id == null)
        .slice()
        .sort((a, b) => a.sort - b.sort || a.id - b.id)
        .slice(0, 8),
    [categories]
  );

  const productMatches = useMemo(
    () => (isSearchActive ? productsQuery.data?.items ?? EMPTY_PRODUCTS : EMPTY_PRODUCTS),
    [isSearchActive, productsQuery.data]
  );
  const productTotal = productsQuery.data?.total ?? 0;

  const navItems = useMemo<SearchNavItem[]>(() => {
    const items: SearchNavItem[] = [];
    for (const cat of categoryMatches) {
      items.push({ key: `category-${cat.id}`, href: catalogPathUrl(cat.slug) });
    }
    for (const svc of productMatches) {
      items.push({
        key: `product-${svc.id}`,
        href: servicePathUrl(svc, categories),
      });
    }
    return items;
  }, [categoryMatches, productMatches, categories]);

  const clampedIndex =
    navItems.length > 0 ? Math.min(activeIndex, navItems.length - 1) : -1;

  const openHref = (href: string) => {
    onClose();
    navigate(href);
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (navItems.length === 0) return;
      setActiveIndex((prev) => (Math.min(prev, navItems.length - 1) + 1) % navItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (navItems.length === 0) return;
      setActiveIndex(
        (prev) =>
          (Math.min(prev, navItems.length - 1) - 1 + navItems.length) %
          navItems.length
      );
    } else if (event.key === "Enter") {
      const selected = clampedIndex >= 0 ? navItems[clampedIndex] : null;
      if (selected) {
        event.preventDefault();
        openHref(selected.href);
      }
    }
  };

  const handleBackdropMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  const currency = branding.currency || "RUB";
  const isProductsLoading = isSearchActive && productsQuery.isLoading;
  const hasAnyResults =
    categoryMatches.length > 0 ||
    productMatches.length > 0 ||
    (isSearchActive && (isProductsLoading || productsQuery.isError));

  const showEmpty =
    isSearchActive &&
    !isProductsLoading &&
    !productsQuery.isError &&
    categoryMatches.length === 0 &&
    productMatches.length === 0;

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className={styles.backdrop} onMouseDown={handleBackdropMouseDown}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={tr("catalog:searchCatalogAndProducts")}
      >
        <div className={styles.searchRow}>
          <Search size={19} className={styles.searchIcon} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className={styles.searchInput}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={tr("catalog:searchCatalogAndProductsDots")}
            aria-label={tr("catalog:searchCatalogAndProducts")}
            role="combobox"
            aria-expanded={hasAnyResults}
            aria-controls="global-search-results"
            aria-autocomplete="list"
            aria-activedescendant={
              clampedIndex >= 0 ? `global-search-item-${clampedIndex}` : undefined
            }
            autoFocus
            spellCheck={false}
          />
          {(isDebouncing || productsQuery.isFetching) && (
            <span className={styles.searching} aria-label={tr("catalog:searching")} />
          )}
          {query && (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              aria-label={tr("catalog:clearSearchQuery")}
            >
              <X size={16} />
            </button>
          )}
          <kbd className={styles.kbd}>Esc</kbd>
        </div>

        <div
          className={styles.results}
          id="global-search-results"
          role="listbox"
          aria-label={tr("catalog:searchResults")}
        >
          {!isSearchActive && (
            <div className={styles.initialState}>
              <p className={styles.hint}>
                {tr("catalog:minTwoChars")}
              </p>
              {rootCategories.length > 0 && (
                <div className={styles.quickSection}>
                  <span className={styles.groupTitle}>{tr("catalog:catalogSections")}</span>
                  <div className={styles.quickChips}>
                    {rootCategories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        className={styles.quickChip}
                        onClick={() => {
                          setQuery(cat.name);
                          setActiveIndex(0);
                          inputRef.current?.focus();
                        }}
                      >
                        <FolderTree size={13} />
                        <span>{cat.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {isSearchActive && categoryMatches.length > 0 && (
            <div className={styles.group}>
              <div className={styles.groupHeader}>
                <span className={styles.groupTitle}>{tr("catalog:catalogs")}</span>
                <span className={styles.groupCount}>{categoryMatches.length}</span>
              </div>
              {categoryMatches.map((cat) => {
                const index = navItems.findIndex((item) => item.key === `category-${cat.id}`);
                const parentName =
                  cat.parent_id != null
                    ? categoriesById.get(cat.parent_id)?.name
                    : null;
                return (
                  <Link
                    key={cat.id}
                    id={`global-search-item-${index}`}
                    to={catalogPathUrl(cat.slug)}
                    role="option"
                    aria-selected={index === clampedIndex}
                    className={clsx(
                      styles.item,
                      index === clampedIndex && styles.itemActive
                    )}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={onClose}
                  >
                    <span className={styles.categoryIcon}>
                      <FolderTree size={16} />
                    </span>
                    <span className={styles.itemBody}>
                      <span className={styles.itemTitle}>
                        <HighlightedText text={cat.name} query={searchTerm} />
                      </span>
                      <span className={styles.itemMeta}>
                        {parentName ? `${parentName} · ` : ""}
                        <HighlightedText text={`/${cat.slug}`} query={searchTerm} />
                      </span>
                    </span>
                    <ArrowRight size={15} className={styles.itemArrow} />
                  </Link>
                );
              })}
            </div>
          )}

          {isSearchActive && (
            <div className={styles.group}>
              <div className={styles.groupHeader}>
                <span className={styles.groupTitle}>{tr("catalog:products")}</span>
                {productTotal > productMatches.length && (
                  <span className={styles.groupCount}>
                    {productMatches.length} {tr("ui:of")} {productTotal}
                  </span>
                )}
              </div>

              {isProductsLoading && (
                <div className={styles.skeletonList}>
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className={styles.skeletonRow}>
                      <Skeleton width={46} height={46} rounded="md" />
                      <div className={styles.skeletonBody}>
                        <Skeleton width="55%" height={14} rounded="sm" />
                        <Skeleton width="35%" height={12} rounded="sm" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {productsQuery.isError && !isProductsLoading && (
                <div className={styles.errorState}>
                  <span>{tr("catalog:searchFailed")}</span>
                  <button
                    type="button"
                    className={styles.retryBtn}
                    onClick={() => void productsQuery.refetch()}
                  >
                    {tr("common:retry")}
                  </button>
                </div>
              )}

              {!isProductsLoading &&
                !productsQuery.isError &&
                productMatches.map((svc) => {
                  const index = navItems.findIndex((item) => item.key === `product-${svc.id}`);
                  const thumb = productThumbUrl(svc);
                  const categoryName =
                    svc.catalog_id != null
                      ? categoriesById.get(svc.catalog_id)?.name
                      : null;
                  return (
                    <Link
                      key={svc.id}
                      id={`global-search-item-${index}`}
                      to={servicePathUrl(svc, categories)}
                      role="option"
                      aria-selected={index === clampedIndex}
                      className={clsx(
                        styles.item,
                        index === clampedIndex && styles.itemActive
                      )}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={onClose}
                    >
                      <span className={styles.productThumb}>
                        {thumb ? (
                          <img src={thumb} alt="" loading="lazy" />
                        ) : (
                          <span className={styles.productFallback}>
                            {svc.name.slice(0, 2).toUpperCase()}
                          </span>
                        )}
                      </span>
                      <span className={styles.itemBody}>
                        <span className={styles.itemTitle}>
                          <HighlightedText text={svc.name} query={searchTerm} />
                        </span>
                        <span className={styles.itemMeta}>
                          {categoryName ? `${categoryName} · ` : ""}
                          <HighlightedText text={svc.slug ?? ""} query={searchTerm} />
                        </span>
                      </span>
                      <span className={styles.productRight}>
                        <span className={styles.productPrice}>
                          {svc.price_type === "tiered" ? tr("profile:fromDate") : ""}
                          {formatCurrency(svc.price, svc.currency || currency)}
                        </span>
                        <span
                          className={clsx(
                            styles.stockStatus,
                            svc.out_of_stock ? styles.stockOut : styles.stockIn
                          )}
                        >
                          {svc.out_of_stock ? tr("catalog:outOfStock") : tr("common:inStock")}
                        </span>
                      </span>
                    </Link>
                  );
                })}

              {isSearchActive &&
                !isProductsLoading &&
                !productsQuery.isError &&
                productMatches.length === 0 &&
                categoryMatches.length > 0 && (
                  <div className={styles.emptyGroup}>{tr("catalog:noProductsFound")}</div>
                )}
            </div>
          )}

          {showEmpty && (
            <div className={styles.emptyState}>
              <Search size={24} className={styles.emptyIcon} />
              <h3 className={styles.emptyTitle}>{tr("profile:nothingFound")}</h3>
              <p className={styles.emptyText}>
                {tr("catalog:checkQueryOrOtherName")}
              </p>
            </div>
          )}
        </div>

        <div className={styles.footer}>
          <div className={styles.hints}>
            <span className={styles.hintItem}>
              <kbd className={styles.kbd}>↑</kbd>
              <kbd className={styles.kbd}>↓</kbd>
              {tr("catalog:hintSelect")}
            </span>
            <span className={styles.hintItem}>
              <kbd className={styles.kbd}>Enter</kbd>
              {tr("catalog:hintOpen")}
            </span>
          </div>
          {isSearchActive && (categoryMatches.length > 0 || productMatches.length > 0) && (
            <Link
              to={`/catalog?q=${encodeURIComponent(searchTerm)}`}
              className={styles.allResultsLink}
              onClick={onClose}
            >
              <span>{tr("catalog:showAllResults")}</span>
              <ArrowRight size={14} />
            </Link>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
