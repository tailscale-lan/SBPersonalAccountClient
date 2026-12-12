import { useTranslation } from "react-i18next"
import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Modal } from "@/components/ui/Modal/Modal";
import { Button } from "@/components/ui/Button/Button";
import type { PaymentProvider } from "@/api/types";
import { formatCurrency } from "@/lib/format";
import { getProviderFeeInfo, groupPaymentProviders, providerAllowsAmount } from "@/lib/payment-providers";
import {
  ChevronDown,
  CreditCard,
  Info,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import clsx from "clsx";
import styles from "./OrderCheckoutModal.module.scss";

export interface OrderCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  serviceName: string;
  serviceSubtitle?: string;
  thumbnailUrl?: string | null;
  currency: string;
  basePrice: number;
  promoCode?: string;
  promoDiscount: number;
  userBalance: number;
  bonusBalance: number;
  providers: PaymentProvider[];
  isSubmitting: boolean;
  submittingText?: string;
  onOpenTopUp: () => void;
  onConfirm: (selectedMethod: string, paymentCurrency?: string) => Promise<void> | void;
  allowBonus?: boolean;
  fullBonusOnly?: boolean;
  /** 插件的表单小组件（如人机验证），见 usePluginForm。 */
  pluginSlot?: React.ReactNode;
  pluginReady?: boolean;
}

export const OrderCheckoutModal: React.FC<OrderCheckoutModalProps> = ({
  isOpen,
  onClose,
  serviceName,
  serviceSubtitle,
  thumbnailUrl,
  currency,
  basePrice,
  promoCode,
  promoDiscount,
  userBalance,
  bonusBalance,
  providers,
  isSubmitting,
  submittingText,
  onOpenTopUp,
  onConfirm,
  allowBonus = true,
  fullBonusOnly = false,
  pluginSlot,
  pluginReady = true,
}) => {
  const { t: tr } = useTranslation()
  const netAfterPromo = Math.max(0, basePrice - promoDiscount);

  // 超出单笔限额的支付方式不提供，免得下单后才被网关拒绝。
  const { sorted: sortedProviders, featured: featuredProviders, others: otherProviders } = useMemo(
    () => groupPaymentProviders(providers.filter((p) => providerAllowsAmount(p, netAfterPromo))),
    [providers, netAfterPromo]
  );

  const primaryProvider = featuredProviders[0] || null;

  // Determine bonus eligibility and amount that will actually be deducted
  const canUseBonus = allowBonus && (!fullBonusOnly || bonusBalance >= netAfterPromo);

  // Can pay from balance?
  const canPayFromBalance = canUseBonus
    ? (bonusBalance >= netAfterPromo || (userBalance + (fullBonusOnly ? 0 : bonusBalance) >= netAfterPromo))
    : (userBalance >= netAfterPromo);

  const defaultMethod = useMemo(() => {
    if (canPayFromBalance) return "balance";
    if (primaryProvider) return primaryProvider.slug;
    return "balance";
  }, [canPayFromBalance, primaryProvider]);

  const [selectedMethod, setSelectedMethod] = useState<string>(defaultMethod);
  const [othersExpanded, setOthersExpanded] = useState(false);

  // Keep valid selection when balance or provider list changes before manual choice
  const activeMethod = useMemo(() => {
    if (selectedMethod === "balance") return "balance";
    if (sortedProviders.some((p) => p.slug === selectedMethod)) return selectedMethod;
    return defaultMethod;
  }, [selectedMethod, sortedProviders, defaultMethod]);

  const selectedProvider = useMemo(
    () => sortedProviders.find((p) => p.slug === activeMethod),
    [sortedProviders, activeMethod]
  );

  const isBalanceSelected = activeMethod === "balance";

  const effectivePaymentCurrency = useMemo(() => {
    if (isBalanceSelected || !selectedProvider) return currency;
    const provCurrencies = [
      selectedProvider.currency,
      ...(selectedProvider.available_currencies || selectedProvider.currencies || []),
    ]
      .filter(Boolean)
      .map((c) => c.toUpperCase());
    if (provCurrencies.includes(currency.toUpperCase())) {
      return currency.toUpperCase();
    }
    return selectedProvider.currency ? selectedProvider.currency.toUpperCase() : currency.toUpperCase();
  }, [isBalanceSelected, selectedProvider, currency]);

  const isConverted = !isBalanceSelected && effectivePaymentCurrency !== currency.toUpperCase();
  const rateToBase = useMemo(() => {
    if (!isConverted || !selectedProvider) return 1;
    return Number(selectedProvider.fx_rates?.[effectivePaymentCurrency] || 1);
  }, [isConverted, selectedProvider, effectivePaymentCurrency]);

  const feeInfo = isBalanceSelected
    ? { hasFee: false, percent: 0 }
    : getProviderFeeInfo(selectedProvider);

  const feeAmount = feeInfo.hasFee
    ? Math.round(netAfterPromo * (feeInfo.percent / 100) * 100) / 100
    : 0;

  const bonusUsedOnBalance = isBalanceSelected && canUseBonus
    ? (fullBonusOnly
        ? (bonusBalance >= netAfterPromo ? netAfterPromo : 0)
        : Math.min(bonusBalance, netAfterPromo))
    : 0;
  const mainUsedOnBalance = isBalanceSelected
    ? Math.max(0, netAfterPromo - bonusUsedOnBalance)
    : 0;

  const payableAmount = isBalanceSelected
    ? mainUsedOnBalance
    : netAfterPromo + feeAmount;

  const convertedPayableAmount = useMemo(() => {
    if (!isConverted || rateToBase <= 0) return payableAmount;
    return Number((payableAmount / rateToBase).toFixed(2));
  }, [isConverted, rateToBase, payableAmount]);

  const maxUsableBonus = canUseBonus
    ? (fullBonusOnly ? (bonusBalance >= netAfterPromo ? netAfterPromo : 0) : Math.min(bonusBalance, netAfterPromo))
    : 0;

  const renderProviderIcon = (p: PaymentProvider, size: "md" | "sm" = "md") => {
    if (p.icon_url) {
      return (
        <img
          src={p.icon_url}
          alt={p.title || p.slug}
          className={size === "sm" ? styles.miniProviderImg : styles.providerImg}
        />
      );
    }
    return (
      <span className={size === "sm" ? styles.miniProviderFallback : styles.providerFallback}>
        <CreditCard size={size === "sm" ? 12 : 15} />
      </span>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth={840}
      showCloseButton={false}
      variant="sheet"
      className={styles.checkoutModalRoot}
    >
      <div className={styles.splitGrid}>
        {/* Left Column: Payment Methods */}
        <div className={styles.leftCol} data-lenis-prevent data-lenis-prevent-wheel>
          <div className={styles.leftHeader}>
            <h2 className={styles.modalTitle}>{tr("modals:orderPAYMENT")}</h2>
          </div>

          <div className={styles.methodsStack}>
            {/* Featured Recommended Providers */}
            {featuredProviders.map((provider) => {
              const f = getProviderFeeInfo(provider);
              return (
                <button
                  key={provider.slug}
                  type="button"
                  className={clsx(
                    styles.methodCard,
                    provider.is_recommended && styles.featuredCard,
                    activeMethod === provider.slug && styles.methodSelected
                  )}
                  onClick={() => setSelectedMethod(provider.slug)}
                >
                  {provider.is_recommended && (
                    <span className={styles.recommendedPill}>{tr("modals:recommended")}</span>
                  )}

                  <span className={styles.radioDot}>
                    {activeMethod === provider.slug && <span className={styles.innerDot} />}
                  </span>

                  <div className={styles.methodMain}>
                    <span className={styles.methodTitle}>
                      {provider.title || provider.name || provider.slug}
                    </span>
                    <div className={styles.iconStrip}>
                      {renderProviderIcon(provider)}
                      <span className={styles.currencyLabel}>{provider.currency}</span>
                    </div>
                  </div>

                  <span className={clsx(styles.feeBadge, f.hasFee ? styles.feeWarn : styles.feeFree)}>
                    {f.hasFee ? `+${f.percent} %` : tr("modals:noFee")}
                  </span>
                </button>
              );
            })}

            {/* Balance + Bonus Option */}
            {(canPayFromBalance || (allowBonus ? userBalance + bonusBalance > 0 : userBalance > 0)) && (
              <button
                type="button"
                className={clsx(
                  styles.methodCard,
                  activeMethod === "balance" && styles.methodSelected,
                  !canPayFromBalance && styles.methodDisabledHint
                )}
                onClick={() => {
                  if (canPayFromBalance) {
                    setSelectedMethod("balance");
                  } else {
                    onClose();
                    onOpenTopUp();
                  }
                }}
              >
                <span className={styles.radioDot}>
                  {activeMethod === "balance" && <span className={styles.innerDot} />}
                </span>

                <span className={styles.balanceIconBadge}>
                  <Wallet size={16} />
                </span>

                <div className={styles.methodMain}>
                  <span className={styles.methodTitle}>
                    {allowBonus ? tr("modals:balanceAndBonuses") : tr("modals:mainBalance")}
                  </span>
                  <span className={styles.methodSubtext}>
                    {!allowBonus
                      ? canPayFromBalance
                        ? tr("modals:available", { arg0: formatCurrency(userBalance, currency) })
                        : tr("modals:shortTopUp", { arg0: formatCurrency(netAfterPromo - userBalance, currency) })
                      : fullBonusOnly
                        ? bonusBalance >= netAfterPromo
                          ? tr("modals:willBePaidWithBonuses100", { arg0: formatCurrency(netAfterPromo, currency) })
                          : userBalance >= netAfterPromo
                            ? tr("modals:willBeDebitedFromBalance", { arg0: formatCurrency(netAfterPromo, currency) })
                            : tr("modals:shortOnBalance100BonusesRequired", { arg0: formatCurrency(netAfterPromo - userBalance, currency) })
                        : canPayFromBalance
                          ? bonusUsedOnBalance > 0 || bonusBalance > 0
                            ? tr("modals:willBePaidWithBonuses", { arg0: formatCurrency(maxUsableBonus, currency) })
                            : tr("modals:available", { arg0: formatCurrency(userBalance + bonusBalance, currency) })
                          : tr("modals:shortTopUp", { arg0: formatCurrency(netAfterPromo - (userBalance + bonusBalance), currency) })}
                  </span>
                </div>

                <span className={clsx(styles.feeBadge, styles.feeFree)}>0 %</span>
              </button>
            )}

            {/* Collapsible "Другие способы" Toggle + Flat List (NO nested card wrapper) */}
            {otherProviders.length > 0 && (
              <>
                <button
                  type="button"
                  className={styles.otherToggle}
                  onClick={() => setOthersExpanded((v) => !v)}
                  aria-expanded={othersExpanded}
                >
                  <div className={styles.stackedIcons}>
                    {otherProviders.slice(0, 4).map((p) => (
                      <span key={p.slug} className={styles.stackedIconItem}>
                        {renderProviderIcon(p, "sm")}
                      </span>
                    ))}
                  </div>

                  <div className={styles.methodMain}>
                    <span className={styles.methodTitle}>{tr("modals:otherMethods")}</span>
                    <span className={styles.methodSubtext}>
                      {othersExpanded
                        ? tr("modals:collapseList")
                        : otherProviders
                            .map((p) => p.title || p.name || p.slug)
                            .slice(0, 3)
                            .join(", ")}
                    </span>
                  </div>

                  {!othersExpanded && (
                    <span className={styles.moreCountBadge}>+{otherProviders.length}</span>
                  )}
                  <span className={clsx(styles.chevronCircle, othersExpanded && styles.chevronOpen)}>
                    <ChevronDown size={15} />
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {othersExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      className={styles.otherListFlatMotion}
                    >
                      <div className={styles.otherListFlat}>
                        {otherProviders.map((p) => {
                          const selected = activeMethod === p.slug;
                          const f = getProviderFeeInfo(p);
                          return (
                            <button
                              key={p.slug}
                              type="button"
                              className={clsx(styles.methodCard, selected && styles.methodSelected)}
                              onClick={() => setSelectedMethod(p.slug)}
                            >
                              <span className={styles.radioDot}>
                                {selected && <span className={styles.innerDot} />}
                              </span>
                              <div className={styles.methodMain}>
                                <span className={styles.methodTitle}>
                                  {p.title || p.name || p.slug}
                                </span>
                                <div className={styles.iconStrip}>
                                  {renderProviderIcon(p)}
                                  <span className={styles.currencyLabel}>{p.currency}</span>
                                </div>
                              </div>
                              <span className={clsx(styles.feeBadge, f.hasFee ? styles.feeWarn : styles.feeFree)}>
                                {f.hasFee ? `+${f.percent} %` : "0 %"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}

            <button
              type="button"
              className={styles.inlineTopUpLink}
              onClick={() => {
                onClose();
                onOpenTopUp();
              }}
            >{tr("modals:onBalance")} {formatCurrency(userBalance, currency)}
              {allowBonus && bonusBalance > 0 ? tr("modals:bonus", { arg0: formatCurrency(bonusBalance, currency) }) : ""} {tr("modals:topUp")}</button>
          </div>

          <div className={styles.trustFooter}>
            <ShieldCheck size={14} />
            <span>{tr("modals:instantDeliveryAfterPaymentSecureConnection")}</span>
          </div>
        </div>

        {/* Right Column: Order Breakdown & Total */}
        <div className={styles.rightCol} data-lenis-prevent data-lenis-prevent-wheel>
          <div className={styles.rightHeader}>
            <span className={styles.rightHeading}>{tr("modals:orderDetails")}</span>
            <button
              type="button"
              className={styles.desktopCloseBtn}
              onClick={onClose}
              aria-label={tr("common:close")}
            >
              <X size={18} />
            </button>
          </div>

          <div className={styles.productSummary}>
            <div className={styles.productThumb}>
              {thumbnailUrl ? (
                <img src={thumbnailUrl} alt={serviceName} />
              ) : (
                <Sparkles size={18} />
              )}
            </div>
            <div className={styles.productMeta}>
              <span className={styles.productTitle}>{serviceName}</span>
              {serviceSubtitle && (
                <span className={styles.productSub}>{serviceSubtitle}</span>
              )}
            </div>
          </div>

          <div className={styles.breakdown}>
            <div className={styles.breakRow}>
              <span>{tr("modals:price")}</span>
              <span>{formatCurrency(basePrice, currency)}</span>
            </div>

            {promoDiscount > 0 && (
              <div className={clsx(styles.breakRow, styles.savingRow)}>
                <span>{tr("common:promoCode")}{promoCode ? ` (${promoCode.toUpperCase()})` : ""}</span>
                <span>−{formatCurrency(promoDiscount, currency)}</span>
              </div>
            )}

            {!allowBonus && (
              <div className={styles.bonusTipRow}>
                <Info size={13} />
                <span>{tr("modals:bonusPaymentIsNotAvailableForThisProduct")}</span>
              </div>
            )}

            {allowBonus && fullBonusOnly && bonusBalance > 0 && bonusBalance < netAfterPromo && (
              <div className={styles.bonusTipRow}>
                <Info size={13} />
                <span>{tr("modals:bonusesAreOnlyAvailableFor100PaymentYou")} {formatCurrency(netAfterPromo, currency)}{tr("modals:available2")} {formatCurrency(bonusBalance, currency)})
                </span>
              </div>
            )}

            {isBalanceSelected && bonusUsedOnBalance > 0 && (
              <div className={clsx(styles.breakRow, styles.savingRow)}>
                <span>{tr("modals:willBeDebitedFromBonuses")}</span>
                <span>−{formatCurrency(bonusUsedOnBalance, currency)}</span>
              </div>
            )}

            {!isBalanceSelected && allowBonus && maxUsableBonus > 0 && (
              <div className={styles.bonusTipRow}>
                <Sparkles size={13} />
                <span>
                  {canPayFromBalance
                    ? tr("modals:bonusesWillSaveWhenPayingFromTheBalance", { arg0: formatCurrency(maxUsableBonus, currency) })
                    : tr("modals:accumulatedInBonusesTopUpTheBalanceTo", { arg0: formatCurrency(bonusBalance, currency) })}
                </span>
              </div>
            )}

            {feeAmount > 0 && (
              <div className={clsx(styles.breakRow, styles.feeRow)}>
                <span>{tr("modals:fee")}{feeInfo.percent}%)</span>
                <span>+{formatCurrency(feeAmount, currency)}</span>
              </div>
            )}
            {isConverted && (
              <div className={clsx(styles.breakRow, styles.savingRow)}>
                <span>{tr("modals:toPayInTheGatewayCurrency")}{effectivePaymentCurrency})</span>
                <span>~{formatCurrency(convertedPayableAmount, effectivePaymentCurrency)}</span>
              </div>
            )}
          </div>

          <div className={styles.totalFooter}>
            <div className={styles.totalRow}>
              <span className={styles.totalLabel}>
                {isBalanceSelected ? tr("modals:fromTheMainBalance") : tr("modals:toPay")}
              </span>
              <span className={styles.totalAmount}>
                {isConverted
                  ? formatCurrency(convertedPayableAmount, effectivePaymentCurrency)
                  : formatCurrency(payableAmount, currency)}
              </span>
            </div>

            {pluginSlot}

            <Button
              variant="gradient"
              size="lg"
              loading={isSubmitting}
              disabled={(isBalanceSelected && !canPayFromBalance) || !pluginReady}
              onClick={() => onConfirm(activeMethod, effectivePaymentCurrency)}
              className={styles.confirmBtn}
            >
              {isSubmitting
                ? submittingText || tr("profile:placingOrder")
                : isBalanceSelected && bonusUsedOnBalance >= netAfterPromo
                  ? tr("modals:payWithBonusesAmount", { arg0: formatCurrency(bonusUsedOnBalance, currency) })
                  : isBalanceSelected && bonusUsedOnBalance > 0
                    ? tr("modals:payMixedAmount", { arg0: formatCurrency(payableAmount, currency), arg1: bonusUsedOnBalance.toFixed(0) })
                    : isConverted
                      ? tr("modals:payAmount", { arg0: formatCurrency(convertedPayableAmount, effectivePaymentCurrency) })
                      : tr("modals:payAmount", { arg0: formatCurrency(payableAmount, currency) })}
            </Button>

            <p className={clsx(styles.feeNote, !feeInfo.hasFee && styles.feeNoteFree)}>
              {isBalanceSelected && bonusUsedOnBalance >= netAfterPromo
                ? tr("modals:fullyCoveredByBonusesNoExtraPayment")
                : feeInfo.hasFee
                  ? tr("modals:includingTheGatewayFee", { arg0: feeInfo.percent })
                  : tr("modals:noFeeExactly", { arg0: formatCurrency(payableAmount, currency) })}
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
};
