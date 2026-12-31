export type ErrorCategory =
  | 'SUCCESS'
  | 'VALIDATION_ERROR'
  | 'AUTHENTICATION_ERROR'
  | 'AUTHORIZATION_ERROR'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'SERVER_ERROR'
  | 'TIMEOUT'
  | 'UNKNOWN_ERROR';

export interface NormalizedAppError {
  category: ErrorCategory;
  code: string;
  httpStatus?: number;
  message: string;
  rawMessage: string;
  isExpected: boolean;
  retryable: boolean;
  context?: string;
}

export interface BackendResponseInput {
  ok?: boolean;
  status?: number;
  contentType?: string | null;
  errorCode?: string | null;
  message?: string | null;
}

export interface ClassifiedBackendResponse {
  category: ErrorCategory;
  ok: boolean;
  httpStatus?: number;
  code: string;
  isJson: boolean;
  retryable: boolean;
  userMessage: string;
}

const DEFAULT_CATEGORY_MESSAGES: Record<ErrorCategory, string> = {
  SUCCESS: 'Changes saved successfully.',
  VALIDATION_ERROR: 'Please check the entered details and try again.',
  AUTHENTICATION_ERROR: 'Please sign in again to continue.',
  AUTHORIZATION_ERROR: "You don't have permission to perform this action.",
  NOT_FOUND: 'The requested item could not be found.',
  CONFLICT: 'This record already exists or was just submitted.',
  RATE_LIMITED: 'Too many attempts right now. Please wait a moment and try again.',
  NETWORK_ERROR: 'Connection problem. Please check your internet and try again.',
  SERVER_ERROR: 'Something went wrong. Please try again shortly.',
  TIMEOUT: 'The request took too long to respond. Please try again.',
  UNKNOWN_ERROR: 'Something went wrong. Please try again shortly.',
};

const FRIENDLY_FIREBASE_MESSAGES: Record<string, { category: ErrorCategory; message: string; retryable?: boolean }> = {
  'auth/invalid-credential': {
    category: 'AUTHENTICATION_ERROR',
    message: 'Incorrect email or password. Please try again.',
  },
  'auth/wrong-password': {
    category: 'AUTHENTICATION_ERROR',
    message: 'Incorrect email or password. Please try again.',
  },
  'auth/user-not-found': {
    category: 'AUTHENTICATION_ERROR',
    message: 'Incorrect email or password. Please try again.',
  },
  'auth/user-disabled': {
    category: 'AUTHENTICATION_ERROR',
    message: 'This account is currently unavailable. Contact an administrator.',
  },
  'auth/email-already-in-use': {
    category: 'CONFLICT',
    message: 'An account with this email already exists. Try signing in instead.',
  },
  'auth/weak-password': {
    category: 'VALIDATION_ERROR',
    message: 'Please choose a stronger password with at least 8 characters.',
  },
  'auth/invalid-email': {
    category: 'VALIDATION_ERROR',
    message: 'Please enter a valid email address.',
  },
  'auth/missing-password': {
    category: 'VALIDATION_ERROR',
    message: 'Please enter your password.',
  },
  'auth/requires-recent-login': {
    category: 'AUTHENTICATION_ERROR',
    message: 'For your security, please sign in again before changing security settings.',
  },
  'auth/user-token-expired': {
    category: 'AUTHENTICATION_ERROR',
    message: 'Your session has expired. Please sign in again.',
  },
  'auth/id-token-expired': {
    category: 'AUTHENTICATION_ERROR',
    message: 'Your session has expired. Please sign in again.',
  },
  'auth/session-expired': {
    category: 'AUTHENTICATION_ERROR',
    message: 'Your session has expired. Please sign in again.',
  },
  'auth/multi-factor-auth-required': {
    category: 'AUTHENTICATION_ERROR',
    message: 'Enter the 6-digit verification code from your authenticator app.',
  },
  'auth/invalid-verification-code': {
    category: 'VALIDATION_ERROR',
    message: 'That 6-digit code is invalid. Check Google Authenticator and enter the newest code.',
  },
  'auth/code-expired': {
    category: 'VALIDATION_ERROR',
    message: 'That 6-digit code has expired. Please enter the newest code from Google Authenticator.',
  },
  'auth/missing-verification-code': {
    category: 'VALIDATION_ERROR',
    message: 'Please enter the 6-digit code from Google Authenticator.',
  },
  'auth/totp-challenge-failed': {
    category: 'AUTHENTICATION_ERROR',
    message: 'Google Authenticator verification failed. Check your device clock and try the newest code.',
  },
  'auth/multi-factor-info-not-found': {
    category: 'NOT_FOUND',
    message: 'No matching authenticator app was found on this account.',
  },
  'auth/unsupported-first-factor': {
    category: 'AUTHORIZATION_ERROR',
    message: 'This sign-in method cannot be used for two-factor verification. Sign in with Google or Email/Password.',
  },
  'auth/second-factor-already-in-use': {
    category: 'CONFLICT',
    message: 'Google Authenticator two-factor authentication is already enabled on this account.',
  },
  'auth/maximum-second-factor-count-exceeded': {
    category: 'VALIDATION_ERROR',
    message: 'This account has reached the maximum number of linked authenticator devices.',
  },
  'auth/unverified-email': {
    category: 'VALIDATION_ERROR',
    message: 'Please verify your email address before setting up Google Authenticator.',
  },
  'auth/popup-blocked': {
    category: 'AUTHENTICATION_ERROR',
    message: 'Sign-in window was blocked by your browser. Allow popups and try again.',
  },
  'auth/popup-closed-by-user': {
    category: 'AUTHENTICATION_ERROR',
    message: 'Sign-in was cancelled before finishing. Please try again.',
  },
  'auth/cancelled-popup-request': {
    category: 'AUTHENTICATION_ERROR',
    message: 'A previous sign-in window is still closing. Please try again.',
  },
  'auth/account-exists-with-different-credential': {
    category: 'CONFLICT',
    message: 'An account already exists with this email using another sign-in method.',
  },
  'auth/network-request-failed': {
    category: 'NETWORK_ERROR',
    message: 'Connection problem. Please check your internet and try again.',
    retryable: true,
  },
  'auth/too-many-requests': {
    category: 'RATE_LIMITED',
    message: 'Too many failed attempts. Please wait a few minutes before trying again.',
    retryable: true,
  },
  'auth/operation-not-allowed': {
    category: 'AUTHORIZATION_ERROR',
    message: 'This sign-in or verification method is not enabled yet. Contact an administrator.',
  },
  'auth/admin-restricted-operation': {
    category: 'AUTHORIZATION_ERROR',
    message: 'This security feature requires administrator configuration before it can be used.',
  },
  'auth/unauthorized-domain': {
    category: 'AUTHORIZATION_ERROR',
    message: 'Sign-in is not enabled for this domain yet. Contact an administrator.',
  },
  'storage/unauthorized': {
    category: 'AUTHORIZATION_ERROR',
    message: "You don't have permission to upload this file.",
  },
  'storage/canceled': {
    category: 'VALIDATION_ERROR',
    message: 'File upload was cancelled.',
  },
  'storage/quota-exceeded': {
    category: 'RATE_LIMITED',
    message: "We couldn't upload your file right now due to storage limits. Please try again later.",
  },
  'storage/retry-limit-exceeded': {
    category: 'NETWORK_ERROR',
    message: "We couldn't upload your file. Please check your connection and try again.",
    retryable: true,
  },
  'storage/object-not-found': {
    category: 'NOT_FOUND',
    message: 'The requested file could not be found.',
  },
  'storage/unknown': {
    category: 'SERVER_ERROR',
    message: "We couldn't upload your file. Please try again.",
    retryable: true,
  },
};

function extractStructuredErrorDetails(error: unknown): {
  code: string;
  rawMessage: string;
  httpStatus?: number;
} {
  if (error === null || error === undefined) {
    return { code: '', rawMessage: '' };
  }

  let code = '';
  let rawMessage = '';
  let httpStatus: number | undefined;

  if (typeof error === 'object') {
    const record = error as Record<string, unknown>;
    if (typeof record.code === 'string') {
      code = record.code;
    }
    if (typeof record.status === 'number' && Number.isFinite(record.status)) {
      httpStatus = record.status;
    } else if (typeof record.httpStatus === 'number' && Number.isFinite(record.httpStatus)) {
      httpStatus = record.httpStatus;
    }
    if (typeof record.message === 'string') {
      rawMessage = record.message;
    }
    if (!rawMessage && typeof record.error === 'string') {
      rawMessage = record.error;
    }
    if (!code && typeof record.name === 'string') {
      code = record.name;
    }
  } else if (typeof error === 'string') {
    rawMessage = error;
  } else {
    rawMessage = String(error);
  }

  // Unwrap handleFirestoreError JSON payloads without exposing internal authInfo/paths
  if (rawMessage.trim().startsWith('{') && rawMessage.includes('"error"')) {
    try {
      const parsed = JSON.parse(rawMessage) as {
        error?: unknown;
        code?: unknown;
        status?: unknown;
      };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        rawMessage = parsed.error.trim();
      }
      if (!code && typeof parsed.code === 'string') {
        code = parsed.code;
      }
      if (httpStatus === undefined && typeof parsed.status === 'number') {
        httpStatus = parsed.status;
      }
    } catch {
      // Leave rawMessage intact if it is not valid JSON
    }
  }

  return { code: code.trim(), rawMessage: rawMessage.trim(), httpStatus };
}

export function isDynamicImportError(error: unknown): boolean {
  const { code, rawMessage } = extractStructuredErrorDetails(error);
  const combined = `${code} ${rawMessage}`.toLowerCase();
  return (
    combined.includes('chunkloaderror') ||
    combined.includes('failed to fetch dynamically imported module') ||
    combined.includes('importing a module script failed') ||
    combined.includes('loading chunk') ||
    combined.includes('unable to preload css')
  );
}

export function classifyBackendResponse(input: BackendResponseInput): ClassifiedBackendResponse {
  const status = input.status;
  const ct = (input.contentType ?? '').toLowerCase();
  const isJson = ct.includes('application/json');
  const code = (input.errorCode ?? '').trim();

  if (input.ok === true || (status !== undefined && status >= 200 && status < 300)) {
    return {
      category: 'SUCCESS',
      ok: true,
      httpStatus: status,
      code: code || 'ok',
      isJson,
      retryable: false,
      userMessage: DEFAULT_CATEGORY_MESSAGES.SUCCESS,
    };
  }

  let category: ErrorCategory = 'UNKNOWN_ERROR';
  let retryable = false;

  if (status === 400 || status === 422) {
    category = 'VALIDATION_ERROR';
  } else if (status === 401) {
    category = 'AUTHENTICATION_ERROR';
  } else if (status === 403) {
    category = 'AUTHORIZATION_ERROR';
  } else if (status === 404 || status === 410) {
    category = 'NOT_FOUND';
  } else if (status === 409) {
    category = 'CONFLICT';
  } else if (status === 408 || status === 504) {
    category = 'TIMEOUT';
    retryable = true;
  } else if (status === 429) {
    category = 'RATE_LIMITED';
    retryable = true;
  } else if (status !== undefined && status >= 500) {
    category = 'SERVER_ERROR';
    retryable = true;
  } else if (code) {
    const normalized = normalizeError({ code, message: input.message ?? '' });
    category = normalized.category;
    retryable = normalized.retryable;
  }

  return {
    category,
    ok: false,
    httpStatus: status,
    code: code || (status !== undefined ? `http_${status}` : 'unknown'),
    isJson,
    retryable,
    userMessage: DEFAULT_CATEGORY_MESSAGES[category],
  };
}

export function normalizeError(error: unknown, context?: string): NormalizedAppError {
  const { code, rawMessage, httpStatus } = extractStructuredErrorDetails(error);
  const lcCode = code.toLowerCase();
  const lcMsg = rawMessage.toLowerCase();
  const combined = `${lcCode} ${lcMsg}`;

  const directFirebaseMatch = FRIENDLY_FIREBASE_MESSAGES[lcCode];
  if (directFirebaseMatch) {
    const isMfaContext = Boolean(context && /mfa|totp/i.test(context));
    const contextualMessage =
      lcCode === 'auth/operation-not-allowed' && isMfaContext
        ? 'Google Authenticator verification is handled by the VSG Connect backend server. Ensure the backend API is configured and reachable.'
        : directFirebaseMatch.message;
    return {
      category: directFirebaseMatch.category,
      code: code || 'unknown',
      httpStatus,
      message: contextualMessage,
      rawMessage,
      isExpected: true,
      retryable: Boolean(directFirebaseMatch.retryable),
      context,
    };
  }

  if (httpStatus !== undefined) {
    const classified = classifyBackendResponse({
      ok: httpStatus >= 200 && httpStatus < 300,
      status: httpStatus,
      errorCode: code || undefined,
      message: rawMessage || undefined,
    });
    return {
      category: classified.category,
      code: classified.code,
      httpStatus,
      message: classified.userMessage,
      rawMessage,
      isExpected: classified.category !== 'SERVER_ERROR' && classified.category !== 'UNKNOWN_ERROR',
      retryable: classified.retryable,
      context,
    };
  }

  // Validation / malformed input
  if (
    lcCode === 'invalid-argument' ||
    lcCode === 'out-of-range' ||
    lcCode === 'failed-precondition' ||
    combined.includes('validation') ||
    combined.includes('invalid image') ||
    combined.includes('too large') ||
    combined.includes('must be between') ||
    combined.includes('must start with')
  ) {
    return {
      category: 'VALIDATION_ERROR',
      code: code || 'invalid-argument',
      message: DEFAULT_CATEGORY_MESSAGES.VALIDATION_ERROR,
      rawMessage,
      isExpected: true,
      retryable: false,
      context,
    };
  }

  // Authentication failures
  if (
    lcCode.startsWith('auth/') ||
    lcCode === 'unauthenticated' ||
    combined.includes('valid firebase id token required') ||
    combined.includes('authentication required')
  ) {
    return {
      category: 'AUTHENTICATION_ERROR',
      code: code || 'unauthenticated',
      message: DEFAULT_CATEGORY_MESSAGES.AUTHENTICATION_ERROR,
      rawMessage,
      isExpected: true,
      retryable: false,
      context,
    };
  }

  // Storage failures without direct code match
  if (lcCode.startsWith('storage/')) {
    return {
      category: 'SERVER_ERROR',
      code: code || 'storage-error',
      message: "We couldn't upload your file. Please try again.",
      rawMessage,
      isExpected: true,
      retryable: true,
      context,
    };
  }

  // Authorization / Firestore security rules denials
  if (
    lcCode === 'permission-denied' ||
    lcCode === 'firestore/permission-denied' ||
    combined.includes('missing or insufficient permissions') ||
    combined.includes('permission_denied') ||
    combined.includes('forbidden')
  ) {
    return {
      category: 'AUTHORIZATION_ERROR',
      code: code || 'permission-denied',
      message: DEFAULT_CATEGORY_MESSAGES.AUTHORIZATION_ERROR,
      rawMessage,
      isExpected: true,
      retryable: false,
      context,
    };
  }

  // Missing document / resource
  if (
    lcCode === 'not-found' ||
    lcCode === 'firestore/not-found' ||
    combined.includes('no document to update')
  ) {
    return {
      category: 'NOT_FOUND',
      code: code || 'not-found',
      message: DEFAULT_CATEGORY_MESSAGES.NOT_FOUND,
      rawMessage,
      isExpected: true,
      retryable: false,
      context,
    };
  }

  // Conflict / duplicate write
  if (
    lcCode === 'already-exists' ||
    lcCode === 'aborted' ||
    combined.includes('already exists') ||
    combined.includes('duplicate')
  ) {
    return {
      category: 'CONFLICT',
      code: code || 'conflict',
      message: DEFAULT_CATEGORY_MESSAGES.CONFLICT,
      rawMessage,
      isExpected: true,
      retryable: lcCode === 'aborted',
      context,
    };
  }

  // Rate limit / quota exhaustion
  if (
    lcCode === 'resource-exhausted' ||
    combined.includes('quota exceeded') ||
    combined.includes('too many requests') ||
    combined.includes('rate limit')
  ) {
    return {
      category: 'RATE_LIMITED',
      code: code || 'resource-exhausted',
      message: combined.includes('quota exceeded')
        ? 'Daily database quota has been reached. Please try again later after quota resets.'
        : DEFAULT_CATEGORY_MESSAGES.RATE_LIMITED,
      rawMessage,
      isExpected: true,
      retryable: !combined.includes('quota exceeded'),
      context,
    };
  }

  // Timeout
  if (
    lcCode === 'deadline-exceeded' ||
    lcCode === 'aborterror' ||
    combined.includes('timed out') ||
    combined.includes('timeout')
  ) {
    return {
      category: 'TIMEOUT',
      code: code || 'deadline-exceeded',
      message: DEFAULT_CATEGORY_MESSAGES.TIMEOUT,
      rawMessage,
      isExpected: true,
      retryable: true,
      context,
    };
  }

  // Network / offline / chunk load failure
  if (
    lcCode === 'unavailable' ||
    combined.includes('the client is offline') ||
    combined.includes('failed to fetch') ||
    combined.includes('networkerror') ||
    combined.includes('network request failed') ||
    combined.includes('firestore.googleapis.com') ||
    isDynamicImportError(error)
  ) {
    return {
      category: 'NETWORK_ERROR',
      code: code || (isDynamicImportError(error) ? 'chunk-load-error' : 'network-error'),
      message: isDynamicImportError(error)
        ? 'A newer version of VSG Connect is available. Please reload the page.'
        : DEFAULT_CATEGORY_MESSAGES.NETWORK_ERROR,
      rawMessage,
      isExpected: true,
      retryable: true,
      context,
    };
  }

  // Internal backend errors
  if (lcCode === 'internal' || lcCode === 'data-loss' || combined.includes('internal server error')) {
    return {
      category: 'SERVER_ERROR',
      code: code || 'internal',
      message: DEFAULT_CATEGORY_MESSAGES.SERVER_ERROR,
      rawMessage,
      isExpected: false,
      retryable: true,
      context,
    };
  }

  return {
    category: 'UNKNOWN_ERROR',
    code: code || 'unknown',
    message: DEFAULT_CATEGORY_MESSAGES.UNKNOWN_ERROR,
    rawMessage,
    isExpected: false,
    retryable: false,
    context,
  };
}

export function getUserFriendlyErrorMessage(error: unknown, fallback?: string): string {
  const normalized = normalizeError(error);
  if (normalized.category === 'UNKNOWN_ERROR' && fallback) {
    return fallback;
  }
  return normalized.message;
}

export function handleApiError(
  error: unknown,
  options?: {
    context?: string;
    fallbackMessage?: string;
    isProd?: boolean;
  },
): { normalized: NormalizedAppError; userMessage: string } {
  const normalized = normalizeError(error, options?.context);
  const isProd =
    options?.isProd ??
    (typeof import.meta !== 'undefined' &&
      Boolean((import.meta as { env?: { PROD?: boolean } }).env?.PROD));

  if (!isProd) {
    console.warn('[vsg-error]', {
      context: normalized.context,
      category: normalized.category,
      code: normalized.code,
      httpStatus: normalized.httpStatus,
      rawMessage: normalized.rawMessage,
    });
  } else if (!normalized.isExpected) {
    console.error('[vsg-error]', normalized.category, normalized.code);
  }

  const userMessage =
    normalized.category === 'UNKNOWN_ERROR' && options?.fallbackMessage
      ? options.fallbackMessage
      : normalized.message;

  return { normalized, userMessage };
}
