import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isFirestoreUnavailableError,
  OperationType,
} from '../lib/firebase';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PAGE_CONFIGURATIONS,
  DEFAULT_SITE_CONFIG,
  DEFAULT_TEAM_MEMBERS,
  resolveAuthenticGoidhooImage,
  VERIFIED_GOIDHOO_PLACES,
} from '../data/goidhooAuthentic';
import type {
  AboutContentConfig,
  AccountStatus,
  AdvertisementItem,
  ApprovalStatus,
  AuditActionType,
  AuditLogEntry,
  BusinessListing,
  CategoryItem,
  CommunityEvent,
  EnquiryItem,
  EnquiryStatus,
  GallerySubmission,
  IslandPlace,
  Language,
  ModerationStatus,
  NewsArticle,
  PageId,
  PageSectionConfig,
  PartnersSectionConfig,
  PermissionLevel,
  PermissionMatrix,
  PermissionModule,
  ReviewSubmission,
  SavedBusiness,
  SiteConfigPayload,
  SitePartner,
  StaffActivityLog,
  StaffMembership,
  StaffRoleDefinition,
  TeamApplication,
  TeamApplicationStatus,
  TeamMember,
  UserProfile,
  UserRole,
} from '../types/vsg';
import {
  mergePageConfigurationWithDefaults,
  sanitizeMediaImageUrl,
  validateTeamApplicationInput,
  validateTeamMemberInput,
  type TeamApplicationFormInput,
} from '../utils/aboutAndPageBuilder';
import {
  BUILTIN_STAFF_ROLES,
  normalizePermissionMatrix,
} from '../utils/staffPermissions';
import {
  isPrimaryOwnerEmail,
  normalizePartnerCarouselSizing,
  sanitizeExternalUrl,
  sanitizePartnerLogoUrl,
  sanitizePartnerRelationshipLabel,
} from '../utils/vsgLogic';

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k as keyof T] = v as T[keyof T];
    }
  }
  return out;
}

function clampStr(val: string | undefined, max: number): string | undefined {
  if (val === undefined) return undefined;
  return val.trim().slice(0, max);
}

// ── User Profile & Saved Businesses ────────────────────────────────────────

const syncInFlightByUid = new Map<string, Promise<UserProfile>>();

export async function syncUserProfileOnLogin(params: {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  serverVerifiedPrimaryOwner: boolean;
}): Promise<UserProfile> {
  const existingInFlight = syncInFlightByUid.get(params.uid);
  if (existingInFlight) {
    return existingInFlight;
  }

  const run = (async (): Promise<UserProfile> => {
    const cleanEmail = params.email.trim();
    const cleanDisplayName = (params.displayName || cleanEmail.split('@')[0] || 'Member').slice(0, 120);
    const cleanPhoto = clampStr(params.photoURL, 500) ?? '';
    if (cleanEmail.length < 3) {
      return {
        id: params.uid,
        uid: params.uid,
        displayName: cleanDisplayName,
        email: cleanEmail,
        photoURL: cleanPhoto,
        preferredLanguage: 'en',
        role: params.serverVerifiedPrimaryOwner ? 'superadmin' : 'resident',
        status: 'active',
      };
    }

    const ref = doc(db, 'users', params.uid);
    const adminRef = doc(db, 'admins', params.uid);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data() as Omit<UserProfile, 'id'>;
        if (
          params.serverVerifiedPrimaryOwner &&
          (data.role !== 'superadmin' || data.status !== 'active')
        ) {
          await updateDoc(
            ref,
            stripUndefined({
              role: 'superadmin' as UserRole,
              status: 'active' as AccountStatus,
              photoURL: cleanPhoto || data.photoURL || '',
              lastActiveAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          );
          const adminSnap = await getDoc(adminRef);
          if (!adminSnap.exists()) {
            await setDoc(adminRef, {
              uid: params.uid,
              email: cleanEmail.slice(0, 180),
              assignedBy: 'server-verified-owner',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          return {
            id: snap.id,
            ...data,
            photoURL: cleanPhoto || data.photoURL || '',
            role: 'superadmin',
            status: 'active',
          };
        }

        if (params.serverVerifiedPrimaryOwner) {
          const adminSnap = await getDoc(adminRef);
          if (!adminSnap.exists()) {
            await setDoc(adminRef, {
              uid: params.uid,
              email: cleanEmail.slice(0, 180),
              assignedBy: 'server-verified-owner',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        // Safely update photoURL & lastActiveAt heartbeat without modifying role or status
        await updateDoc(
          ref,
          stripUndefined({
            photoURL: cleanPhoto || data.photoURL || '',
            lastActiveAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        ).catch(() => undefined);

        return {
          id: snap.id,
          ...data,
          photoURL: cleanPhoto || data.photoURL || '',
        };
      }

      const role: UserRole = params.serverVerifiedPrimaryOwner ? 'superadmin' : 'resident';
      const newDoc = stripUndefined({
        uid: params.uid,
        displayName: cleanDisplayName,
        email: cleanEmail.slice(0, 180),
        photoURL: cleanPhoto,
        preferredLanguage: 'en' as Language,
        role,
        status: 'active' as AccountStatus,
        lastActiveAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(ref, newDoc);

      if (params.serverVerifiedPrimaryOwner) {
        await setDoc(adminRef, {
          uid: params.uid,
          email: cleanEmail.slice(0, 180),
          assignedBy: 'server-verified-owner',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      return {
        id: params.uid,
        uid: params.uid,
        displayName: cleanDisplayName,
        email: cleanEmail.slice(0, 180),
        photoURL: cleanPhoto,
        preferredLanguage: 'en',
        role,
        status: 'active',
      };
    } catch (error) {
      if (isFirestoreUnavailableError(error)) {
        return {
          id: params.uid,
          uid: params.uid,
          displayName: cleanDisplayName,
          email: cleanEmail.slice(0, 180),
          photoURL: cleanPhoto,
          preferredLanguage: 'en',
          role: params.serverVerifiedPrimaryOwner ? 'superadmin' : 'resident',
          status: 'active',
        };
      }
      handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
    }
  })();

  syncInFlightByUid.set(params.uid, run);
  try {
    return await run;
  } finally {
    syncInFlightByUid.delete(params.uid);
  }
}

export async function updateOwnProfile(
  uid: string,
  updates: {
    displayName: string;
    phone?: string;
    bio?: string;
    preferredLanguage: Language;
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(
      doc(db, 'users', uid),
      stripUndefined({
        displayName: clampStr(updates.displayName, 120) || 'Member',
        phone: clampStr(updates.phone, 32) ?? '',
        bio: clampStr(updates.bio, 500) ?? '',
        preferredLanguage: updates.preferredLanguage,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllUsersForAdmin(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function adminUpdateUserRoleAndStatus(
  uid: string,
  role: UserRole,
  status: AccountStatus,
  adminEmail: string,
): Promise<void> {
  try {
    await runTransaction(db, async (transaction) => {
      const userRef = doc(db, 'users', uid);
      const adminRef = doc(db, 'admins', uid);
      const [userSnap, adminSnap] = await Promise.all([
        transaction.get(userRef),
        transaction.get(adminRef),
      ]);

      if (!userSnap.exists()) {
        throw new Error('The selected user account no longer exists.');
      }

      const userEmail = String(userSnap.data().email ?? '').trim();
      if (!userEmail) {
        throw new Error('The selected user account has no valid email address.');
      }
      if (isPrimaryOwnerEmail(userEmail) && (role !== 'superadmin' || status !== 'active')) {
        throw new Error('The permanent primary owner account cannot be demoted or suspended.');
      }

      transaction.update(userRef, {
        role,
        status,
        updatedAt: serverTimestamp(),
      });

      if (role === 'superadmin') {
        // Admin grants are intentionally immutable. Only create a missing grant.
        if (!adminSnap.exists()) {
          transaction.set(adminRef, {
            uid,
            email: userEmail.slice(0, 180),
            assignedBy: adminEmail.trim().slice(0, 180) || 'system-admin',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else if (adminSnap.exists()) {
        transaction.delete(adminRef);
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function checkAdminGrant(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchSavedBusinesses(uid: string): Promise<SavedBusiness[]> {
  const path = `users/${uid}/saved`;
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'saved'), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavedBusiness, 'id'>) }));
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleSavedBusiness(
  uid: string,
  business: BusinessListing,
  currentlySaved: boolean,
): Promise<boolean> {
  const path = `users/${uid}/saved/${business.id}`;
  try {
    const ref = doc(db, 'users', uid, 'saved', business.id);
    if (currentlySaved) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, {
      businessId: business.id,
      businessName: business.nameEn.slice(0, 140),
      categorySlug: business.categorySlug.slice(0, 64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ── Public & CMS Collections ───────────────────────────────────────────────

export async function fetchCategories(): Promise<CategoryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(50)));
    if (snap.empty) {
      return DEFAULT_CATEGORIES;
    }
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CategoryItem, 'id'>) }));
  } catch {
    return DEFAULT_CATEGORIES;
  }
}

export async function saveCategoryAdmin(cat: Omit<CategoryItem, 'id'> & { id?: string }): Promise<void> {
  const id = (cat.id || cat.slug).toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  try {
    const ref = doc(db, 'categories', id);
    const existing = await getDoc(ref);
    const payload = stripUndefined({
      slug: id.slice(0, 64),
      nameEn: clampStr(cat.nameEn, 80) || 'Category',
      nameDv: clampStr(cat.nameDv, 120) || cat.nameEn.slice(0, 120),
      descriptionEn: clampStr(cat.descriptionEn, 240) ?? '',
      descriptionDv: clampStr(cat.descriptionDv, 320) ?? '',
      iconName: clampStr(cat.iconName, 48) ?? 'Store',
      sortOrder: Number(cat.sortOrder) || 1,
      isActive: Boolean(cat.isActive),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `categories/${id}`);
  }
}

export async function deleteCategoryAdmin(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${id}`);
  }
}

export async function fetchPlaces(): Promise<IslandPlace[]> {
  try {
    const snap = await getDocs(query(collection(db, 'places'), orderBy('sortOrder', 'asc'), limit(60)));
    if (snap.empty) {
      return VERIFIED_GOIDHOO_PLACES;
    }
    const boduMaguFallback = VERIFIED_GOIDHOO_PLACES.find((p) => p.id === 'goidhoo-bodu-magu');
    return snap.docs.map((d) => {
      if (d.id === 'masjidhul-hatheeb-hassan-thakurufaanu' && boduMaguFallback) {
        return boduMaguFallback;
      }
      const raw = d.data() as Omit<IslandPlace, 'id'>;
      const resolved = resolveAuthenticGoidhooImage(raw.imageUrl, raw.imageCredit);
      return {
        id: d.id,
        ...raw,
        imageUrl: resolved.url,
        imageCredit: resolved.credit ?? raw.imageCredit,
      };
    });
  } catch {
    return VERIFIED_GOIDHOO_PLACES;
  }
}

export async function savePlaceAdmin(place: Omit<IslandPlace, 'id'> & { id?: string }): Promise<void> {
  const id = place.id || doc(collection(db, 'places')).id;
  try {
    const ref = doc(db, 'places', id);
    const existing = await getDoc(ref);
    await setDoc(
      ref,
      stripUndefined({
        nameEn: clampStr(place.nameEn, 140) || 'Island Place',
        nameDv: clampStr(place.nameDv, 180) ?? '',
        category: place.category,
        summaryEn: clampStr(place.summaryEn, 400) || '',
        summaryDv: clampStr(place.summaryDv, 500) ?? '',
        historyEn: clampStr(place.historyEn, 2000) ?? '',
        historyDv: clampStr(place.historyDv, 2400) ?? '',
        latitude: Number(place.latitude),
        longitude: Number(place.longitude),
        imageUrl: clampStr(place.imageUrl, 500) ?? '',
        imageCredit: clampStr(place.imageCredit, 180) ?? '',
        isFeatured: Boolean(place.isFeatured),
        sortOrder: Number(place.sortOrder) || 1,
        createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `places/${id}`);
  }
}

export async function deletePlaceAdmin(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'places', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `places/${id}`);
  }
}

function normalizeAboutConfig(raw?: Partial<AboutContentConfig> | null): AboutContentConfig {
  const base = DEFAULT_SITE_CONFIG.about;
  const merged: AboutContentConfig = {
    ...base,
    ...(raw ?? {}),
    introParagraphsEn:
      Array.isArray(raw?.introParagraphsEn) && raw.introParagraphsEn.length > 0
        ? raw.introParagraphsEn
        : base.introParagraphsEn,
    storyParagraphsEn:
      Array.isArray(raw?.storyParagraphsEn) && raw.storyParagraphsEn.length > 0
        ? raw.storyParagraphsEn
        : base.storyParagraphsEn,
    focusItems:
      Array.isArray(raw?.focusItems) && raw.focusItems.length > 0
        ? raw.focusItems
        : base.focusItems,
    timelineMilestones:
      Array.isArray(raw?.timelineMilestones) && raw.timelineMilestones.length > 0
        ? raw.timelineMilestones
        : base.timelineMilestones,
    voluntaryParagraphsEn:
      Array.isArray(raw?.voluntaryParagraphsEn) && raw.voluntaryParagraphsEn.length > 0
        ? raw.voluntaryParagraphsEn
        : base.voluntaryParagraphsEn,
    joinTeamParagraphsEn:
      Array.isArray(raw?.joinTeamParagraphsEn) && raw.joinTeamParagraphsEn.length > 0
        ? raw.joinTeamParagraphsEn
        : base.joinTeamParagraphsEn,
    allowTeamApplications:
      typeof raw?.allowTeamApplications === 'boolean'
        ? raw.allowTeamApplications
        : base.allowTeamApplications,
  };
  const heroResolved = resolveAuthenticGoidhooImage(
    merged.aboutHeroImageUrl,
    merged.aboutHeroImageCredit,
  );
  merged.aboutHeroImageUrl = heroResolved.url;
  merged.aboutHeroImageCredit = heroResolved.credit ?? merged.aboutHeroImageCredit;
  const storyResolved = resolveAuthenticGoidhooImage(
    merged.storyImageUrl,
    merged.storyImageCredit,
  );
  merged.storyImageUrl = storyResolved.url;
  merged.storyImageCredit = storyResolved.credit ?? merged.storyImageCredit;
  return merged;
}

export async function fetchSiteConfig(): Promise<SiteConfigPayload> {
  try {
    const snap = await getDocs(query(collection(db, 'site_config'), limit(20)));
    if (snap.empty) return DEFAULT_SITE_CONFIG;
    const merged: SiteConfigPayload = {
      home: { ...DEFAULT_SITE_CONFIG.home },
      partners: { ...DEFAULT_SITE_CONFIG.partners },
      about: { ...DEFAULT_SITE_CONFIG.about },
      navigation: { ...DEFAULT_SITE_CONFIG.navigation },
      appearance: { ...DEFAULT_SITE_CONFIG.appearance },
      settings: { ...DEFAULT_SITE_CONFIG.settings },
    };
    for (const d of snap.docs) {
      const data = d.data() as { sectionKey?: keyof SiteConfigPayload; payload?: Record<string, unknown> };
      if (data.sectionKey && data.payload && data.sectionKey in merged) {
        if (data.sectionKey === 'about') {
          merged.about = normalizeAboutConfig(data.payload as Partial<AboutContentConfig>);
        } else {
          Object.assign(merged[data.sectionKey], data.payload);
        }
      }
    }
    const resolvedHero = resolveAuthenticGoidhooImage(
      merged.home.heroImageUrl,
      merged.home.heroImageCredit,
    );
    merged.home.heroImageUrl = resolvedHero.url;
    merged.home.heroImageCredit = resolvedHero.credit ?? merged.home.heroImageCredit;
    return merged;
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
}

export async function saveSiteConfigSection<K extends keyof SiteConfigPayload>(
  sectionKey: K,
  payload: SiteConfigPayload[K],
  updatedBy: string,
): Promise<void> {
  const path = `site_config/${sectionKey}`;
  try {
    const ref = doc(db, 'site_config', sectionKey);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      sectionKey,
      payload,
      updatedBy: updatedBy.slice(0, 180),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCmsDraftAdmin(): Promise<SiteConfigPayload | null> {
  try {
    const snap = await getDoc(doc(db, 'site_drafts', 'cms'));
    if (!snap.exists()) return null;
    const raw = snap.data()?.payload as Partial<SiteConfigPayload> | undefined;
    if (!raw) return null;
    const home = { ...DEFAULT_SITE_CONFIG.home, ...(raw.home ?? {}) };
    const resolvedHero = resolveAuthenticGoidhooImage(home.heroImageUrl, home.heroImageCredit);
    home.heroImageUrl = resolvedHero.url;
    home.heroImageCredit = resolvedHero.credit ?? home.heroImageCredit;
    return {
      home,
      partners: { ...DEFAULT_SITE_CONFIG.partners, ...(raw.partners ?? {}) },
      about: normalizeAboutConfig(raw.about),
      navigation: { ...DEFAULT_SITE_CONFIG.navigation, ...(raw.navigation ?? {}) },
      appearance: { ...DEFAULT_SITE_CONFIG.appearance, ...(raw.appearance ?? {}) },
      settings: { ...DEFAULT_SITE_CONFIG.settings, ...(raw.settings ?? {}) },
    };
  } catch {
    return null;
  }
}

export async function saveCmsDraftAdmin(
  draft: SiteConfigPayload,
  updatedBy: string,
): Promise<void> {
  const path = 'site_drafts/cms';
  try {
    const ref = doc(db, 'site_drafts', 'cms');
    const existing = await getDoc(ref);
    await setDoc(ref, {
      draftKey: 'cms',
      payload: {
        home: draft.home,
        about: draft.about,
        navigation: draft.navigation,
        appearance: draft.appearance,
        settings: draft.settings,
      },
      updatedBy: updatedBy.slice(0, 180),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function discardCmsDraftAdmin(): Promise<void> {
  try {
    await deleteDoc(doc(db, 'site_drafts', 'cms'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'site_drafts/cms');
  }
}

export async function publishFullSiteConfigLive(
  config: SiteConfigPayload,
  updatedBy: string,
): Promise<void> {
  const sections: (keyof Omit<SiteConfigPayload, 'partners'>)[] = [
    'home',
    'about',
    'navigation',
    'appearance',
    'settings',
  ];
  for (const key of sections) {
    await saveSiteConfigSection(key, config[key], updatedBy);
  }
  await deleteDoc(doc(db, 'site_drafts', 'cms')).catch(() => undefined);
}

export async function resetSiteConfigToDefault(updatedBy: string): Promise<void> {
  const sections: (keyof Omit<SiteConfigPayload, 'partners'>)[] = [
    'home',
    'about',
    'navigation',
    'appearance',
    'settings',
  ];
  for (const key of sections) {
    await saveSiteConfigSection(key, DEFAULT_SITE_CONFIG[key], updatedBy);
  }
  await deleteDoc(doc(db, 'site_drafts', 'cms')).catch(() => undefined);
}

// ── Businesses & Enquiries ─────────────────────────────────────────────────

export async function fetchApprovedBusinesses(): Promise<BusinessListing[]> {
  try {
    const q = query(collection(db, 'businesses'), where('status', '==', 'approved'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusinessListing, 'id'>) }));
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, 'businesses');
  }
}

export async function fetchOwnBusinesses(uid: string): Promise<BusinessListing[]> {
  try {
    const q = query(collection(db, 'businesses'), where('ownerUid', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusinessListing, 'id'>) }));
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, 'businesses');
  }
}

export async function fetchAllBusinessesAdmin(): Promise<BusinessListing[]> {
  try {
    const q = query(collection(db, 'businesses'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusinessListing, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'businesses');
  }
}

export async function submitNewBusiness(
  ownerUid: string,
  input: Omit<BusinessListing, 'id' | 'ownerUid' | 'status' | 'isFeatured' | 'createdAt' | 'updatedAt'>,
  asAdminApproved = false,
): Promise<string> {
  const ref = doc(collection(db, 'businesses'));
  try {
    await setDoc(
      ref,
      stripUndefined({
        ownerUid,
        nameEn: clampStr(input.nameEn, 140) || '',
        nameDv: clampStr(input.nameDv, 180) ?? '',
        categorySlug: clampStr(input.categorySlug, 64) || 'shops',
        taglineEn: clampStr(input.taglineEn, 180) ?? '',
        taglineDv: clampStr(input.taglineDv, 220) ?? '',
        descriptionEn: clampStr(input.descriptionEn, 2000) || '',
        descriptionDv: clampStr(input.descriptionDv, 2400) ?? '',
        phone: clampStr(input.phone, 32) ?? '',
        whatsapp: clampStr(input.whatsapp, 32) ?? '',
        email: clampStr(input.email, 180) ?? '',
        addressEn: clampStr(input.addressEn, 200) ?? '',
        addressDv: clampStr(input.addressDv, 240) ?? '',
        latitude: Number(input.latitude),
        longitude: Number(input.longitude),
        openingHours: clampStr(input.openingHours, 120) ?? '',
        coverImageUrl: clampStr(input.coverImageUrl, 500) ?? '',
        logoUrl: clampStr(input.logoUrl, 500) ?? '',
        galleryUrls: (input.galleryUrls ?? []).slice(0, 8),
        productsServices: (input.productsServices ?? []).slice(0, 20),
        accommodationDetails: clampStr(input.accommodationDetails, 1000) ?? '',
        status: asAdminApproved ? 'approved' : 'pending',
        isFeatured: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${ref.id}`);
  }
}

export async function updateBusinessProfile(
  businessId: string,
  updates: Partial<Omit<BusinessListing, 'id' | 'ownerUid' | 'status' | 'isFeatured' | 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  const path = `businesses/${businessId}`;
  try {
    await updateDoc(
      doc(db, 'businesses', businessId),
      stripUndefined({
        nameEn: updates.nameEn !== undefined ? clampStr(updates.nameEn, 140) : undefined,
        nameDv: updates.nameDv !== undefined ? clampStr(updates.nameDv, 180) : undefined,
        categorySlug: updates.categorySlug !== undefined ? clampStr(updates.categorySlug, 64) : undefined,
        taglineEn: updates.taglineEn !== undefined ? clampStr(updates.taglineEn, 180) : undefined,
        taglineDv: updates.taglineDv !== undefined ? clampStr(updates.taglineDv, 220) : undefined,
        descriptionEn: updates.descriptionEn !== undefined ? clampStr(updates.descriptionEn, 2000) : undefined,
        descriptionDv: updates.descriptionDv !== undefined ? clampStr(updates.descriptionDv, 2400) : undefined,
        phone: updates.phone !== undefined ? clampStr(updates.phone, 32) : undefined,
        whatsapp: updates.whatsapp !== undefined ? clampStr(updates.whatsapp, 32) : undefined,
        email: updates.email !== undefined ? clampStr(updates.email, 180) : undefined,
        addressEn: updates.addressEn !== undefined ? clampStr(updates.addressEn, 200) : undefined,
        addressDv: updates.addressDv !== undefined ? clampStr(updates.addressDv, 240) : undefined,
        latitude: updates.latitude !== undefined ? Number(updates.latitude) : undefined,
        longitude: updates.longitude !== undefined ? Number(updates.longitude) : undefined,
        openingHours: updates.openingHours !== undefined ? clampStr(updates.openingHours, 120) : undefined,
        coverImageUrl: updates.coverImageUrl !== undefined ? clampStr(updates.coverImageUrl, 500) : undefined,
        logoUrl: updates.logoUrl !== undefined ? clampStr(updates.logoUrl, 500) : undefined,
        galleryUrls: updates.galleryUrls !== undefined ? updates.galleryUrls.slice(0, 8) : undefined,
        productsServices: updates.productsServices !== undefined ? updates.productsServices.slice(0, 20) : undefined,
        accommodationDetails:
          updates.accommodationDetails !== undefined ? clampStr(updates.accommodationDetails, 1000) : undefined,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminModerateBusiness(
  businessId: string,
  status: ApprovalStatus,
  isFeatured: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'businesses', businessId), {
      status,
      isFeatured,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `businesses/${businessId}`);
  }
}

export async function adminUpdateBusiness(
  businessId: string,
  updates: Partial<Omit<BusinessListing, 'id' | 'ownerUid' | 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  const path = `businesses/${businessId}`;
  try {
    await updateDoc(
      doc(db, 'businesses', businessId),
      stripUndefined({
        nameEn: updates.nameEn !== undefined ? clampStr(updates.nameEn, 140) : undefined,
        nameDv: updates.nameDv !== undefined ? clampStr(updates.nameDv, 180) : undefined,
        categorySlug: updates.categorySlug !== undefined ? clampStr(updates.categorySlug, 64) : undefined,
        taglineEn: updates.taglineEn !== undefined ? clampStr(updates.taglineEn, 180) : undefined,
        taglineDv: updates.taglineDv !== undefined ? clampStr(updates.taglineDv, 220) : undefined,
        descriptionEn: updates.descriptionEn !== undefined ? clampStr(updates.descriptionEn, 2000) : undefined,
        descriptionDv: updates.descriptionDv !== undefined ? clampStr(updates.descriptionDv, 2400) : undefined,
        phone: updates.phone !== undefined ? clampStr(updates.phone, 32) : undefined,
        whatsapp: updates.whatsapp !== undefined ? clampStr(updates.whatsapp, 32) : undefined,
        email: updates.email !== undefined ? clampStr(updates.email, 180) : undefined,
        addressEn: updates.addressEn !== undefined ? clampStr(updates.addressEn, 200) : undefined,
        addressDv: updates.addressDv !== undefined ? clampStr(updates.addressDv, 240) : undefined,
        latitude: updates.latitude !== undefined ? Number(updates.latitude) : undefined,
        longitude: updates.longitude !== undefined ? Number(updates.longitude) : undefined,
        openingHours: updates.openingHours !== undefined ? clampStr(updates.openingHours, 120) : undefined,
        coverImageUrl: updates.coverImageUrl !== undefined ? clampStr(updates.coverImageUrl, 500) : undefined,
        logoUrl: updates.logoUrl !== undefined ? clampStr(updates.logoUrl, 500) : undefined,
        galleryUrls: updates.galleryUrls !== undefined ? updates.galleryUrls.slice(0, 8) : undefined,
        productsServices: updates.productsServices !== undefined ? updates.productsServices.slice(0, 20) : undefined,
        accommodationDetails:
          updates.accommodationDetails !== undefined ? clampStr(updates.accommodationDetails, 1000) : undefined,
        status: updates.status,
        isFeatured: updates.isFeatured,
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBusinessAdmin(businessId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'businesses', businessId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `businesses/${businessId}`);
  }
}

export async function submitEnquiry(input: {
  businessId: string;
  businessName: string;
  businessOwnerUid: string;
  senderUid: string;
  senderName: string;
  senderContact: string;
  subject: string;
  message: string;
  checkInDate?: string;
  guests?: number;
}): Promise<void> {
  const ref = doc(collection(db, 'enquiries'));
  try {
    await setDoc(
      ref,
      stripUndefined({
        businessId: input.businessId,
        businessName: clampStr(input.businessName, 140) || 'Business',
        businessOwnerUid: input.businessOwnerUid,
        senderUid: input.senderUid,
        senderName: clampStr(input.senderName, 120) || 'Visitor',
        senderContact: clampStr(input.senderContact, 140) || '',
        subject: clampStr(input.subject, 160) || 'General Enquiry',
        message: clampStr(input.message, 1500) || '',
        checkInDate: clampStr(input.checkInDate, 40),
        guests: input.guests ? Number(input.guests) : undefined,
        status: 'new' as EnquiryStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `enquiries/${ref.id}`);
  }
}

export async function fetchBusinessEnquiries(ownerUid: string): Promise<EnquiryItem[]> {
  try {
    const q = query(collection(db, 'enquiries'), where('businessOwnerUid', '==', ownerUid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EnquiryItem, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'enquiries');
  }
}

export async function fetchAllEnquiriesAdmin(): Promise<EnquiryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'enquiries'), limit(150)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EnquiryItem, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'enquiries');
  }
}

export async function updateEnquiryStatus(enquiryId: string, status: EnquiryStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'enquiries', enquiryId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `enquiries/${enquiryId}`);
  }
}

export async function deleteEnquiryAdmin(enquiryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'enquiries', enquiryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `enquiries/${enquiryId}`);
  }
}

// ── News, Announcements, Events & Ads ──────────────────────────────────────

export async function fetchPublishedNews(): Promise<NewsArticle[]> {
  try {
    const q = query(collection(db, 'news'), where('isPublished', '==', true), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NewsArticle, 'id'>) }));
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, 'news');
  }
}

export async function fetchAllNewsAdmin(): Promise<NewsArticle[]> {
  try {
    const snap = await getDocs(query(collection(db, 'news'), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NewsArticle, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'news');
  }
}

export async function saveNewsAdmin(
  item: Omit<NewsArticle, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  const id = item.id || doc(collection(db, 'news')).id;
  try {
    const ref = doc(db, 'news', id);
    const existing = await getDoc(ref);
    await setDoc(
      ref,
      stripUndefined({
        titleEn: clampStr(item.titleEn, 180) || '',
        titleDv: clampStr(item.titleDv, 220) ?? '',
        summaryEn: clampStr(item.summaryEn, 400) ?? '',
        summaryDv: clampStr(item.summaryDv, 500) ?? '',
        bodyEn: clampStr(item.bodyEn, 4000) || '',
        bodyDv: clampStr(item.bodyDv, 4800) ?? '',
        kind: item.kind,
        priority: item.priority,
        imageUrl: clampStr(item.imageUrl, 500) ?? '',
        imageCredit: clampStr(item.imageCredit, 180) ?? '',
        isPublished: Boolean(item.isPublished),
        authorUid: existing.exists() ? existing.data().authorUid : item.authorUid,
        createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `news/${id}`);
  }
}

export async function toggleNewsPublishedAdmin(newsId: string, isPublished: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'news', newsId), {
      isPublished,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `news/${newsId}`);
  }
}

export async function deleteNewsAdmin(newsId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'news', newsId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `news/${newsId}`);
  }
}

export async function fetchPublishedEvents(): Promise<CommunityEvent[]> {
  try {
    const q = query(collection(db, 'events'), where('isPublished', '==', true), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityEvent, 'id'>) }));
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, 'events');
  }
}

export async function fetchAllEventsAdmin(): Promise<CommunityEvent[]> {
  try {
    const snap = await getDocs(query(collection(db, 'events'), limit(100)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityEvent, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'events');
  }
}

export async function saveEventAdmin(
  item: Omit<CommunityEvent, 'id'> & { id?: string },
): Promise<string> {
  const id = item.id || doc(collection(db, 'events')).id;
  try {
    const ref = doc(db, 'events', id);
    const existing = await getDoc(ref);
    await setDoc(
      ref,
      stripUndefined({
        titleEn: clampStr(item.titleEn, 160) || '',
        titleDv: clampStr(item.titleDv, 200) ?? '',
        descriptionEn: clampStr(item.descriptionEn, 1500) ?? '',
        descriptionDv: clampStr(item.descriptionDv, 1800) ?? '',
        locationEn: clampStr(item.locationEn, 160) || '',
        locationDv: clampStr(item.locationDv, 200) ?? '',
        eventDate: clampStr(item.eventDate, 40) || '',
        startTime: clampStr(item.startTime, 40) ?? '',
        category: clampStr(item.category, 64) ?? 'Community',
        isPublished: Boolean(item.isPublished),
        authorUid: existing.exists() ? existing.data().authorUid : item.authorUid,
        createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `events/${id}`);
  }
}

export async function toggleEventPublishedAdmin(eventId: string, isPublished: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'events', eventId), {
      isPublished,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `events/${eventId}`);
  }
}

export async function deleteEventAdmin(eventId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `events/${eventId}`);
  }
}

export async function fetchActiveAds(): Promise<AdvertisementItem[]> {
  try {
    const q = query(collection(db, 'ads'), where('isActive', '==', true), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdvertisementItem, 'id'>) }));
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, 'ads');
  }
}

export async function fetchAllAdsAdmin(): Promise<AdvertisementItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'ads'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdvertisementItem, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ads');
  }
}

export async function saveAdAdmin(item: Omit<AdvertisementItem, 'id'> & { id?: string }): Promise<void> {
  const id = item.id || doc(collection(db, 'ads')).id;
  try {
    const ref = doc(db, 'ads', id);
    const existing = await getDoc(ref);
    await setDoc(
      ref,
      stripUndefined({
        titleEn: clampStr(item.titleEn, 140) || '',
        titleDv: clampStr(item.titleDv, 180) ?? '',
        sponsorName: clampStr(item.sponsorName, 120) || '',
        placement: item.placement,
        imageUrl: clampStr(item.imageUrl, 500) ?? '',
        targetUrl: clampStr(item.targetUrl, 500) ?? '',
        isActive: Boolean(item.isActive),
        createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `ads/${id}`);
  }
}

export async function deleteAdAdmin(adId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'ads', adId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ads/${adId}`);
  }
}

// ── Gallery & Reviews ──────────────────────────────────────────────────────

export async function fetchApprovedGallery(): Promise<GallerySubmission[]> {
  try {
    const q = query(collection(db, 'gallery'), where('status', '==', 'approved'), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GallerySubmission, 'id'>) }));
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, 'gallery');
  }
}

export async function fetchOwnGallery(uid: string): Promise<GallerySubmission[]> {
  try {
    const q = query(collection(db, 'gallery'), where('authorUid', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GallerySubmission, 'id'>) }));
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, 'gallery');
  }
}

export async function fetchAllGalleryAdmin(): Promise<GallerySubmission[]> {
  try {
    const snap = await getDocs(query(collection(db, 'gallery'), limit(150)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GallerySubmission, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'gallery');
  }
}

export async function submitGalleryItem(input: {
  authorUid: string;
  authorName: string;
  titleEn: string;
  titleDv?: string;
  captionEn?: string;
  captionDv?: string;
  category: 'scenery' | 'culture' | 'food' | 'activities';
  mediaType: 'photo' | 'video';
  mediaUrl: string;
}): Promise<void> {
  const ref = doc(collection(db, 'gallery'));
  try {
    await setDoc(ref, {
      authorUid: input.authorUid,
      authorName: clampStr(input.authorName, 120) || 'Member',
      titleEn: clampStr(input.titleEn, 140) || '',
      titleDv: clampStr(input.titleDv, 180) ?? '',
      captionEn: clampStr(input.captionEn, 500) ?? '',
      captionDv: clampStr(input.captionDv, 600) ?? '',
      category: input.category,
      mediaType: input.mediaType,
      mediaUrl: clampStr(input.mediaUrl, 600) || '',
      status: 'pending' as ModerationStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `gallery/${ref.id}`);
  }
}

export async function moderateGalleryItem(itemId: string, status: ModerationStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'gallery', itemId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `gallery/${itemId}`);
  }
}

export async function adminSaveGalleryItem(input: {
  id?: string;
  authorUid: string;
  authorName: string;
  titleEn: string;
  titleDv?: string;
  captionEn?: string;
  captionDv?: string;
  category: 'scenery' | 'culture' | 'food' | 'activities';
  mediaType: 'photo' | 'video';
  mediaUrl: string;
  status: ModerationStatus;
}): Promise<string> {
  const id = input.id || doc(collection(db, 'gallery')).id;
  try {
    const ref = doc(db, 'gallery', id);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      authorUid: existing.exists() ? existing.data().authorUid : input.authorUid,
      authorName: existing.exists()
        ? existing.data().authorName
        : clampStr(input.authorName, 120) || 'Member',
      titleEn: clampStr(input.titleEn, 140) || '',
      titleDv: clampStr(input.titleDv, 180) ?? '',
      captionEn: clampStr(input.captionEn, 500) ?? '',
      captionDv: clampStr(input.captionDv, 600) ?? '',
      category: input.category,
      mediaType: input.mediaType,
      mediaUrl: clampStr(input.mediaUrl, 600) || '',
      status: input.status,
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `gallery/${id}`);
  }
}

export async function deleteGalleryItem(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'gallery', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `gallery/${itemId}`);
  }
}

export async function fetchApprovedReviews(): Promise<ReviewSubmission[]> {
  try {
    const q = query(collection(db, 'reviews'), where('status', '==', 'approved'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewSubmission, 'id'>) }));
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, 'reviews');
  }
}

export async function fetchOwnReviews(uid: string): Promise<ReviewSubmission[]> {
  try {
    const q = query(collection(db, 'reviews'), where('authorUid', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewSubmission, 'id'>) }));
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, 'reviews');
  }
}

export async function fetchAllReviewsAdmin(): Promise<ReviewSubmission[]> {
  try {
    const snap = await getDocs(query(collection(db, 'reviews'), limit(150)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReviewSubmission, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'reviews');
  }
}

export async function submitReviewItem(input: {
  targetType: 'business' | 'place';
  targetId: string;
  targetName: string;
  authorUid: string;
  authorName: string;
  rating: number;
  comment: string;
}): Promise<void> {
  const ref = doc(collection(db, 'reviews'));
  try {
    await setDoc(ref, {
      targetType: input.targetType,
      targetId: input.targetId,
      targetName: clampStr(input.targetName, 140) || '',
      authorUid: input.authorUid,
      authorName: clampStr(input.authorName, 120) || 'Member',
      rating: Math.min(5, Math.max(1, Math.round(input.rating))),
      comment: clampStr(input.comment, 1000) || '',
      status: 'pending' as ModerationStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reviews/${ref.id}`);
  }
}

export async function adminSaveReviewItem(input: {
  id?: string;
  targetType: 'business' | 'place';
  targetId: string;
  targetName: string;
  authorUid: string;
  authorName: string;
  rating: number;
  comment: string;
  status: ModerationStatus;
}): Promise<string> {
  const id = input.id || doc(collection(db, 'reviews')).id;
  try {
    const ref = doc(db, 'reviews', id);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      targetType: input.targetType,
      targetId: input.targetId,
      targetName: clampStr(input.targetName, 140) || '',
      authorUid: existing.exists() ? existing.data().authorUid : input.authorUid,
      authorName: existing.exists()
        ? existing.data().authorName
        : clampStr(input.authorName, 120) || 'Member',
      rating: Math.min(5, Math.max(1, Math.round(input.rating))),
      comment: clampStr(input.comment, 1000) || '',
      status: input.status,
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `reviews/${id}`);
  }
}

export async function moderateReviewItem(reviewId: string, status: ModerationStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'reviews', reviewId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reviews/${reviewId}`);
  }
}

export async function deleteReviewItem(reviewId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `reviews/${reviewId}`);
  }
}

// ── Sponsors & Partners (site_partners + draft/publish workflow) ──────────

export async function fetchActivePartners(): Promise<SitePartner[]> {
  try {
    const q = query(collection(db, 'site_partners'), where('is_active', '==', true), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SitePartner, 'id'>) }))
      .sort((a, b) => a.display_order - b.display_order);
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, 'site_partners');
  }
}

export async function fetchAllPartnersAdmin(): Promise<SitePartner[]> {
  try {
    const snap = await getDocs(query(collection(db, 'site_partners'), limit(100)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SitePartner, 'id'>) }))
      .sort((a, b) => a.display_order - b.display_order);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'site_partners');
  }
}

function normalizePartnerForStorage(item: SitePartner, index: number): SitePartner {
  const safeLogo = sanitizePartnerLogoUrl(item.logo_url) || '';
  const safeWebsite = item.website_url ? sanitizeExternalUrl(item.website_url) || '' : '';
  const safeLabel = sanitizePartnerRelationshipLabel(item.relationship_label);
  const normalized: SitePartner = {
    id: item.id,
    name: clampStr(item.name, 120) || 'Partner',
    logo_url: safeLogo.slice(0, 120000),
    website_url: clampStr(safeWebsite, 500) ?? '',
    category: item.category === 'sponsors' ? 'sponsors' : 'partners',
    display_order: Math.max(0, Math.min(1000, Math.round(index))),
    is_active: Boolean(item.is_active),
  };
  if (safeLabel) {
    normalized.relationship_label = safeLabel;
  }
  return normalized;
}

export async function savePartnerDraft(
  liveSettings: PartnersSectionConfig,
  draftItems: SitePartner[],
  draftSettings: NonNullable<PartnersSectionConfig['draftSettings']>,
  updatedBy: string,
): Promise<void> {
  const sanitizedDraftItems = draftItems
    .slice(0, 60)
    .map((item, idx) => normalizePartnerForStorage(item, idx))
    .filter((item) => item.logo_url.length > 0);

  const liveSize = normalizePartnerCarouselSizing(liveSettings);
  const draftSize = normalizePartnerCarouselSizing(draftSettings);

  const payload: PartnersSectionConfig = {
    showSection: Boolean(liveSettings.showSection),
    titleEn: clampStr(liveSettings.titleEn, 120) || DEFAULT_SITE_CONFIG.partners.titleEn,
    titleDv: clampStr(liveSettings.titleDv, 160) || DEFAULT_SITE_CONFIG.partners.titleDv,
    categoryFilter: liveSettings.categoryFilter,
    speedSeconds: Math.min(60, Math.max(10, Number(liveSettings.speedSeconds) || 28)),
    direction: liveSettings.direction === 'ltr' ? 'ltr' : 'rtl',
    pauseOnHover: Boolean(liveSettings.pauseOnHover),
    ...liveSize,
    hasUnpublishedDraft: true,
    draftItems: sanitizedDraftItems,
    draftSettings: {
      showSection: Boolean(draftSettings.showSection),
      titleEn: clampStr(draftSettings.titleEn, 120) || DEFAULT_SITE_CONFIG.partners.titleEn,
      titleDv: clampStr(draftSettings.titleDv, 160) || DEFAULT_SITE_CONFIG.partners.titleDv,
      categoryFilter: draftSettings.categoryFilter,
      speedSeconds: Math.min(60, Math.max(10, Number(draftSettings.speedSeconds) || 28)),
      direction: draftSettings.direction === 'ltr' ? 'ltr' : 'rtl',
      pauseOnHover: Boolean(draftSettings.pauseOnHover),
      ...draftSize,
    },
  };

  await saveSiteConfigSection('partners', payload, updatedBy);
}

export async function discardPartnerDraft(
  liveSettings: PartnersSectionConfig,
  updatedBy: string,
): Promise<void> {
  const liveSize = normalizePartnerCarouselSizing(liveSettings);
  const payload: PartnersSectionConfig = {
    showSection: Boolean(liveSettings.showSection),
    titleEn: clampStr(liveSettings.titleEn, 120) || DEFAULT_SITE_CONFIG.partners.titleEn,
    titleDv: clampStr(liveSettings.titleDv, 160) || DEFAULT_SITE_CONFIG.partners.titleDv,
    categoryFilter: liveSettings.categoryFilter,
    speedSeconds: Math.min(60, Math.max(10, Number(liveSettings.speedSeconds) || 28)),
    direction: liveSettings.direction === 'ltr' ? 'ltr' : 'rtl',
    pauseOnHover: Boolean(liveSettings.pauseOnHover),
    ...liveSize,
    hasUnpublishedDraft: false,
  };
  await saveSiteConfigSection('partners', payload, updatedBy);
}

export async function publishPartnersLive(
  items: SitePartner[],
  settings: NonNullable<PartnersSectionConfig['draftSettings']>,
  updatedBy: string,
): Promise<void> {
  try {
    const existingSnap = await getDocs(query(collection(db, 'site_partners'), limit(100)));
    const existingMap = new Map(existingSnap.docs.map((d) => [d.id, d.data()]));
    const keepIds = new Set<string>();

    const normalized = items
      .slice(0, 60)
      .map((item, idx) => normalizePartnerForStorage(item, idx))
      .filter((item) => item.logo_url.length > 0);

    for (const item of normalized) {
      const targetId =
        item.id && /^[a-zA-Z0-9_-]{1,128}$/.test(item.id)
          ? item.id
          : doc(collection(db, 'site_partners')).id;
      keepIds.add(targetId);

      const ref = doc(db, 'site_partners', targetId);
      const prev = existingMap.get(targetId);

      await setDoc(
        ref,
        stripUndefined({
          name: item.name,
          logo_url: item.logo_url,
          website_url: item.website_url ?? '',
          category: item.category,
          relationship_label: item.relationship_label,
          display_order: item.display_order,
          is_active: item.is_active,
          created_at: prev?.created_at ?? serverTimestamp(),
          updated_at: serverTimestamp(),
        }),
      );
    }

    for (const oldDoc of existingSnap.docs) {
      if (!keepIds.has(oldDoc.id)) {
        await deleteDoc(doc(db, 'site_partners', oldDoc.id));
      }
    }

    const normalizedSize = normalizePartnerCarouselSizing(settings);

    await saveSiteConfigSection(
      'partners',
      {
        showSection: Boolean(settings.showSection),
        titleEn: clampStr(settings.titleEn, 120) || DEFAULT_SITE_CONFIG.partners.titleEn,
        titleDv: clampStr(settings.titleDv, 160) || DEFAULT_SITE_CONFIG.partners.titleDv,
        categoryFilter: settings.categoryFilter,
        speedSeconds: Math.min(60, Math.max(10, Number(settings.speedSeconds) || 28)),
        direction: settings.direction === 'ltr' ? 'ltr' : 'rtl',
        pauseOnHover: Boolean(settings.pauseOnHover),
        ...normalizedSize,
        hasUnpublishedDraft: false,
      },
      updatedBy,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'site_partners');
  }
}

// ── Staff Roles, Memberships & Immutable Audit Trail ───────────────────────

export async function recordAuditLog(params: {
  action: AuditActionType;
  actorUid: string;
  actorEmail: string;
  targetUid?: string;
  targetEmail?: string;
  targetName?: string;
  summary: string;
  details?: string;
}): Promise<void> {
  const ref = doc(collection(db, 'audit_logs'));
  try {
    await setDoc(
      ref,
      stripUndefined({
        action: params.action,
        actorUid: params.actorUid,
        actorEmail: clampStr(params.actorEmail, 180) || 'admin',
        targetUid: clampStr(params.targetUid, 128),
        targetEmail: clampStr(params.targetEmail, 180),
        targetName: clampStr(params.targetName, 120),
        summary: clampStr(params.summary, 300) || 'Governance action recorded',
        details: clampStr(params.details, 1000),
        createdAt: serverTimestamp(),
      }),
    );
  } catch {
    // Non-blocking audit helper when called alongside primary operations
  }
}

export async function recordStaffActivity(params: {
  staffUid: string;
  staffEmail: string;
  staffName: string;
  module: PermissionModule;
  action: PermissionLevel | 'login' | 'switch_dashboard';
  targetId?: string;
  summary: string;
}): Promise<void> {
  const ref = doc(collection(db, 'staff_activity_logs'));
  try {
    await setDoc(
      ref,
      stripUndefined({
        staffUid: params.staffUid,
        staffEmail: clampStr(params.staffEmail, 180) || 'staff',
        staffName: clampStr(params.staffName, 120) || 'Staff Member',
        module: params.module,
        action: params.action,
        targetId: clampStr(params.targetId, 128),
        summary: clampStr(params.summary, 300) || 'Staff action recorded',
        createdAt: serverTimestamp(),
      }),
    );
  } catch {
    // Non-blocking activity helper
  }
}

export async function fetchStaffRolesAdmin(): Promise<StaffRoleDefinition[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staff_roles'), limit(80)));
    const customMap = new Map<string, StaffRoleDefinition>();
    for (const d of snap.docs) {
      const data = d.data() as Omit<StaffRoleDefinition, 'id'>;
      customMap.set(d.id, {
        id: d.id,
        ...data,
        permissions: normalizePermissionMatrix(data.permissions),
      });
    }
    const merged: StaffRoleDefinition[] = BUILTIN_STAFF_ROLES.map((r) => customMap.get(r.id) ?? r);
    for (const [id, role] of customMap.entries()) {
      if (!BUILTIN_STAFF_ROLES.some((b) => b.id === id)) {
        merged.push(role);
      }
    }
    return merged;
  } catch {
    return BUILTIN_STAFF_ROLES;
  }
}

export async function saveCustomStaffRoleAdmin(
  role: {
    id?: string;
    name: string;
    description: string;
    permissions: PermissionMatrix;
  },
  actor: { uid: string; email: string },
): Promise<StaffRoleDefinition> {
  const rawSlug = role.id || role.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  const id = (rawSlug || `custom_${Date.now()}`).slice(0, 64);
  if (BUILTIN_STAFF_ROLES.some((b) => b.id === id)) {
    throw new Error('Cannot overwrite a built-in system role template.');
  }
  const cleanPermissions = normalizePermissionMatrix(role.permissions);
  try {
    const ref = doc(db, 'staff_roles', id);
    const existing = await getDoc(ref);
    const payload = {
      key: id,
      name: clampStr(role.name, 80) || 'Custom Role',
      description: clampStr(role.description, 400) || 'Custom platform staff role',
      isSystem: false,
      permissions: cleanPermissions,
      createdBy: existing.exists()
        ? existing.data().createdBy || actor.email.slice(0, 180)
        : actor.email.slice(0, 180),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    await recordAuditLog({
      action: existing.exists() ? 'custom_role_updated' : 'custom_role_created',
      actorUid: actor.uid,
      actorEmail: actor.email,
      targetName: payload.name,
      summary: `${existing.exists() ? 'Updated' : 'Created'} custom staff role "${payload.name}"`,
    });
    return { id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staff_roles/${id}`);
  }
}

export async function deleteCustomStaffRoleAdmin(
  roleId: string,
  roleName: string,
  actor: { uid: string; email: string },
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staff_roles', roleId));
    await recordAuditLog({
      action: 'custom_role_deleted',
      actorUid: actor.uid,
      actorEmail: actor.email,
      targetName: roleName,
      summary: `Deleted custom staff role "${roleName}"`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staff_roles/${roleId}`);
  }
}

export async function fetchStaffMembershipsAdmin(): Promise<StaffMembership[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staff_memberships'), limit(150)));
    return snap.docs.map((d) => {
      const data = d.data() as Omit<StaffMembership, 'id'>;
      return {
        id: d.id,
        ...data,
        permissions: normalizePermissionMatrix(data.permissions),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'staff_memberships');
  }
}

export async function fetchOwnStaffMembership(uid: string): Promise<StaffMembership | null> {
  try {
    const ref = doc(db, 'staff_memberships', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as Omit<StaffMembership, 'id'>;
    if (data.status === 'active') {
      await updateDoc(ref, {
        lastActiveAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
    return {
      id: snap.id,
      ...data,
      permissions: normalizePermissionMatrix(data.permissions),
    };
  } catch {
    return null;
  }
}

export async function assignOrUpdateStaffMemberAdmin(params: {
  targetUser: UserProfile;
  roleIds: string[];
  roleNames: string[];
  permissions: PermissionMatrix;
  notes?: string;
  actor: { uid: string; email: string };
  auditAction?: AuditActionType;
}): Promise<void> {
  const { targetUser, actor } = params;
  if (isPrimaryOwnerEmail(targetUser.email)) {
    throw new Error('Primary Superadmin accounts cannot be modified as staff members.');
  }
  const cleanRoleIds = params.roleIds.slice(0, 10);
  const cleanRoleNames = params.roleNames.slice(0, 10);
  if (cleanRoleIds.length === 0) {
    throw new Error('Select at least one role for this staff member.');
  }
  const cleanPermissions = normalizePermissionMatrix(params.permissions);
  const ref = doc(db, 'staff_memberships', targetUser.uid);

  try {
    const existing = await getDoc(ref);
    const isNew = !existing.exists();
    const existingData = existing.exists() ? (existing.data() as StaffMembership) : null;

    await setDoc(
      ref,
      stripUndefined({
        uid: targetUser.uid,
        email: targetUser.email.slice(0, 180),
        displayName: clampStr(targetUser.displayName, 120) || 'Staff Member',
        photoURL: clampStr(targetUser.photoURL, 500) ?? '',
        primaryRoleKey: cleanRoleIds[0].slice(0, 64),
        primaryRoleName: (cleanRoleNames[0] || cleanRoleIds[0]).slice(0, 80),
        roleIds: cleanRoleIds,
        roleNames: cleanRoleNames,
        permissions: cleanPermissions,
        status: existingData?.status ?? 'active',
        appointedByUid: existingData?.appointedByUid ?? actor.uid,
        appointedByEmail: existingData?.appointedByEmail ?? actor.email.slice(0, 180),
        notes: clampStr(params.notes ?? existingData?.notes, 500) ?? '',
        appointedAt: existingData?.appointedAt ?? serverTimestamp(),
        lastActiveAt: existingData?.lastActiveAt ?? targetUser.lastActiveAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    const action: AuditActionType =
      params.auditAction ?? (isNew ? 'staff_appointed' : 'staff_permissions_changed');

    await recordAuditLog({
      action,
      actorUid: actor.uid,
      actorEmail: actor.email,
      targetUid: targetUser.uid,
      targetEmail: targetUser.email,
      targetName: targetUser.displayName,
      summary: isNew
        ? `Appointed ${targetUser.displayName} (${targetUser.email}) as ${cleanRoleNames.join(', ')}`
        : `Updated ${targetUser.displayName} (${cleanRoleNames.join(', ')})`,
      details: Object.entries(cleanPermissions)
        .map(([m, lvls]) => `${m}: ${(lvls ?? []).join('/')}`)
        .join(' | ')
        .slice(0, 1000),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staff_memberships/${targetUser.uid}`);
  }
}

export async function setStaffAccessStatusAdmin(
  member: StaffMembership,
  nextStatus: AccountStatus,
  actor: { uid: string; email: string },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'staff_memberships', member.uid), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      action: nextStatus === 'suspended' ? 'staff_suspended' : 'staff_reactivated',
      actorUid: actor.uid,
      actorEmail: actor.email,
      targetUid: member.uid,
      targetEmail: member.email,
      targetName: member.displayName,
      summary:
        nextStatus === 'suspended'
          ? `Suspended staff access for ${member.displayName} (${member.email})`
          : `Reactivated staff access for ${member.displayName} (${member.email})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staff_memberships/${member.uid}`);
  }
}

export async function removeStaffPrivilegesAdmin(
  member: StaffMembership,
  actor: { uid: string; email: string },
): Promise<void> {
  try {
    // Deletes ONLY staff_memberships/{uid}; user's registered users/{uid} account, saved items & history remain intact.
    await deleteDoc(doc(db, 'staff_memberships', member.uid));
    await recordAuditLog({
      action: 'staff_removed',
      actorUid: actor.uid,
      actorEmail: actor.email,
      targetUid: member.uid,
      targetEmail: member.email,
      targetName: member.displayName,
      summary: `Removed staff privileges from ${member.displayName} (${member.email}) — personal user account preserved.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staff_memberships/${member.uid}`);
  }
}

export async function fetchAuditLogsAdmin(): Promise<AuditLogEntry[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(120)),
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogEntry, 'id'>) }));
  } catch {
    return [];
  }
}

export async function fetchStaffActivityLogsAdmin(staffUid?: string): Promise<StaffActivityLog[]> {
  try {
    const q = staffUid
      ? query(collection(db, 'staff_activity_logs'), where('staffUid', '==', staffUid), limit(80))
      : query(collection(db, 'staff_activity_logs'), orderBy('createdAt', 'desc'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffActivityLog, 'id'>) }));
  } catch {
    return [];
  }
}

// ── Team Profiles (team_members) ───────────────────────────────────────────

export async function fetchPublishedTeamMembers(): Promise<TeamMember[]> {
  try {
    const q = query(collection(db, 'team_members'), where('isPublished', '==', true), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) {
      return DEFAULT_TEAM_MEMBERS;
    }
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<TeamMember, 'id'>) }))
      .sort((a, b) => a.displayOrder - b.displayOrder);
  } catch {
    return DEFAULT_TEAM_MEMBERS;
  }
}

export async function fetchAllTeamMembersAdmin(): Promise<TeamMember[]> {
  try {
    const snap = await getDocs(query(collection(db, 'team_members'), limit(80)));
    if (snap.empty) {
      return DEFAULT_TEAM_MEMBERS;
    }
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<TeamMember, 'id'>) }))
      .sort((a, b) => a.displayOrder - b.displayOrder);
  } catch (error) {
    if (isFirestoreUnavailableError(error)) return DEFAULT_TEAM_MEMBERS;
    handleFirestoreError(error, OperationType.LIST, 'team_members');
  }
}

async function seedDefaultTeamMembersIfEmpty(): Promise<void> {
  const existing = await getDocs(query(collection(db, 'team_members'), limit(1)));
  if (!existing.empty) return;
  for (const def of DEFAULT_TEAM_MEMBERS) {
    await setDoc(doc(db, 'team_members', def.id), {
      name: def.name,
      position: def.position,
      bio: def.bio,
      responsibilities: def.responsibilities,
      photoUrl: def.photoUrl ?? '',
      socialLinks: def.socialLinks ?? {},
      displayOrder: def.displayOrder,
      isPublished: def.isPublished,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

export async function saveTeamMemberAdmin(
  input: Omit<TeamMember, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  const validated = validateTeamMemberInput({
    name: input.name,
    position: input.position,
    bio: input.bio,
    responsibilities: input.responsibilities,
    photoUrl: input.photoUrl,
    socialLinks: input.socialLinks,
  });
  if (!validated.valid || !validated.normalized) {
    throw new Error(validated.errors[0] || 'Invalid team profile fields.');
  }

  await seedDefaultTeamMembersIfEmpty();
  const id = input.id || doc(collection(db, 'team_members')).id;
  const path = `team_members/${id}`;
  try {
    const ref = doc(db, 'team_members', id);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      name: validated.normalized.name,
      position: validated.normalized.position,
      bio: validated.normalized.bio,
      responsibilities: validated.normalized.responsibilities,
      photoUrl: validated.normalized.photoUrl,
      socialLinks: validated.normalized.socialLinks,
      displayOrder: Math.max(0, Math.min(1000, Math.round(Number(input.displayOrder) || 0))),
      isPublished: Boolean(input.isPublished),
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function reorderTeamMembersAdmin(members: TeamMember[]): Promise<void> {
  await seedDefaultTeamMembersIfEmpty();
  try {
    for (let idx = 0; idx < members.length; idx += 1) {
      const m = members[idx];
      const ref = doc(db, 'team_members', m.id);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          displayOrder: idx,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'team_members');
  }
}

export async function deleteTeamMemberAdmin(memberId: string): Promise<void> {
  await seedDefaultTeamMembersIfEmpty();
  try {
    await deleteDoc(doc(db, 'team_members', memberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `team_members/${memberId}`);
  }
}

// ── Public Voluntary Team Applications (team_applications) ─────────────────

export async function submitTeamApplicationPublic(input: TeamApplicationFormInput): Promise<string> {
  const validated = validateTeamApplicationInput(input);
  if (!validated.valid || !validated.normalized) {
    throw new Error(validated.errors[0] || 'Please complete all required application fields.');
  }
  const ref = doc(collection(db, 'team_applications'));
  const n = validated.normalized;
  try {
    await setDoc(ref, {
      fullName: n.fullName,
      contactNumber: n.contactNumber,
      email: n.email,
      livingInGoidhoo: n.livingInGoidhoo,
      areasOfInterest: n.areasOfInterest,
      reasonToJoin: n.reasonToJoin,
      skillsExperience: n.skillsExperience,
      availability: n.availability,
      portfolioUrl: n.portfolioUrl,
      acceptedVoluntaryTerms: true,
      confirmedAccuracy: true,
      status: 'new' as TeamApplicationStatus,
      adminNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `team_applications/${ref.id}`);
  }
}

export async function fetchTeamApplicationsAdmin(): Promise<TeamApplication[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'team_applications'), orderBy('createdAt', 'desc'), limit(200)),
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeamApplication, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'team_applications');
  }
}

export async function updateTeamApplicationAdmin(
  applicationId: string,
  updates: { status: TeamApplicationStatus; adminNotes: string },
): Promise<void> {
  const path = `team_applications/${applicationId}`;
  try {
    await updateDoc(doc(db, 'team_applications', applicationId), {
      status: updates.status,
      adminNotes: clampStr(updates.adminNotes, 2000) ?? '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeamApplicationAdmin(applicationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'team_applications', applicationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `team_applications/${applicationId}`);
  }
}

// ── Page Order & Section Builder (page_configurations & drafts) ───────────

function sanitizeSectionsForStorage(sections: PageSectionConfig[]): PageSectionConfig[] {
  return sections.slice(0, 40).map((s, idx) =>
    stripUndefined({
      id: s.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
      type: s.type,
      isCore: Boolean(s.isCore),
      titleEn: clampStr(s.titleEn, 140) || 'Section',
      titleDv: clampStr(s.titleDv, 180) ?? '',
      subtitleEn: clampStr(s.subtitleEn, 320) ?? '',
      subtitleDv: clampStr(s.subtitleDv, 360) ?? '',
      bodyEn: clampStr(s.bodyEn, 3000) ?? '',
      bodyDv: clampStr(s.bodyDv, 3600) ?? '',
      imageUrl: sanitizeMediaImageUrl(s.imageUrl) ?? '',
      imageCredit: clampStr(s.imageCredit, 180) ?? '',
      ctaLabelEn: clampStr(s.ctaLabelEn, 60) ?? '',
      ctaLabelDv: clampStr(s.ctaLabelDv, 80) ?? '',
      ctaTarget: clampStr(s.ctaTarget, 200) ?? '',
      order: idx,
      visible: Boolean(s.visible),
      blockOrder: Array.isArray(s.blockOrder) ? s.blockOrder.slice(0, 10) : undefined,
    }) as PageSectionConfig,
  );
}

export async function fetchPublishedPageConfigurations(): Promise<Record<PageId, PageSectionConfig[]>> {
  const result: Record<PageId, PageSectionConfig[]> = {
    home: mergePageConfigurationWithDefaults('home', null),
    about: mergePageConfigurationWithDefaults('about', null),
    gallery: mergePageConfigurationWithDefaults('gallery', null),
    marketplace: mergePageConfigurationWithDefaults('marketplace', null),
  };
  try {
    const snap = await getDocs(query(collection(db, 'page_configurations'), limit(10)));
    for (const d of snap.docs) {
      const data = d.data() as { pageId?: PageId; sections?: PageSectionConfig[] };
      if (data.pageId && data.pageId in result && Array.isArray(data.sections)) {
        result[data.pageId] = mergePageConfigurationWithDefaults(data.pageId, data.sections);
      }
    }
    return result;
  } catch {
    return result;
  }
}

export async function fetchPageConfigurationDraftsAdmin(): Promise<
  Partial<Record<PageId, PageSectionConfig[]>>
> {
  const out: Partial<Record<PageId, PageSectionConfig[]>> = {};
  try {
    const snap = await getDocs(query(collection(db, 'page_configuration_drafts'), limit(10)));
    for (const d of snap.docs) {
      const data = d.data() as { pageId?: PageId; sections?: PageSectionConfig[] };
      if (
        (data.pageId === 'home' ||
          data.pageId === 'about' ||
          data.pageId === 'gallery' ||
          data.pageId === 'marketplace') &&
        Array.isArray(data.sections)
      ) {
        out[data.pageId] = mergePageConfigurationWithDefaults(data.pageId, data.sections);
      }
    }
    return out;
  } catch {
    return out;
  }
}

export async function savePageConfigurationDraftAdmin(
  pageId: PageId,
  sections: PageSectionConfig[],
  updatedBy: string,
): Promise<void> {
  const path = `page_configuration_drafts/${pageId}`;
  try {
    const ref = doc(db, 'page_configuration_drafts', pageId);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      pageId,
      sections: sanitizeSectionsForStorage(sections),
      updatedBy: updatedBy.slice(0, 180) || 'superadmin',
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function discardPageConfigurationDraftAdmin(pageId: PageId): Promise<void> {
  try {
    await deleteDoc(doc(db, 'page_configuration_drafts', pageId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `page_configuration_drafts/${pageId}`);
  }
}

export async function publishPageConfigurationAdmin(
  pageId: PageId,
  sections: PageSectionConfig[],
  updatedBy: string,
): Promise<PageSectionConfig[]> {
  const path = `page_configurations/${pageId}`;
  const cleanSections = sanitizeSectionsForStorage(sections);
  try {
    const ref = doc(db, 'page_configurations', pageId);
    const existing = await getDoc(ref);
    await setDoc(ref, {
      pageId,
      sections: cleanSections,
      updatedBy: updatedBy.slice(0, 180) || 'superadmin',
      createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await deleteDoc(doc(db, 'page_configuration_drafts', pageId)).catch(() => undefined);
    return mergePageConfigurationWithDefaults(pageId, cleanSections);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetPageConfigurationToDefaultAdmin(
  pageId: PageId,
  updatedBy: string,
): Promise<PageSectionConfig[]> {
  const defaults = DEFAULT_PAGE_CONFIGURATIONS[pageId];
  return publishPageConfigurationAdmin(pageId, defaults, updatedBy);
}



