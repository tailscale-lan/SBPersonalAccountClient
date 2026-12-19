import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api/client";
import type { UserService } from "@/api/types";
import { Button } from "@/components/ui/Button/Button";
import { Input } from "@/components/ui/Input/Input";
import { Modal } from "@/components/ui/Modal/Modal";

/** 与后端 user_services.note 的长度一致。 */
export const SERVICE_NOTE_MAX = 60;

interface ServiceNoteModalProps {
  service: UserService | null;
  onClose: () => void;
}

/** 编辑已购服务的备注：只是用户自己看的标签，留空保存即清除。 */
export function ServiceNoteModal({ service, onClose }: ServiceNoteModalProps) {
  const { t: tr } = useTranslation();
  return (
    <Modal
      isOpen={Boolean(service)}
      onClose={onClose}
      title={tr("profile:serviceNote")}
      subtitle={service ? tr("profile:order3", { arg0: service.id }) : undefined}
      maxWidth={420}
    >
      {service && <NoteForm key={service.id} service={service} onDone={onClose} />}
    </Modal>
  );
}

function NoteForm({ service, onDone }: { service: UserService; onDone: () => void }) {
  const { t: tr } = useTranslation();
  const qc = useQueryClient();
  const [value, setValue] = useState(service.note ?? "");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/user/services/${service.id}/note`, { note: value });
      await qc.invalidateQueries({ queryKey: ["user-services"] });
      onDone();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.detail : tr("profile:failedToSaveTheNote"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      style={{ display: "flex", flexDirection: "column", gap: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Input
        autoFocus
        value={value}
        maxLength={SERVICE_NOTE_MAX}
        placeholder={tr("profile:serviceNotePlaceholder")}
        hint={`${value.length} / ${SERVICE_NOTE_MAX}`}
        onChange={(e) => setValue(e.target.value)}
      />
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
        <Button type="button" variant="outline" onClick={onDone}>
          {tr("common:cancel")}
        </Button>
        <Button type="submit" loading={saving}>
          {tr("profile:saveNote")}
        </Button>
      </div>
    </form>
  );
}
