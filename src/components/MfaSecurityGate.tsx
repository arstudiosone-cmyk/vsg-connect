import { useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  confirmAuthenticatorReplaceApi,
  confirmMfaEnrollmentApi,
  startAuthenticatorReplaceApi,
  startMfaEnrollmentApi,
  verifyMfaCodeApi,
  verifyRecoveryCodeApi,
  type MfaApiError,
} from '../lib/mfaClient';
import { BrandLogo } from './BrandLogo';
import { Button, FieldInput, GlassCard } from './ui/GlassPrimitives';

interface MfaSecurityGateProps {
  portalLabel: string;
  userEmail: string;
  hasEnrolledMfa: boolean;
  lockedUntil?: number | null;
  remainingRecoveryCodes?: number;
  onVerified: (sessionToken?: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onBackToSite: () => void;
}

type GateStep = 'verify' | 'recovery' | 'enroll' | 'replace' | 'recovery_codes';

function extractErrorMessage(err: unknown, fallback: string): string {
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = String((err as MfaApiError).message ?? '').trim();
    if (msg) return msg;
  }
  return fallback;
}

export function MfaSecurityGate({
  portalLabel,
  userEmail,
  hasEnrolledMfa,
  lockedUntil = null,
  remainingRecoveryCodes,
  onVerified,
  onSignOut,
  onBackToSite,
}: MfaSecurityGateProps) {
  const [step, setStep] = useState<GateStep>(hasEnrolledMfa ? 'verify' : 'enroll');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [manualKey, setManualKey] = useState('');
  const [otpAuthUri, setOtpAuthUri] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null);
  const [pendingSessionToken, setPendingSessionToken] = useState<string | null>(null);
  const [issuedRecoveryCodes, setIssuedRecoveryCodes] = useState<string[]>([]);
  const [savedCodesConfirmed, setSavedCodesConfirmed] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [activeLockedUntil, setActiveLockedUntil] = useState<number | null>(lockedUntil);

  useEffect(() => {
    setActiveLockedUntil(lockedUntil);
  }, [lockedUntil]);

  useEffect(() => {
    if (step === 'verify' && !hasEnrolledMfa) {
      setStep('enroll');
    } else if (step === 'enroll' && hasEnrolledMfa) {
      setStep('verify');
    }
  }, [hasEnrolledMfa, step]);

  // Render QR code strictly locally in the browser (never calls external QR image APIs)
  useEffect(() => {
    let active = true;
    if (!otpAuthUri) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(otpAuthUri, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 220,
      color: {
        dark: '#050d16',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [otpAuthUri]);

  const getToken = async (): Promise<string | null> => {
    const user = auth.currentUser;
    if (!user) return null;
    return user.getIdToken();
  };

  const applyLockoutFromError = (err: unknown) => {
    if (typeof err === 'object' && err !== null && 'lockedUntil' in err) {
      const value = (err as MfaApiError).lockedUntil;
      if (typeof value === 'number') setActiveLockedUntil(value);
    }
  };

  const handleStartSetup = async (mode: 'enroll' | 'replace') => {
    const idToken = await getToken();
    if (!idToken) {
      setErrorMsg('Please sign in again before configuring Google Authenticator.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const setup =
        mode === 'replace'
          ? await startAuthenticatorReplaceApi(idToken, { recoveryToken })
          : await startMfaEnrollmentApi(idToken);
      setManualKey(setup.manualKey);
      setOtpAuthUri(setup.otpAuthUri);
      setCode('');
      setStep(mode);
    } catch (err) {
      applyLockoutFromError(err);
      setErrorMsg(
        extractErrorMessage(
          err,
          'Could not start Google Authenticator setup right now. Please try again.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSetup = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = code.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit code shown in Google Authenticator.');
      return;
    }
    const idToken = await getToken();
    if (!idToken) {
      setErrorMsg('Please sign in again to complete setup.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const result =
        step === 'replace'
          ? await confirmAuthenticatorReplaceApi(idToken, cleanCode, { recoveryToken })
          : await confirmMfaEnrollmentApi(idToken, cleanCode);

      setOtpAuthUri('');
      setManualKey('');
      setQrDataUrl('');
      setCode('');
      setRecoveryToken(null);
      setPendingSessionToken(result.sessionToken);
      setIssuedRecoveryCodes(result.recoveryCodes);
      setSavedCodesConfirmed(false);
      setStep('recovery_codes');
    } catch (err) {
      applyLockoutFromError(err);
      setErrorMsg(
        extractErrorMessage(
          err,
          'That 6-digit code could not be verified. Check your device clock and try the newest code.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyTotp = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = code.replace(/\D/g, '').trim();
    if (cleanCode.length !== 6) {
      setErrorMsg('Enter the 6-digit code from Google Authenticator.');
      return;
    }
    const idToken = await getToken();
    if (!idToken) {
      setErrorMsg('Please sign in again to verify your session.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const result = await verifyMfaCodeApi(idToken, cleanCode);
      setCode('');
      setActiveLockedUntil(null);
      await onVerified(result.sessionToken);
    } catch (err) {
      applyLockoutFromError(err);
      setErrorMsg(
        extractErrorMessage(
          err,
          'Invalid 6-digit code. Check Google Authenticator and enter the newest code.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyRecovery = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = recoveryCode.trim();
    if (trimmed.length < 8) {
      setErrorMsg('Enter one of your saved recovery codes (format: XXXX-XXXX-XXXX).');
      return;
    }
    const idToken = await getToken();
    if (!idToken) {
      setErrorMsg('Please sign in again to use a recovery code.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const result = await verifyRecoveryCodeApi(idToken, trimmed);
      setRecoveryToken(result.recoveryToken);
      setRecoveryCode('');
      const setup = await startAuthenticatorReplaceApi(idToken, {
        recoveryToken: result.recoveryToken,
      });
      setManualKey(setup.manualKey);
      setOtpAuthUri(setup.otpAuthUri);
      setCode('');
      setStep('replace');
    } catch (err) {
      applyLockoutFromError(err);
      setErrorMsg(
        extractErrorMessage(
          err,
          'That recovery code is invalid or has already been used.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCopyKey = async () => {
    if (!manualKey) return;
    try {
      await navigator.clipboard.writeText(manualKey.replace(/\s+/g, ''));
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      setCopiedKey(false);
    }
  };

  const handleCopyCodes = async () => {
    if (issuedRecoveryCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(issuedRecoveryCodes.join('\n'));
      setCopiedCodes(true);
      window.setTimeout(() => setCopiedCodes(false), 2000);
    } catch {
      setCopiedCodes(false);
    }
  };

  const handleFinishRecoveryCodes = async () => {
    setBusy(true);
    try {
      const tok = pendingSessionToken ?? undefined;
      setIssuedRecoveryCodes([]);
      setPendingSessionToken(null);
      await onVerified(tok);
    } finally {
      setBusy(false);
    }
  };

  const isLocked = Boolean(activeLockedUntil && activeLockedUntil > Date.now());
  const lockMinutesLeft = isLocked && activeLockedUntil
    ? Math.max(1, Math.ceil((activeLockedUntil - Date.now()) / 60_000))
    : 0;

  return (
    <div className="relative isolate min-h-[100svh] w-full overflow-x-clip bg-[#f2f6f5] dark:bg-[#050d16] text-slate-900 dark:text-slate-100 p-4 sm:p-6">
      <div aria-hidden="true" className="vsg-aurora-bg" />
      <div className="relative z-10 max-w-lg mx-auto pt-10 sm:pt-14 space-y-5">
        <GlassCard variant="solid" className="p-6 sm:p-8 rounded-3xl space-y-5 text-start">
          <div className="flex items-center justify-between gap-3">
            <BrandLogo size="md" />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap shrink-0">
              <ShieldAlert className="w-3.5 h-3.5" />
              2FA Required
            </span>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {step === 'recovery_codes'
                ? 'Save Your Recovery Codes'
                : step === 'replace'
                  ? 'Replace Google Authenticator'
                  : step === 'recovery'
                    ? 'Recover Account Access'
                    : hasEnrolledMfa
                      ? 'Two-Factor Verification'
                      : 'Set Up Google Authenticator'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {step === 'recovery_codes'
                ? 'Store these single-use backup codes in a safe place. Each code can be used once to replace your authenticator device if you lose access.'
                : step === 'replace'
                  ? 'Scan the new QR code in Google Authenticator and confirm with the 6-digit code. All previous sessions will be signed out.'
                  : step === 'recovery'
                    ? `Enter one of your unused backup recovery codes for ${userEmail} to link a new Google Authenticator device.`
                    : hasEnrolledMfa
                      ? `Enter the 6-digit code from Google Authenticator for ${userEmail} to unlock ${portalLabel}.`
                      : `All ${portalLabel} accounts require Google Authenticator (TOTP) before access is granted.`}
            </p>
          </div>

          {isLocked && (
            <div
              role="alert"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs sm:text-[13px] text-amber-800 dark:text-amber-200 flex items-start gap-2 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
              <span>
                Too many failed attempts. Verification is temporarily paused for about {lockMinutesLeft} minute(s).
              </span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs sm:text-[13px] text-rose-700 dark:text-rose-200 flex items-start gap-2 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 'recovery_codes' ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-slate-900/5 dark:bg-white/5 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Single-Use Backup Codes ({issuedRecoveryCodes.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCodes}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
                  >
                    {copiedCodes ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCodes ? 'Copied' : 'Copy All'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {issuedRecoveryCodes.map((rc) => (
                    <code
                      key={rc}
                      className="rounded-lg bg-white dark:bg-[#08121d] border border-slate-900/10 dark:border-white/10 px-2.5 py-1.5 text-center text-xs font-mono text-slate-800 dark:text-teal-300 select-all"
                    >
                      {rc}
                    </code>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  These codes are shown only once and stored securely as salted hashes on the server.
                </p>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={savedCodesConfirmed}
                  onChange={(e) => setSavedCodesConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-slate-400 text-teal-600 focus:ring-teal-500"
                />
                <span>I have saved these recovery codes in a secure location.</span>
              </label>

              <Button
                className="w-full"
                disabled={busy || !savedCodesConfirmed}
                onClick={handleFinishRecoveryCodes}
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                Continue to {portalLabel}
              </Button>
            </div>
          ) : step === 'enroll' || step === 'replace' ? (
            manualKey && otpAuthUri ? (
              <form noValidate onSubmit={handleConfirmSetup} className="space-y-4">
                <div className="rounded-2xl border border-slate-900/10 dark:border-white/10 bg-slate-900/5 dark:bg-white/5 p-4 space-y-3">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    1. Scan this QR code with Google Authenticator
                  </p>

                  {qrDataUrl && (
                    <div className="flex justify-center py-1">
                      <div className="rounded-2xl bg-white p-3 shadow-sm border border-slate-200">
                        <img
                          src={qrDataUrl}
                          alt="Google Authenticator setup QR code"
                          width={196}
                          height={196}
                          className="w-[196px] h-[196px] block"
                        />
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Or enter this setup key manually in Google Authenticator. Your key is generated on the server and rendered locally as a QR code without external image services.
                  </p>

                  <div className="flex items-center gap-2 rounded-xl bg-white dark:bg-[#08121d] border border-slate-900/10 dark:border-white/10 px-3 py-2">
                    <code className="text-xs font-mono text-teal-700 dark:text-teal-300 break-all flex-1 select-all">
                      {manualKey}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopyKey}
                      aria-label="Copy setup key"
                      className="shrink-0 p-1.5 rounded-lg hover:bg-slate-900/10 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      {copiedKey ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 break-all">
                    Issuer: <span className="font-medium text-slate-700 dark:text-slate-300">VSG Connect</span> · Account: <span className="font-medium text-slate-700 dark:text-slate-300">{userEmail}</span>
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="mfa-setup-code" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    2. Enter the 6-digit code from Google Authenticator
                  </label>
                  <FieldInput
                    id="mfa-setup-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="000000"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    disabled={busy || isLocked}
                    required
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Button type="submit" disabled={busy || isLocked || code.length !== 6}>
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                    {step === 'replace' ? 'Confirm New Authenticator' : 'Verify & Activate 2FA'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      setManualKey('');
                      setOtpAuthUri('');
                      setQrDataUrl('');
                      setCode('');
                      if (step === 'replace') {
                        setStep('verify');
                      }
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button disabled={busy || isLocked} onClick={() => handleStartSetup('enroll')}>
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  Set Up Google Authenticator
                </Button>
                <Button variant="ghost" disabled={busy} onClick={onSignOut}>
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </Button>
              </div>
            )
          ) : step === 'recovery' ? (
            <form noValidate onSubmit={handleVerifyRecovery} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="mfa-recovery-code" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Backup Recovery Code
                </label>
                <FieldInput
                  id="mfa-recovery-code"
                  autoComplete="one-time-code"
                  placeholder="XXXX-XXXX-XXXX"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value.toUpperCase().slice(0, 20))}
                  disabled={busy || isLocked}
                  required
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button type="submit" disabled={busy || isLocked || recoveryCode.trim().length < 8}>
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  Verify Recovery Code
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setStep('verify');
                    setRecoveryCode('');
                    setErrorMsg(null);
                  }}
                >
                  Back to Authenticator Code
                </Button>
              </div>
            </form>
          ) : (
            <form noValidate onSubmit={handleVerifyTotp} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="mfa-verify-code" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Google Authenticator Code
                </label>
                <FieldInput
                  id="mfa-verify-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  disabled={busy || isLocked}
                  required
                />
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={busy || isLocked || code.length !== 6}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                Verify & Continue
              </Button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setStep('recovery');
                    setCode('');
                    setErrorMsg(null);
                  }}
                  className="font-medium text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
                >
                  Lost device? Use a recovery code
                  {typeof remainingRecoveryCodes === 'number' ? ` (${remainingRecoveryCodes} left)` : ''}
                </button>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setErrorMsg(null);
                      try {
                        await onVerified();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onSignOut}
                    className="font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            </form>
          )}
        </GlassCard>

        <div className="flex justify-center">
          <Button variant="ghost" size="sm" onClick={onBackToSite}>
            <ArrowLeft className="w-4 h-4" />
            Return to Public Website
          </Button>
        </div>
      </div>
    </div>
  );
}
