import { localizeCatalogItem } from "@/i18n/catalog";
import { getLocale, translate } from "@/i18n"
import { useTranslation } from "react-i18next"
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  keepPreviousData,
  useInfiniteQuery,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api/client";
import { AnimatePresence, motion } from "motion/react";
import { getCategories, getService as getCatalogService } from "@/api/endpoints/catalog";
import { createInvoice, getProviders } from "@/api/endpoints/purchases";
import {
  getOperation,
  getServices as getUserServices,
  get2faStatus,
} from "@/api/endpoints/user";
import { useAuth } from "@/hooks/use-auth";
import { useIdemAlias } from "@/hooks/use-idem-alias";
import { useClientLayout } from "@/components/layout/AppLayout";
import { OrderCheckoutModal } from "@/components/modals/OrderCheckoutModal";
import {
  IdemResolveError,
  IdemResolveLoading,
} from "@/components/common/IdemResolveState";
import type {
  CatalogService,
  CustomServiceAction,
  Operation,
  UserService,
} from "@/api/types";
import {
  extractInstruction,
  extractOrderChips,
  extractSecretValue,
} from "@/lib/service-display";
import {
  buildIdemReturnUrl,
  newIdemKey,
  operationFailureText,
  waitForOperation,
  waitForPaymentUrl,
} from "@/lib/async-operations";
import { OTPInput } from "@/components/ui/OTPInput/OTPInput";
import { useCopy } from "@/hooks/use-copy";
import { useIsMobile } from "@/hooks/use-media-query";
import { useInfiniteSentinel } from "@/hooks/use-infinite-sentinel";
import { formatDate } from "@/lib/format";
import { servicePathUrl } from "@/lib/catalog-paths";
import { Badge } from "@/components/ui/Badge/Badge";
import { Button } from "@/components/ui/Button/Button";
import { Input } from "@/components/ui/Input/Input";
import { Modal } from "@/components/ui/Modal/Modal";
import { Pagination } from "@/components/ui/Pagination/Pagination";
import { MarkdownContent } from "@/components/common/MarkdownContent";
import { usePluginWidgets } from "@/plugins/widgets";
import { Skeleton } from "@/components/motion";
import {
  SbuiManifestView,
  extractServiceViewSchema,
} from "@/components/sdui/SbuiManifestView";
import type { OrderManifest } from "@/components/sdui/SbuiOrderForm";
import {
  Key,
  Copy,
  Check,
  Eye,
  EyeOff,
  BookOpen,
  Calendar,
  LayoutGrid,
  Search,
  X,
  Loader2,
  RefreshCw,
  Snowflake,
  Play,
  Terminal,
  Puzzle,
  Route,
  MonitorSmartphone,
  ListChecks,
  Pencil,
  Plus,
} from "lucide-react";
import { localizeNode } from "@unvislate/sbui-sdk/components/locale";
import styles from "./ServicesTab.module.scss";
import { ManageDropdown } from "./ManageDropdown";
import { ServiceNoteModal } from "./ServiceNoteModal";

/** 服务的自定义动作，名称和确认提示按界面语言取 i18n 译文。 */
function serviceActions(svc: UserService): CustomServiceAction[] {
  const list = Array.isArray(svc.custom_actions) ? svc.custom_actions : [];
  return list.map((action) => localizeNode(action, getLocale()));
}

const WIDGET_ICONS: Record<string, typeof Puzzle> = {
  route: Route,
  devices: MonitorSmartphone,
  list: ListChecks,
};

const PAGE_SIZE = 6;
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
  active: { get label() { return translate("profile:active") }, variant: "success" },
  delivered: { get label() { return translate("profile:issued") }, variant: "success" },
  pending: { get label() { return translate("profile:statusPlacing") }, variant: "warning" },
  provisioning: { get label() { return translate("profile:statusSettingUp") }, variant: "warning" },
  frozen: { get label() { return translate("profile:frozen") }, variant: "danger" },
  stopped: { get label() { return translate("profile:stopped") }, variant: "muted" },
  expired: { get label() { return translate("profile:expired") }, variant: "muted" },
  suspended: { get label() { return translate("profile:suspended") }, variant: "danger" },
  failed: { get label() { return translate("profile:error") }, variant: "danger" },
  cancelled: { get label() { return translate("profile:cancelled") }, variant: "muted" },
};

function parsePositivePage(raw: string | null): number {
  const n = Number.parseInt(raw || "1", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

export const ServicesTab: React.FC = () => {
  const { t: tr } = useTranslation()
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const routeParams = useParams<{ serviceOrderId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { copy, copiedKey } = useCopy();
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});
  const [manualViewSvc, setManualViewSvc] = useState<UserService | null>(null);
  const [activeInstrSvc, setActiveInstrSvc] = useState<UserService | null>(null);

  const urlQuery = (searchParams.get("q") || "").trim();
  const page = parsePositivePage(searchParams.get("page"));
  const rawIdParam = routeParams.serviceOrderId || searchParams.get("id");
  const hasExplicitId = Boolean(routeParams.serviceOrderId || searchParams.get("id"));
  const alias = useIdemAlias("services", hasExplicitId);
  const targetOrderId =
    rawIdParam && /^\d+$/.test(rawIdParam.trim()) ? Number(rawIdParam.trim()) : null;

  const [draftSearch, setDraftSearch] = useState<{ base: string; value: string } | null>(null);
  const searchInput =
    draftSearch && draftSearch.base === urlQuery ? draftSearch.value : urlQuery;
  const debouncedQuery = urlQuery;
  const [pageDirection, setPageDirection] = useState(1);

  const setSearchInput = (nextVal: string) => {
    setDraftSearch({ base: urlQuery, value: nextVal });
  };

  // Debounce typed search input -> URL query (?q=...)
  useEffect(() => {
    const cleanInput = searchInput.trim();
    if (cleanInput === urlQuery) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (cleanInput) {
        next.set("q", cleanInput);
      } else {
        next.delete("q");
      }
      next.delete("page");
      setSearchParams(next, { replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput, urlQuery, searchParams, setSearchParams]);

  // Mobile: paginated query
  const mobileQuery = useQuery({
    queryKey: ["user-services", "mobile-page", page, debouncedQuery],
    enabled: isMobile,
    queryFn: async () => {
      try {
        return await getUserServices({
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
          q: debouncedQuery || undefined,
        });
      } catch {
        return { items: [], total: 0, limit: PAGE_SIZE, offset: 0, has_more: false };
      }
    },
    placeholderData: keepPreviousData,
  });

  // Desktop: dynamic batch infinite scroll
  const infiniteQuery = useInfiniteQuery({
    queryKey: ["user-services", "infinite", debouncedQuery],
    enabled: !isMobile,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      try {
        return await getUserServices({
          limit: PAGE_SIZE,
          offset: pageParam,
          q: debouncedQuery || undefined,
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

  const visibleServices = useMemo(() => {
    if (isMobile) return mobileQuery.data?.items ?? [];
    return desktopBatches.flat();
  }, [isMobile, mobileQuery.data, desktopBatches]);

  const pluginWidgets = usePluginWidgets(visibleServices);

  const total = isMobile
    ? (mobileQuery.data?.total ?? visibleServices.length)
    : (infiniteQuery.data?.pages?.[0]?.total ?? visibleServices.length);

  const isLoading = isMobile ? mobileQuery.isLoading : infiniteQuery.isLoading;
  const isFetchingMobile = mobileQuery.isFetching;

  const targetOnVisibleList = useMemo(
    () =>
      targetOrderId !== null
        ? visibleServices.find((s) => s.id === targetOrderId) ?? null
        : null,
    [visibleServices, targetOrderId]
  );

  // Direct lookup by ID if ?id=... or route param is present
  const { data: directOrderData } = useQuery({
    queryKey: ["user-services", "order-by-id", targetOrderId],
    enabled: targetOrderId !== null && targetOnVisibleList === null,
    queryFn: async () => {
      try {
        return await api.get<UserService>(`/user/services/${targetOrderId}`);
      } catch {
        return null;
      }
    },
    staleTime: 10_000,
  });

  // Fallback lookup if ?id=... belongs to an order not in the currently loaded slice
  const { data: lookupData } = useQuery({
    queryKey: ["user-services", "lookup", targetOrderId],
    enabled: targetOrderId !== null && !isLoading && targetOnVisibleList === null && !directOrderData,
    queryFn: async () => {
      try {
        return await getUserServices({ limit: 50, offset: 0 });
      } catch {
        return { items: [], total: 0, limit: 50, offset: 0, has_more: false };
      }
    },
    staleTime: 30_000,
  });

  const resolvedTargetService = useMemo(() => {
    if (targetOnVisibleList) return targetOnVisibleList;
    if (directOrderData) return directOrderData;
    if (targetOrderId === null) return null;
    return lookupData?.items?.find((s) => s.id === targetOrderId) ?? null;
  }, [targetOnVisibleList, directOrderData, targetOrderId, lookupData]);

  const activeViewSvc = manualViewSvc ?? resolvedTargetService;

  // Fetch catalog manifest only for distinct service_ids actually displayed/opened (never limit: 100)
  const neededCatalogIds = useMemo(() => {
    const ids = new Set<number>();
    for (const svc of visibleServices) {
      ids.add(svc.service_id);
    }
    if (activeViewSvc) ids.add(activeViewSvc.service_id);
    if (activeInstrSvc) ids.add(activeInstrSvc.service_id);
    return Array.from(ids);
  }, [visibleServices, activeViewSvc, activeInstrSvc]);

  const catalogQueries = useQueries({
    queries: neededCatalogIds.map((id) => ({
      queryKey: ["catalog-service-detail", id],
      queryFn: async () => {
        try {
          return await getCatalogService(id);
        } catch {
          return null;
        }
      },
      staleTime: 60_000,
    })),
  });

  const catalogServiceMap = useMemo(() => {
    const map = new Map<number, CatalogService>();
    for (const q of catalogQueries) {
      if (q.data) map.set(q.data.id, q.data);
    }
    return map;
  }, [catalogQueries]);

  const { data: catalogCategories = [] } = useQuery({
    queryKey: ["catalog-categories"],
    queryFn: async () => {
      try {
        return await getCategories();
      } catch {
        return [];
      }
    },
    staleTime: 60_000,
  });

  const handleOpenServiceOrder = useCallback(
    (svc: UserService) => {
      setManualViewSvc(svc);
      const next = new URLSearchParams(searchParams);
      next.set("id", String(svc.id));
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const handleCloseServiceOrder = useCallback(() => {
    setManualViewSvc(null);
    const next = new URLSearchParams(searchParams);
    next.delete("id");
    if (routeParams.serviceOrderId) {
      const qs = next.toString();
      navigate(qs ? `/profile/services?${qs}` : "/profile/services", { replace: true });
    } else if (searchParams.has("id")) {
      setSearchParams(next, { replace: true });
    }
  }, [navigate, routeParams.serviceOrderId, searchParams, setSearchParams]);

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

  const qc = useQueryClient();
  const { user, refreshUser } = useAuth();
  const { openTopUp, showPayment, eventsConnected } = useClientLayout();
  const { data: twofaStatus } = useQuery({
    queryKey: ["user-2fa-status"],
    queryFn: get2faStatus,
    staleTime: 60_000,
  });
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [openManageSvcId, setOpenManageSvcId] = useState<number | null>(null);
  const [noteSvc, setNoteSvc] = useState<UserService | null>(null);
  const [pendingCustomModal, setPendingCustomModal] = useState<{
    svc: UserService;
    actionDef: CustomServiceAction;
    verifyRequired?: string;
    activeMethod: "2fa" | "email" | "setup_required";
    verifyCode: string;
    emailSent: boolean;
    sendingEmail: boolean;
  } | null>(null);

  // Auto-poll while target order is pending or provisioning
  const isTargetPending =
    activeViewSvc?.status === "pending" || activeViewSvc?.status === "provisioning";
  useEffect(() => {
    if (!isTargetPending) return;
    const interval = setInterval(() => {
      void qc.invalidateQueries({ queryKey: ["user-services"] });
    }, eventsConnected ? 30000 : 5000);
    return () => clearInterval(interval);
  }, [isTargetPending, qc, eventsConnected]);

  const handleRenewService = (svc: UserService) => {
    const cat = catalogServiceMap.get(svc.service_id);
    const allowEarly = Boolean(
      svc.allow_early_renew ??
        (cat?.settings as Record<string, unknown> | undefined)?.allow_early_renew
    );
    if (allowEarly) {
      setRenewModalSvc(svc);
      return;
    }
    if (!cat?.slug) {
      toast.error(tr("profile:failedToOpenProductPage"));
      return;
    }
    navigate(servicePathUrl(cat, catalogCategories));
    toast.info(tr("profile:selectAPeriodOrPlanToRenewThe"));
  };

  const [renewModalSvc, setRenewModalSvc] = useState<UserService | null>(null);
  const [renewSubmitting, setRenewSubmitting] = useState(false);
  const [renewSubmittingText, setRenewSubmittingText] = useState("");
  const renewIdemRef = useRef<{ signature: string; key: string } | null>(null);

  const { data: renewProviders = [] } = useQuery({
    queryKey: ["payment-providers"],
    queryFn: getProviders,
    enabled: Boolean(renewModalSvc),
    staleTime: 60_000,
  });

  const handleConfirmRenewCheckout = async (selectedMethod: string, paymentCurrency?: string) => {
    if (!renewModalSvc) return;
    const svc = renewModalSvc;
    const catSvc = catalogServiceMap.get(svc.service_id);
    const currency = paymentCurrency || svc.currency || catSvc?.currency || "RUB";
    const signature =
      selectedMethod === "balance"
        ? `renew-balance:${svc.id}`
        : `renew-provider:${svc.id}:${selectedMethod}:${currency}`;
    if (!renewIdemRef.current || renewIdemRef.current.signature !== signature) {
      renewIdemRef.current = { signature, key: newIdemKey() };
    }
    const idemKey = renewIdemRef.current.key;

    try {
      setRenewSubmitting(true);
      if (selectedMethod === "balance") {
        setRenewSubmittingText(tr("profile:renewingService"));
        const op = await api.post<Operation>(
          `/user/services/${svc.id}/renew`,
          {},
          { headers: { "Idempotency-Key": idemKey } }
        );
        renewIdemRef.current = null;
        const done = await waitForOperation(op.id);
        if (done && done.status === "succeeded") {
          toast.success(tr("profile:serviceRenewedFromTheBalance"));
          setRenewModalSvc(null);
        } else if (done) {
          toast.error(
            operationFailureText(done, tr("profile:failedToRenewTheService"))
          );
        } else {
          toast.info(tr("profile:renewalInProgress"));
          setRenewModalSvc(null);
        }
        await refreshUser();
        await qc.invalidateQueries({ queryKey: ["user-services"] });
        await qc.invalidateQueries({ queryKey: ["user-service", svc.id] });
      } else {
        setRenewSubmittingText(tr("profile:creatingPayment"));
        const payment = await createInvoice(
          {
            target: "renew",
            provider: selectedMethod,
            currency,
            user_svc_id: svc.id,
            return_url: buildIdemReturnUrl("/profile/order", idemKey),
          },
          { idempotencyKey: idemKey }
        );
        renewIdemRef.current = null;
        setRenewSubmittingText(tr("profile:preparingPaymentLink"));
        const ready = await waitForPaymentUrl(payment.id, payment);
        setRenewModalSvc(null);
        if (!showPayment(ready, tr("profile:renewal", { arg0: resolveServiceTitle(svc) }))) {
          toast.error(tr("common:invalidPaymentLink"));
        }
      }
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status >= 400 &&
        err.status < 500
      ) {
        renewIdemRef.current = null;
      }
      const msg =
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : tr("profile:failedToRenewTheService");
      toast.error(msg);
    } finally {
      setRenewSubmitting(false);
      setRenewSubmittingText("");
    }
  };

  const handleToggleAutoRenew = async (svc: UserService) => {
    try {
      setRunningAction(`${svc.id}-autorenew`);
      await api.patch(`/user/services/${svc.id}/auto-renew`, {
        enabled: !svc.auto_renew,
      });
      toast.success(!svc.auto_renew ? tr("profile:autoRenewalEnabled") : tr("profile:autoRenewalDisabled"));
      await qc.invalidateQueries({ queryKey: ["user-services"] });
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : tr("profile:failedToChangeAutoRenewal");
      toast.error(msg);
    } finally {
      setRunningAction(null);
    }
  };

  const actionIdemRef = useRef<{ signature: string; key: string } | null>(null);

  const handleServiceAction = async (
    svcId: number,
    action: string,
    verifyCode?: string,
    actionLabel?: string
  ) => {
    const signature = `${svcId}:${action}:${verifyCode || ""}`;
    if (!actionIdemRef.current || actionIdemRef.current.signature !== signature) {
      actionIdemRef.current = { signature, key: newIdemKey() };
    }
    const idemKey = actionIdemRef.current.key;
    try {
      setRunningAction(`${svcId}-${action}`);
      const op = await api.post<Operation>(
        `/user/services/${svcId}/action`,
        {
          action,
          ...(verifyCode ? { verify_code: verifyCode } : {}),
        },
        { headers: { "Idempotency-Key": idemKey } }
      );
      actionIdemRef.current = null;
      const done = await waitForOperation(op.id);
      if (done && done.status === "succeeded") {
        toast.success(tr("profile:actionDoneNamed", { arg0: actionLabel || action }));
        setPendingCustomModal(null);
      } else if (done) {
        toast.error(
          operationFailureText(
            done,
            tr("profile:actionFailedNamed", { arg0: actionLabel || action })
          )
        );
        setPendingCustomModal(null);
      } else {
        toast.info(tr("profile:actionInProgress"));
        setPendingCustomModal(null);
      }
      await qc.invalidateQueries({ queryKey: ["user-services"] });
      await qc.invalidateQueries({ queryKey: ["user-service", svcId] });
    } catch (err) {
      if (
        err instanceof ApiError &&
        err.status >= 400 &&
        err.status < 500
      ) {
        actionIdemRef.current = null;
      }
      if (err instanceof ApiError && err.status === 428) {
        setPendingCustomModal((prev) =>
          prev ? { ...prev, verifyRequired: prev.verifyRequired || "2fa" } : null
        );
        return;
      }
      const msg =
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : tr("profile:failedToPerformTheAction");
      toast.error(msg);
    } finally {
      setRunningAction(null);
    }
  };

  const triggerCustomAction = (svc: UserService, actionKey: string) => {
    const customList = serviceActions(svc);
    const actionDef = customList.find((a) => a.key === actionKey);
    if (!actionDef) {
      toast.error(tr("profile:thisActionIsNotAvailableForThisService"));
      return;
    }
    const allowed = actionDef.allowed_statuses || ["active"];
    if (!allowed.includes(svc.status)) {
      toast.error(tr("profile:theActionIsNotAvailableInStatus", { arg0: svc.status }));
      return;
    }
    const verify = actionDef.verify || "none";
    const needsVerify = verify !== "none";
    if (actionDef.confirm_text || needsVerify) {
      const totpEnabled = Boolean(twofaStatus?.enabled);
      const emailConfigured = Boolean(twofaStatus?.email_configured);
      let activeMethod: "2fa" | "email" | "setup_required" = "2fa";
      if (needsVerify) {
        if (verify === "2fa" && !totpEnabled) {
          activeMethod = "setup_required";
        } else if (verify === "2fa_or_email") {
          if (totpEnabled) {
            activeMethod = "2fa";
          } else if (emailConfigured) {
            activeMethod = "email";
          } else {
            activeMethod = "setup_required";
          }
        } else if (verify === "email") {
          activeMethod = "email";
        }
      }
      setPendingCustomModal({
        svc,
        actionDef,
        verifyRequired: needsVerify ? verify : undefined,
        activeMethod,
        verifyCode: "",
        emailSent: false,
        sendingEmail: false,
      });
      return;
    }
    void handleServiceAction(svc.id, actionDef.key, undefined, actionDef.label);
  };

  const handleSendActionChallenge = async () => {
    if (!pendingCustomModal) return;
    try {
      setPendingCustomModal((prev) => (prev ? { ...prev, sendingEmail: true } : null));
      await api.post(`/user/services/${pendingCustomModal.svc.id}/action/challenge`, {
        action: pendingCustomModal.actionDef.key,
      });
      toast.success(tr("profile:aConfirmationCodeWasSentToYourEmail"));
      setPendingCustomModal((prev) => (prev ? { ...prev, emailSent: true, sendingEmail: false } : null));
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : tr("common:failedToSendTheCode");
      toast.error(msg);
      setPendingCustomModal((prev) => (prev ? { ...prev, sendingEmail: false } : null));
    }
  };

  const toggleReveal = (id: number) =>
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const resolveServiceTitle = (svc: UserService): string => {
    const catalogSvc = catalogServiceMap.get(svc.service_id);
    const name = svc.service_name || svc.name;
    if (catalogSvc && (!name || name === catalogSvc.name)) {
      return localizeCatalogItem(catalogSvc, getLocale()).name;
    }
    return (
      name ||
      (typeof svc.public_data?.service_name === "string"
        ? svc.public_data.service_name
        : tr("profile:service", { arg0: svc.service_id }))
    );
  };

  const activeViewCatalogManifest = useMemo(() => {
    if (!activeViewSvc) return null;
    const cat = catalogServiceMap.get(activeViewSvc.service_id);
    return (
      (cat?.manifest as OrderManifest | undefined) ??
      (cat?.pricing_config?.manifest as OrderManifest | undefined) ??
      null
    );
  }, [activeViewSvc, catalogServiceMap]);

  const activeViewMeta = useMemo(() => {
    if (!activeViewSvc) return null;
    return extractServiceViewSchema(activeViewSvc, activeViewCatalogManifest);
  }, [activeViewSvc, activeViewCatalogManifest]);

  const activeInstrContent = useMemo(
    () => (activeInstrSvc ? extractInstruction(activeInstrSvc) : null),
    [activeInstrSvc]
  );

  const orderOperationIds = useMemo(() => {
    const ids = new Set<number>();
    for (const svc of visibleServices) {
      if (svc.operation_id) ids.add(svc.operation_id);
    }
    if (resolvedTargetService?.operation_id) {
      ids.add(resolvedTargetService.operation_id);
    }
    return Array.from(ids);
  }, [visibleServices, resolvedTargetService]);

  const orderOperationQueries = useQueries({
    queries: orderOperationIds.map((opId) => ({
      queryKey: ["user-operation", opId],
      queryFn: async () => {
        try {
          return await getOperation(opId);
        } catch {
          return null;
        }
      },
      staleTime: 5_000,
      refetchInterval: (q: { state: { data?: Operation | null } }) => {
        const st = q.state.data?.status;
        return st === "pending" || st === "processing" ? 5_000 : false;
      },
    })),
  });

  const busyOrderIds = useMemo(() => {
    const ids = new Set<number>();
    for (const svc of visibleServices) {
      if (svc.status === "provisioning") {
        ids.add(svc.id);
      }
      if (!svc.operation_id) continue;
      const idx = orderOperationIds.indexOf(svc.operation_id);
      const op = idx >= 0 ? (orderOperationQueries[idx]?.data as Operation | null) : null;
      if (op && (op.status === "pending" || op.status === "processing")) {
        ids.add(svc.id);
      }
    }
    if (resolvedTargetService?.operation_id) {
      const idx = orderOperationIds.indexOf(resolvedTargetService.operation_id);
      const op = idx >= 0 ? (orderOperationQueries[idx]?.data as Operation | null) : null;
      if (op && (op.status === "pending" || op.status === "processing")) {
        ids.add(resolvedTargetService.id);
      }
    }
    return ids;
  }, [visibleServices, resolvedTargetService, orderOperationIds, orderOperationQueries]);

  if (alias.resolving) {
    return <IdemResolveLoading />;
  }

  if (alias.error) {
    return (
      <IdemResolveError
        message={alias.error}
        fallbackTo="/profile/services"
        fallbackLabel={tr("profile:toServices")}
      />
    );
  }

  const renderServiceCard = (svc: UserService) => {
    const catalogSvc = catalogServiceMap.get(svc.service_id);
    const catalogManifest =
      ((catalogSvc?.manifest as OrderManifest | undefined) ??
        (catalogSvc?.pricing_config?.manifest as OrderManifest | undefined)) ??
      null;
    const { viewSchema, triggerLabel, hideKey } = extractServiceViewSchema(
      svc,
      catalogManifest
    );
    const secretVal = hideKey ? null : extractSecretValue(svc, Boolean(viewSchema));
    const instruction = extractInstruction(svc);
    const orderChips = extractOrderChips(svc);
    const isRevealed = Boolean(revealedIds[svc.id]);
    const isKeyDelivery = catalogSvc?.delivery === "key" || svc.product_kind === "key";
    let meta = STATUS_META[svc.status] || {
      label: svc.status,
      variant: "muted" as const,
    };
    if (isKeyDelivery && svc.status === "active") {
      meta = { label: tr("profile:issued"), variant: "success" };
    }
    const title = resolveServiceTitle(svc);
    const canRenew =
      !isKeyDelivery && svc.status === "active" && Boolean(svc.expires_at);
    const catSettings = (catalogSvc?.settings as Record<string, unknown> | undefined) || {};
    const canFreeze =
      !isKeyDelivery &&
      svc.status === "active" &&
      Boolean(svc.allow_freeze ?? catSettings.allow_freeze);
    // 已冻结的服务始终可以解冻，即使之后关掉了冻结。
    const canUnfreeze = !isKeyDelivery && svc.status === "frozen";
    const allowEarlyRenew = Boolean(
      svc.allow_early_renew ?? catSettings.allow_early_renew
    );
    const allowAutoRenew = Boolean(
      svc.allow_auto_renew ?? catSettings.allow_auto_renew ?? svc.auto_renew
    );
    const customActions = serviceActions(svc).filter(
      (ca) => !ca.allowed_statuses || ca.allowed_statuses.includes(svc.status)
    );
    const widgetActions = pluginWidgets.flatMap((w) =>
      (w.cls.serviceActions?.(svc) ?? []).map((action) => ({ ...action, widget: w }))
    );
    const inlineWidgets = pluginWidgets.filter((w) => w.cls.inline?.(svc));
    const canManage =
      canFreeze || canUnfreeze || customActions.length > 0 || widgetActions.length > 0;
    const showAutoRenewSwitch =
      allowAutoRenew &&
      allowEarlyRenew &&
      (svc.status === "active" || svc.status === "stopped" || svc.status === "frozen");
    const hasBillingControls = canRenew || showAutoRenewSwitch;
    const hasActionsBar = Boolean(viewSchema || instruction || svc.instructions_url || canManage || hasBillingControls);
    const orderBusy =
      busyOrderIds.has(svc.id) ||
      svc.status === "pending" ||
      svc.status === "provisioning";

    return (
      <div
        key={svc.id}
        className={styles.serviceCard}
        style={openManageSvcId === svc.id ? { zIndex: 30 } : undefined}
      >
        <div className={styles.cardTop}>
          <div className={styles.cardTitleWrap}>
            <span className={styles.serviceName}>{title}</span>
            <div className={styles.metaLine}>
              <span>{tr("profile:order")}{svc.id}</span>
              <span>·</span>
              <span>
                {svc.status === "provisioning" || svc.status === "pending"
                  ? tr("profile:created")
                  : tr("profile:issued")}{" "}
                {formatDate(svc.created_at)}
              </span>
              {svc.expires_at && (
                <>
                  <span>·</span>
                  <span className={styles.expiry}>
                    <Calendar size={12} />{tr("profile:until")} {formatDate(svc.expires_at)}
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              className={svc.note ? styles.serviceNote : styles.serviceNoteAdd}
              onClick={() => setNoteSvc(svc)}
              aria-label={svc.note ? tr("profile:editNote") : tr("profile:addNote")}
            >
              {svc.note ? (
                <>
                  <span className={styles.serviceNoteText}>{svc.note}</span>
                  <Pencil size={12} />
                </>
              ) : (
                <>
                  <Plus size={12} />
                  {tr("profile:addNote")}
                </>
              )}
            </button>
          </div>
          <Badge variant={meta.variant} size="sm" dot={meta.variant === "success"}>
            {meta.label}
          </Badge>
        </div>

        {orderChips.length > 0 && (
          <div className={styles.configChips}>
            {orderChips.map((chip, chipIdx) => (
              <span key={chipIdx} className={styles.configChip}>
                {chip}
              </span>
            ))}
          </div>
        )}

        {inlineWidgets.map((w) =>
          React.createElement(w.element, { key: w.slug, service: svc })
        )}

        {secretVal && (
          <div className={styles.keyBox}>
            <code className={styles.keyValue}>
              {isRevealed ? secretVal : "••••••••••••••••••••••••••••"}
            </code>
            <div className={styles.keyActions}>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => toggleReveal(svc.id)}
                title={isRevealed ? tr("profile:hideKey") : tr("profile:showKey")}
                aria-label={isRevealed ? tr("profile:hideKey") : tr("profile:showKey")}
              >
                {isRevealed ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
              <button
                type="button"
                className={styles.copyBtn}
                onClick={() => copy(secretVal, `svc-${svc.id}`)}
              >
                {copiedKey === `svc-${svc.id}` ? <Check size={14} /> : <Copy size={14} />}
                <span>
                  {copiedKey === `svc-${svc.id}` ? tr("common:copied") : tr("common:copy")}
                </span>
              </button>
            </div>
          </div>
        )}

        {hasActionsBar && (
          <div className={styles.actionsBar}>
            {viewSchema && (
              <button
                type="button"
                className={styles.viewFormBtn}
                onClick={() => handleOpenServiceOrder(svc)}
              >
                <LayoutGrid size={14} />
                <span>{triggerLabel}</span>
              </button>
            )}

            {svc.instructions_url ? (
              <a
                className={styles.instrBtn}
                href={svc.instructions_url}
                target="_blank"
                rel="noopener"
              >
                <BookOpen size={14} />
                <span>{tr("profile:usageInstructions")}</span>
              </a>
            ) : instruction && (
              <button
                type="button"
                className={styles.instrBtn}
                onClick={() => setActiveInstrSvc(svc)}
              >
                <BookOpen size={14} />
                <span>{tr("profile:usageInstructions")}</span>
              </button>
            )}

            {canManage && (
              <ManageDropdown
                label={tr("profile:serviceManagement")}
                open={openManageSvcId === svc.id}
                disabled={Boolean(runningAction) || orderBusy}
                onOpenChange={(next) => setOpenManageSvcId(next ? svc.id : null)}
              >
                    {canFreeze && (
                      <button
                        type="button"
                        className={styles.manageMenuItem}
                        disabled={Boolean(runningAction)}
                        onClick={() => {
                          setOpenManageSvcId(null);
                          void handleServiceAction(svc.id, "freeze");
                        }}
                      >
                        <Snowflake size={14} />
                        <span>{tr("profile:freeze")}</span>
                      </button>
                    )}

                    {canUnfreeze && (
                      <button
                        type="button"
                        className={styles.manageMenuItem}
                        disabled={Boolean(runningAction)}
                        onClick={() => {
                          setOpenManageSvcId(null);
                          void handleServiceAction(svc.id, "unfreeze");
                        }}
                      >
                        <Play size={14} />
                        <span>{tr("profile:unfreeze")}</span>
                      </button>
                    )}

                    {widgetActions.map((wa) => (
                      <button
                        key={`${wa.widget.slug}:${wa.key}`}
                        type="button"
                        className={`${styles.manageMenuItem} ${
                          wa.variant === "danger" ? styles.manageMenuItemDanger : ""
                        }`.trim()}
                        onClick={() => {
                          setOpenManageSvcId(null);
                          wa.widget.cls.open?.(wa.key, svc);
                        }}
                      >
                        {React.createElement(WIDGET_ICONS[wa.icon ?? ""] ?? Puzzle, { size: 14 })}
                        <span>{wa.label}</span>
                      </button>
                    ))}

                    {customActions.map((ca) => (
                      <button
                        key={ca.key}
                        type="button"
                        className={`${styles.manageMenuItem} ${
                          ca.variant === "danger" ? styles.manageMenuItemDanger : ""
                        }`.trim()}
                        disabled={Boolean(runningAction)}
                        onClick={() => {
                          setOpenManageSvcId(null);
                          triggerCustomAction(svc, ca.key);
                        }}
                      >
                        <Terminal size={14} />
                        <span>{ca.label}</span>
                      </button>
                    ))}
              </ManageDropdown>
            )}

            {hasBillingControls && (
              <div className={styles.billingActions}>
                {showAutoRenewSwitch && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(svc.auto_renew)}
                    className={`${styles.autoRenewSwitch} ${
                      svc.auto_renew ? styles.autoRenewSwitchOn : ""
                    }`.trim()}
                    disabled={Boolean(runningAction) || orderBusy}
                    onClick={() => void handleToggleAutoRenew(svc)}
                    title={
                      svc.auto_renew
                        ? tr("profile:autoRenewalFromBalanceEnabled")
                        : tr("profile:enableAutoRenewalFromBalance")
                    }
                  >
                    <span className={styles.switchTrack} aria-hidden="true">
                      <span className={styles.switchThumb} />
                    </span>
                    <span className={styles.switchLabel}>{tr("profile:autoRenewal")}</span>
                  </button>
                )}

                {canRenew && (
                  <button
                    type="button"
                    className={styles.actionPillBtn}
                    disabled={Boolean(runningAction) || orderBusy}
                    onClick={() => handleRenewService(svc)}
                  >
                    <RefreshCw size={14} />
                    <span>{tr("profile:renew")}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className={styles.sectionCard}>
      <div className={styles.sectionTopBar}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>{tr("profile:servicesANDLICENSES")}</h2>
          <p className={styles.sectionSubtitle}>{tr("profile:purchasedKeysAccessConfigurationsAndActivationInstructions")}</p>
        </div>

        <div className={styles.searchWrap}>
          <Input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={tr("profile:searchByProductKeyOrOrder")}
            leftIcon={<Search size={15} />}
            rightSlot={
              searchInput ? (
                <button
                  type="button"
                  className={styles.clearSearchBtn}
                  onClick={() => setSearchInput("")}
                  aria-label={tr("common:clearSearch")}
                >
                  <X size={14} />
                </button>
              ) : undefined
            }
          />
        </div>
      </div>

      {isLoading ? (
        <div className={styles.loadingList}>
          <Skeleton height={92} rounded="md" />
          <Skeleton height={92} rounded="md" />
          <Skeleton height={92} rounded="md" />
        </div>
      ) : visibleServices.length === 0 ? (
        <div className={styles.emptyBlock}>
          <div className={styles.emptyIconWrap}>
            {debouncedQuery ? <Search size={24} /> : <Key size={26} />}
          </div>
          <h3 className={styles.emptyTitle}>
            {debouncedQuery ? tr("profile:nothingFound") : tr("profile:noActiveServicesYet")}
          </h3>
          <p className={styles.emptySubtitle}>
            {debouncedQuery
              ? tr("profile:noIssuedProductsOrServicesMatch", { arg0: debouncedQuery })
              : tr("profile:afterYouPayTheDigitalKeyOrAccess")}
          </p>
          {debouncedQuery ? (
            <Button variant="secondary" size="md" onClick={() => setSearchInput("")}>{tr("profile:resetSearch")}</Button>
          ) : (
            <Button variant="gradient" size="md" onClick={() => navigate("/catalog")}>{tr("profile:goToCatalog")}</Button>
          )}
        </div>
      ) : isMobile ? (
        <>
          <AnimatePresence mode="wait" custom={pageDirection}>
            <motion.div
              key={`${page}-${debouncedQuery}`}
              custom={pageDirection}
              variants={pageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className={styles.list}
            >
              {visibleServices.map(renderServiceCard)}
            </motion.div>
          </AnimatePresence>

          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onPageChange={handlePageChange}
            disabled={isFetchingMobile}
          />
        </>
      ) : (
        <div className={styles.list}>
          {desktopBatches.map((batch, batchIdx) => (
            <motion.div
              key={`${debouncedQuery}-batch-${batchIdx}`}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
              className={styles.batchGroup}
            >
              {batch.map(renderServiceCard)}
            </motion.div>
          ))}

          {infiniteQuery.hasNextPage && (
            <div ref={sentinelRef} className={styles.loadMoreSentinel}>
              {infiniteQuery.isFetchingNextPage && (
                <div className={styles.loadingBatchPill}>
                  <Loader2 size={15} className={styles.spinIcon} />
                  <span>{tr("profile:loadingMoreServices")}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Manifest / Order Details Modal */}
      <Modal
        isOpen={Boolean(activeViewSvc)}
        onClose={handleCloseServiceOrder}
        title={activeViewSvc ? resolveServiceTitle(activeViewSvc) : ""}
        subtitle={
          activeViewSvc
            ? tr("profile:order2", { arg0: activeViewSvc.id, arg1: activeViewSvc.expires_at ? tr("profile:until2", { arg0: formatDate(activeViewSvc.expires_at) }) : "" })
            : undefined
        }
        maxWidth={560}
        variant="sheet"
      >
        {activeViewSvc && activeViewMeta?.viewSchema ? (
          <SbuiManifestView
            schema={activeViewMeta.viewSchema}
            service={activeViewSvc}
            serviceTitle={resolveServiceTitle(activeViewSvc)}
            extractedKey={extractSecretValue(activeViewSvc, true)}
            instruction={extractInstruction(activeViewSvc)}
            onOpenInstruction={() => {
              const target = activeViewSvc;
              handleCloseServiceOrder();
              setTimeout(() => setActiveInstrSvc(target), 160);
            }}
            onServiceAction={(actionKey) => {
              if (activeViewSvc) {
                triggerCustomAction(activeViewSvc, actionKey);
              }
            }}
          />
        ) : activeViewSvc ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div className={styles.metaLine}>
                <span>{tr("profile:order")}{activeViewSvc.id}</span>
                <span>·</span>
                <span>
                  {activeViewSvc.status === "provisioning" || activeViewSvc.status === "pending"
                    ? tr("profile:created")
                    : tr("profile:issued")}{" "}
                  {formatDate(activeViewSvc.created_at)}
                </span>
                {activeViewSvc.expires_at && (
                  <>
                    <span>·</span>
                    <span className={styles.expiry}>
                      <Calendar size={12} />{tr("profile:until")} {formatDate(activeViewSvc.expires_at)}
                    </span>
                  </>
                )}
              </div>
              {(() => {
                const modalCatSvc = catalogServiceMap.get(activeViewSvc.service_id);
                const modalIsKey = modalCatSvc?.delivery === "key" || activeViewSvc.product_kind === "key";
                let modalMeta = STATUS_META[activeViewSvc.status] || {
                  label: activeViewSvc.status,
                  variant: "muted" as const,
                };
                if (modalIsKey && activeViewSvc.status === "active") {
                  modalMeta = { label: tr("profile:issued"), variant: "success" };
                }
                return (
                  <Badge
                    variant={modalMeta.variant}
                    size="sm"
                    dot={modalMeta.variant === "success"}
                  >
                    {modalMeta.label}
                  </Badge>
                );
              })()}
            </div>

            {(activeViewSvc.status === "pending" || activeViewSvc.status === "provisioning") && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 14px",
                  borderRadius: 10,
                  background: "rgba(234, 179, 8, 0.1)",
                  border: "1px solid rgba(234, 179, 8, 0.25)",
                  color: "#eab308",
                  fontSize: 13,
                }}
              >
                <Loader2 size={16} className="animate-spin" />
                <span>
                  {activeViewSvc.status === "provisioning"
                    ? tr("profile:creatingServiceAtProvider")
                    : tr("profile:placingService")}
                </span>
              </div>
            )}

            {extractOrderChips(activeViewSvc).length > 0 && (
              <div className={styles.configChips}>
                {extractOrderChips(activeViewSvc).map((chip, chipIdx) => (
                  <span key={chipIdx} className={styles.configChip}>
                    {chip}
                  </span>
                ))}
              </div>
            )}

            {extractSecretValue(activeViewSvc, false) && (
              <div className={styles.keyBox}>
                <code className={styles.keyValue}>
                  {extractSecretValue(activeViewSvc, false)}
                </code>
                <div className={styles.keyActions}>
                  <button
                    type="button"
                    className={styles.copyBtn}
                    onClick={() =>
                      copy(
                        extractSecretValue(activeViewSvc, false) || "",
                        `svc-modal-${activeViewSvc.id}`
                      )
                    }
                  >
                    {copiedKey === `svc-modal-${activeViewSvc.id}` ? (
                      <Check size={14} />
                    ) : (
                      <Copy size={14} />
                    )}
                    <span>
                      {copiedKey === `svc-modal-${activeViewSvc.id}` ? tr("common:copied") : tr("common:copy")}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {activeViewSvc.instructions_url ? (
              <a
                className={styles.instrBtn}
                href={activeViewSvc.instructions_url}
                target="_blank"
                rel="noopener"
              >
                <BookOpen size={14} />
                <span>{tr("profile:usageInstructions")}</span>
              </a>
            ) : extractInstruction(activeViewSvc) && (
              <button
                type="button"
                className={styles.instrBtn}
                onClick={() => {
                  const target = activeViewSvc;
                  handleCloseServiceOrder();
                  setTimeout(() => setActiveInstrSvc(target), 160);
                }}
              >
                <BookOpen size={14} />
                <span>{tr("profile:usageInstructions")}</span>
              </button>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Markdown Instruction Dialog */}
      <Modal
        isOpen={Boolean(activeInstrSvc && activeInstrContent)}
        onClose={() => setActiveInstrSvc(null)}
        title={tr("profile:usageINSTRUCTIONS")}
        subtitle={activeInstrSvc ? resolveServiceTitle(activeInstrSvc) : undefined}
        maxWidth={680}
        variant="sheet"
      >
        {activeInstrContent && (
          <div className={styles.instrModalBody}>
            <MarkdownContent content={activeInstrContent} />
          </div>
        )}
      </Modal>

      {/* Renew Checkout Modal */}
      {renewModalSvc && (() => {
        const catSvc = catalogServiceMap.get(renewModalSvc.service_id);
        const tierPrice = (renewModalSvc.order_config?.tier as Record<string, unknown> | undefined)?.price;
        const renewPrice = Number(tierPrice ?? renewModalSvc.cost ?? renewModalSvc.price ?? catSvc?.price ?? 0);
        const renewCurrency = renewModalSvc.currency || catSvc?.currency || "RUB";
        return (
          <OrderCheckoutModal
            isOpen={true}
            onClose={() => setRenewModalSvc(null)}
            serviceName={resolveServiceTitle(renewModalSvc)}
            serviceSubtitle={tr("profile:renewalOfOrder", { arg0: renewModalSvc.id })}
            currency={renewCurrency}
            basePrice={renewPrice}
            promoDiscount={0}
            userBalance={Number(user?.balance ?? 0)}
            bonusBalance={Number(user?.bonus_balance ?? 0)}
            providers={renewProviders}
            isSubmitting={renewSubmitting}
            submittingText={renewSubmittingText}
            onOpenTopUp={openTopUp}
            onConfirm={handleConfirmRenewCheckout}
          />
        );
      })()}

      <ServiceNoteModal service={noteSvc} onClose={() => setNoteSvc(null)} />

      {/* Custom Action Confirmation & Step-Up Verification Modal */}
      <Modal
        isOpen={Boolean(pendingCustomModal)}
        onClose={() => setPendingCustomModal(null)}
        title={pendingCustomModal?.actionDef.label || tr("profile:actionConfirmation")}
        subtitle={pendingCustomModal ? tr("profile:order3", { arg0: pendingCustomModal.svc.id }) : undefined}
        maxWidth={440}
      >
        {pendingCustomModal && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {pendingCustomModal.actionDef.confirm_text && (
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, opacity: 0.9 }}>
                {pendingCustomModal.actionDef.confirm_text}
              </p>
            )}

            {pendingCustomModal.verifyRequired && pendingCustomModal.verifyRequired !== "none" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {pendingCustomModal.activeMethod === "setup_required" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ fontSize: 13, lineHeight: 1.5, opacity: 0.9 }}>{tr("profile:thisActionRequires2FASetupAndConfirmation")}</div>
                    <Button
                      type="button"
                      variant="gradient"
                      onClick={() => {
                        setPendingCustomModal(null);
                        navigate("/profile?modal=2fa");
                      }}
                    >{tr("profile:setUp2FA")}</Button>
                  </div>
                ) : pendingCustomModal.activeMethod === "2fa" ? (
                  <>
                    <div style={{ fontSize: 13, opacity: 0.85 }}>{tr("profile:enterThe6DigitCodeFromTheAuthenticator")}</div>
                    <OTPInput
                      value={pendingCustomModal.verifyCode}
                      onChange={(val) =>
                        setPendingCustomModal((prev) =>
                          prev ? { ...prev, verifyCode: val } : null
                        )
                      }
                      length={6}
                      autoFocus
                    />
                    {twofaStatus?.email_configured &&
                      pendingCustomModal.verifyRequired === "2fa_or_email" && (
                        <button
                          type="button"
                          disabled={pendingCustomModal.sendingEmail}
                          onClick={() => {
                            setPendingCustomModal((prev) =>
                              prev ? { ...prev, activeMethod: "email", verifyCode: "" } : null
                            );
                            void handleSendActionChallenge();
                          }}
                          style={{
                            alignSelf: "flex-start",
                            background: "transparent",
                            border: "none",
                            padding: 0,
                            fontSize: 12,
                            color: "var(--color-accent)",
                            cursor: "pointer",
                            textDecoration: "underline",
                          }}
                        >
                          {pendingCustomModal.sendingEmail
                            ? tr("profile:sendingCode")
                            : tr("profile:confirmByEmail")}
                        </button>
                      )}
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: 13, opacity: 0.85 }}>
                      {pendingCustomModal.emailSent
                        ? tr("profile:enterTheOneTimeCodeSentToYour")
                        : tr("profile:requestAOneTimeCodeToYourEmail")}
                    </div>
                    <Input
                      placeholder={tr("profile:codeFromTheEmail6Digits")}
                      value={pendingCustomModal.verifyCode}
                      onChange={(e) =>
                        setPendingCustomModal((prev) =>
                          prev ? { ...prev, verifyCode: e.target.value } : null
                        )
                      }
                    />
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                      <button
                        type="button"
                        disabled={pendingCustomModal.sendingEmail}
                        onClick={() => void handleSendActionChallenge()}
                        style={{
                          background: "transparent",
                          border: "none",
                          padding: 0,
                          fontSize: 12,
                          color: "var(--color-accent)",
                          cursor: "pointer",
                          textDecoration: "underline",
                        }}
                      >
                        {pendingCustomModal.sendingEmail
                          ? tr("profile:sending")
                          : pendingCustomModal.emailSent
                          ? tr("profile:sendTheCodeAgain")
                          : tr("profile:sendCodeToEmail2")}
                      </button>
                      {twofaStatus?.enabled &&
                        pendingCustomModal.verifyRequired === "2fa_or_email" && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingCustomModal((prev) =>
                                prev ? { ...prev, activeMethod: "2fa", verifyCode: "" } : null
                              )
                            }
                            style={{
                              background: "transparent",
                              border: "none",
                              padding: 0,
                              fontSize: 12,
                              color: "var(--color-text-muted)",
                              cursor: "pointer",
                              textDecoration: "underline",
                            }}
                          >{tr("profile:backTo2FA")}</button>
                        )}
                    </div>
                  </>
                )}
              </div>
            )}

            {pendingCustomModal.activeMethod !== "setup_required" && (
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setPendingCustomModal(null)}
                >{tr("common:cancel")}</Button>
                <Button
                  type="button"
                  variant={pendingCustomModal.actionDef.variant === "danger" ? "danger" : "gradient"}
                  loading={Boolean(runningAction)}
                  disabled={
                    Boolean(runningAction) ||
                    (Boolean(pendingCustomModal.verifyRequired) &&
                      pendingCustomModal.verifyRequired !== "none" &&
                      pendingCustomModal.verifyCode.trim().length < 6)
                  }
                  onClick={() =>
                    void handleServiceAction(
                      pendingCustomModal.svc.id,
                      pendingCustomModal.actionDef.key,
                      pendingCustomModal.verifyCode.trim() || undefined,
                      pendingCustomModal.actionDef.label
                    )
                  }
                >
                  {runningAction ? tr("profile:executing") : tr("common:confirm")}
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
};
