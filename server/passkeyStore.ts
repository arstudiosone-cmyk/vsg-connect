import type { Firestore } from 'firebase-admin/firestore';
import type {
  PasskeyChallengeRecord,
  PasskeyCredentialRecord,
} from '../src/utils/passkeySecurity.ts';

const COLLECTIONS = {
  passkeys: 'user_passkeys',
  challenges: 'passkey_challenges',
} as const;

export interface PasskeyStore {
  saveChallenge(record: PasskeyChallengeRecord): Promise<void>;
  consumeChallenge(challengeId: string, nowMs?: number): Promise<PasskeyChallengeRecord | null>;
  listUserPasskeys(uid: string): Promise<PasskeyCredentialRecord[]>;
  getPasskeyById(credentialId: string): Promise<PasskeyCredentialRecord | null>;
  savePasskey(record: PasskeyCredentialRecord): Promise<void>;
  updatePasskeyUsage(credentialId: string, newCounter: number, lastUsedAtMs: number): Promise<void>;
  deletePasskey(credentialId: string, ownerUid: string): Promise<boolean>;
}

/**
 * Firestore Admin SDK passkey store.
 * Collections `user_passkeys` and `passkey_challenges` deny all direct browser access.
 */
export class FirestoreAdminPasskeyStore implements PasskeyStore {
  private readonly db: Firestore;

  constructor(db: Firestore) {
    this.db = db;
  }

  async saveChallenge(record: PasskeyChallengeRecord): Promise<void> {
    await this.db.collection(COLLECTIONS.challenges).doc(record.challengeId).set(record);
  }

  async consumeChallenge(
    challengeId: string,
    nowMs = Date.now(),
  ): Promise<PasskeyChallengeRecord | null> {
    const ref = this.db.collection(COLLECTIONS.challenges).doc(challengeId);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const data = snap.data() as PasskeyChallengeRecord;
      if (data.consumedAtMs !== null || data.expiresAtMs <= nowMs) {
        tx.delete(ref);
        return null;
      }
      // Single-use: delete immediately inside the transaction to block replay races
      tx.delete(ref);
      return data;
    });
  }

  async listUserPasskeys(uid: string): Promise<PasskeyCredentialRecord[]> {
    const snap = await this.db
      .collection(COLLECTIONS.passkeys)
      .where('uid', '==', uid)
      .get();
    return snap.docs
      .map((doc) => doc.data() as PasskeyCredentialRecord)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }

  async getPasskeyById(credentialId: string): Promise<PasskeyCredentialRecord | null> {
    const snap = await this.db.collection(COLLECTIONS.passkeys).doc(credentialId).get();
    if (!snap.exists) return null;
    return snap.data() as PasskeyCredentialRecord;
  }

  async savePasskey(record: PasskeyCredentialRecord): Promise<void> {
    await this.db.collection(COLLECTIONS.passkeys).doc(record.id).set(record);
  }

  async updatePasskeyUsage(
    credentialId: string,
    newCounter: number,
    lastUsedAtMs: number,
  ): Promise<void> {
    await this.db.collection(COLLECTIONS.passkeys).doc(credentialId).update({
      counter: newCounter,
      lastUsedAtMs,
    });
  }

  async deletePasskey(credentialId: string, ownerUid: string): Promise<boolean> {
    const ref = this.db.collection(COLLECTIONS.passkeys).doc(credentialId);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const data = snap.data() as PasskeyCredentialRecord;
      if (data.uid !== ownerUid) return false;
      tx.delete(ref);
      return true;
    });
  }
}

/**
 * In-memory passkey store for local development preview ONLY when no Firebase Admin
 * service account credentials are configured. Never used in production.
 */
export class InMemoryPasskeyStore implements PasskeyStore {
  private readonly challenges = new Map<string, PasskeyChallengeRecord>();
  private readonly passkeys = new Map<string, PasskeyCredentialRecord>();

  async saveChallenge(record: PasskeyChallengeRecord): Promise<void> {
    this.challenges.set(record.challengeId, { ...record });
  }

  async consumeChallenge(
    challengeId: string,
    nowMs = Date.now(),
  ): Promise<PasskeyChallengeRecord | null> {
    const rec = this.challenges.get(challengeId);
    this.challenges.delete(challengeId);
    if (!rec) return null;
    if (rec.consumedAtMs !== null || rec.expiresAtMs <= nowMs) return null;
    return { ...rec };
  }

  async listUserPasskeys(uid: string): Promise<PasskeyCredentialRecord[]> {
    return Array.from(this.passkeys.values())
      .filter((p) => p.uid === uid)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .map((p) => ({ ...p }));
  }

  async getPasskeyById(credentialId: string): Promise<PasskeyCredentialRecord | null> {
    const rec = this.passkeys.get(credentialId);
    return rec ? { ...rec } : null;
  }

  async savePasskey(record: PasskeyCredentialRecord): Promise<void> {
    this.passkeys.set(record.id, { ...record });
  }

  async updatePasskeyUsage(
    credentialId: string,
    newCounter: number,
    lastUsedAtMs: number,
  ): Promise<void> {
    const existing = this.passkeys.get(credentialId);
    if (existing) {
      this.passkeys.set(credentialId, {
        ...existing,
        counter: newCounter,
        lastUsedAtMs,
      });
    }
  }

  async deletePasskey(credentialId: string, ownerUid: string): Promise<boolean> {
    const existing = this.passkeys.get(credentialId);
    if (!existing || existing.uid !== ownerUid) return false;
    this.passkeys.delete(credentialId);
    return true;
  }
}
