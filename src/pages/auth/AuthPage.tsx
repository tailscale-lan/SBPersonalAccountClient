import { getLocale } from "@/i18n"
import { useTranslation } from "react-i18next"
import React, { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/api/client";
import { useAuth } from "@/hooks/use-auth";
import { useBranding } from "@/hooks/use-branding";
import {
  requestPasswordReset,
  confirmPasswordReset,
  confirmOAuth2fa,
} from "@/api/endpoints/auth";
import { Logo } from "@/components/ui/Logo/Logo";
import { Input } from "@/components/ui/Input/Input";
import { Button } from "@/components/ui/Button/Button";
import { CapsuleTabs } from "@/components/motion";
import { OTPInput } from "@/components/ui/OTPInput/OTPInput";
import { Reveal } from "@/components/motion/Reveal";
import { MaskText } from "@/components/motion/MaskText";
import {
  ShieldCheck,
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  KeyRound,
  RotateCcw,
  Info,
} from "lucide-react";
import styles from "./AuthPage.module.scss";
import { LocaleSwitch } from "@/components/common/LocaleSwitch";
import { EmailField } from "@/components/auth/EmailField";
import { usePluginForm } from "@/plugins/form-widgets";

export interface AuthPageProps {
  initialMode?: "login" | "register" | "reset";
}

interface OAuthProviderItem {
  slug: string;
  title?: string | null;
  icon_url?: string | null;
}

export const AuthPage: React.FC<AuthPageProps> = ({ initialMode = "login" }) => {
  const { t: tr } = useTranslation()
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register" | "reset">(initialMode);
  const [loginValue, setLoginValue] = useState("");
  const [emailValue, setEmailValue] = useState("");
  const [passwordValue, setPasswordValue] = useState("");

  // Password reset flow states
  const [resetEmail, setResetEmail] = useState("");
  const [resetSent, setResetSent] = useState(false);
  const [resetCode, setResetCode] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");

  const [totpValue, setTotpValue] = useState("");
  const [requiresTotp, setRequiresTotp] = useState(false);
  const [oauth2faToken, setOauth2faToken] = useState(() => searchParams.get("oauth_2fa_token") || "");
  const [oauth2faCode, setOauth2faCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [mascotFailed, setMascotFailed] = useState(false);

  const { login, register } = useAuth();
  const loginPluginForm = usePluginForm("login");
  const registerPluginForm = usePluginForm("register");
  const pluginForm = mode === "register" ? registerPluginForm : loginPluginForm;
  const pluginFormShown = (mode === "login" || mode === "register") && !oauth2faToken;
  const { branding, isLoading: brandingLoading } = useBranding();
  const isRegistrationAllowed = branding.registration_enabled !== false;
  // 邮箱注册模式：不展示登录名，用邮箱注册和登录。
  const emailMode = branding.email_required;

  if (!isRegistrationAllowed && mode === "register") {
    setMode("login");
  }

  React.useEffect(() => {
    if (!isRegistrationAllowed && mode === "register") {
      navigate("/login", { replace: true });
      toast.info(tr("auth:newUserSignUpIsTemporarilyDisabled"));
    }
  }, [tr, isRegistrationAllowed, mode, navigate]);

  const { data: oauthProviders = [] } = useQuery<OAuthProviderItem[]>({
    queryKey: ["auth-oauth-providers"],
    queryFn: async () => {
      try {
        return await api.get<OAuthProviderItem[]>("/oauth/providers");
      } catch {
        return [];
      }
    },
    staleTime: 60_000,
  });

  const rawReturnUrl = searchParams.get("from") || "/profile/services";
  const returnUrl =
    rawReturnUrl.startsWith("/") && !rawReturnUrl.startsWith("//")
      ? rawReturnUrl
      : "/profile/services";
  // 只有从订单页跳来登录时才提示「登录后查看订单」，默认落地页不算。
  const isOrderRedirect =
    searchParams.has("from") &&
    (returnUrl.includes("/profile/services") || returnUrl.includes("/profile/order"));

  const handleModeChange = (nextId: string) => {
    const nextMode = nextId as "login" | "register";
    setMode(nextMode);
    setPasswordValue("");
    setRequiresTotp(false);
    setTotpValue("");
  };

  const handleOAuthStart = async (providerSlug: string) => {
    try {
      const res = await api.get<{ authorize_url?: string }>(`/oauth/${providerSlug}`);
      if (res?.authorize_url && /^https?:\/\//i.test(res.authorize_url)) {
        window.location.assign(res.authorize_url);
      }
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : tr("auth:failedToStartSigningInWith") + providerSlug;
      toast.error(msg);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (mode === "reset") {
      if (!resetSent) {
        if (!resetEmail.trim()) {
          toast.error(tr("auth:enterAnEmailToResetThePassword"));
          return;
        }
        try {
          setSubmitting(true);
          await requestPasswordReset(resetEmail.trim());
          setResetSent(true);
          toast.info(tr("auth:aPasswordResetCodeWasSentToYour"));
        } catch (err) {
          const msg =
            err instanceof ApiError
              ? err.detail
              : err instanceof Error
                ? err.message
                : tr("auth:failedToRequestAPasswordReset");
          toast.error(msg);
        } finally {
          setSubmitting(false);
        }
      } else {
        if (!resetCode.trim() || !resetNewPassword) {
          toast.error(tr("auth:enterTheConfirmationCodeAndANewPassword"));
          return;
        }
        try {
          setSubmitting(true);
          await confirmPasswordReset(resetEmail.trim(), resetCode.trim(), resetNewPassword);
          toast.success(tr("auth:passwordChangedSignInWithTheNewPassword"));
          setMode("login");
          setResetSent(false);
          setPasswordValue("");
        } catch (err) {
          const msg =
            err instanceof ApiError
              ? err.detail
              : err instanceof Error
                ? err.message
                : tr("auth:invalidCodeOrPasswordResetError");
          toast.error(msg);
        } finally {
          setSubmitting(false);
        }
      }
      return;
    }

    if (!loginValue.trim() && !(emailMode && mode === "register")) {
      toast.error(emailMode ? tr("auth:enterYourEmail") : tr("auth:enterLogin"));
      return;
    }
    if (!passwordValue) {
      toast.error(tr("auth:enterPassword"));
      return;
    }
    if (mode === "register" && !isRegistrationAllowed) {
      toast.error(tr("auth:newUserSignUpIsDisabled"));
      return;
    }
    if (mode === "register" && !emailValue.split("@")[0].trim()) {
      toast.error(tr("auth:enterAnEmailToSignUp"));
      return;
    }

    try {
      setSubmitting(true);

      if (oauth2faToken) {
        if (!oauth2faCode.trim()) {
          toast.error(tr("auth:enterA2FACodeOrBackupCode"));
          return;
        }
        await confirmOAuth2fa(oauth2faToken, oauth2faCode.trim());
        toast.success(tr("auth:signedIn"));
        window.location.assign("/profile/services");
        return;
      }

      if (mode === "login") {
        await login(loginValue.trim(), passwordValue, totpValue.trim() || undefined, pluginForm.pluginFields);
        toast.success(tr("auth:signedIn2"));
        navigate(returnUrl, { replace: true });
      } else {
        await register(
          emailMode ? null : loginValue.trim(),
          emailValue.trim(),
          passwordValue,
          pluginForm.pluginFields
        );
        toast.success(tr("auth:signedUp"));
        navigate("/profile/services", { replace: true });
      }
    } catch (err) {
      // 插件字段（如人机验证答案）只能用一次，失败后重新生成。
      if (pluginFormShown) pluginForm.afterSubmit(err);
      // 4.1: Handle 400 TOTP_REQUIRED & 401 "totp required" / "invalid totp"
      if (
        err instanceof ApiError &&
        ((err.status === 400 && err.detail === "TOTP_REQUIRED") ||
          (err.status === 401 && (err.code === "AUTH_TOTP_REQUIRED" || err.code === "AUTH_TOTP_INVALID")))
      ) {
        setRequiresTotp(true);
        if (err.code === "AUTH_TOTP_INVALID") {
          toast.error(tr("auth:invalidTwoFactorAuthenticationCode"));
        } else {
          toast.info(tr("auth:enterThe6DigitTwoFactorAuthenticationCode"));
        }
        return;
      }
      const rawMsg =
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : tr("auth:signInError");
      const msg =
        (err instanceof ApiError && err.code === "AUTH_INVALID_CREDENTIALS") || rawMsg === "invalid login or password"
          ? emailMode
            ? tr("auth:invalidEmailOrPassword")
            : tr("auth:wrongLoginOrPassword")
          : rawMsg;
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const tabItems = [
    { id: "login", label: tr("auth:signIn") },
    ...(isRegistrationAllowed ? [{ id: "register", label: tr("auth:signUp") }] : []),
  ];

  return (
    <div className={styles.page}>
      <div className={styles.ambientGlow} aria-hidden="true" />
      <div className={styles.localeCorner}>
        <LocaleSwitch />
      </div>

      <Reveal variant="fade-blur" eager className={styles.authContainer}>
        {/* Left Poster Card */}
        <div className={styles.posterCard}>
          <div className={styles.gridOverlay} aria-hidden="true" />
          <div className={styles.glowOrb} aria-hidden="true" />

          <div className={styles.posterBadge}>
            <ShieldCheck size={15} />
            <span>{branding.name}</span>
          </div>

          <div className={styles.mascotWrapper}>
            {brandingLoading ? null : branding.mascot_url && !mascotFailed ? (
              <img
                key={branding.mascot_url}
                src={branding.mascot_url}
                alt={branding.name}
                className={styles.mascotImage}
                onError={() => setMascotFailed(true)}
              />
            ) : branding.logo_url ? (
              <div className={styles.mascotFallback}>
                <Logo src={branding.logo_url} size={84} />
              </div>
            ) : null}
          </div>

          <div className={styles.posterFooter}>
            <p className={styles.posterFooterText}>{tr("auth:privateAccountSecureConnection")}</p>
          </div>
        </div>

        {/* Right Form Card */}
        <div className={styles.formCard}>
          {/* Mobile Brand Header */}
          <div className={styles.mobileBrand}>
            <Logo src={branding.logo_url} size={28} />
            <span>{branding.name}</span>
          </div>

          <div className={styles.formHeader}>
            <h1 className={styles.title}>
              <MaskText direction="up" duration={600}>
                {mode === "reset" ? tr("auth:passwordRESET") : tr("auth:welcome")}
              </MaskText>
            </h1>
            <p className={styles.subtitle}>
              {mode === "reset"
                ? !resetSent
                  ? tr("auth:enterYourEmailAddressToReceiveAPassword")
                  : tr("auth:enterTheConfirmationCodeFromTheEmailAnd")
                : mode === "login"
                  ? isOrderRedirect
                    ? tr("auth:signInToViewTheServiceOrKey")
                    : tr("auth:signInToManageServicesAndBalance")
                  : isOrderRedirect
                    ? tr("auth:signUpToAccessTheIssuedService")
                    : tr("auth:createAnAccountToAccessYourPersonalAccount")}
            </p>
          </div>

          {isOrderRedirect && (
            <div
              className={styles.loginNotice}
              style={{
                background: "rgba(0, 144, 128, 0.1)",
                borderColor: "rgba(0, 144, 128, 0.3)",
                color: "var(--color-accent, #009080)",
              }}
            >
              <KeyRound size={16} />
              <div>{tr("auth:signInToViewYourOrderAndThe")}</div>
            </div>
          )}

          {(branding.login_notices?.[getLocale()] ?? branding.login_notice) && (
            <div className={styles.loginNotice}>
              <Info size={16} />
              <div>{(branding.login_notices?.[getLocale()] ?? branding.login_notice)}</div>
            </div>
          )}

          {!oauth2faToken && mode !== "reset" && tabItems.length > 1 && (
            <div className={styles.tabsWrap}>
              <CapsuleTabs
                items={tabItems}
                activeId={mode}
                onChange={handleModeChange}
                layoutId="auth-mode-pill"
              />
            </div>
          )}

          <form onSubmit={handleSubmit} className={styles.form} noValidate>
            {oauth2faToken ? (
              <>
                <div className={styles.loginNotice}>
                  <Info size={16} />
                  <div>{tr("auth:theAccountIsProtectedWith2FAEnterA")}</div>
                </div>
                <Input
                  label={tr("common:2faCodeOrBackupCode")}
                  type="text"
                  value={oauth2faCode}
                  onChange={(e) => setOauth2faCode(e.target.value)}
                  leftIcon={<KeyRound size={16} />}
                  placeholder={tr("common:000000OrABackupCode")}
                  required
                  autoFocus
                />
                <Button type="submit" variant="gradient" size="lg" loading={submitting} className={styles.submitBtn}>{tr("auth:confirmSignIn")}</Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setOauth2faToken("");
                    setOauth2faCode("");
                    navigate("/login", { replace: true });
                  }}
                >{tr("common:cancel")}</Button>
              </>
            ) : (
              <>
            {/* ── Mode: Reset Password ── */}
            {mode === "reset" && !resetSent && (
              <Input
                label={tr("common:email")}
                type="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder={tr("auth:nameExampleCom")}
                leftIcon={<Mail size={17} />}
                autoComplete="email"
                required
              />
            )}

            {mode === "reset" && resetSent && (
              <>
                <Input
                  label={tr("auth:confirmationCodeFromTheEmail")}
                  type="text"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder={tr("auth:confirmationCode")}
                  leftIcon={<KeyRound size={17} />}
                  required
                />
                <Input
                  label={tr("common:newPassword")}
                  type={showPassword ? "text" : "password"}
                  value={resetNewPassword}
                  onChange={(e) => setResetNewPassword(e.target.value)}
                  placeholder="••••••••••••"
                  leftIcon={<Lock size={17} />}
                  autoComplete="new-password"
                  required
                  rightSlot={
                    <button
                      type="button"
                      className={styles.eyeBtn}
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? tr("auth:hidePassword") : tr("auth:showPassword")}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  }
                />
              </>
            )}

            {/* ── Mode: Login / Register ── */}
            {mode !== "reset" && (
              <>
                {mode === "login" && requiresTotp ? (
                  <motion.div
                    key="totp-step"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={styles.totpGroup}
                  >
                    <span className={styles.totpLabel}>{tr("auth:twoFactorAuthenticationEnterThe6DigitCode")}{loginValue}»
                    </span>
                    <OTPInput
                      value={totpValue}
                      onChange={setTotpValue}
                      length={6}
                      autoFocus
                    />
                    <button
                      type="button"
                      className={styles.textLink}
                      style={{ alignSelf: "flex-start", marginTop: 6 }}
                      onClick={() => {
                        setRequiresTotp(false);
                        setTotpValue("");
                      }}
                    >{tr("auth:backToSignIn")}</button>
                  </motion.div>
                ) : (
                  <>
                    {!(emailMode && mode === "register") && (
                      <Input
                        label={emailMode ? tr("common:email") : tr("auth:login")}
                        type={emailMode ? "email" : "text"}
                        value={loginValue}
                        onChange={(e) => setLoginValue(e.target.value)}
                        placeholder={emailMode ? "name@example.com" : tr("auth:yourLogin")}
                        leftIcon={emailMode ? <Mail size={17} /> : <User size={17} />}
                        autoComplete="username"
                        required
                      />
                    )}

                    <AnimatePresence initial={false}>
                      {mode === "register" && (
                        <motion.div
                          key="email-field"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                          style={{ overflow: "hidden" }}
                        >
                          <EmailField
                            label={tr("common:email")}
                            value={emailValue}
                            onChange={setEmailValue}
                            domains={branding.email_domains}
                          />
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <Input
                      label={tr("auth:password")}
                      type={showPassword ? "text" : "password"}
                      value={passwordValue}
                      onChange={(e) => setPasswordValue(e.target.value)}
                      placeholder="••••••••••••"
                      leftIcon={<Lock size={17} />}
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      required
                      rightSlot={
                        <button
                          type="button"
                          className={styles.eyeBtn}
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? tr("auth:hidePassword") : tr("auth:showPassword")}
                        >
                          {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      }
                    />
                  </>
                )}
              </>
            )}

            {pluginFormShown && pluginForm.node}

            {mode === "login" && !requiresTotp && (
              <div className={styles.formExtra}>
                <label className={styles.checkboxLabel}>
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className={styles.checkbox}
                  />
                  <span>{tr("auth:remember")}</span>
                </label>
                <button
                  type="button"
                  className={styles.textLink}
                  onClick={() => {
                    setMode("reset");
                    setResetSent(false);
                  }}
                >{tr("auth:forgotPassword")}</button>
              </div>
            )}

            {mode === "reset" && (
              <div className={styles.formExtra}>
                <button
                  type="button"
                  className={styles.textLink}
                  onClick={() => {
                    setMode("login");
                    setResetSent(false);
                  }}
                >{tr("auth:backToSignIn2")}</button>
                {mode === "reset" && resetSent && (
                  <button
                    type="button"
                    className={styles.textLink}
                    onClick={() => setResetSent(false)}
                  >{tr("auth:requestTheCodeAgain")}</button>
                )}
              </div>
            )}

            <Button
              type="submit"
              variant="gradient"
              size="lg"
              loading={submitting}
              disabled={pluginFormShown && !pluginForm.ready}
              className={styles.submitBtn}
              icon={mode === "reset" ? <RotateCcw size={17} /> : <ArrowRight size={18} />}
              iconPosition="right"
            >
              {mode === "reset"
                ? !resetSent
                  ? tr("auth:sendResetCode")
                  : tr("auth:changePassword")
                : mode === "login"
                  ? tr("auth:goToAccount")
                  : tr("auth:createAccount")}
            </Button>
              </>
            )}
          </form>

          {/* ── OAuth Fast Sign-In Buttons ── */}
          {(mode === "login" || mode === "register") && oauthProviders.length > 0 && (
            <>
              <div className={styles.oauthDivider}>
                <span>{tr("auth:orSignInWith")}</span>
              </div>
              <div className={styles.oauthList}>
                {oauthProviders.map((prov) => (
                  <button
                    key={prov.slug}
                    type="button"
                    className={styles.oauthBtn}
                    onClick={() => handleOAuthStart(prov.slug)}
                    title={prov.title || prov.slug}
                  >
                    {prov.icon_url && (
                      <img
                        src={prov.icon_url}
                        alt={prov.title || prov.slug}
                        className={styles.oauthIcon}
                      />
                    )}
                    <span>{prov.title || prov.slug}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </Reveal>
    </div>
  );
};
