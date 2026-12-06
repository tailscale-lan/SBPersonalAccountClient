import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { ApiError } from "@/api/client";
import {
  deleteRouting,
  getRouting,
  saveRouting,
  type RoutingOutbound,
  type RoutingState,
} from "@/api/endpoints/subscription";
import { formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/Badge/Badge";
import { Button } from "@/components/ui/Button/Button";
import { Modal } from "@/components/ui/Modal/Modal";
import { Skeleton } from "@/components/motion";
import styles from "./RoutingModal.module.scss";

const KIND_LABELS: Record<RoutingOutbound["kind"], string> = {
  socks: "SOCKS5",
  shadowsocks: "Shadowsocks",
  wireguard: "WireGuard",
};

const OUTBOUND_PLACEHOLDER = [
  "SOCKS5: HOST:PORT:USER:PASS, USER:PASS@HOST:PORT или HOST:PORT",
  "Shadowsocks: ss://…",
  "WireGuard / WARP: вставьте конфиг [Interface] … [Peer] …",
].join("\n");

const RULES_PLACEHOLDER = ["example.com", "full:api.example.com", "geosite:openai", "geoip:us", "203.0.113.0/24"].join(
  "\n"
);

function StatusLine({ state }: { state: RoutingState }) {
  if (state.status === "none") {
    return <span className={styles.statusText}>Маршрут не настроен — весь трафик идёт через узел</span>;
  }
  if (state.status === "applied") {
    return (
      <>
        <Badge variant="success" size="sm" dot>
          Действует
        </Badge>
        {state.applied_at && (
          <span className={styles.statusText}>применён {formatDateTime(state.applied_at)}</span>
        )}
      </>
    );
  }
  if (state.status === "error") {
    return (
      <>
        <Badge variant="danger" size="sm">
          Не применён
        </Badge>
        <span className={styles.statusError}>{state.error}</span>
      </>
    );
  }
  return (
    <>
      <Badge variant="warning" size="sm">
        Ожидает применения
      </Badge>
      <span className={styles.statusText}>
        {state.immediate || !state.next_apply_at
          ? "вступит в силу в течение минуты"
          : `вступит в силу до ${formatDateTime(state.next_apply_at)}`}
      </span>
    </>
  );
}

interface RoutingFormProps {
  usvcId: number;
  data: RoutingState;
  onSaved: (next: RoutingState) => void;
  onBusyChange: (busy: boolean) => void;
}

const RoutingForm: React.FC<RoutingFormProps> = ({ usvcId, data, onSaved, onBusyChange }) => {
  const [outbound, setOutbound] = useState("");
  const [rules, setRules] = useState(data.rules.join("\n"));
  const [busy, setBusyState] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const ruleLines = rules.split("\n").filter((line) => line.trim());
  const maxRules = data.limits.max_rules;

  const setBusy = (value: boolean) => {
    setBusyState(value);
    onBusyChange(value);
  };

  const handleSave = async () => {
    if (!outbound.trim() && !data.outbound) {
      setFormError("Укажите выход");
      return;
    }
    try {
      setBusy(true);
      setFormError(null);
      const next = await saveRouting(usvcId, { outbound: outbound.trim() || null, rules: ruleLines });
      toast.success("Маршрут сохранён");
      setBusy(false);
      onSaved(next);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.detail : "Не удалось сохранить маршрут");
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    try {
      setBusy(true);
      const next = await deleteRouting(usvcId);
      toast.success("Маршрут удалён");
      setBusy(false);
      onSaved(next);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : "Не удалось удалить маршрут");
      setBusy(false);
    }
  };

  return (
    <div className={styles.body}>
      <p className={styles.intro}>
        Трафик к указанным адресам пойдёт с узла через ваш выход. Остальной трафик не меняется.
      </p>

      <div className={styles.status}>
        <StatusLine state={data} />
      </div>

      <label className={styles.field}>
        <span className={styles.fieldLabel}>Выход</span>
        {data.outbound && (
          <span className={styles.current}>
            Сейчас: {KIND_LABELS[data.outbound.kind]} {data.outbound.host}:{data.outbound.port}
            {data.outbound.auth ? " (с авторизацией)" : ""}
          </span>
        )}
        <textarea
          className={styles.textarea}
          rows={3}
          value={outbound}
          onChange={(e) => setOutbound(e.target.value)}
          placeholder={data.outbound ? "Оставьте пустым, чтобы не менять выход" : OUTBOUND_PLACEHOLDER}
          spellCheck={false}
          autoComplete="off"
        />
        <span className={styles.hint}>Только публичные адреса. Данные выхода хранятся в зашифрованном виде.</span>
      </label>

      <label className={styles.field}>
        <span className={styles.fieldLabel}>
          Правила
          <span className={ruleLines.length > maxRules ? styles.counterOver : styles.counter}>
            {ruleLines.length}/{maxRules}
          </span>
        </span>
        <textarea
          className={styles.textarea}
          rows={7}
          value={rules}
          onChange={(e) => setRules(e.target.value)}
          placeholder={RULES_PLACEHOLDER}
          spellCheck={false}
          autoComplete="off"
        />
        <span className={styles.hint}>
          Одно правило в строке: домен, IP или подсеть, geosite:имя или geoip:код.
        </span>
      </label>

      <div className={styles.lists}>
        <span className={styles.hint}>Доступные geosite:</span>
        <div className={styles.chips}>
          {data.limits.geosite.map((name) => (
            <code key={name} className={styles.chip}>
              {name}
            </code>
          ))}
        </div>
        <span className={styles.hint}>Доступные geoip:</span>
        <div className={styles.chips}>
          {data.limits.geoip.map((name) => (
            <code key={name} className={styles.chip}>
              {name}
            </code>
          ))}
        </div>
      </div>

      {formError && <p className={styles.statusError}>{formError}</p>}

      <div className={styles.actions}>
        {data.outbound && (
          <Button
            variant="ghost"
            size="md"
            disabled={busy}
            icon={<Trash2 size={14} />}
            onClick={() => void handleDelete()}
          >
            Удалить маршрут
          </Button>
        )}
        <Button
          variant="gradient"
          size="md"
          disabled={ruleLines.length > maxRules}
          loading={busy}
          onClick={() => void handleSave()}
        >
          Сохранить
        </Button>
      </div>
    </div>
  );
};

interface RoutingModalProps {
  usvcId: number;
  isOpen: boolean;
  onClose: () => void;
}

export const RoutingModal: React.FC<RoutingModalProps> = ({ usvcId, isOpen, onClose }) => {
  const qc = useQueryClient();
  const queryKey = ["subscription", "routing", usvcId];
  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: () => getRouting(usvcId),
    enabled: isOpen,
  });
  const [busy, setBusy] = useState(false);

  return (
    <Modal isOpen={isOpen} onClose={() => (busy ? undefined : onClose())} title="Маршрутизация" maxWidth={560}>
      {isLoading ? (
        <Skeleton height={260} rounded="md" />
      ) : error || !data ? (
        <p className={styles.statusError}>
          {error instanceof ApiError ? error.detail : "Не удалось загрузить маршрут"}
        </p>
      ) : !data.enabled ? (
        <p className={styles.statusText}>Пользовательские маршруты отключены администратором</p>
      ) : (
        <RoutingForm
          key={`${isOpen}-${data.updated_at ?? "none"}-${data.status}`}
          usvcId={usvcId}
          data={data}
          onBusyChange={setBusy}
          onSaved={(next) => qc.setQueryData(queryKey, next)}
        />
      )}
    </Modal>
  );
};
