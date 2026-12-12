import { useTranslation } from "react-i18next"
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  get2faStatus,
  getSessions,
  setup2fa,
  enable2fa,
  disable2fa,
  request2faEmailReset,
  confirm2faEmailReset,
  getGdprStatus,
  exportGdprData,
  deleteGdprAccount,
  changeNickname,
  changeEmail,
  changePassword,
  revokeSession,
} from "@/api/endpoints/user";
import { ApiError } from "@/api/client";
import type { UserProfile } from "@/api/types";
import { useCopy } from "@/hooks/use-copy";
import { useBranding } from "@/hooks/use-branding";
import { formatDateTime } from "@/lib/format";
import { parseUserAgent } from "@/utils/ua-parser";
import { Button } from "@/components/ui/Button/Button";
import { Badge } from "@/components/ui/Badge/Badge";
import { Modal } from "@/components/ui/Modal/Modal";
import { Input } from "@/components/ui/Input/Input";
import { EmailField } from "@/components/auth/EmailField";
import { OTPInput } from "@/components/ui/OTPInput/OTPInput";
import { Skeleton } from "@/components/motion";
import { QRCode } from "@unvislate/sbui-sdk/components/qr/QRCode";
import { toast } from "sonner";
import {
  KeyRound,
  User,
  Mail,
  Key,
  Shield,
  Smartphone,
  Laptop,
  Trash2,
  Copy,
  AlertTriangle,
  LogOut,
  Lock,
} from "lucide-react";
import styles from "./PersonalDataTab.module.scss";

export interface PersonalDataTabProps {
  user: UserProfile;
  onUserUpdated: () => Promise<unknown>;
  onLogout: () => Promise<void>;
}

const getErrorMsg = (err: unknown, fallback: string) =>
  err instanceof ApiError ? err.detail : err instanceof Error ? err.message : fallback;

export const PersonalDataTab: React.FC<PersonalDataTabProps> = ({
  user,
  onUserUpdated,
  onLogout,
}) => {
  const { t: tr } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams();
  const { copy } = useCopy();
  const handledQueryActionRef = useRef<string | null>(null);

  // Nickname modal
  const { branding } = useBranding();
  // 邮箱注册模式下用户名只是系统内部标识，不展示给用户。
  const emailMode = branding.email_required;
  const [nicknameOpen, setNicknameOpen] = useState(false);
  const [newNickname, setNewNickname] = useState("");
  const [savingNickname, setSavingNickname] = useState(false);

  // Email modal
  const [emailOpen, setEmailOpen] = useState(false);
  const [newEmailDraft, setNewEmailDraft] = useState<string | null>(null);
  const [emailPassword, setEmailPassword] = useState("");
  const [emailTotpCode, setEmailTotpCode] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);

  // Password modal
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  // 2FA setup / disable
  const [twoFaSetupOpen, setTwoFaSetupOpen] = useState(false);
  const [twoFaSetupData, setTwoFaSetupData] = useState<{
    secret: string;
    otpauth_url: string;
  } | null>(null);
  const [twoFaCode, setTwoFaCode] = useState("");
  const [enabling2Fa, setEnabling2Fa] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  const [twoFaDisableOpen, setTwoFaDisableOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState("");
  const [disabling2Fa, setDisabling2Fa] = useState(false);
  const [emailResetMode, setEmailResetMode] = useState(false);
  const [emailResetSent, setEmailResetSent] = useState(false);
  const [emailResetCode, setEmailResetCode] = useState("");
  const [gdprExporting, setGdprExporting] = useState(false);
  const [gdprBypassCode, setGdprBypassCode] = useState("");
  const [gdprDeleteOpen, setGdprDeleteOpen] = useState(false);
  const [gdprDeleteSecret, setGdprDeleteSecret] = useState("");
  const [gdprDeleting, setGdprDeleting] = useState(false);

  // Queries
  const {
    data: twoFaStatus,
    isLoading: twoFaLoading,
    refetch: refetch2FA,
  } = useQuery({
    queryKey: ["user-2fa-status"],
    queryFn: async () => {
      try {
        return await get2faStatus();
      } catch {
        return { enabled: Boolean(user.totp_enabled), required: false, recovery_codes_left: 0 };
      }
    },
  });

  const {
    data: sessions = [],
    isLoading: sessionsLoading,
    refetch: refetchSessions,
  } = useQuery({
    queryKey: ["user-sessions"],
    queryFn: async () => {
      try {
        return await getSessions();
      } catch {
        return [];
      }
    },
  });

  const {
    data: gdprStatus,
    refetch: refetchGdpr,
  } = useQuery({
    queryKey: ["user-gdpr-status"],
    queryFn: async () => {
      try {
        return await getGdprStatus();
      } catch {
        return null;
      }
    },
  });

  const handleRequest2FAEmailReset = async () => {
    try {
      setDisabling2Fa(true);
      await request2faEmailReset();
      setEmailResetSent(true);
      toast.success(tr("profile:a2FAResetCodeWasSentToYour"));
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:2faResetByEmailIsUnavailable")));
    } finally {
      setDisabling2Fa(false);
    }
  };

  const handleConfirm2FAEmailReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailResetCode.trim()) return;
    try {
      setDisabling2Fa(true);
      await confirm2faEmailReset(emailResetCode.trim());
      toast.success(tr("profile:2faReset"));
      setTwoFaDisableOpen(false);
      setEmailResetMode(false);
      setEmailResetSent(false);
      setEmailResetCode("");
      clearModalQueryParam();
      refetch2FA();
      onUserUpdated();
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:invalidOrExpiredCode")));
    } finally {
      setDisabling2Fa(false);
    }
  };

  const handleExportGdpr = async () => {
    try {
      setGdprExporting(true);
      const data = await exportGdprData(gdprBypassCode.trim() || undefined);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `account-data-${user.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(tr("profile:personalDataArchiveCreated"));
      setGdprBypassCode("");
      void refetchGdpr();
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:failedToExportData")));
      void refetchGdpr();
    } finally {
      setGdprExporting(false);
    }
  };

  const handleConfirmGdprDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setGdprDeleting(true);
      await deleteGdprAccount(
        twoFaStatus?.enabled
          ? { confirm: true, totp_code: gdprDeleteSecret.trim() }
          : { confirm: true, password: gdprDeleteSecret }
      );
      toast.success(tr("profile:accountAnonymizedAndDeactivated"));
      setGdprDeleteOpen(false);
      onLogout();
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:failedToDeleteTheAccount")));
    } finally {
      setGdprDeleting(false);
    }
  };

  const handleSaveNickname = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newNickname.trim();
    if (clean.length < 3) {
      toast.error(tr("profile:theNicknameMustBeAtLeast3Characters"));
      return;
    }
    try {
      setSavingNickname(true);
      await changeNickname(clean);
      await onUserUpdated();
      toast.success(tr("profile:nicknameUpdated"));
      setNicknameOpen(false);
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:nicknameChangeError")));
    } finally {
      setSavingNickname(false);
    }
  };

  const emailNeedsPassword = user.has_pass === true;
  const emailNeedsTotp =
    user.has_pass !== undefined &&
    Boolean(twoFaStatus?.enabled || user.totp_enabled);
  const emailChangeBlocked = user.has_pass === false && !emailNeedsTotp;

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = (newEmailDraft ?? user.email ?? "").trim();
    if (!clean.includes("@")) {
      toast.error(tr("profile:enterAValidEmail"));
      return;
    }
    if (emailChangeBlocked) {
      toast.error(tr("profile:setPasswordOr2faFirst"));
      return;
    }
    if (emailNeedsPassword && !emailPassword.trim()) {
      toast.error(tr("profile:enterCurrentPassword"));
      return;
    }
    if (emailNeedsTotp && emailTotpCode.length !== 6) {
      toast.error(tr("profile:enter2faCode"));
      return;
    }
    try {
      setSavingEmail(true);
      await changeEmail({
        email: clean,
        current_password: emailNeedsPassword ? emailPassword : undefined,
        totp_code: emailNeedsTotp ? emailTotpCode : undefined,
      });
      await onUserUpdated();
      toast.success(tr("profile:emailUpdatedConfirm"));
      setEmailOpen(false);
      setNewEmailDraft(null);
      setEmailPassword("");
      setEmailTotpCode("");
      clearModalQueryParam();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        toast.error(tr("profile:wrongPasswordOr2fa"));
      } else if (err instanceof ApiError && err.status === 403) {
        toast.error(tr("profile:setPasswordOr2faFirst"));
      } else if (err instanceof ApiError && err.status === 503) {
        toast.error(tr("profile:emailChangeUnavailable"));
      } else {
        toast.error(getErrorMsg(err, tr("profile:emailUpdateError")));
      }
    } finally {
      setSavingEmail(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error(tr("profile:theNewPasswordMustBeAtLeast8"));
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error(tr("profile:passwordsDoNotMatch"));
      return;
    }
    try {
      setSavingPassword(true);
      await changePassword(currentPassword, newPassword);
      toast.success(tr("profile:passwordChanged"));
      setPasswordOpen(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:passwordChangeError")));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleStart2FA = useCallback(async () => {
    try {
      const res = await setup2fa();
      setTwoFaSetupData(res);
      setTwoFaCode("");
      setRecoveryCodes(null);
      setTwoFaSetupOpen(true);
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:failedToStartThe2FASetup")));
    }
  }, [tr]);

  const clearModalQueryParam = useCallback(() => {
    const keysToClear = ["action", "modal", "open", "email", "2fa", "totp"];
    if (!keysToClear.some((k) => searchParams.has(k))) return;
    const next = new URLSearchParams(searchParams);
    for (const k of keysToClear) {
      next.delete(k);
    }
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const setModalQueryParam = useCallback(
    (modalKey: "email" | "2fa") => {
      const next = new URLSearchParams(searchParams);
      next.delete("action");
      next.delete("open");
      next.delete("email");
      next.delete("2fa");
      next.delete("totp");
      next.set("modal", modalKey);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const rawAction = (
    searchParams.get("action") ||
    searchParams.get("modal") ||
    searchParams.get("open") ||
    ""
  )
    .trim()
    .toLowerCase();
  const wantsEmailFromQuery = rawAction === "email" || searchParams.has("email");
  const wants2FaFromQuery =
    rawAction === "2fa" ||
    rawAction === "totp" ||
    searchParams.has("2fa") ||
    searchParams.has("totp");

  useEffect(() => {
    if (!wants2FaFromQuery) {
      if (!wantsEmailFromQuery) {
        handledQueryActionRef.current = null;
      }
      return;
    }
    if (twoFaLoading || twoFaStatus?.enabled) return;
    if (handledQueryActionRef.current === "2fa") return;
    handledQueryActionRef.current = "2fa";
    void handleStart2FA();
  }, [wants2FaFromQuery, wantsEmailFromQuery, twoFaLoading, twoFaStatus?.enabled, handleStart2FA]);

  const effectiveEmailOpen = emailOpen || wantsEmailFromQuery;
  const effectiveNewEmail = newEmailDraft ?? (user.email || "");
  const effectiveTwoFaDisableOpen =
    twoFaDisableOpen ||
    (wants2FaFromQuery &&
      !twoFaLoading &&
      Boolean(twoFaStatus?.enabled) &&
      recoveryCodes === null &&
      !twoFaSetupOpen);

  const handleConfirm2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (twoFaCode.trim().length !== 6) {
      toast.error(tr("profile:enterThe6DigitCode"));
      return;
    }
    try {
      setEnabling2Fa(true);
      const res = await enable2fa(twoFaCode.trim());
      setRecoveryCodes(res.recovery_codes || []);
      clearModalQueryParam();
      toast.success(tr("profile:twoFactorProtectionEnabled"));
      refetch2FA();
      onUserUpdated();
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:invalidConfirmationCode")));
    } finally {
      setEnabling2Fa(false);
    }
  };

  const handleConfirmDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = disablePassword.trim();
    if (!val) {
      toast.error(tr("profile:enterACodeFromTheAppOrA"));
      return;
    }
    try {
      setDisabling2Fa(true);
      await disable2fa({ code: val });
      toast.success(tr("profile:twoFactorProtectionDisabled"));
      setTwoFaDisableOpen(false);
      clearModalQueryParam();
      setDisablePassword("");
      refetch2FA();
      onUserUpdated();
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:failedToDisable2FA")));
    } finally {
      setDisabling2Fa(false);
    }
  };

  const handleRevoke = async (sessionId: string | number) => {
    try {
      await revokeSession(sessionId);
      toast.success(tr("profile:sessionEnded"));
      refetchSessions();
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:errorEndingTheSession")));
    }
  };

  const handleRevokeOthers = async () => {
    try {
      const others = sessions.filter((s) => !s.is_current);
      for (const s of others) {
        await revokeSession(s.session_id);
      }
      toast.success(tr("profile:otherSessionsEnded"));
      refetchSessions();
    } catch (err) {
      toast.error(getErrorMsg(err, tr("profile:errorEndingTheSessions")));
    }
  };

  const otherSessionsCount = sessions.filter((s) => !s.is_current).length;

  return (
    <div className={styles.wrapper}>
      {/* Section 1: Personal Data & Security */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>{tr("profile:personalDATAANDSECURITY")}</h2>
          <p className={styles.sectionSubtitle}>{tr("profile:manageYourAccountEmailPasswordAndTwoFactor")}</p>
        </div>

        <div className={styles.fieldsGrid}>
          {!emailMode && (
          <div className={styles.fieldRow}>
            <div className={styles.fieldMeta}>
              <span className={styles.fieldLabel}>{tr("profile:yourNickname")}</span>
              <div className={styles.fieldValRow}>
                <User size={15} className={styles.fieldIcon} />
                <span className={styles.fieldValue}>{user.login}</span>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setNewNickname(user.login || "");
                setNicknameOpen(true);
              }}
            >{tr("profile:edit")}</Button>
          </div>
          )}

          {/* Email */}
          <div className={styles.fieldRow}>
            <div className={styles.fieldMeta}>
              <span className={styles.fieldLabel}>{tr("common:email")}</span>
              <div className={styles.fieldValRow}>
                <Mail size={15} className={styles.fieldIcon} />
                <span className={styles.fieldValue}>{user.email || tr("profile:notLinked")}</span>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setNewEmailDraft(user.email || "");
                setEmailPassword("");
                setEmailTotpCode("");
                setEmailOpen(true);
                setModalQueryParam("email");
              }}
            >{tr("profile:edit")}</Button>
          </div>

          {/* Password */}
          <div className={styles.fieldRow}>
            <div className={styles.fieldMeta}>
              <span className={styles.fieldLabel}>{tr("profile:accountPassword")}</span>
              <div className={styles.fieldValRow}>
                <Key size={15} className={styles.fieldIcon} />
                <span className={styles.fieldValue}>••••••••••••</span>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setPasswordOpen(true)}>{tr("profile:edit")}</Button>
          </div>

          {/* 2FA */}
          <div className={styles.fieldRow}>
            <div className={styles.fieldMeta}>
              <span className={styles.fieldLabel}>{tr("profile:twoFactorProtection")}</span>
              <div className={styles.fieldValRow}>
                <Shield size={15} className={styles.fieldIcon} />
                <span className={styles.fieldValue}>
                  {twoFaStatus?.enabled ? tr("profile:2faActive") : tr("profile:notSetUp")}
                </span>
                {twoFaStatus?.enabled && (
                  <Badge variant="success" size="sm" dot>{tr("profile:on")}</Badge>
                )}
              </div>
            </div>
            {twoFaStatus?.enabled ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setTwoFaDisableOpen(true);
                  setModalQueryParam("2fa");
                }}
              >{tr("profile:disable")}</Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setModalQueryParam("2fa");
                  void handleStart2FA();
                }}
              >{tr("profile:enable")}</Button>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Active Sessions */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHeadBetween}>
          <div>
            <h2 className={styles.sectionTitle}>{tr("profile:activeSESSIONS")}</h2>
            <p className={styles.sectionSubtitle}>{tr("profile:devicesAndBrowsersWithAccessToYourAccount")}</p>
          </div>
          {otherSessionsCount > 0 && (
            <Button variant="outline" size="sm" onClick={handleRevokeOthers}>{tr("profile:endOtherSessions")}{otherSessionsCount})
            </Button>
          )}
        </div>

        <div
          className={styles.sessionsList}
          data-lenis-prevent
          data-lenis-prevent-wheel
        >
          {sessionsLoading ? (
            <>
              <Skeleton height={58} rounded="md" />
              <Skeleton height={58} rounded="md" />
            </>
          ) : sessions.length === 0 ? (
            <p className={styles.emptyText}>{tr("profile:noActiveSessionsFound")}</p>
          ) : (
            sessions.map((sess) => {
              const parsed = parseUserAgent(sess.user_agent || "");
              const isMobile = parsed.deviceType === "mobile";

              return (
                <div key={sess.session_id} className={styles.sessionRow}>
                  <div className={styles.sessionIcon}>
                    {isMobile ? <Smartphone size={17} /> : <Laptop size={17} />}
                  </div>

                  <div className={styles.sessionInfo}>
                    <div className={styles.sessionTop}>
                      <span className={styles.sessionName}>
                        {parsed.browser} · {parsed.os}
                      </span>
                      {sess.is_current && (
                        <Badge variant="success" size="sm">{tr("profile:current")}</Badge>
                      )}
                    </div>
                    <div className={styles.sessionSub}>
                      <span>{tr("profile:ip")} {sess.ip || tr("profile:notDetermined")}</span>
                      <span>·</span>
                      <span>{formatDateTime(sess.created_at)}</span>
                    </div>
                  </div>

                  {!sess.is_current && (
                    <button
                      type="button"
                      className={styles.revokeBtn}
                      onClick={() => handleRevoke(sess.session_id)}
                      title={tr("profile:endSession")}
                      aria-label={tr("profile:endSession")}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className={styles.logoutRow}>
          <Button
            variant="danger"
            size="sm"
            icon={<LogOut size={15} />}
            onClick={onLogout}
          >{tr("profile:signOut")}</Button>
        </div>
      </section>

      {gdprStatus?.enabled && (
        <section className={styles.sectionCard}>
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>{tr("profile:privacyANDGDPR")}</h2>
            <p className={styles.sectionSubtitle}>{tr("profile:managePersonalDataAndDataSubjectRights")}</p>
          </div>
          <div className={styles.actionsList}>
            {gdprStatus.export_enabled && (
              <div className={styles.actionRow} style={{ flexWrap: "wrap", gap: "12px" }}>
                <div className={styles.actionInfo}>
                  <span className={styles.actionTitle}>{tr("profile:personalDataExport")}</span>
                  <span className={styles.actionDesc}>
                    {gdprStatus.cooldown_remaining_sec > 0
                      ? tr("profile:securityDelayAfterAnEmailPasswordChangeMin", { arg0: Math.ceil(gdprStatus.cooldown_remaining_sec / 60) })
                      : gdprStatus.rate_limit_remaining_sec > 0
                        ? tr("profile:anotherExportWillBeAvailableInMin", { arg0: Math.ceil(gdprStatus.rate_limit_remaining_sec / 60) })
                        : tr("profile:downloadAJSONArchiveOfYourProfileEmail")}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  {gdprStatus.cooldown_remaining_sec > 0 &&
                    gdprStatus.allow_cooldown_bypass_with_2fa &&
                    twoFaStatus?.enabled && (
                      <Input
                        placeholder={tr("profile:2faCodeToBypass")}
                        value={gdprBypassCode}
                        onChange={(e) => setGdprBypassCode(e.target.value)}
                      />
                    )}
                  <Button
                    variant="outline"
                    size="sm"
                    loading={gdprExporting}
                    onClick={handleExportGdpr}
                  >{tr("profile:downloadJSON")}</Button>
                </div>
              </div>
            )}
            {gdprStatus.erasure_enabled && (
              <div className={styles.actionRow}>
                <div className={styles.actionInfo}>
                  <span className={styles.actionTitle}>{tr("profile:accountDeletionAndAnonymization")}</span>
                  <span className={styles.actionDesc}>{tr("profile:irreversibleRemovalOfPersonalDataEmailPasswordOAuth")}</span>
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    setGdprDeleteSecret("");
                    setGdprDeleteOpen(true);
                  }}
                >{tr("profile:deleteAccount")}</Button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Modals via Portal */}
      <Modal
        isOpen={nicknameOpen}
        onClose={() => setNicknameOpen(false)}
        title={tr("profile:changeNickname")}
        subtitle={tr("profile:enterANewNicknameForYourProfile")}
        maxWidth={420}
      >
        <form onSubmit={handleSaveNickname} className={styles.modalForm}>
          <Input
            label={tr("profile:newNickname")}
            type="text"
            value={newNickname}
            onChange={(e) => setNewNickname(e.target.value)}
            leftIcon={<User size={16} />}
            minLength={3}
            maxLength={64}
            required
            autoFocus
          />
          <Button type="submit" variant="gradient" size="lg" loading={savingNickname} className={styles.fullBtn}>{tr("profile:saveNickname")}</Button>
        </form>
      </Modal>

      <Modal
        isOpen={effectiveEmailOpen}
        onClose={() => {
          setEmailOpen(false);
          setNewEmailDraft(null);
          setEmailPassword("");
          setEmailTotpCode("");
          clearModalQueryParam();
        }}
        title={tr("profile:changeEmail")}
        subtitle={
          emailChangeBlocked
            ? tr("profile:emailChangeNeeds2fa")
            : emailNeedsPassword && emailNeedsTotp
              ? tr("profile:confirmWithPasswordAnd2fa")
              : emailNeedsPassword
                ? tr("profile:confirmWithPassword")
                : emailNeedsTotp
                  ? tr("profile:confirmWith2fa")
                  : tr("profile:enterYourCurrentEmailAddress")
        }
        maxWidth={420}
      >
        {emailChangeBlocked && (
          <div className={styles.warningAlert}>
            <AlertTriangle size={17} />
            <span>{tr("profile:setPasswordOr2faInSecurity")}</span>
          </div>
        )}
        <form onSubmit={handleSaveEmail} className={styles.modalForm}>
          <EmailField
            label={tr("common:email")}
            value={effectiveNewEmail}
            onChange={setNewEmailDraft}
            domains={branding.email_domains}
            autoFocus
          />
          {emailNeedsPassword && (
            <Input
              label={tr("profile:currentPassword")}
              type="password"
              value={emailPassword}
              onChange={(e) => setEmailPassword(e.target.value)}
              leftIcon={<Lock size={16} />}
              autoComplete="current-password"
              required
            />
          )}
          {emailNeedsTotp && (
            <div className={styles.otpCenter}>
              <span className={styles.otpLabel}>{tr("profile:code2fa")}</span>
              <OTPInput value={emailTotpCode} onChange={setEmailTotpCode} length={6} autoFocus={false} />
            </div>
          )}
          <Button
            type="submit"
            variant="gradient"
            size="lg"
            loading={savingEmail}
            disabled={emailChangeBlocked}
            className={styles.fullBtn}
          >
            {tr("profile:saveEmail")}
          </Button>
        </form>
      </Modal>

      <Modal
        isOpen={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        title={tr("profile:changePassword")}
        subtitle={tr("profile:theNewPasswordMustBeAtLeast82")}
        maxWidth={430}
      >
        <form onSubmit={handleSavePassword} className={styles.modalForm}>
          <Input
            label={tr("profile:currentPassword")}
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            leftIcon={<Lock size={16} />}
            required
            autoFocus
          />
          <Input
            label={tr("common:newPassword")}
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            leftIcon={<Key size={16} />}
            minLength={8}
            required
          />
          <Input
            label={tr("profile:repeatTheNewPassword")}
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            leftIcon={<Key size={16} />}
            minLength={8}
            required
          />
          <Button type="submit" variant="gradient" size="lg" loading={savingPassword} className={styles.fullBtn}>{tr("profile:updatePassword")}</Button>
        </form>
      </Modal>

      <Modal
        isOpen={twoFaSetupOpen}
        onClose={() => {
          setTwoFaSetupOpen(false);
          clearModalQueryParam();
        }}
        title={tr("profile:2faSetup")}
        subtitle={
          recoveryCodes
            ? tr("profile:keepTheBackupCodesInASafePlace")
            : tr("profile:scanTheQRCodeInTheAuthenticatorApp")
        }
        maxWidth={450}
      >
        {recoveryCodes ? (
          <div className={styles.recoveryWrap}>
            <div className={styles.warningAlert}>
              <AlertTriangle size={17} />
              <span>{tr("profile:youWillNeedTheseCodesIfYouLose")}</span>
            </div>

            <div className={styles.recoveryGrid}>
              {recoveryCodes.map((c, idx) => (
                <code key={idx} className={styles.recoveryCode}>
                  {c}
                </code>
              ))}
            </div>

            <Button
              variant="gradient"
              size="lg"
              icon={<Copy size={16} />}
              onClick={() => {
                copy(recoveryCodes.join("\n"), tr("profile:allCodesCopiedToClipboard"));
                setTwoFaSetupOpen(false);
                clearModalQueryParam();
              }}
              className={styles.fullBtn}
            >{tr("profile:copyCodesAndClose")}</Button>
          </div>
        ) : (
          twoFaSetupData && (
            <div className={styles.twoFaBody}>
              <div className={styles.qrWrapper}>
                <QRCode
                  value={twoFaSetupData.otpauth_url}
                  size={210}
                  plateRadius={16}
                  theme="light"
                  color="#09090b"
                  backgroundColor="#ffffff"
                  style={{ color: "#09090b" }}
                />
              </div>

              <div className={styles.secretRow}>
                <code className={styles.secretText}>{twoFaSetupData.secret}</code>
                <button
                  type="button"
                  className={styles.copySecretBtn}
                  onClick={() => copy(twoFaSetupData.secret, tr("profile:secretKeyCopied"))}
                >
                  <Copy size={13} />
                  <span>{tr("common:copy")}</span>
                </button>
              </div>

              <form onSubmit={handleConfirm2FA} className={styles.modalForm}>
                <div className={styles.otpCenter}>
                  <span className={styles.otpLabel}>{tr("profile:confirmationCodeFromTheApp")}</span>
                  <OTPInput value={twoFaCode} onChange={setTwoFaCode} length={6} autoFocus />
                </div>
                <Button
                  type="submit"
                  variant="gradient"
                  size="lg"
                  loading={enabling2Fa}
                  disabled={twoFaCode.length !== 6}
                  className={styles.fullBtn}
                >{tr("profile:confirmAndEnable")}</Button>
              </form>
            </div>
          )
        )}
      </Modal>

      <Modal
        isOpen={effectiveTwoFaDisableOpen}
        onClose={() => {
          setTwoFaDisableOpen(false);
          setEmailResetMode(false);
          setEmailResetSent(false);
          setEmailResetCode("");
          clearModalQueryParam();
        }}
        title={emailResetMode ? tr("profile:2faResetByEmail") : tr("profile:disable2FA")}
        subtitle={
          emailResetMode
            ? tr("profile:aOneTimeCodeWillBeSentTo")
            : tr("profile:enterAOneTime2FACodeOrBackup")
        }
        maxWidth={410}
      >
        {emailResetMode ? (
          <form onSubmit={handleConfirm2FAEmailReset} className={styles.modalForm}>
            {!emailResetSent ? (
              <Button
                type="button"
                variant="primary"
                size="lg"
                loading={disabling2Fa}
                onClick={handleRequest2FAEmailReset}
                className={styles.fullBtn}
              >{tr("profile:sendCodeToEmail")}</Button>
            ) : (
              <>
                <Input
                  label={tr("common:codeFromTheEmail")}
                  type="text"
                  value={emailResetCode}
                  onChange={(e) => setEmailResetCode(e.target.value)}
                  leftIcon={<Mail size={16} />}
                  placeholder={tr("profile:6DigitCode")}
                  required
                  autoFocus
                />
                <Button type="submit" variant="danger" size="lg" loading={disabling2Fa} className={styles.fullBtn}>{tr("profile:reset2FA")}</Button>
              </>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => setEmailResetMode(false)}>{tr("profile:backToThe2FACode")}</Button>
          </form>
        ) : (
          <form onSubmit={handleConfirmDisable2FA} className={styles.modalForm}>
            <Input
              label={tr("common:2faCodeOrBackupCode")}
              type="text"
              value={disablePassword}
              onChange={(e) => setDisablePassword(e.target.value)}
              leftIcon={<KeyRound size={16} />}
              placeholder={tr("common:000000OrABackupCode")}
              required
              autoFocus
            />
            <Button type="submit" variant="danger" size="lg" loading={disabling2Fa} className={styles.fullBtn}>{tr("profile:disableProtection")}</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEmailResetMode(true)}>{tr("profile:noAccessToTheAppResetByEmail")}</Button>
          </form>
        )}
      </Modal>

      <Modal
        isOpen={gdprDeleteOpen}
        onClose={() => setGdprDeleteOpen(false)}
        title={tr("profile:accountDeletionGDPR")}
        subtitle={tr("profile:thisCannotBeUndoneAllSessionsWillBe")}
        maxWidth={420}
      >
        <form onSubmit={handleConfirmGdprDelete} className={styles.modalForm}>
          <Input
            label={twoFaStatus?.enabled ? tr("common:2faCodeOrBackupCode") : tr("profile:currentPasswordIfSet")}
            type={twoFaStatus?.enabled ? "text" : "password"}
            value={gdprDeleteSecret}
            onChange={(e) => setGdprDeleteSecret(e.target.value)}
            leftIcon={<Lock size={16} />}
            required={Boolean(twoFaStatus?.enabled)}
            autoFocus
          />
          <Button type="submit" variant="danger" size="lg" loading={gdprDeleting} className={styles.fullBtn}>{tr("profile:confirmAccountDeletion")}</Button>
        </form>
      </Modal>
    </div>
  );
};
