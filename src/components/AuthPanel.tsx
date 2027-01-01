import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { Language } from '../types/vsg';
import { handleApiError } from '../utils/errorClassification';
import { POLICY_ROUTE_PATHS, type PolicySlug } from '../utils/legalPolicies';
import { BrandLogo } from './BrandLogo';
import { Button, FieldInput, GlassCard } from './ui/GlassPrimitives';
import { useToast } from './ui/ToastProvider';

type AuthMode = 'signin' | 'signup' | 'reset';

interface AuthPanelProps {
  lang?: Language;
  title?: string;
  subtitle?: string;
  onGoogleSignIn: () => Promise<boolean | void>;
  onPasskeySignIn?: (email?: string) => Promise<boolean | void>;
  onEmailSignIn?: (email: string, password: string) => Promise<boolean | void>;
  onEmailSignUp?: (email: string, password: string) => Promise<boolean | void>;
  onPasswordReset?: (email: string) => Promise<boolean | void>;
  onAuthComplete?: () => Promise<void>;
  pendingVerificationEmail?: string | null;
  onVerificationRefreshed?: () => Promise<void>;
  onResendVerification?: () => Promise<void>;
  onOpenPolicy?: (slug: PolicySlug) => void;
  onSignOut?: () => Promise<void>;
  externalError?: string | null;
  signInBusy?: boolean;
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthPanel({
  lang = 'en',
  title,
  subtitle,
  onGoogleSignIn,
  onPasskeySignIn,
  onEmailSignIn,
  onEmailSignUp,
  onPasswordReset,
  onAuthComplete,
  pendingVerificationEmail,
  onVerificationRefreshed,
  onResendVerification,
  onOpenPolicy,
  onSignOut,
  externalError,
  signInBusy = false,
}: AuthPanelProps) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const hasEmailAuth = Boolean(onEmailSignIn || onEmailSignUp || onPasswordReset);
  const supportsPasskey =
    typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined';
  const showPasskeyButton = Boolean(onPasskeySignIn && supportsPasskey);
  const isBusy = busy || passkeyBusy || signInBusy;
  const visibleError = errorMsg || externalError;

  if (pendingVerificationEmail) {
    return (
      <GlassCard variant="solid" className="p-7 space-y-4 rounded-3xl text-start">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl glass-control bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'dv' ? 'އެކައުންޓް ވެރިފައިކުރައްވާ' : 'Verified Account Required'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {pendingVerificationEmail}
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {lang === 'dv'
            ? 'ފުރިހަމަ އެކްސެސް ލިބޭނީ ވެރިފައިވެފައިވާ އެކައުންޓަކުން ސައިން އިން ކުރުމުންނެވެ.'
            : 'Please verify your email address or sign in with a verified Google account to access role-protected features.'}
        </p>

        {visibleError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            <span>{visibleError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {onVerificationRefreshed && (
            <Button
              size="sm"
              disabled={isBusy}
              onClick={async () => {
                setBusy(true);
                setErrorMsg(null);
                try {
                  await onVerificationRefreshed();
                } catch (err) {
                  const { userMessage } = handleApiError(err, {
                    context: 'auth.refreshVerification',
                    fallbackMessage: 'Could not refresh verification status. Please try again.',
                  });
                  setErrorMsg(userMessage);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              {lang === 'dv' ? 'ވެރިފައިވެއްޖެ، ރިފްރެޝްކުރޭ' : "I've Verified — Refresh"}
            </Button>
          )}
          {onResendVerification && (
            <Button
              size="sm"
              variant="secondary"
              disabled={isBusy}
              onClick={async () => {
                setBusy(true);
                setErrorMsg(null);
                try {
                  await onResendVerification();
                  toast.success(
                    lang === 'dv'
                      ? 'ވެރިފިކޭޝަން އީމެއިލް އަލުން ފޮނުވިއްޖެ.'
                      : 'Verification email sent. Please check your inbox and spam folder.',
                  );
                } catch (err) {
                  const { userMessage } = handleApiError(err, {
                    context: 'auth.resendVerification',
                    fallbackMessage: 'Could not resend verification email right now. Please try again shortly.',
                  });
                  setErrorMsg(userMessage);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Mail className="w-4 h-4" />
              {lang === 'dv' ? 'އީމެއިލް އަލުން ފޮނުވާ' : 'Resend Email'}
            </Button>
          )}
          <Button
            size="sm"
            variant={onVerificationRefreshed ? 'secondary' : 'primary'}
            disabled={isBusy}
            onClick={async () => {
              setBusy(true);
              setErrorMsg(null);
              try {
                const ok = await onGoogleSignIn();
                if (ok !== false && onAuthComplete) {
                  await onAuthComplete();
                }
              } catch (err) {
                const { userMessage } = handleApiError(err, {
                  context: 'auth.verifySignIn',
                  fallbackMessage: 'Google Sign-In could not complete. Please try again.',
                });
                setErrorMsg(userMessage);
              } finally {
                setBusy(false);
              }
            }}
          >
            <LogIn className="w-4 h-4" />
            {lang === 'dv' ? 'ގޫގުލްއިން ސައިން އިން ކުރައްވާ' : 'Continue with Google'}
          </Button>
          {onSignOut && (
            <Button size="sm" variant="ghost" onClick={onSignOut}>
              {lang === 'dv' ? 'ސައިން އައުޓް' : 'Sign Out'}
            </Button>
          )}
        </div>
      </GlassCard>
    );
  }

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setResetSent(false);

    const trimmedEmail = email.trim();
    if (!SIMPLE_EMAIL_RE.test(trimmedEmail)) {
      setErrorMsg(
        lang === 'dv'
          ? 'ޞައްޙަ އީމެއިލް އެޑްރެހެއް ލިޔުއްވާ.'
          : 'Please enter a valid email address.',
      );
      return;
    }

    if (authMode === 'reset') {
      if (!onPasswordReset) return;
      setBusy(true);
      try {
        const ok = await onPasswordReset(trimmedEmail);
        if (ok !== false) {
          setResetSent(true);
          toast.success('If an account exists for that email, a password reset link has been sent.');
        }
      } catch (err) {
        const { userMessage } = handleApiError(err, {
          context: 'auth.passwordReset',
          fallbackMessage: 'Could not send a password reset email right now. Please try again.',
        });
        setErrorMsg(userMessage);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!password) {
      setErrorMsg(
        lang === 'dv' ? 'ޕާސްވޯޑް ލިޔުއްވާ.' : 'Please enter your password.',
      );
      return;
    }

    if (authMode === 'signup') {
      if (password.length < 8) {
        setErrorMsg('Please choose a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match. Please re-enter them.');
        return;
      }
      if (!onEmailSignUp) return;
      setBusy(true);
      try {
        const ok = await onEmailSignUp(trimmedEmail, password);
        if (ok !== false && onAuthComplete) {
          await onAuthComplete();
        }
      } catch (err) {
        const { userMessage } = handleApiError(err, {
          context: 'auth.emailSignUp',
          fallbackMessage: 'Could not create your account right now. Please try again.',
        });
        setErrorMsg(userMessage);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!onEmailSignIn) return;
    setBusy(true);
    try {
      const ok = await onEmailSignIn(trimmedEmail, password);
      if (ok !== false && onAuthComplete) {
        await onAuthComplete();
      }
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'auth.emailSignIn',
        fallbackMessage: 'Incorrect email or password. Please try again.',
      });
      setErrorMsg(userMessage);
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleClick = async () => {
    setBusy(true);
    setErrorMsg(null);
    setResetSent(false);
    try {
      const ok = await onGoogleSignIn();
      if (ok !== false && onAuthComplete) {
        await onAuthComplete();
      }
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'auth.signIn',
        fallbackMessage: 'Google Sign-In could not complete. Please try again.',
      });
      setErrorMsg(userMessage);
    } finally {
      setBusy(false);
    }
  };

  const handlePasskeyClick = async () => {
    if (!onPasskeySignIn || isBusy) return;
    setPasskeyBusy(true);
    setErrorMsg(null);
    setResetSent(false);
    try {
      const trimmedEmail = email.trim();
      const ok = await onPasskeySignIn(SIMPLE_EMAIL_RE.test(trimmedEmail) ? trimmedEmail : undefined);
      if (ok !== false && onAuthComplete) {
        await onAuthComplete();
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Passkey sign-in failed. Use Google Sign-In instead.';
      setErrorMsg(msg);
    } finally {
      setPasskeyBusy(false);
    }
  };

  return (
    <GlassCard variant="solid" className="p-6 sm:p-7 space-y-5 rounded-3xl text-start">
      <div className="space-y-3">
        <div>
          <BrandLogo size="md" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {title || (lang === 'dv' ? 'ވީއެސްޖީ ކަނެކްޓަށް ވަދެލައްވާ' : 'Sign In to VSG Connect')}
          </h2>
          {subtitle && (
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{subtitle}</p>
          )}
        </div>
      </div>

      {visibleError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs sm:text-[13px] text-rose-700 dark:text-rose-200 flex items-start gap-2.5 leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
          <span>{visibleError}</span>
        </div>
      )}

      {resetSent && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs sm:text-[13px] text-emerald-700 dark:text-emerald-200 flex items-start gap-2.5 leading-relaxed"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
          <span>If an account exists for that email, a password reset link has been sent.</span>
        </div>
      )}


      {hasEmailAuth && (
        <>
          <div
            role="tablist"
            aria-label="Account access mode"
            className="grid grid-cols-2 gap-1 rounded-xl bg-slate-900/5 dark:bg-white/6 p-1 border border-slate-900/10 dark:border-white/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={authMode !== 'signup'}
              onClick={() => {
                setAuthMode('signin');
                setErrorMsg(null);
                setResetSent(false);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                authMode !== 'signup'
                  ? 'bg-white dark:bg-[#0b1623] text-slate-900 dark:text-slate-100 shadow-xs border border-slate-900/10 dark:border-white/12'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {lang === 'dv' ? 'ސައިން އިން' : 'Sign In'}
            </button>
            {onEmailSignUp && (
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'signup'}
                onClick={() => {
                  setAuthMode('signup');
                  setErrorMsg(null);
                  setResetSent(false);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'signup'
                    ? 'bg-white dark:bg-[#0b1623] text-slate-900 dark:text-slate-100 shadow-xs border border-slate-900/10 dark:border-white/12'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {lang === 'dv' ? 'އެކައުންޓް ހައްދަވާ' : 'Create Account'}
              </button>
            )}
          </div>

          <form noValidate onSubmit={handleEmailSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {lang === 'dv' ? 'އީމެއިލް' : 'Email Address'}
              </label>
              <FieldInput
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isBusy}
                required
              />
            </div>

            {authMode !== 'reset' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="auth-password"
                    className="text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {lang === 'dv' ? 'ޕާސްވޯޑް' : 'Password'}
                  </label>
                  {authMode === 'signin' && onPasswordReset && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('reset');
                        setErrorMsg(null);
                        setResetSent(false);
                      }}
                      className="text-[11px] font-medium text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      {lang === 'dv' ? 'ޕާސްވޯޑް ހަނދުމަފުޅު ނެތުނީ؟' : 'Forgot password?'}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <FieldInput
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder={authMode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isBusy}
                    className="pe-10"
                    required
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 end-0 px-3 flex items-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {authMode === 'signup' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-password-confirm"
                  className="text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm Password
                </label>
                <FieldInput
                  id="auth-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={isBusy}
                  required
                />
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={isBusy}
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Mail className="w-4 h-4" />
              )}
              {authMode === 'reset'
                ? 'Send Reset Link'
                : authMode === 'signup'
                  ? 'Create Account'
                  : 'Sign In with Email'}
            </Button>

            {authMode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setErrorMsg(null);
                }}
                className="w-full text-center text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
              >
                Back to Sign In
              </button>
            )}
          </form>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-900/10 dark:bg-white/10" />
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              or
            </span>
            <div className="h-px flex-1 bg-slate-900/10 dark:bg-white/10" />
          </div>
        </>
      )}

      <Button
        type="button"
        variant={hasEmailAuth ? 'secondary' : 'primary'}
        size="lg"
        className="w-full"
        disabled={isBusy}
        onClick={handleGoogleClick}
      >
        <LogIn className="w-4 h-4" />
        {busy || signInBusy
          ? lang === 'dv'
            ? 'ސައިން އިން ވަނީ...'
            : 'Signing In...'
          : lang === 'dv'
            ? 'ގޫގުލްއިން ސައިން އިން ކުރައްވާ'
            : 'Continue with Google'}
      </Button>

      {showPasskeyButton && (
        <Button
          type="button"
          variant="secondary"
          size="lg"
          className="w-full"
          disabled={isBusy}
          onClick={handlePasskeyClick}
        >
          {passkeyBusy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <KeyRound className="w-4 h-4" />
          )}
          {passkeyBusy
            ? lang === 'dv'
              ? 'ޕާސްކީ ޗެކްކުރަނީ...'
              : 'Verifying Passkey...'
            : lang === 'dv'
              ? 'ޕާސްކީއިން ސައިން އިން ކުރައްވާ'
              : 'Continue with Passkey'}
        </Button>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
        {lang === 'dv'
          ? 'ގޫގުލް، އީމެއިލް، ނުވަތަ ޕާސްކީއިން ސައިން އިން ކުރައްވާ.'
          : showPasskeyButton
            ? 'Use Google Sign-In or an optional passkey.'
            : 'Sign in with Google or your email account.'}
      </p>

      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-2 border-t border-slate-900/10 dark:border-white/10">
        By continuing, you acknowledge our{' '}
        <a
          href={POLICY_ROUTE_PATHS['terms-and-conditions']}
          onClick={
            onOpenPolicy
              ? (e) => {
                  e.preventDefault();
                  onOpenPolicy('terms-and-conditions');
                }
              : undefined
          }
          className="text-teal-700 dark:text-teal-300 underline hover:opacity-80"
        >
          Terms and Conditions
        </a>
        ,{' '}
        <a
          href={POLICY_ROUTE_PATHS['privacy-policy']}
          onClick={
            onOpenPolicy
              ? (e) => {
                  e.preventDefault();
                  onOpenPolicy('privacy-policy');
                }
              : undefined
          }
          className="text-teal-700 dark:text-teal-300 underline hover:opacity-80"
        >
          Privacy Policy
        </a>
        , and{' '}
        <a
          href={POLICY_ROUTE_PATHS['cookie-policy']}
          onClick={
            onOpenPolicy
              ? (e) => {
                  e.preventDefault();
                  onOpenPolicy('cookie-policy');
                }
              : undefined
          }
          className="text-teal-700 dark:text-teal-300 underline hover:opacity-80"
        >
          Cookie Policy
        </a>
        .
      </p>
    </GlassCard>
  );
}
