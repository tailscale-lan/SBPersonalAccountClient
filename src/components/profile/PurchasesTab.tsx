import { translate } from "@/i18n"
import { useTranslation } from "react-i18next"
import React, { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";
import { ApiError } from "@/api/client";
import { getService as getCatalogService } from "@/api/endpoints/catalog";
import { cancelInvoice } from "@/api/endpoints/purchases";
import { getInvoices, getPaymentById, getServiceById } from "@/api/endpoints/user";
import { useClientLayout } from "@/components/layout/AppLayout";
import type { PaymentInvoice } from "@/api/types";
import { useIdemAlias } from "@/hooks/use-idem-alias";
import { useIsMobile } from "@/hooks/use-media-query";
import { useInfiniteSentinel } from "@/hooks/use-infinite-sentinel";
import { paymentTitle } from "@/components/modals/PaymentModal";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/Badge/Badge";
import { Button } from "@/components/ui/Button/Button";
import { Modal } from "@/components/ui/Modal/Modal";
import { Pagination } from "@/components/ui/Pagination/Pagination";
import { Skeleton } from "@/components/motion";
import {
  IdemResolveError,
  IdemResolveLoading,
} from "@/components/common/IdemResolveState";
import { ShoppingBag, ExternalLink, Loader2, ArrowRight, AlertTriangle } from "lucide-react";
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

const LINKED_SERVICE_STATUS: Record<
  string,
  { label: string; variant: "success" | "warning" | "danger" | "muted" }
> = {
  active: { get label() { return translate("profile:orderStatusActive") }, variant: "success" },
  delivered: { get label() { return translate("profile:orderStatusIssued") }, variant: "success" },
  pending: { get label() { return translate("profile:orderStatusCreating") }, variant: "warning" },
  provisioning: { get label() { return translate("profile:orderStatusProvisioning") }, variant: "warning" },
  frozen: { get label() { return translate("profile:orderStatusFrozen") }, variant: "muted" },
  stopped: { get label() { return translate("profile:orderStatusStopped") }, variant: "muted" },
  expired: { get label() { return translate("profile:orderStatusExpired") }, variant: "muted" },
  failed: { get label() { return translate("profile:error") }, variant: "danger" },
  cancelled: { get label() { return translate("profile:orderStatusCancelled") }, variant: "muted" },
};

export const PurchasesTab: React.FC<PurchasesTabProps> = ({ defaultCurrency }) => {
  const { eventsConnected, showPayment } = useClientLayout()
  const { t: tr } = useTranslation()
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parsePositivePage(searchParams.get("page"));
  const rawIdParam = (searchParams.get("id") || "").trim();
  const selectedPaymentId = /^\d+$/.test(rawIdParam) ? Number(rawIdParam) : null;
  const alias = useIdemAlias("payments", Boolean(rawIdParam));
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

  const detailPaymentQuery = useQuery({
    queryKey: ["user-payment", selectedPaymentId],
    queryFn: () => getPaymentById(selectedPaymentId as number),
    enabled: selectedPaymentId !== null && !alias.resolving,
    retry: false,
    refetchInterval: (q) => {
      const st = q.state.data?.status;
      return st === "pending" || st === "refunding"
        ? eventsConnected
          ? 5000
          : 3000
        : false;
    },
  });
  const detailPayment = detailPaymentQuery.data;
  const linkedServiceId = detailPayment?.user_svc_id ?? null;
  const linkedServiceQuery = useQuery({
    queryKey: ["user-service", linkedServiceId],
    queryFn: () => getServiceById(linkedServiceId as number),
    enabled: typeof linkedServiceId === "number" && selectedPaymentId !== null,
    retry: false,
    refetchInterval: (q) => {
      const st = q.state.data?.status;
      return st === "pending" || st === "provisioning"
        ? eventsConnected
          ? 5000
          : 3000
        : false;
    },
  });
  const linkedService = linkedServiceQuery.data;
  const linkedCatalogId = linkedService?.service_id ?? null;
  const linkedCatalogQuery = useQuery({
    queryKey: ["catalog-service-detail", linkedCatalogId],
    queryFn: async () => {
      try {
        return await getCatalogService(linkedCatalogId as number);
      } catch {
        return null;
      }
    },
    enabled: typeof linkedCatalogId === "number",
    staleTime: 60_000,
  });

  const total = isMobile
    ? (mobileQuery.data?.total ?? visiblePurchases.length)
    : (infiniteQuery.data?.pages?.[0]?.total ?? visiblePurchases.length);

  const isLoading = isMobile ? mobileQuery.isLoading : infiniteQuery.isLoading;

  const openPaymentModal = (paymentId: number) => {
    const next = new URLSearchParams(searchParams);
    next.set("id", String(paymentId));
    setSearchParams(next, { replace: true });
  };

  const closePaymentModal = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("id");
    setSearchParams(next, { replace: true });
  };

  if (alias.resolving) {
    return <IdemResolveLoading />;
  }

  if (alias.error) {
    return (
      <IdemResolveError
        message={alias.error}
        fallbackTo="/profile/payments"
        fallbackLabel={tr("profile:toPayments")}
      />
    );
  }

  const linkedServiceTitle =
    linkedService?.service_name ||
    linkedService?.name ||
    linkedCatalogQuery.data?.name ||
    (linkedService ? tr("profile:serviceNumber", { arg0: linkedService.service_id }) : "");
  const linkedServiceStatus = linkedService
    ? LINKED_SERVICE_STATUS[String(linkedService.status)] || {
        label: String(linkedService.status),
        variant: "muted" as const,
      }
    : null;
  const detailPayable = Boolean(
    detailPayment?.payment_qr || detailPayment?.payment_url || detailPayment?.pay_url
  );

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
      <div
        key={p.id}
        className={`${styles.row} ${styles.rowClickable}`}
        role="button"
        tabIndex={0}
        onClick={() => openPaymentModal(p.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openPaymentModal(p.id);
          }
        }}
        aria-label={tr("profile:openPaymentNumber", { arg0: p.id })}
      >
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
                onClick={(e) => {
                  e.stopPropagation();
                  setCancelTarget(p);
                }}
              >{tr("profile:cancel")}</button>
            )}
            {p.status === "pending" && payable && (
              <button
                type="button"
                className={styles.payLink}
                title={tr("profile:goToPayment")}
                onClick={(e) => {
                  e.stopPropagation();
                  showPayment(p, targetLabel);
                }}
              >
                <span>{tr("profile:pay")}</span>
                <ExternalLink size={12} />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
    <section className={styles.sectionCard}>
      <div className={styles.sectionHeadRow}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>{tr("profile:paymentHistory")}</h2>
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
          <h3 className={styles.emptyTitle}>{tr("profile:paymentHistoryEmpty")}</h3>
          <p className={styles.emptySubtitle}>
            {tr("profile:allYourPaymentsBillsAndBalanceTopUps")}
          </p>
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

    <Modal
      isOpen={selectedPaymentId !== null && !alias.resolving && !alias.error}
      onClose={closePaymentModal}
      title={tr("profile:paymentNumber", { arg0: selectedPaymentId ?? "" })}
      subtitle={
        detailPayment
          ? detailPayment.description ||
            (detailPayment.target === "balance"
              ? tr("modals:balanceTopUp")
              : detailPayment.user_svc_id
                ? tr("profile:orderPaymentNumber", { arg0: detailPayment.user_svc_id })
                : tr("profile:invoiceNumber", { arg0: detailPayment.id }))
          : undefined
      }
      maxWidth={620}
      variant="sheet"
    >
      {selectedPaymentId !== null && (
        <div className={styles.detailModal}>
          {detailPaymentQuery.isLoading ? (
            <div className={styles.detailSkeleton}>
              <Skeleton height={44} rounded="md" />
              <Skeleton height={120} rounded="md" />
            </div>
          ) : detailPaymentQuery.isError || !detailPayment ? (
            <div className={styles.detailError} role="alert">
              <AlertTriangle size={18} />
              <span>
                {detailPaymentQuery.error instanceof Error
                  ? detailPaymentQuery.error.message
                  : tr("profile:failedToLoadPayment")}
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void detailPaymentQuery.refetch()}
              >
                {tr("common:retry")}
              </Button>
            </div>
          ) : (
            <>
              {(() => {
                const meta = STATUS_META[detailPayment.status] || {
                  label: detailPayment.status,
                  variant: "muted" as const,
                };
                const cur = detailPayment.currency || defaultCurrency;
                const converted = isConvertedPayment(detailPayment);
                return (
                  <>
                    <div className={styles.detailTop}>
                      <div className={styles.detailAmountWrap}>
                        <span className={styles.detailAmountLabel}>
                          {detailPayment.status === "paid" ? tr("profile:paidAmount") : tr("common:sum")}
                        </span>
                        <span className={styles.detailAmount}>
                          {converted &&
                          detailPayment.base_amount != null &&
                          detailPayment.base_currency
                            ? formatCurrency(
                                detailPayment.base_amount,
                                detailPayment.base_currency
                              )
                            : formatCurrency(detailPayment.amount, cur)}
                        </span>
                        {converted && (
                          <span className={styles.amountOriginal}>
                            ({formatCurrency(detailPayment.amount, cur)})
                          </span>
                        )}
                      </div>
                      <Badge
                        variant={meta.variant}
                        size="sm"
                        dot={meta.variant === "success"}
                      >
                        {meta.label}
                      </Badge>
                    </div>

                    {detailPayment.status === "pending" && (
                      <div className={styles.detailNotice}>
                        {detailPayable ? (
                          <>
                            <span>
                              {tr("profile:ifAlreadyPaidAutoUpdate")}
                            </span>
                            <button
                              type="button"
                              className={styles.payLink}
                              onClick={() => showPayment(detailPayment)}
                            >
                              <span>{tr("profile:goToPayment")}</span>
                              <ExternalLink size={12} />
                            </button>
                          </>
                        ) : (
                          <>
                            <Loader2 size={15} className={styles.spinIcon} />
                            <span>{tr("profile:preparingPaymentLinkDots")}</span>
                          </>
                        )}
                      </div>
                    )}

                    <dl className={styles.detailList}>
                      <div>
                        <dt>{tr("profile:provider")}</dt>
                        <dd>{detailPayment.provider}</dd>
                      </div>
                      <div>
                        <dt>{tr("profile:purpose")}</dt>
                        <dd>
                          {detailPayment.target === "balance"
                            ? tr("modals:balanceTopUp")
                            : detailPayment.target === "renew"
                              ? tr("profile:serviceRenewal")
                              : detailPayment.target === "upgrade"
                                ? tr("profile:serviceUpgrade")
                                : tr("profile:servicePurchase")}
                        </dd>
                      </div>
                      <div>
                        <dt>{tr("profile:created")}</dt>
                        <dd>{formatDateTime(detailPayment.created_at)}</dd>
                      </div>
                      {detailPayment.operation_id && (
                        <div>
                          <dt>{tr("profile:operation")}</dt>
                          <dd>#{detailPayment.operation_id}</dd>
                        </div>
                      )}
                    </dl>

                    {detailPayment.user_svc_id && (
                      <div className={styles.linkedBlock}>
                        <div className={styles.linkedHead}>
                          <span className={styles.linkedTitle}>{tr("profile:relatedService")}</span>
                          {detailPayment.user_svc_id && (
                            <Link
                              to={`/profile/order?id=${detailPayment.id}`}
                              className={styles.orderLink}
                              onClick={closePaymentModal}
                            >
                              <span>{tr("profile:orderPage")}</span>
                              <ArrowRight size={13} />
                            </Link>
                          )}
                        </div>

                        {linkedServiceQuery.isLoading ? (
                          <Skeleton height={56} rounded="md" />
                        ) : linkedServiceQuery.isError || !linkedService ? (
                          <div className={styles.detailError}>
                            <span>{tr("profile:failedToLoadRelatedService")}</span>
                          </div>
                        ) : (
                          <div className={styles.linkedRow}>
                            <div className={styles.linkedInfo}>
                              <span className={styles.linkedName}>
                                {linkedServiceTitle}
                              </span>
                              <span className={styles.linkedMeta}>
                                {tr("profile:order")}{linkedService.id}
                              </span>
                            </div>
                            <div className={styles.linkedActions}>
                              {linkedServiceStatus && (
                                <Badge
                                  variant={linkedServiceStatus.variant}
                                  size="sm"
                                >
                                  {linkedServiceStatus.label}
                                </Badge>
                              )}
                              <Link
                                to={`/profile/services?id=${linkedService.id}`}
                                className={styles.orderLink}
                                onClick={closePaymentModal}
                              >
                                {tr("common:open")}
                              </Link>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}
            </>
          )}
        </div>
      )}
    </Modal>
    </>
  );
};
