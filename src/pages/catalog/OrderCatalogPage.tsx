import { localizeCatalogItem } from "@/i18n/catalog";
import { getLocale } from "@/i18n"
import { useTranslation } from "react-i18next"
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { getServices } from "@/api/endpoints/catalog";
import type { CatalogCategory, CatalogService } from "@/api/types";
import { useBranding } from "@/hooks/use-branding";
import { useInfiniteSentinel } from "@/hooks/use-infinite-sentinel";
import { Reveal, Skeleton } from "@/components/motion";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/ui/Breadcrumbs/Breadcrumbs";
import { CatalogHero } from "@/components/catalog/CatalogHero";
import { CategoryBar } from "@/components/catalog/CategoryBar";
import { ServiceCard } from "@/components/catalog/ServiceCard";
import { catalogPathUrl, servicePathUrl } from "@/lib/catalog-paths";
import {
  ArrowUpDown,
  CircleDollarSign,
  Clock,
  Flame,
  Loader2,
  PackageX,
  Star,
} from "lucide-react";
import clsx from "clsx";
import styles from "./OrderCatalogPage.module.scss";

type SortOption = "recommended" | "newest" | "popularity" | "price_asc" | "price_desc";

const CATALOG_BATCH_SIZE = 10;
const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

export interface OrderCatalogPageProps {
  categories: CatalogCategory[];
  catalog: CatalogCategory | null;
}

export const OrderCatalogPage: React.FC<OrderCatalogPageProps> = ({
  categories,
  catalog,
}) => {
  const { t: tr } = useTranslation()
  const locale = getLocale();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { branding } = useBranding();
  const urlQuery = searchParams.get("q") ?? "";
  const [draft, setDraft] = useState<{ locationKey: string; value: string } | null>(null);
  const searchInput =
    draft && draft.locationKey === location.key ? draft.value : urlQuery;
  const appliedQuery = urlQuery.trim();
  const searchTimerRef = useRef<number | null>(null);
  const [sortBy, setSortBy] = useState<SortOption>("recommended");

  useEffect(
    () => () => {
      if (searchTimerRef.current !== null) {
        window.clearTimeout(searchTimerRef.current);
        searchTimerRef.current = null;
      }
    },
    [location.key]
  );

  const applyQuery = (next: string) => {
    setSearchParams(
      (prev) => {
        const current = prev.get("q") ?? "";
        if (current === next) return prev;
        const nextParams = new URLSearchParams(prev);
        if (next) nextParams.set("q", next);
        else nextParams.delete("q");
        return nextParams;
      },
      { replace: true }
    );
  };

  const handleSearchChange = (value: string) => {
    setDraft({ locationKey: location.key, value });
    if (searchTimerRef.current !== null) {
      window.clearTimeout(searchTimerRef.current);
    }
    const next = value.trim();
    searchTimerRef.current = window.setTimeout(() => {
      searchTimerRef.current = null;
      setDraft(null);
      applyQuery(next);
    }, 300);
  };

  const serverSort = useMemo(() => {
    if (sortBy === "popularity") return "popular";
    if (sortBy === "price_asc" || sortBy === "price_desc" || sortBy === "newest") return sortBy;
    return undefined;
  }, [sortBy]);

  const selectedCatalogId = catalog?.id ?? null;

  const {
    data: servicesPages,
    isLoading: isLoadingServices,
    isFetching: isFetchingServices,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useInfiniteQuery({
    queryKey: [
      "catalog-services",
      appliedQuery ? locale : null,
      "infinite",
      selectedCatalogId ?? "all",
      appliedQuery,
      serverSort ?? "default",
    ],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      try {
        return await getServices({
          catalog_id: selectedCatalogId ?? undefined,
          include_children:
            selectedCatalogId !== null ? true : undefined,
          q: appliedQuery || undefined,
          sort: serverSort,
          limit: CATALOG_BATCH_SIZE,
          offset: pageParam,
        });
      } catch {
        return {
          items: [],
          total: 0,
          limit: CATALOG_BATCH_SIZE,
          offset: pageParam,
          has_more: false,
        };
      }
    },
    getNextPageParam: (lastPage) =>
      lastPage.has_more ? lastPage.offset + lastPage.items.length : undefined,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  const sentinelRef = useInfiniteSentinel({
    enabled: Boolean(hasNextPage),
    hasNextPage,
    isFetchingNextPage,
    onLoadMore: () => {
      void fetchNextPage();
    },
  });

  const services = useMemo(() => {
    const map = new Map<number, CatalogService>();
    for (const page of servicesPages?.pages ?? []) {
      for (const item of page.items || []) {
        map.set(item.id, localizeCatalogItem(item, locale));
      }
    }
    return Array.from(map.values());
  }, [servicesPages, locale]);

  const totalAvailable = servicesPages?.pages?.[0]?.total ?? services.length;

  const categoryMap = useMemo(() => {
    const map = new Map<number, CatalogCategory>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const breadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    const items: BreadcrumbItem[] = [{ label: tr("common:home"), to: "/" }];
    if (catalog) {
      items.push({ label: tr("common:catalog"), to: "/catalog" });
      items.push({ label: catalog.name });
    } else {
      items.push({ label: tr("common:catalog") });
    }
    return items;
  }, [catalog, tr]);

  const handleSelectCategory = (category: CatalogCategory | null) => {
    const path = category ? catalogPathUrl(category.slug) : "/catalog";
    navigate(`${path}${location.search}`);
  };

  const isLoading = isLoadingServices;
  const defaultCurrency = branding.currency || "RUB";
  const heroTotalCount = totalAvailable;

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <Breadcrumbs items={breadcrumbs} />

        <Reveal variant="fade-up" eager>
          <CatalogHero
            catalog={catalog}
            bannerUrl={branding.catalog_banner_url}
            searchQuery={searchInput}
            onSearchChange={handleSearchChange}
            totalCount={heroTotalCount}
          />
        </Reveal>

        <div className={styles.contentLayout}>
          <aside className={styles.sidebar} aria-label={tr("catalog:catalogCategories")}>
            <CategoryBar
              categories={categories}
              activeCategoryId={catalog?.id ?? null}
              totalServicesCount={totalAvailable}
              onSelectCategory={handleSelectCategory}
            />
          </aside>

          <div className={styles.mainContent}>
            <div className={styles.toolbar}>
              <span className={styles.resultsMeta}>
                {catalog ? catalog.name : tr("catalog:allProducts")}
                <span className={styles.resultsCount}> · {heroTotalCount}</span>
                {isFetchingServices && !isFetchingNextPage && (
                  <Loader2
                    size={13}
                    className={styles.spinIcon}
                    aria-label={tr("catalog:updatingResults")}
                  />
                )}
              </span>

              <div className={styles.sortRow}>
                <button
                  type="button"
                  className={clsx(styles.sortBtn, sortBy === "recommended" && styles.sortActive)}
                  onClick={() => setSortBy("recommended")}
                >
                  <Star size={13} />
                  <span>{tr("catalog:recommended")}</span>
                </button>
                <button
                  type="button"
                  className={clsx(styles.sortBtn, sortBy === "newest" && styles.sortActive)}
                  onClick={() => setSortBy("newest")}
                >
                  <Clock size={13} />
                  <span>{tr("catalog:new")}</span>
                </button>
                <button
                  type="button"
                  className={clsx(styles.sortBtn, sortBy === "popularity" && styles.sortActive)}
                  onClick={() => setSortBy("popularity")}
                >
                  <Flame size={13} />
                  <span>{tr("catalog:popular")}</span>
                </button>
                <button
                  type="button"
                  className={clsx(
                    styles.sortBtn,
                    (sortBy === "price_asc" || sortBy === "price_desc") && styles.sortActive
                  )}
                  onClick={() => setSortBy(sortBy === "price_asc" ? "price_desc" : "price_asc")}
                >
                  <CircleDollarSign size={13} />
                  <span>{sortBy === "price_desc" ? tr("catalog:moreExpensive") : tr("catalog:cheaper")}</span>
                  <ArrowUpDown size={12} />
                </button>
              </div>
            </div>

            {isLoading ? (
              <div className={styles.productsGrid}>
                {Array.from({ length: 6 }).map((_, idx) => (
                  <Skeleton key={idx} height={330} rounded="xl" />
                ))}
              </div>
            ) : services.length === 0 ? (
              <Reveal variant="fade-up" eager className={styles.emptyState}>
                <div className={styles.emptyIconWrap}>
                  <PackageX size={28} />
                </div>
                <h3 className={styles.emptyTitle}>{tr("catalog:noProductsFound")}</h3>
                <p className={styles.emptySubtitle}>
                  {appliedQuery
                    ? tr("catalog:tryChangingTheSearchQueryOrResettingThe")
                    : tr("catalog:noOffersAvailableInThisCategoryYet")}
                </p>
              </Reveal>
            ) : (
              <>
                <div className={styles.productsGrid}>
                  {services.map((svc) => (
                    <motion.div
                      key={svc.id}
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
                    >
                      <ServiceCard
                        service={svc}
                        categoryName={svc.catalog_id ? categoryMap.get(svc.catalog_id)?.name : null}
                        to={servicePathUrl(svc, categories)}
                        defaultCurrency={defaultCurrency}
                      />
                    </motion.div>
                  ))}
                </div>

                {hasNextPage && (
                  <div ref={sentinelRef} className={styles.loadMoreSentinel}>
                    {isFetchingNextPage && (
                      <div className={styles.loadingBatchPill}>
                        <Loader2 size={15} className={styles.spinIcon} />
                        <span>{tr("catalog:loadingProducts")}</span>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
