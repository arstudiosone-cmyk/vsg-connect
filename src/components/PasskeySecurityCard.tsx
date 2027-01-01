import { useCallback, useEffect, useState } from 'react';
import { Fingerprint, KeyRound, Loader2, Plus, Trash2 } from 'lucide-react';
import {
  deletePasskeyApi,
  isPasskeySupportedInBrowser,
  listPasskeysApi,
  registerPasskeyWithDevice,
} from '../lib/passkeyClient';
import type { PublicPasskeySummary } from '../utils/passkeySecurity';
import { Button, FieldInput, GlassCard } from './ui/GlassPrimitives';

interface PasskeySecurityCardProps {
  getIdToken?: () => Promise<string | null>;
  onNotify?: (message: string) => void;
  onError?: (err: unknown, fallback: string) => void;
}

function formatDateLabel(ms: number | null): string {
  if (!ms) return 'Never used';
  try {
    return new Date(ms).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Unknown';
  }
}

export function PasskeySecurityCard({
  getIdToken,
  onNotify,
  onError,
}: PasskeySecurityCardProps) {
  const [supported] = useState(() => isPasskeySupportedInBrowser());
  const [credentials, setCredentials] = useState<PublicPasskeySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [labelInput, setLabelInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const loadCredentials = useCallback(async () => {
    if (!getIdToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLocalError(null);
    try {
      const token = await getIdToken();
      if (!token) return;
      const list = await listPasskeysApi(token);
      setCredentials(list);
    } catch {
      // Keep card quiet if passkey endpoint is unavailable on static host
      setCredentials([]);
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void loadCredentials();
  }, [loadCredentials]);

  const handleAddPasskey = async () => {
    if (!getIdToken || busy) return;
    setBusy(true);
    setLocalError(null);
    try {
      const token = await getIdToken();
      if (!token) {
        throw new Error('Sign in again before adding a passkey.');
      }
      const created = await registerPasskeyWithDevice(token, labelInput);
      setCredentials((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      setLabelInput('');
      onNotify?.('Google / device passkey added.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not add passkey.';
      setLocalError(msg);
      onError?.(err, msg);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!getIdToken || removingId) return;
    setRemovingId(id);
    setLocalError(null);
    try {
      const token = await getIdToken();
      if (!token) {
        throw new Error('Sign in again to manage passkeys.');
      }
      await deletePasskeyApi(token, id);
      setCredentials((prev) => prev.filter((c) => c.id !== id));
      onNotify?.('Passkey removed.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not remove passkey.';
      setLocalError(msg);
      onError?.(err, msg);
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <GlassCard variant="dashboard" className="p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl glass-control flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
            <KeyRound className="w-4 h-4" />
          </span>
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Google &amp; Device Passkeys
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Optional passkey sign-in alongside normal Google login.
            </p>
          </div>
        </div>
      </div>

      {!supported ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Passkeys are not supported in this browser. Continue using Google Sign-In.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <FieldInput
              placeholder="Label (optional, e.g. Google Password Manager)"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              maxLength={64}
              disabled={busy}
            />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={handleAddPasskey}
              className="shrink-0 whitespace-nowrap"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              Add Passkey
            </Button>
          </div>

          {localError && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
              {localError}
            </p>
          )}

          {loading ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Loading passkeys...
            </p>
          ) : credentials.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No passkeys registered yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {credentials.map((cred) => (
                <li
                  key={cred.id}
                  className="rounded-xl border border-slate-900/10 dark:border-white/10 bg-slate-900/3 dark:bg-white/4 px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Fingerprint className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {cred.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {cred.backedUp ? 'Synced passkey' : 'Device passkey'} · Added{' '}
                        {formatDateLabel(cred.createdAtMs)}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={removingId === cred.id}
                    onClick={() => handleDelete(cred.id)}
                    aria-label={`Remove ${cred.label}`}
                  >
                    {removingId === cred.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </GlassCard>
  );
}
