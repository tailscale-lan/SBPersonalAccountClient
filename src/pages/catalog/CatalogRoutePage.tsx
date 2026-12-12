import { localizeCatalogItem } from "@/i18n/catalog";
import { getLocale } from "@/i18n"
import { useTranslation } from "react-i18next"
import React, { useMemo } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { getCategories, getServiceBySlug } from "@/api/endpoints/catalog";
import { Skeleton } from "@/components/motion";
import { NotFoundPage } from "@/pages/errors/NotFoundPage";
import { findCategoryBySlug, parseCatalogSplat } from "@/lib/catalog-paths";
import { OrderCatalogPage } from "./OrderCatalogPage";
import { ProductDetailPage } from "./ProductDetailPage";
import styles from "./CatalogRoutePage.module.scss";

const CatalogRouteSkeleton: React.FC = () => (
  <div className={styles.page}>
    <div className={styles.container}>
      <Skeleton height={24} width={280} rounded="sm" />
      <Skeleton height={44} width={280} rounded="md" />
      <Skeleton height={220} rounded="xl" />
      <Skeleton height={140} rounded="xl" />
    </div>
  </div>
);

export const CatalogRoutePage: React.FC = () => {
  // 订阅语言切换，切换后商品和分类按新语言重新取译文。
  useTranslation();
  const locale = getLocale();
  const params = useParams();
  const segments = useMemo(() => parseCatalogSplat(params["*"]), [params]);

  const { data: categories = [], isLoading: isLoadingCategories } = useQuery({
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

  const tooDeep = segments.length > 2;
  const catalogMatch =
    !tooDeep && segments.length > 0
      ? findCategoryBySlug(categories, segments[0])
      : null;

  const serviceSlug = useMemo(() => {
    if (tooDeep || isLoadingCategories) return null;
    if (segments.length === 1) {
      return catalogMatch ? null : segments[0];
    }
    if (segments.length === 2 && catalogMatch) {
      return segments[1];
    }
    return null;
  }, [tooDeep, isLoadingCategories, segments, catalogMatch]);

  const {
    data: service,
    isLoading: isLoadingService,
    isError: isServiceError,
  } = useQuery({
    queryKey: ["catalog-service-by-slug", serviceSlug],
    queryFn: () => getServiceBySlug(serviceSlug as string),
    select: (item) => localizeCatalogItem(item, locale),
    enabled: Boolean(serviceSlug),
    retry: false,
  });

  if (tooDeep) return <NotFoundPage />;
  if (isLoadingCategories) return <CatalogRouteSkeleton />;

  if (segments.length === 0) {
    return <OrderCatalogPage categories={categories} catalog={null} />;
  }

  if (segments.length === 1 && catalogMatch) {
    return <OrderCatalogPage categories={categories} catalog={catalogMatch} />;
  }

  if (segments.length === 2 && !catalogMatch) {
    return <NotFoundPage />;
  }

  if (!serviceSlug || isLoadingService || (!service && !isServiceError)) {
    return <CatalogRouteSkeleton />;
  }

  if (isServiceError || !service) {
    return <NotFoundPage />;
  }

  if (segments.length === 2) {
    if (!catalogMatch || service.catalog_id !== catalogMatch.id) {
      return <NotFoundPage />;
    }
    return <ProductDetailPage service={service} catalog={catalogMatch} />;
  }

  if (service.catalog_id != null) {
    return <NotFoundPage />;
  }

  return <ProductDetailPage service={service} catalog={null} />;
};
