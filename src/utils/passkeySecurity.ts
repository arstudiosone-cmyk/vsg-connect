import type { SessionRole } from './mfaSecurity.ts';

export const PASSKEY_RP_NAME = 'VSG Connect';
export const PASSKEY_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes single-use challenge
export const MAX_PASSKEYS_PER_USER = 10;

export type PasskeyChallengePurpose = 'register' | 'authenticate';

export interface PasskeyCredentialRecord {
  id: string; // base64url credential ID
  uid: string;
  email: string;
  label: string;
  publicKeyB64: string; // base64url COSE public key
  counter: number;
  transports: string[];
  deviceType: 'singleDevice' | 'multiDevice';
  backedUp: boolean;
  aaguid?: string;
  createdAtMs: number;
  lastUsedAtMs: number | null;
}

export interface PublicPasskeySummary {
  id: string;
  label: string;
  deviceType: 'singleDevice' | 'multiDevice';
  backedUp: boolean;
  createdAtMs: number;
  lastUsedAtMs: number | null;
}

export interface PasskeyChallengeRecord {
  challengeId: string;
  challenge: string;
  purpose: PasskeyChallengePurpose;
  uid: string | null;
  email: string | null;
  rpID: string;
  expectedOrigin: string;
  expiresAtMs: number;
  createdAtMs: number;
  consumedAtMs: number | null;
}

export function isAllowedPasskeyRole(role: SessionRole): boolean {
  return role === 'superadmin' || role === 'staff';
}

export function sanitizePasskeyLabel(raw?: string | null): string {
  const cleaned = (raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, 64);
  return cleaned.length > 0 ? cleaned : 'Google / Device Passkey';
}

export function toPublicPasskeySummary(record: PasskeyCredentialRecord): PublicPasskeySummary {
  return {
    id: record.id,
    label: record.label,
    deviceType: record.deviceType,
    backedUp: record.backedUp,
    createdAtMs: record.createdAtMs,
    lastUsedAtMs: record.lastUsedAtMs,
  };
}

export function isChallengeRecordUsable(
  record: PasskeyChallengeRecord | null,
  expectedPurpose: PasskeyChallengePurpose,
  nowMs = Date.now(),
): record is PasskeyChallengeRecord {
  if (!record) return false;
  if (record.purpose !== expectedPurpose) return false;
  if (record.consumedAtMs !== null) return false;
  if (record.expiresAtMs <= nowMs) return false;
  if (!record.challenge || !record.rpID || !record.expectedOrigin) return false;
  return true;
}

function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
}

function parseSafeOrigin(raw?: string | null): URL | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed === 'null' || trimmed.includes('*')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return parsed;
    if (parsed.protocol === 'http:' && isLocalHostname(parsed.hostname)) return parsed;
    return null;
  } catch {
    return null;
  }
}

function extractCleanHostname(rawHost?: string | null): string | null {
  const first = (rawHost ?? '').split(',')[0]?.trim().toLowerCase();
  if (!first || first.includes('*') || first.includes('/') || first.includes(' ')) return null;
  try {
    return new URL(`https://${first}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function hostnameMatchesRpId(hostname: string, rpID: string): boolean {
  const h = hostname.toLowerCase();
  const r = rpID.toLowerCase();
  return h === r || h.endsWith(`.${r}`);
}

export function resolveWebAuthnOriginConfig(params: {
  origin?: string | null;
  host?: string | null;
  forwardedHost?: string | null;
  appUrl?: string | null;
  configuredRpId?: string | null;
  configuredOrigins?: string | null;
}): { rpID: string; expectedOrigins: string[]; primaryOrigin: string } {
  const explicitOrigin = parseSafeOrigin(params.origin);
  const appOrigin = parseSafeOrigin(params.appUrl);
  const hostCandidate =
    extractCleanHostname(params.forwardedHost) ??
    extractCleanHostname(params.host);

  const configuredRpIdRaw = (params.configuredRpId ?? '').trim().toLowerCase();
  const validConfiguredRpId =
    configuredRpIdRaw &&
    !configuredRpIdRaw.includes('*') &&
    !configuredRpIdRaw.includes(':') &&
    /^[a-z0-9.-]+$/.test(configuredRpIdRaw)
      ? configuredRpIdRaw
      : null;

  const fallbackRpId =
    explicitOrigin?.hostname.toLowerCase() ??
    hostCandidate ??
    appOrigin?.hostname.toLowerCase() ??
    'localhost';

  const rpID =
    validConfiguredRpId && hostnameMatchesRpId(fallbackRpId, validConfiguredRpId)
      ? validConfiguredRpId
      : validConfiguredRpId && !explicitOrigin
        ? validConfiguredRpId
        : fallbackRpId;

  const allowedOrigins = new Set<string>();
  const addIfMatching = (url: URL | null) => {
    if (url && hostnameMatchesRpId(url.hostname, rpID)) {
      allowedOrigins.add(url.origin);
    }
  };

  addIfMatching(explicitOrigin);
  addIfMatching(appOrigin);

  if (params.configuredOrigins) {
    for (const part of params.configuredOrigins.split(',')) {
      addIfMatching(parseSafeOrigin(part));
    }
  }

  if (allowedOrigins.size === 0 && hostCandidate && hostnameMatchesRpId(hostCandidate, rpID)) {
    const scheme = isLocalHostname(hostCandidate) ? 'http' : 'https';
    const rawHostFirst = (params.forwardedHost ?? params.host ?? hostCandidate)
      .split(',')[0]
      ?.trim()
      .toLowerCase();
    const synthesized = parseSafeOrigin(`${scheme}://${rawHostFirst}`);
    addIfMatching(synthesized);
  }

  const expectedOrigins = Array.from(allowedOrigins);
  const primaryOrigin =
    (explicitOrigin && allowedOrigins.has(explicitOrigin.origin) ? explicitOrigin.origin : null) ??
    expectedOrigins[0] ??
    (isLocalHostname(rpID) ? `http://${rpID}` : `https://${rpID}`);

  return {
    rpID,
    expectedOrigins: expectedOrigins.length > 0 ? expectedOrigins : [primaryOrigin],
    primaryOrigin,
  };
}
