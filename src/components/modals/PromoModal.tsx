import { useTranslation } from "react-i18next"
import React, { useState } from "react";
import { api, ApiError } from "@/api/client";
import { Modal } from "@/components/ui/Modal/Modal";
import { Button } from "@/components/ui/Button/Button";
import { Input } from "@/components/ui/Input/Input";
import { toast } from "sonner";
import { Tag, Sparkles } from "lucide-react";
import styles from "./PromoModal.module.scss";

export interface PromoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const PromoModal: React.FC<PromoModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { t: tr } = useTranslation()
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      toast.error(tr("modals:enterAPromoCode"));
      return;
    }

    try {
      setSubmitting(true);
      const res = await api.post<{
        kind: string;
        message: string;
        bonus_added?: number | null;
        order_id?: number | null;
      }>("/promocodes/redeem", { code: cleanCode });

      if (res.bonus_added) {
        toast.success(res.message || tr("modals:bonusesCredited", { arg0: res.bonus_added }));
      } else if (res.order_id) {
        toast.success(res.message || tr("modals:serviceIssuedOrder", { arg0: res.order_id }));
      } else {
        toast.success(res.message || tr("modals:promoCodeActivated"));
      }
      setCode("");
      onSuccess?.();
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : tr("modals:invalidOrExpiredPromoCode");
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={tr("modals:promoCODEACTIVATION")}
      subtitle={tr("modals:enterACouponOrGiftCodeToGet")}
      maxWidth={420}
      variant="sheet"
    >
      <form onSubmit={handleRedeem} className={styles.form}>
        <Input
          label={tr("common:promoCode")}
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={tr("modals:promoXXXXXXXX")}
          leftIcon={<Tag size={17} />}
          autoFocus
        />

        <Button
          type="submit"
          variant="gradient"
          size="lg"
          loading={submitting}
          disabled={!code.trim()}
          className={styles.submitBtn}
          icon={<Sparkles size={17} />}
        >{tr("modals:activate")}</Button>
      </form>
    </Modal>
  );
};
