import { useTranslation } from "react-i18next"
import { getLocale, translate } from "@/i18n"
import { localizeCatalogItem } from "@/i18n/catalog";
import React, { useEffect, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  ShoppingBag,
} from "lucide-react";
import { ApiError } from "@/api/client";
import { getService as getCatalogService } from "@/api/endpoints/catalog";
import {
  getOperation,
  getPaymentById,
  getServiceById,
} from "@/api/endpoints/user";
import type { Operation, PaymentInvoice } from "@/api/types";
import { useAuth } from "@/hooks/use-auth";
import { useCopy } from "@/hooks/use-copy";
import { useIdemAlias } from "@/hooks/use-idem-alias";
import { useClientLayout } from "@/components/layout/AppLayout";
import {
  IdemResolveError,
  IdemResolveLoading,
} from "@/components/common/IdemResolveState";
import { Badge } from "@/components/ui/Badge/Badge";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs/Breadcrumbs";
import { Button } from "@/components/ui/Button/Button";
import { Skeleton } from "@/components/motion";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import {
  extractInstruction,
  extractOrderChips,
  extractSecretValue,
} from "@/lib/service-display";
import styles from "./OrderPage.module.scss";

const PAYMENT_TARGET_LABEL: Record<string, string> = {
  get balance() { return translate("modals:balanceTopUp") },
  get service() { return translate("profile:servicePurchase") },
  get renew() { return translate("profile:serviceRenewal") },
  get upgrade() { return translate("profile:serviceUpgrade") },
};

const PAYMENT_STATUS_LABEL: Record<string, string> = {
  get pending() { return translate("profile:awaitingPayment") },
  get paid() { return translate("profile:paid") },
  get review() { return translate("profile:inReview") },
  get refunding() { return translate("profile:moneyRefund") },
  get refunded() { return translate("profile:refundCompleted") },
  get failed() { return translate("profile:error") },
  get cancelled() { return translate("profile:cancelled") },
};

const SERVICE_STATUS_LABEL: Record<string, string> = {
  get pending() { return translate("profile:orderStatusCreating") },
  get provisioning() { return translate("profile:orderStatusProvisioning") },
  get active() { return translate("profile:orderStatusActive") },
  get frozen() { return translate("profile:orderStatusFrozen") },
  get stopped() { return translate("profile:orderStatusStopped") },
  get expired() { return translate("profile:orderStatusExpired") },
  get failed() { return translate("profile:error") },
  get cancelled() { return translate("profile:orderStatusCancelled") },
};

function isConvertedPayment(p: PaymentInvoice): boolean {
  return Boolean(
    p.base_amount != null &&
      p.base_currency &&
      p.base_currency.toUpperCase() !== p.currency.toUpperCase()
  );
}

function paymentStatusVariant(
  status: string
): "success" | "warning" | "danger" | "muted" | "default" {
  if (status === "paid") return "success";
  if (status === "pending" || status === "review" || status === "refunding") return "warning";
  if (status === "failed") return "danger";
  if (status === "cancelled" || status === "refunded") return "muted";
  return "default";
}

function serviceStatusVariant(
  status: string
): "success" | "warning" | "danger" | "muted" | "default" {
  if (status === "active") return "success";
  if (status === "pending" || status === "provisioning") return "warning";
  if (status === "failed") return "danger";
  if (["cancelled", "expired", "frozen", "stopped"].includes(status)) return "muted";
  return "default";
}

async function loadPayment(id: number): Promise<PaymentInvoice> {
  return getPaymentById(id);
}

function operationError(op: Operation | undefined): string | null {
  if (!op) return null;
  if (op.error_message) return op.error_message;
  if (op.error_code) return op.error_code;
  return null;
}

export const OrderPage: React.FC = () => {
  const { t: tr } = useTranslation()
  const [searchParams] = useSearchParams();
  const rawId = (searchParams.get("id") || "").trim();
  const hasIdParam = Boolean(rawId);
  const paymentId = /^\d+$/.test(rawId) ? Number(rawId) : null;
  const alias = useIdemAlias("order", hasIdParam);
  const { refreshUser } = useAuth();
  const { eventsConnected, showPayment } = useClientLayout();
  const { copy, copiedKey } = useCopy();
  const paidRef = useRef<number | null>(null);

  const paymentQuery = useQuery({
    queryKey: ["user-payment", paymentId],
    queryFn: () => loadPayment(paymentId as number),
    enabled: paymentId !== null && !alias.resolving,
    retry: false,
    refetchInterval: (q) => {
      const st = q.state.data?.status;
      if (st === "pending" || st === "refunding") {
        return eventsConnected ? 5000 : 3000;
      }
      return false;
    },
  });

  const payment = paymentQuery.data;
  const operationId = payment?.operation_id ?? null;
  const operationQuery = useQuery({
    queryKey: ["user-operation", operationId],
    queryFn: () => getOperation(operationId as number),
    enabled:
      typeof operationId === "number" &&
      payment !== undefined &&
      payment.status !== "paid" &&
      payment.status !== "refunded",
    retry: false,
    refetchInterval: (q) => {
      const st = q.state.data?.status;
      return st === "pending" || st === "processing"
        ? eventsConnected
          ? 5000
          : 2000
        : false;
    },
  });

  const linkedOrderId = payment?.user_svc_id ?? null;
  const serviceQuery = useQuery({
    queryKey: ["user-service", linkedOrderId],
    queryFn: () => getServiceById(linkedOrderId as number),
    enabled: typeof linkedOrderId === "number" && !alias.resolving,
    retry: false,
    refetchInterval: (q) => {
      const st = q.state.data?.status;
      return st === "pending" || st === "provisioning"
        ? eventsConnected
          ? 5000
          : 2000
        : false;
    },
  });

  const service = serviceQuery.data;
  const catalogServiceId = service?.service_id ?? null;
  const catalogQuery = useQuery({
    queryKey: ["catalog-service-detail", catalogServiceId],
    queryFn: async () => {
      try {
        return await getCatalogService(catalogServiceId as number);
      } catch {
        return null;
      }
    },
    enabled: typeof catalogServiceId === "number",
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!payment) return;
    if ((payment.status === "paid" || payment.status === "refunded") && paidRef.current !== payment.id) {
      paidRef.current = payment.id;
      void refreshUser();
    }
  }, [payment, refreshUser]);

  const serviceTitle = useMemo(() => {
    if (!service && !catalogQuery.data) return "";
    const name = service?.service_name || service?.name;
    const catalogSvc = catalogQuery.data;
    if (catalogSvc && (!name || name === catalogSvc.name)) {
      return localizeCatalogItem(catalogSvc, getLocale()).name;
    }
    return (
      name ||
      (service ? tr("profile:serviceNumber", { arg0: service.service_id }) : "")
    );
  }, [service, catalogQuery.data, tr]);

  if (alias.resolving) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <IdemResolveLoading />
        </div>
      </div>
    );
  }

  if (alias.error) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <IdemResolveError
            message={alias.error}
            fallbackTo="/profile/payments"
            fallbackLabel={tr("profile:toPayments")}
          />
        </div>
      </div>
    );
  }

  if (!rawId) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <IdemResolveError
            message={tr("profile:linkIsNotAPayment")}
            fallbackTo="/profile/payments"
            fallbackLabel={tr("profile:toPayments")}
          />
        </div>
      </div>
    );
  }

  if (paymentId === null) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <IdemResolveError
            message={tr("profile:invalidPaymentId")}
            fallbackTo="/profile/payments"
            fallbackLabel={tr("profile:toPayments")}
          />
        </div>
      </div>
    );
  }

  if (paymentQuery.isLoading) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <Skeleton height={44} width={220} rounded="md" />
          <Skeleton height={220} rounded="xl" />
          <Skeleton height={170} rounded="xl" />
        </div>
      </div>
    );
  }

  if (paymentQuery.isError || !payment) {
    const isNotFound =
      paymentQuery.error instanceof ApiError && paymentQuery.error.status === 404;
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <div className={styles.stateCard} role="alert">
            <AlertTriangle size={28} className={styles.errorIcon} />
            <h2 className={styles.stateTitle}>
              {isNotFound ? tr("profile:paymentNotFound") : tr("profile:failedToLoadPayment")}
            </h2>
            <p className={styles.stateText}>
              {isNotFound
                ? tr("profile:maybeOtherAccount")
                : tr("profile:checkConnectionRefresh")}
            </p>
            <div className={styles.stateActions}>
              <Button
                variant="gradient"
                size="md"
                onClick={() => void paymentQuery.refetch()}
              >
                {tr("common:retry")}
              </Button>
              <Link to="/profile/payments">
                <Button variant="secondary" size="md">
                  {tr("profile:toPayments")}
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const payable = Boolean(payment.payment_qr || payment.payment_url || payment.pay_url);
  const converted = isConvertedPayment(payment);
  const targetLabel =
    PAYMENT_TARGET_LABEL[payment.target] || payment.target || tr("profile:invoiceNumber", { arg0: payment.id });
  const pageTitle =
    payment.target === "balance"
      ? tr("modals:balanceTopUp")
      : serviceTitle || tr("profile:orderNumber", { arg0: payment.user_svc_id ?? payment.id });
  const opError = operationError(operationQuery.data);
  const hasLinkedProduct = Boolean(payment.user_svc_id);
  const productUnlocked =
    hasLinkedProduct &&
    ["paid", "refunding", "refunded"].includes(String(payment.status));
  const orderStatus = service ? String(service.status) : "";
  const productBusy = orderStatus === "pending" || orderStatus === "provisioning";
  const productActive = orderStatus === "active";
  const productFailed = orderStatus === "failed";

  let heroLabel = PAYMENT_STATUS_LABEL[payment.status] || payment.status;
  let heroVariant = paymentStatusVariant(String(payment.status));
  let heroHint: React.ReactNode = null;

  if (payment.status === "pending") {
    if (!payable) {
      heroLabel = tr("profile:creatingPaymentShort");
      heroVariant = "warning";
      heroHint = (
        <>
          <Loader2 size={16} className={styles.spin} />
          <span>{tr("profile:preparingPaymentLinkDots")}</span>
        </>
      );
    } else {
      heroLabel = tr("profile:awaitingPayment");
      heroVariant = "warning";
      heroHint = (
        <span>
          {tr("profile:ifAlreadyPaidLinkBelow")}
        </span>
      );
    }
  } else if (payment.status === "paid") {
    if (productUnlocked) {
      if (productBusy) {
        heroLabel = tr("profile:deliveringService");
        heroVariant = "warning";
        heroHint = (
          <>
            <Loader2 size={16} className={styles.spin} />
            <span>{tr("profile:paidCreatingProduct")}</span>
          </>
        );
      } else if (productActive) {
        heroLabel = tr("profile:done");
        heroVariant = "success";
        heroHint = (
          <>
            <CheckCircle2 size={16} />
            <span>{tr("profile:paidAndDelivered")}</span>
          </>
        );
      } else if (productFailed) {
        heroLabel = tr("profile:deliveryError");
        heroVariant = "danger";
        heroHint = (
          <>
            <AlertTriangle size={16} />
            <span>
              {service?.error ||
                tr("profile:deliveryFailedRefundAuto")}
            </span>
          </>
        );
      }
    } else {
      heroLabel = payment.target === "balance" ? tr("profile:balanceToppedUp") : tr("profile:paidAmount");
      heroVariant = "success";
      heroHint = (
        <>
          <CheckCircle2 size={16} />
          <span>{tr("profile:paymentSucceeded")}</span>
        </>
      );
    }
  } else if (payment.status === "review") {
    heroLabel = tr("profile:manualReview");
    heroVariant = "warning";
    heroHint = (
      <>
        <AlertTriangle size={16} />
        <span>
          {tr("profile:paymentNeedsManualReview")}
        </span>
      </>
    );
  } else if (payment.status === "failed" || payment.status === "cancelled") {
    heroHint = opError ? (
      <>
        <AlertTriangle size={16} />
        <span>{opError}</span>
      </>
    ) : (
      <span>
        {payment.status === "failed"
          ? tr("profile:paymentFailedTryNew")
          : tr("profile:paymentCancelledNoCharge")}
      </span>
    );
  } else if (payment.status === "refunding") {
    heroHint = <span>{tr("profile:refundBeingProcessed")}</span>;
  } else if (payment.status === "refunded") {
    heroHint = <span>{tr("profile:fundsReturned")}</span>;
  }

  const productValue = service
    ? extractSecretValue(service, false)
    : null;
  const productMessage =
    service?.public_data && typeof service.public_data.message === "string"
      ? service.public_data.message
      : null;
  const productChips = service ? extractOrderChips(service) : [];
  const productInstruction = service ? extractInstruction(service) : null;

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <Breadcrumbs
          ariaLabel={tr("common:navigation")}
          items={[
            { label: tr("common:home"), to: "/" },
            { label: tr("profile:account"), to: "/profile" },
            { label: tr("profile:payments"), to: "/profile/payments" },
            { label: tr("profile:paymentNumber", { arg0: payment.id }) },
          ]}
        />

        <section className={styles.heroCard}>
          <div className={styles.heroTop}>
            <div className={styles.heroTitleWrap}>
              <span className={styles.eyebrow}>
                <ShoppingBag size={13} />
                {tr("profile:orderPaymentHeading", { arg0: payment.id })}
              </span>
              <h1 className={styles.title}>{pageTitle}</h1>
              <div className={styles.heroMeta}>
                <span>{targetLabel}</span>
                <span>·</span>
                <span>{payment.provider}</span>
                <span>·</span>
                <span>{formatDateTime(payment.created_at)}</span>
              </div>
            </div>
            <Badge variant={heroVariant} size="md" dot={heroVariant === "success"}>
              {heroLabel}
            </Badge>
          </div>

          <div className={styles.heroBody}>
            <div className={styles.amountBlock}>
              <span className={styles.amountLabel}>
                {payment.status === "paid" || payment.status === "refunded"
                  ? tr("profile:paidAmount")
                  : payment.status === "failed" || payment.status === "cancelled"
                    ? tr("common:sum")
                    : tr("modals:toPay")}
              </span>
              <span className={styles.amountValue}>
                {converted && payment.base_amount != null && payment.base_currency
                  ? formatCurrency(payment.base_amount, payment.base_currency)
                  : formatCurrency(payment.amount, payment.currency)}
              </span>
              {converted && (
                <span className={styles.amountOriginal}>
                  ({formatCurrency(payment.amount, payment.currency)})
                </span>
              )}
            </div>

            {payable && payment.status === "pending" && (
              <button
                type="button"
                className={styles.payBtn}
                data-testid="order-pay-link"
                onClick={() => showPayment(payment, pageTitle)}
              >
                <CreditCard size={16} />
                <span>{tr("profile:goToPayment")}</span>
                <ExternalLink size={14} />
              </button>
            )}
          </div>

          {heroHint && (
            <div
              className={
                heroVariant === "danger"
                  ? `${styles.hintRow} ${styles.hintDanger}`
                  : heroVariant === "success"
                    ? `${styles.hintRow} ${styles.hintSuccess}`
                    : `${styles.hintRow}`
              }
            >
              {heroHint}
            </div>
          )}
        </section>

        <div className={styles.grid}>
          <section className={styles.card}>
            <div className={styles.cardHead}>
              <h2 className={styles.cardTitle}>{tr("profile:paymentDetails")}</h2>
              <Link
                to={`/profile/payments?id=${payment.id}`}
                className={styles.inlineLink}
              >
                {tr("profile:openInPayments")}
              </Link>
            </div>
            <dl className={styles.details}>
              <div className={styles.detailRow}>
                <dt>{tr("common:status")}</dt>
                <dd>
                  <Badge
                    variant={paymentStatusVariant(String(payment.status))}
                    size="sm"
                  >
                    {PAYMENT_STATUS_LABEL[payment.status] || payment.status}
                  </Badge>
                </dd>
              </div>
              <div className={styles.detailRow}>
                <dt>{tr("profile:provider")}</dt>
                <dd>{payment.provider}</dd>
              </div>
              <div className={styles.detailRow}>
                <dt>{tr("profile:purpose")}</dt>
                <dd>{targetLabel}</dd>
              </div>
              <div className={styles.detailRow}>
                <dt>{tr("profile:created")}</dt>
                <dd>{formatDateTime(payment.created_at)}</dd>
              </div>
              {payment.operation_id && (
                <div className={styles.detailRow}>
                  <dt>{tr("profile:operation")}</dt>
                  <dd>
                    {opError
                      ? `${payment.operation_id} · ${opError}`
                      : `#${payment.operation_id}`}
                  </dd>
                </div>
              )}
              {payment.status === "paid" && (
                <div className={styles.detailRow}>
                  <dt>{tr("common:sum")}</dt>
                  <dd>
                    {formatCurrency(payment.amount, payment.currency)}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {hasLinkedProduct && (
            <section className={styles.card}>
              <div className={styles.cardHead}>
                <h2 className={styles.cardTitle}>{tr("profile:orderProduct")}</h2>
                {payment.user_svc_id && (
                  <Link
                    to={`/profile/services?id=${payment.user_svc_id}`}
                    className={styles.inlineLink}
                  >
                    {tr("profile:servicePage")}
                  </Link>
                )}
              </div>

              {!productUnlocked ? (
                <div className={styles.lockedProduct}>
                  <div className={styles.lockedIconWrap}>
                    <Lock size={20} />
                  </div>
                  <p className={styles.lockedTitle}>{tr("profile:productAfterPayment")}</p>
                  <p className={styles.lockedText}>
                    {tr("profile:whenConfirmedDeliveryStarts")}
                  </p>
                </div>
              ) : serviceQuery.isLoading ? (
                <div className={styles.skeletonStack}>
                  <Skeleton height={28} width={180} rounded="md" />
                  <Skeleton height={64} rounded="md" />
                </div>
              ) : serviceQuery.isError || !service ? (
                <div className={styles.blockError}>
                  <AlertTriangle size={16} />
                  <span>{tr("profile:failedToLoadRelatedService")}</span>
                </div>
              ) : (
                <div className={styles.productBody}>
                  <div className={styles.productHead}>
                    <div className={styles.productTitleWrap}>
                      <span className={styles.productName}>
                        {serviceTitle || tr("profile:serviceNumber", { arg0: service.service_id })}
                      </span>
                      <span className={styles.productMeta}>
                        {tr("profile:order")}{service.id}
                        {service.expires_at
                          ? ` · ${tr("profile:untilDate", { arg0: formatDate(service.expires_at) })}`
                          : ""}
                      </span>
                    </div>
                    <Badge
                      variant={serviceStatusVariant(orderStatus)}
                      size="sm"
                    >
                      {SERVICE_STATUS_LABEL[orderStatus] || orderStatus}
                    </Badge>
                  </div>

                  {productBusy && (
                    <div className={`${styles.statusStrip} ${styles.statusStripWarning}`}>
                      <Loader2 size={16} className={styles.spin} />
                      <span>
                        {orderStatus === "provisioning"
                          ? tr("profile:settingUpAtProvider")
                          : tr("profile:creatingServiceDots")}
                      </span>
                    </div>
                  )}

                  {productFailed && (
                    <div className={`${styles.statusStrip} ${styles.statusStripDanger}`}>
                      <AlertTriangle size={16} />
                      <span>
                        {service.error ||
                          tr("profile:deliveryFailedRefundAuto")}
                      </span>
                    </div>
                  )}

                  {productChips.length > 0 && (
                    <div className={styles.chips}>
                      {productChips.map((chip, idx) => (
                        <span key={idx} className={styles.chip}>
                          {chip}
                        </span>
                      ))}
                    </div>
                  )}

                  {productActive && productValue && (
                    <div className={styles.keyBox}>
                      <div className={styles.keyLabel}>
                        <KeyRound size={14} />
                        <span>{tr("profile:yourData")}</span>
                      </div>
                      <code className={styles.keyValue}>{productValue}</code>
                      <button
                        type="button"
                        className={styles.copyBtn}
                        onClick={() => copy(productValue, `order-${payment.id}`)}
                      >
                        {copiedKey === `order-${payment.id}` ? (
                          <Check size={14} />
                        ) : (
                          <Copy size={14} />
                        )}
                        <span>
                          {copiedKey === `order-${payment.id}`
                            ? tr("common:copied")
                            : tr("common:copy")}
                        </span>
                      </button>
                    </div>
                  )}

                  {productActive && productMessage && (
                    <div className={styles.productMessage}>{productMessage}</div>
                  )}

                  {productActive && (
                    <div className={styles.productActions}>
                      <Link to={`/profile/services?id=${service.id}`}>
                        <Button variant="gradient" size="md">
                          {tr("profile:openService")}
                        </Button>
                      </Link>
                      {service.instructions_url ? (
                        <a
                          href={service.instructions_url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Button variant="secondary" size="md" icon={<BookOpen size={16} />}>
                            {tr("profile:usageInstructions")}
                          </Button>
                        </a>
                      ) : productInstruction && (
                        <span className={styles.hintText}>
                          {tr("profile:activationOnServicePage")}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {!hasLinkedProduct && payment.target === "balance" && (
            <section className={styles.card}>
              <div className={styles.cardHead}>
                <h2 className={styles.cardTitle}>{tr("modals:balanceTOPUP")}</h2>
              </div>
              <p className={styles.balanceNote}>
                {payment.status === "paid"
                  ? tr("profile:fundsCreditedSeeHeader")
                  : tr("profile:fundsAfterConfirmation")}
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
