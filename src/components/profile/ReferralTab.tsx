import { useTranslation } from "react-i18next"
import React from "react";
import { useQuery } from "@tanstack/react-query";
import { getReferrals } from "@/api/endpoints/user";
import type { UserProfile } from "@/api/types";
import { useCopy } from "@/hooks/use-copy";
import { useBranding } from "@/hooks/use-branding";
import { formatDate } from "@/lib/format";
import { Skeleton } from "@/components/motion";
import { Copy, Check, Users, Link2 } from "lucide-react";
import styles from "./ReferralTab.module.scss";

export interface ReferralTabProps {
  user: UserProfile;
}

export const ReferralTab: React.FC<ReferralTabProps> = ({ user }) => {
  const { t: tr } = useTranslation()
  const { copy, copiedKey } = useCopy();
  const { branding } = useBranding();
  const emailMode = branding.email_required;
  const refCode = user.ref_code || "";
  const refLink = refCode
    ? `${window.location.origin}/register?ref=${refCode}`
    : `${window.location.origin}/register`;

  const { data: referrals = [], isLoading } = useQuery({
    queryKey: ["user-referrals"],
    queryFn: async () => {
      try {
        return await getReferrals();
      } catch {
        return [];
      }
    },
  });

  return (
    <div className={styles.wrapper}>
      <section className={styles.sectionCard}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>{tr("profile:partnerLINK")}</h2>
          <p className={styles.sectionSubtitle}>{tr("profile:inviteFriendsWithALinkOrCodeAnd")}</p>
        </div>

        <div className={styles.shareGrid}>
          <div className={styles.shareBox}>
            <span className={styles.shareLabel}>{tr("profile:referralLink")}</span>
            <div className={styles.copyRow}>
              <span className={styles.copyText}>
                <Link2 size={14} className={styles.rowIcon} />
                <span className={styles.truncate}>{refLink}</span>
              </span>
              <button
                type="button"
                className={styles.copyBtn}
                onClick={() => copy(refLink, "tab-ref-link")}
              >
                {copiedKey === "tab-ref-link" ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedKey === "tab-ref-link" ? tr("profile:done") : tr("common:copy")}</span>
              </button>
            </div>
          </div>

          {refCode && (
            <div className={styles.shareBox}>
              <span className={styles.shareLabel}>{tr("profile:yourPromoCode")}</span>
              <div className={styles.copyRow}>
                <code className={styles.monoCode}>{refCode}</code>
                <button
                  type="button"
                  className={styles.copyBtn}
                  onClick={() => copy(refCode, "tab-ref-code")}
                >
                  {copiedKey === "tab-ref-code" ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedKey === "tab-ref-code" ? tr("profile:done") : tr("common:copy")}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className={styles.sectionCard}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>{tr("profile:invitedUSERS")}</h2>
          <p className={styles.sectionSubtitle}>{tr("profile:listOfUsersWhoSignedUpWithYour")}</p>
        </div>

        {isLoading ? (
          <div className={styles.loadingList}>
            <Skeleton height={54} rounded="md" />
            <Skeleton height={54} rounded="md" />
          </div>
        ) : referrals.length === 0 ? (
          <div className={styles.emptyBlock}>
            <div className={styles.emptyIconWrap}>
              <Users size={24} />
            </div>
            <h3 className={styles.emptyTitle}>{tr("profile:noInvitedFriendsYet")}</h3>
            <p className={styles.emptySubtitle}>{tr("profile:shareYourReferralLinkAllSignUpsWill")}</p>
          </div>
        ) : (
          <div className={styles.list}>
            {referrals.map((r) => {
              // 邮箱注册模式下登录名就是对方的邮箱前缀，只显示打码后的邮箱。
              const name = emailMode ? r.email_masked || "—" : `@${r.login}`;
              return (
              <div key={r.id} className={styles.refRow}>
                <div className={styles.refAvatar}>
                  {r.avatar_url ? (
                    <img src={r.avatar_url} alt={name} className={styles.refAvatarImg} />
                  ) : (
                    <span>{name.replace("@", "").slice(0, 2).toUpperCase()}</span>
                  )}
                </div>
                <span className={styles.refLogin}>{name}</span>
                <span className={styles.refDate}>{formatDate(r.created_at)}</span>
              </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
