import { useTranslation } from "react-i18next";
import React from "react";
import { Link } from "react-router-dom";
import { Link2Off, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button/Button";
import styles from "./IdemResolveState.module.scss";

export const IdemResolveLoading: React.FC = () => {
  const { t: tr } = useTranslation();
  return (
    <div className={styles.card}>
      <Loader2 size={24} className={styles.spin} />
      <p className={styles.text}>{tr("common:openingPage")}</p>
    </div>
  );
};

export interface IdemResolveErrorProps {
  message: string;
  fallbackTo?: "/profile" | "/profile/payments" | "/profile/services";
  fallbackLabel?: string;
}

export const IdemResolveError: React.FC<IdemResolveErrorProps> = ({
  message,
  fallbackTo = "/profile/payments",
  fallbackLabel,
}) => {
  const { t: tr } = useTranslation();
  return (
    <div className={styles.card} role="alert">
      <div className={styles.iconWrap}>
        <Link2Off size={24} />
      </div>
      <h3 className={styles.title}>{message}</h3>
      <p className={styles.text}>{tr("common:linkMayBeStale")}</p>
      <Link to={fallbackTo}>
        <Button variant="secondary" size="md">
          {fallbackLabel ?? tr("profile:toPayments")}
        </Button>
      </Link>
    </div>
  );
};
