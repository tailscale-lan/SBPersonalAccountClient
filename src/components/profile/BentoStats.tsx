import { translate } from "@/i18n"
import { useTranslation } from "react-i18next"
import React, { useRef, useState } from "react";
import { uploadAvatar } from "@/api/endpoints/user";
import { ApiError } from "@/api/client";
import type { UserProfile } from "@/api/types";
import { useCopy } from "@/hooks/use-copy";
import { useBranding } from "@/hooks/use-branding";
import { displayHandle, displayName } from "@/lib/user";
import { formatCurrency, formatDate } from "@/lib/format";
import { Badge } from "@/components/ui/Badge/Badge";
import { toast } from "sonner";
import { Camera, Copy, Check, Sparkles, Wallet } from "lucide-react";
import clsx from "clsx";
import styles from "./BentoStats.module.scss";

// API 返回的系统角色键保持原样，这里换成显示名称。
const ROLE_LABELS: Record<string, string> = {
  get guest() { return translate("profile:guest") },
  get banned() { return translate("profile:blocked") },
  get admin() { return translate("profile:administrator") },
  get owner() { return translate("profile:owner") },
};

export interface BentoStatsProps {
  user: UserProfile;
  currency: string;
  purchasesCount: number;
  activeServicesCount: number;
  onAvatarUpdated: () => Promise<unknown>;
  onOpenTopUp: () => void;
}

export const BentoStats: React.FC<BentoStatsProps> = ({
  user,
  currency,
  purchasesCount,
  activeServicesCount,
  onAvatarUpdated,
  onOpenTopUp,
}) => {
  const { t: tr } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { copy, copiedKey } = useCopy();

  const { branding } = useBranding();
  const emailMode = branding.email_required;
  const balance = Number(user.balance ?? 0);
  const bonusBalance = Number(user.bonus_balance ?? 0);
  const referralBonusEarned = Number(user.referral_bonus_earned ?? 0);
  const referralCount = user.referral_count ?? 0;

  const handleAvatarFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error(tr("profile:selectAnImagePNGJPGWEBP"));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error(tr("profile:theMaximumFileSizeIs10MB"));
      return;
    }

    const toastId = toast.loading(tr("profile:uploadingAvatar"));
    try {
      setUploading(true);
      await uploadAvatar(file);
      await onAvatarUpdated();
      toast.success(tr("profile:avatarUpdated"), { id: toastId });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : tr("profile:avatarUploadError");
      toast.error(msg, { id: toastId });
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.[0]) {
      handleAvatarFile(e.dataTransfer.files[0]);
    }
  };

  return (
    <div className={styles.grid}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className={styles.hiddenInput}
        onChange={(e) => {
          if (e.target.files?.[0]) handleAvatarFile(e.target.files[0]);
          e.target.value = "";
        }}
      />

      {/* Col 1: Identity + Balance */}
      <div className={styles.identityCard}>
        <div className={styles.identityTop}>
          <button
            type="button"
            className={clsx(styles.avatarBtn, dragging && styles.avatarDragging)}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            disabled={uploading}
            title={tr("profile:clickOrDragAPhotoToChangeThe")}
          >
            {user.avatar_url ? (
              <img src={user.avatar_url} alt={displayName(user, emailMode)} className={styles.avatarImg} />
            ) : (
              <span className={styles.avatarInitials}>
                {displayName(user, emailMode).slice(0, 2).toUpperCase() || "U"}
              </span>
            )}
            <span className={styles.avatarEditBadge} aria-hidden="true">
              <Camera size={13} />
            </span>
          </button>

          <div className={styles.userMeta}>
            <div className={styles.loginRow}>
              <span className={styles.loginText}>{displayHandle(user, emailMode)}</span>
              {user.role && user.role !== "user" && (
                <Badge variant="accent" size="sm">
                  {ROLE_LABELS[user.role] ?? user.role}
                </Badge>
              )}
            </div>
            <span className={styles.memberSince}>{tr("profile:withUsSince")} {formatDate(user.created_at)}
            </span>
          </div>
        </div>

        <div className={styles.balanceFooter}>
          <div className={styles.balanceBlock}>
            <span className={styles.balanceLabel}>
              <Wallet size={13} />
              <span>{tr("profile:currentBalance")}</span>
            </span>
            <div className={styles.balanceValRow}>
              <span className={styles.balanceValue}>
                {formatCurrency(balance, currency)}
              </span>
              {bonusBalance > 0 && (
                <span className={styles.bonusInlineTag} title={tr("common:bonusBalance")}>
                  <Sparkles size={12} />
                  +{formatCurrency(bonusBalance, currency)} {tr("common:bonus")}</span>
              )}
            </div>
          </div>

          <button
            type="button"
            className={styles.topUpInlineBtn}
            onClick={onOpenTopUp}
          >{tr("common:topUp")}</button>
        </div>
      </div>

      {/* Col 2: Static Metrics Stack (strictly NO hover effects) */}
      <div className={styles.metricsCard}>
        <div className={styles.metricRow}>
          <span className={styles.metricLabel}>{tr("profile:totalPurchases")}</span>
          <span className={styles.metricValue}>{purchasesCount}</span>
        </div>
        <div className={styles.metricRow}>
          <span className={styles.metricLabel}>{tr("profile:activeServices")}</span>
          <span className={styles.metricValue}>{activeServicesCount}</span>
        </div>
        <div className={styles.metricRow}>
          <span className={styles.metricLabel}>{tr("common:friendsInvited")}</span>
          <span className={styles.metricValue}>{referralCount}</span>
        </div>
      </div>

      {/* Col 3: Referral Code & Earned Bonuses */}
      <div className={styles.bonusCard}>
        <div className={styles.bonusHeader}>
          <div className={styles.bonusTitleRow}>
            <Sparkles size={15} className={styles.bonusIcon} />
            <span className={styles.bonusTitle}>{tr("profile:referralCode")}</span>
          </div>
          <Badge variant={referralBonusEarned > 0 ? "accent" : "muted"} size="sm" dot={referralBonusEarned > 0}>{tr("profile:earned")} {referralBonusEarned.toFixed(0)} {tr("profile:bonuses")}</Badge>
        </div>

        <div className={styles.bonusBody}>
          <p className={styles.bonusHint}>{tr("profile:shareYourCodeWithFriendsAndGetBonuses")}</p>
        </div>

        <div className={styles.refCodeRow}>
          <code className={styles.refCode}>{user.ref_code || "—"}</code>
          {user.ref_code && (
            <button
              type="button"
              className={styles.copyCodeBtn}
              onClick={() => copy(user.ref_code!, "ref-code")}
              title={tr("profile:copyReferralCode")}
            >
              {copiedKey === "ref-code" ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedKey === "ref-code" ? tr("profile:done") : tr("common:copy")}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
