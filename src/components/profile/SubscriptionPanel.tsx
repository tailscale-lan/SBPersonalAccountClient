import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { QRCode } from "@unvislate/sbui-sdk/components/qr/QRCode";
import { BookOpen, Check, Copy, QrCode, RotateCcw, Route } from "lucide-react";
import { ApiError } from "@/api/client";
import {
  getSubscription,
  resetSubscriptionLink,
  type SubscriptionCard,
} from "@/api/endpoints/subscription";
import { useCopy } from "@/hooks/use-copy";
import { formatDate, formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/Button/Button";
import { Modal } from "@/components/ui/Modal/Modal";
import { Skeleton } from "@/components/motion";
import { RoutingModal } from "./RoutingModal";
import styles from "./SubscriptionPanel.module.scss";

const RESET_LABELS: Record<string, string> = {
  NO_RESET: "Без сброса",
  DAY: "Каждый день",
  WEEK: "Каждую неделю",
  MONTH: "1-го числа каждого месяца",
  MONTH_ROLLING: "Каждый месяц с даты покупки",
};

const PANEL_STATE: Record<string, string> = {
  LIMITED: "Трафик исчерпан — дождитесь сброса или продлите подписку",
  EXPIRED: "Срок подписки истёк — продлите её, чтобы снова подключиться",
  DISABLED: "Подписка отключена",
};

function formatBytes(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(gb >= 100 ? 0 : 2)} ГБ`;
  return `${(bytes / 1024 ** 2).toFixed(1)} МБ`;
}

interface SubscriptionPanelProps {
  usvcId: number;
  onOpenInstruction: (markdown: string) => void;
}

export const SubscriptionPanel: React.FC<SubscriptionPanelProps> = ({ usvcId, onOpenInstruction }) => {
  const qc = useQueryClient();
  const { copy, copiedKey } = useCopy();
  const [qrOpen, setQrOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [routingOpen, setRoutingOpen] = useState(false);

  const queryKey = ["subscription", "card", usvcId];
  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: () => getSubscription(usvcId),
    staleTime: 30_000,
    retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
  });

  if (isLoading) {
    return <Skeleton height={120} rounded="md" />;
  }
  if (error || !data) {
    const pending = error instanceof ApiError && error.status === 409;
    return (
      <div className={styles.notice}>
        {pending ? "Подписка настраивается, данные появятся через минуту" : "Не удалось загрузить данные подписки"}
      </div>
    );
  }

  const card: SubscriptionCard = data;
  const limit = card.traffic.limit_bytes;
  const used = card.traffic.used_bytes;
  const percent = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  const copyKey = `sub-${card.id}`;
  const panelState = card.panel_status ? PANEL_STATE[card.panel_status] : undefined;

  const handleReset = async () => {
    try {
      setResetting(true);
      const next = await resetSubscriptionLink(card.id);
      qc.setQueryData(queryKey, next);
      await qc.invalidateQueries({ queryKey: ["user-services"] });
      toast.success("Ссылка подписки обновлена. Добавьте новую ссылку в приложение");
      setConfirmReset(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Не удалось сбросить ссылку");
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className={styles.panel}>
      {panelState && <div className={styles.warning}>{panelState}</div>}

      <div className={styles.traffic}>
        <div className={styles.trafficHead}>
          <span className={styles.label}>Трафик</span>
          <span className={styles.trafficValue}>
            {formatBytes(used)} / {limit > 0 ? formatBytes(limit) : "без ограничений"}
          </span>
        </div>
        {limit > 0 && (
          <div
            className={styles.bar}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(percent)}
            aria-label="Использованный трафик"
          >
            <div
              className={`${styles.barFill} ${percent >= 90 ? styles.barDanger : ""}`.trim()}
              style={{ width: `${percent}%` }}
            />
          </div>
        )}
      </div>

      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt>Сброс трафика</dt>
          <dd>{RESET_LABELS[card.reset_strategy] || card.reset_strategy}</dd>
        </div>
        {card.next_reset_at && (
          <div className={styles.fact}>
            <dt>Следующий сброс</dt>
            <dd>{formatDate(card.next_reset_at)}</dd>
          </div>
        )}
        <div className={styles.fact}>
          <dt>Устройства</dt>
          <dd>{card.device_limit ? `до ${card.device_limit} устройств` : "без ограничений"}</dd>
        </div>
        {card.online_at && (
          <div className={styles.fact}>
            <dt>Последнее подключение</dt>
            <dd>{formatDateTime(card.online_at)}</dd>
          </div>
        )}
      </dl>

      <div className={styles.linkBox}>
        <code className={styles.linkValue}>{card.subscription_url}</code>
        <div className={styles.linkActions}>
          <button
            type="button"
            className={styles.iconBtn}
            onClick={() => setQrOpen(true)}
            title="Показать QR-код"
            aria-label="Показать QR-код"
          >
            <QrCode size={15} />
          </button>
          <button
            type="button"
            className={styles.copyBtn}
            onClick={() => copy(card.subscription_url, copyKey)}
          >
            {copiedKey === copyKey ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedKey === copyKey ? "Скопировано" : "Копировать ссылку"}</span>
          </button>
        </div>
      </div>

      <div className={styles.actions}>
        {card.instructions_md && (
          <button
            type="button"
            className={styles.pillBtn}
            onClick={() => onOpenInstruction(card.instructions_md)}
          >
            <BookOpen size={14} />
            <span>Инструкция по подключению</span>
          </button>
        )}
        {card.status === "active" && (
          <button type="button" className={styles.pillBtn} onClick={() => setRoutingOpen(true)}>
            <Route size={14} />
            <span>Маршрутизация</span>
          </button>
        )}
        <button type="button" className={styles.pillBtn} onClick={() => setConfirmReset(true)}>
          <RotateCcw size={14} />
          <span>Сбросить ссылку</span>
        </button>
        {card.synced_at && (
          <span className={styles.synced}>Обновлено {formatDateTime(card.synced_at)}</span>
        )}
      </div>

      <RoutingModal usvcId={card.id} isOpen={routingOpen} onClose={() => setRoutingOpen(false)} />

      <Modal isOpen={qrOpen} onClose={() => setQrOpen(false)} title="QR-код подписки" maxWidth={360}>
        <div className={styles.qrWrap}>
          <QRCode
            value={card.subscription_url}
            size={260}
            plateRadius={16}
            theme="light"
            color="#09090b"
            backgroundColor="#ffffff"
            style={{ color: "#09090b" }}
          />
          <p className={styles.qrHint}>Отсканируйте код в приложении, чтобы импортировать подписку</p>
        </div>
      </Modal>

      <Modal
        isOpen={confirmReset}
        onClose={() => (resetting ? undefined : setConfirmReset(false))}
        title="Сбросить ссылку подписки?"
        maxWidth={420}
      >
        <p className={styles.confirmText}>
          Старая ссылка и все подключённые по ней устройства перестанут работать. Новую ссылку нужно
          будет заново добавить в приложение на каждом устройстве.
        </p>
        <div className={styles.confirmActions}>
          <Button variant="secondary" size="md" disabled={resetting} onClick={() => setConfirmReset(false)}>
            Отмена
          </Button>
          <Button
            variant="gradient"
            size="md"
            loading={resetting}
            icon={<RotateCcw size={14} />}
            onClick={() => void handleReset()}
          >
            Сбросить
          </Button>
        </div>
      </Modal>
    </div>
  );
};
