import { translate } from "@/i18n"
import { useTranslation } from "react-i18next"
import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";
import { ApiError } from "@/api/client";
import { cancelInvoice } from "@/api/endpoints/purchases";
import { getInvoices } from "@/api/endpoints/user";
import { useClientLayout } from "@/components/layout/AppLayout";
import type { PaymentInvoice } from "@/api/types";
import { useIsMobile } from "@/hooks/use-media-query";
import { useInfiniteSentinel } from "@/hooks/use-infinite-sentinel";
import { paymentTitle } from "@/components/modals/PaymentModal";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/Badge/Badge";
import { Button } from "@/components/ui/Button/Button";
import { Modal } from "@/components/ui/Modal/Modal";
import { Pagination } from "@/components/ui/Pagination/Pagination";
import { Skeleton } from "@/components/motion";
import { ShoppingBag, ExternalLink, Info, Loader2 } from "lucide-react";
import styles from "./PurchasesTab.module.scss";

export interface PurchasesTabProps {
  defaultCurrency: string;
}

const PAGE_SIZE = 8;
const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

const pageVariants = {
  enter: (direction: number) => ({
    x: direction >= 0 ? 18 : -18,
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? -18 : 18,
    opacity: 0,
  }),
};

const STATUS_META: Record<
  string,
  { label: string; variant: "success" | "warning" | "danger" | "muted" }
> = {
  paid: { get label() { return translate("profile:paid") }, variant: "success" },
  succeeded: { get label() { return translate("profile:paid") }, variant: "success" },
  pending: { get label() { return translate("profile:awaitingPayment") }, variant: "warning" },
  wait: { get label() { return translate("profile:processing") }, variant: "warning" },
  review: { get label() { return translate("profile:underReview") }, variant: "warning" },
  refunding: { get label() { return translate("common:refundInProgress") }, variant: "muted" },
  refunded: { get label() { return translate("profile:refund") }, variant: "muted" },
  failed: { get label() { return translate("profile:error") }, variant: "danger" },
  cancelled: { get label() { return translate("profile:cancelled") }, variant: "muted" },
  expired: { get label() { return translate("profile:expired") }, variant: "muted" },
};

// 这几种状态需要向用户解释接下来会怎样。
const DETAIL_STATUSES = new Set(["wait", "review", "failed", "refunding"]);

function parsePositivePage(raw: string | null): number {
  const n = Number.parseInt(raw || "1", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

function isConvertedPayment(p: PaymentInvoice): boolean {
  return Boolean(
    p.base_amount != null &&
      p.base_currency &&
      p.base_currency.toUpperCase() !== p.currency.toUpperCase()
  );
}

export const PurchasesTab: React.FC<PurchasesTabProps> = ({ defaultCurrency }) => {
  const { eventsConnected, showPayment } = useClientLayout()
  const { t: tr } = useTranslation()
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePositivePage(searchParams.get("page"));
  const [pageDirection, setPageDirection] = useState(1);
  // 用户取消的订单默认不显示。
  const [showCancelled, setShowCancelled] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<PaymentInvoice | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const qc = useQueryClient();

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    try {
      setCancelling(true);
      await cancelInvoice(cancelTarget.id);
      toast.success(tr("common:invoiceCancelled"));
      setCancelTarget(null);
      await qc.invalidateQueries({ queryKey: ["user-purchases"] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : tr("profile:couldNotCancelTheInvoice"));
    } finally {
      setCancelling(false);
    }
  };

  // Mobile: paginated query
  const mobileQuery = useQuery({
    queryKey: ["user-purchases", "mobile-page", page, showCancelled],
    enabled: isMobile,
    queryFn: async () => {
      try {
        return await getInvoices({
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
          hide_cancelled: !showCancelled,
        });
      } catch {
        return { items: [], total: 0, limit: PAGE_SIZE, offset: 0, has_more: false };
      }
    },
    placeholderData: keepPreviousData,
  });

  // Desktop: dynamic batch infinite scroll
  const infiniteQuery = useInfiniteQuery({
    queryKey: ["user-purchases", "infinite", showCancelled],
    enabled: !isMobile,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      try {
        return await getInvoices({
          limit: PAGE_SIZE,
          offset: pageParam,
          hide_cancelled: !showCancelled,
        });
      } catch {
        return { items: [], total: 0, limit: PAGE_SIZE, offset: pageParam, has_more: false };
      }
    },
    getNextPageParam: (lastPage) =>
      lastPage.has_more ? lastPage.offset + lastPage.items.length : undefined,
  });

  const sentinelRef = useInfiniteSentinel({
    enabled: !isMobile,
    hasNextPage: infiniteQuery.hasNextPage,
    isFetchingNextPage: infiniteQuery.isFetchingNextPage,
    onLoadMore: () => {
      void infiniteQuery.fetchNextPage();
    },
  });

  const desktopBatches = useMemo(
    () => (infiniteQuery.data?.pages ?? []).map((p) => p.items || []),
    [infiniteQuery.data]
  );

  const visiblePurchases = useMemo(() => {
    if (isMobile) return mobileQuery.data?.items ?? [];
    return desktopBatches.flat();
  }, [isMobile, mobileQuery.data, desktopBatches]);

  const hasPending = useMemo(() => {
    return visiblePurchases.some((p) => p.status === "pending" || p.status === "wait");
  }, [visiblePurchases]);

  useEffect(() => {
    if (!hasPending) return;
    const interval = setInterval(() => {
      if (isMobile) {
        void mobileQuery.refetch();
      } else {
        void infiniteQuery.refetch();
      }
    }, eventsConnected ? 30000 : 5000);
    return () => clearInterval(interval);
  }, [hasPending, isMobile, mobileQuery, infiniteQuery, eventsConnected]);

  const total = isMobile
    ? (mobileQuery.data?.total ?? visiblePurchases.length)
    : (infiniteQuery.data?.pages?.[0]?.total ?? visiblePurchases.length);

  const isLoading = isMobile ? mobileQuery.isLoading : infiniteQuery.isLoading;

  const handlePageChange = (nextPage: number) => {
    setPageDirection(nextPage >= page ? 1 : -1);
    const next = new URLSearchParams(searchParams);
    if (nextPage > 1) {
      next.set("page", String(nextPage));
    } else {
      next.delete("page");
    }
    setSearchParams(next, { replace: true });
  };

  const renderPurchaseRow = (p: PaymentInvoice) => {
    const meta = STATUS_META[p.status] || {
      label: p.status,
      variant: "muted" as const,
    };
    const targetLabel = paymentTitle(p);
    const payable = Boolean(p.payment_qr || p.payment_url || p.pay_url);
    const cur = p.currency || defaultCurrency;
    const converted = isConvertedPayment(p);

    return (
      <div key={p.id} className={styles.row}>
        <div className={styles.rowLeft}>
          <span className={styles.rowTitle}>{targetLabel}</span>
          <div className={styles.rowMeta}>
            <span>#{p.id}</span>
            <span>·</span>
            <span>{p.provider}</span>
            <span>·</span>
            <span>{formatDateTime(p.created_at)}</span>
          </div>
        </div>

        <div className={styles.rowRight}>
          {converted && p.base_amount != null && p.base_currency ? (
            <div className={styles.amountGroup}>
              <span className={styles.amount}>
                {formatCurrency(p.base_amount, p.base_currency)}
              </span>
              <span className={styles.amountOriginal}>
                ({formatCurrency(p.amount, cur)})
              </span>
            </div>
          ) : (
            <span className={styles.amount}>{formatCurrency(p.amount, cur)}</span>
          )}
          <div className={styles.statusActions}>
            <Badge variant={meta.variant} size="sm" dot={meta.variant === "success"}>
              {meta.label}
            </Badge>
            {p.status === "pending" && (
              <button
                type="button"
                className={styles.cancelLink}
                onClick={() => setCancelTarget(p)}
              >{tr("profile:cancel")}</button>
            )}
            {p.status === "pending" && payable && (
              <button
                type="button"
                className={styles.payLink}
                title={tr("profile:goToPayment")}
                onClick={() => showPayment(p, targetLabel)}
              >
                <span>{tr("profile:pay")}</span>
                <ExternalLink size={12} />
              </button>
            )}
            {DETAIL_STATUSES.has(p.status) && (
              <button
                type="button"
                className={styles.payLink}
                onClick={() => showPayment(p, targetLabel)}
              >
                <span>{tr("profile:details")}</span>
                <Info size={12} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className={styles.sectionCard}>
      <div className={styles.sectionHeadRow}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>{tr("profile:purchaseHISTORY")}</h2>
          <p className={styles.sectionSubtitle}>{tr("profile:allYourBalanceTopUpsAndDirectOrder")}</p>
        </div>
        <button
          type="button"
          className={styles.filterToggle}
          aria-pressed={showCancelled}
          onClick={() => {
            setShowCancelled((v) => !v);
            if (page !== 1) handlePageChange(1);
          }}
        >
          {showCancelled ? tr("profile:hideCancelled") : tr("profile:showCancelled")}
        </button>
      </div>

      {isLoading ? (
        <div className={styles.loadingList}>
          <Skeleton height={64} rounded="md" />
          <Skeleton height={64} rounded="md" />
          <Skeleton height={64} rounded="md" />
        </div>
      ) : visiblePurchases.length === 0 ? (
        <div className={styles.emptyBlock}>
          <div className={styles.emptyIconWrap}>
            <ShoppingBag size={26} />
          </div>
          <h3 className={styles.emptyTitle}>{tr("profile:purchaseHistoryIsEmpty")}</h3>
          <p className={styles.emptySubtitle}>{tr("profile:allYourPaymentsBillsAndBalanceTopUps")}</p>
        </div>
      ) : isMobile ? (
        <>
          <AnimatePresence mode="wait" custom={pageDirection}>
            <motion.div
              key={page}
              custom={pageDirection}
              variants={pageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className={styles.list}
            >
              {visiblePurchases.map(renderPurchaseRow)}
            </motion.div>
          </AnimatePresence>

          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={handlePageChange}
            disabled={mobileQuery.isFetching}
          />
        </>
      ) : (
        <div className={styles.list}>
          {desktopBatches.map((batch, batchIdx) => (
            <motion.div
              key={`purchases-batch-${batchIdx}`}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
              className={styles.batchGroup}
            >
              {batch.map(renderPurchaseRow)}
            </motion.div>
          ))}

          {infiniteQuery.hasNextPage && (
            <div ref={sentinelRef} className={styles.loadMoreSentinel}>
              {infiniteQuery.isFetchingNextPage && (
                <div className={styles.loadingBatchPill}>
                  <Loader2 size={15} className={styles.spinIcon} />
                  <span>{tr("profile:loadingMorePayments")}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <Modal
        isOpen={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title={tr("profile:cancelINVOICE")}
        subtitle={cancelTarget ? tr("common:invoice", { arg0: paymentTitle(cancelTarget), arg1: cancelTarget.id }) : undefined}
        maxWidth={400}
      >
        <p className={styles.cancelText}>{tr("profile:thisInvoiceWillNoLongerAcceptPaymentsIf")}</p>
        <div className={styles.cancelActions}>
          <Button variant="ghost" onClick={() => setCancelTarget(null)}>{tr("profile:no")}</Button>
          <Button variant="danger" loading={cancelling} onClick={confirmCancel}>{tr("profile:cancelInvoice")}</Button>
        </div>
      </Modal>
    </section>
  );
};
