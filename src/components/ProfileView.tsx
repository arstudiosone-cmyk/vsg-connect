import { useEffect, useState, type FormEvent } from 'react';
import { Bookmark, LogOut, ShieldCheck, Store } from 'lucide-react';
import { UI_COPY } from '../i18n/translations';
import { updateOwnProfile } from '../services/firestoreService';
import { handleApiError } from '../utils/errorClassification';
import type { PolicySlug } from '../utils/legalPolicies';
import {
  formatApprovalStatusLabel,
  formatCategorySlugLabel,
  formatUserRoleLabel,
  pickLocalizedText,
} from '../utils/vsgLogic';
import type {
  BusinessListing,
  CategoryItem,
  GallerySubmission,
  Language,
  ReviewSubmission,
  SavedBusiness,
  StaffMembership,
  UserProfile,
} from '../types/vsg';
import { AuthPanel } from './AuthPanel';
import { InstallAppSettingsCard } from './InstallAppCard';
import { NotificationSettingsSection } from './NotificationSettingsSection';
import type { UsePWAInstallState } from '../hooks/usePWAInstall';
import {
  Button,
  FieldInput,
  FieldSelect,
  FieldTextarea,
  GlassCard,
  SectionHeader,
  StatusIndicator,
} from './ui/GlassPrimitives';
import { EditorialReveal } from './ui/ParallaxLayers';
import { useToast } from './ui/ToastProvider';

interface ProfileViewProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  currentUser: { uid: string; displayName: string; email: string; emailVerified?: boolean } | null;
  userProfile: UserProfile | null;
  staffMembership?: StaffMembership | null;
  savedBusinesses: SavedBusiness[];
  ownGallery: GallerySubmission[];
  ownReviews: ReviewSubmission[];
  businesses: BusinessListing[];
  categories?: CategoryItem[];
  onSignIn: () => Promise<boolean | void>;
  onEmailSignIn?: (email: string, password: string) => Promise<boolean | void>;
  onEmailSignUp?: (email: string, password: string) => Promise<boolean | void>;
  onPasswordReset?: (email: string) => Promise<boolean | void>;
  onResendVerification?: () => Promise<void>;
  onOpenPolicy?: (slug: PolicySlug) => void;
  onSignOut: () => Promise<void>;
  authError?: string | null;
  signInBusy?: boolean;
  onOpenBusinessPortal: () => void;
  onOpenStaffWorkspace?: () => void;
  onSelectBusiness: (business: BusinessListing) => void;
  onRefreshUser: () => Promise<void>;
  pwaInstall?: UsePWAInstallState;
}

export function ProfileView({
  lang,
  onChangeLang,
  currentUser,
  userProfile,
  staffMembership,
  savedBusinesses,
  ownGallery,
  ownReviews,
  businesses,
  categories = [],
  onSignIn,
  onEmailSignIn,
  onEmailSignUp,
  onPasswordReset,
  onResendVerification,
  onOpenPolicy,
  onSignOut,
  authError,
  signInBusy,
  onOpenBusinessPortal,
  onOpenStaffWorkspace,
  onSelectBusiness,
  onRefreshUser,
  pwaInstall,
}: ProfileViewProps) {
  const toast = useToast();
  const copy = UI_COPY[lang];
  const [displayName, setDisplayName] = useState(userProfile?.displayName ?? currentUser?.displayName ?? '');
  const [phone, setPhone] = useState(userProfile?.phone ?? '');
  const [bio, setBio] = useState(userProfile?.bio ?? '');
  const [preferredLang, setPreferredLang] = useState<Language>(userProfile?.preferredLanguage ?? lang);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (userProfile) {
      setDisplayName(userProfile.displayName);
      setPhone(userProfile.phone ?? '');
      setBio(userProfile.bio ?? '');
      setPreferredLang(userProfile.preferredLanguage);
    }
  }, [userProfile]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await updateOwnProfile(currentUser.uid, {
        displayName: displayName.trim() || currentUser.displayName,
        phone: phone.trim(),
        bio: bio.trim(),
        preferredLanguage: preferredLang,
      });
      onChangeLang(preferredLang);
      await onRefreshUser();
      const okMsg = lang === 'dv' ? 'ޕްރޮފައިލް އަޕްޑޭޓްކުރެވިއްޖެ.' : 'Profile settings saved.';
      toast.success(okMsg);
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'profile.save',
        fallbackMessage:
          lang === 'dv'
            ? 'ޕްރޮފައިލް ސޭވްކުރެވޭ ގޮތެއް ނުވި. އަލުން މަސައްކަތްކޮށްލައްވާ.'
            : 'Could not save your profile right now. Please try again.',
      });
      const failMsg = lang === 'dv' ? 'ޕްރޮފައިލް ސޭވްކުރެވޭ ގޮތެއް ނުވި. އަލުން މަސައްކަތްކޮށްލައްވާ.' : userMessage;
      setSaveError(failMsg);
      toast.error(failMsg);
    } finally {
      setSaving(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="max-w-lg mx-auto py-10 space-y-6">
        <AuthPanel
          lang={lang}
          title={lang === 'dv' ? 'ވީއެސްޖީ ކަނެކްޓަށް ވަދެލައްވާ' : 'Sign in to VSG Connect'}
          subtitle={
            lang === 'dv'
              ? 'ތިޔަ ބޭފުޅާގެ ޕްރޮފައިލް ބެލެހެއްޓުމަށާއި، ވިޔަފާރިތައް ސޭވްކުރުމަށާއި، ފޮޓޯއާއި ޚިޔާލު ހިއްސާކުރުމަށް ސައިން އިން ކުރައްވާ.'
              : 'Sign in to manage your profile, save local businesses, submit island photos and reviews, or open the Business Portal.'
          }
          onGoogleSignIn={onSignIn}
          onEmailSignIn={onEmailSignIn}
          onEmailSignUp={onEmailSignUp}
          onPasswordReset={onPasswordReset}
          onOpenPolicy={onOpenPolicy}
          externalError={authError}
          signInBusy={signInBusy}
        />
        {pwaInstall && <InstallAppSettingsCard install={pwaInstall} lang={lang} />}
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-14">
      {currentUser.emailVerified === false && (
        <AuthPanel
          lang={lang}
          pendingVerificationEmail={currentUser.email}
          onGoogleSignIn={onSignIn}
          onVerificationRefreshed={onRefreshUser}
          onResendVerification={onResendVerification}
          onOpenPolicy={onOpenPolicy}
          onSignOut={onSignOut}
        />
      )}
      <SectionHeader
        kicker={userProfile?.email ?? currentUser.email}
        title={lang === 'dv' ? 'އަމިއްލަ ޕްރޮފައިލް' : 'Your Profile & Activity'}
        description={
          lang === 'dv'
            ? `އެކައުންޓް ރޯލް: ${formatUserRoleLabel(userProfile?.role, lang)} · ޙާލަތު: ${formatApprovalStatusLabel(userProfile?.status ?? 'active', lang)}`
            : `Role: ${formatUserRoleLabel(userProfile?.role, lang)} · Status: ${formatApprovalStatusLabel(userProfile?.status ?? 'active', lang)}`
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {staffMembership && staffMembership.status === 'active' && onOpenStaffWorkspace && (
              <Button variant="primary" size="sm" onClick={onOpenStaffWorkspace}>
                <ShieldCheck className="w-4 h-4" />
                {lang === 'dv' ? 'ސްޓާފް ޑޭޝްބޯޑް' : `Staff Dashboard (${staffMembership.primaryRoleName})`}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={onOpenBusinessPortal}>
              <Store className="w-4 h-4" />
              {copy.businessPortal}
            </Button>
            <Button variant="ghost" size="sm" onClick={onSignOut}>
              <LogOut className="w-4 h-4" />
              {copy.signOut}
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Account Details Form */}
        <EditorialReveal className="lg:col-span-5">
          <GlassCard variant="dashboard" className="p-6 h-full">
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'dv' ? 'އަމިއްލަ މަޢުލޫމާތު' : 'Personal Information & Settings'}
              </h2>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Display Name
                </label>
                <FieldInput
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Phone / WhatsApp
                </label>
                <FieldInput
                  placeholder="+960..."
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Preferred Language
                </label>
                <FieldSelect
                  value={preferredLang}
                  onChange={(e) => setPreferredLang(e.target.value as Language)}
                >
                  <option value="en">English (LTR)</option>
                  <option value="dv">ދިވެހި — Thaana (RTL)</option>
                </FieldSelect>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Bio / Island Role
                </label>
                <FieldTextarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Resident, farmer, guesthouse host, or visitor..."
                />
              </div>

              {saveError && (
                <p role="alert" className="text-xs text-rose-500">
                  {saveError}
                </p>
              )}

              <Button type="submit" size="sm" disabled={saving}>
                {saving ? 'Saving...' : 'Save Settings'}
              </Button>
            </form>
          </GlassCard>
        </EditorialReveal>

        {/* Saved Businesses & Submissions */}
        <EditorialReveal delay={0.08} className="lg:col-span-7 space-y-6">
          <GlassCard variant="dashboard" className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-teal-500" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {lang === 'dv' ? 'ސޭވްކޮށްފައިވާ ވިޔަފާރިތައް' : 'Saved Businesses'}
              </h2>
            </div>

            {savedBusinesses.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {lang === 'dv'
                  ? 'އަދި އެއްވެސް ވިޔަފާރިއެއް ސޭވްކޮށްފައެއް ނުވެއެވެ.'
                  : 'You have not saved any businesses yet. Bookmark listings from the Marketplace to find them quickly here.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-900/10 dark:divide-white/10">
                {savedBusinesses.map((sb) => {
                  const fullBiz = businesses.find((b) => b.id === sb.businessId);
                  const matchedCat = categories.find((c) => c.slug === sb.categorySlug);
                  const categoryLabel = matchedCat
                    ? pickLocalizedText(lang, matchedCat.nameEn, matchedCat.nameDv)
                    : formatCategorySlugLabel(sb.categorySlug);
                  return (
                    <div
                      key={sb.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {sb.businessName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {categoryLabel}
                        </p>
                      </div>
                      {fullBiz && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onSelectBusiness(fullBiz)}
                        >
                          {copy.viewDetails}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>

          <GlassCard variant="dashboard" className="p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {lang === 'dv' ? 'ހުށަހަޅާފައިވާ ފޮޓޯއާއި ރިވިއު' : 'Your Submitted Photos & Reviews'}
            </h2>

            {ownGallery.length === 0 && ownReviews.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {lang === 'dv'
                  ? 'އަދި އެއްވެސް ފޮޓޯއެއް ނުވަތަ ރިވިއުއެއް ހުށަހަޅާފައެއް ނުވެއެވެ.'
                  : 'You have not submitted any photos, videos, or reviews yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                {ownGallery.map((g) => (
                  <div
                    key={g.id}
                    className="flex items-center justify-between gap-3 py-2 border-b border-slate-900/10 dark:border-white/10"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {g.titleEn}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {g.mediaType} · {g.category}
                      </p>
                    </div>
                    <StatusIndicator
                      tone={g.status === 'approved' ? 'success' : g.status === 'rejected' ? 'danger' : 'warning'}
                      label={formatApprovalStatusLabel(g.status, lang)}
                    />
                  </div>
                ))}
                {ownReviews.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 py-2 border-b border-slate-900/10 dark:border-white/10"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {r.targetName} ({r.rating}/5)
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        {r.comment}
                      </p>
                    </div>
                    <StatusIndicator
                      tone={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}
                      label={formatApprovalStatusLabel(r.status, lang)}
                    />
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </EditorialReveal>
      </div>

      {/* App Installation & Push Notification Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <EditorialReveal className="lg:col-span-7">
          <NotificationSettingsSection
            uid={currentUser.uid}
            lang={lang}
            onOpenIosGuide={pwaInstall ? () => pwaInstall.setIosGuideOpen(true) : undefined}
          />
        </EditorialReveal>
        {pwaInstall && (
          <EditorialReveal delay={0.06} className="lg:col-span-5">
            <InstallAppSettingsCard install={pwaInstall} lang={lang} />
          </EditorialReveal>
        )}
      </div>
    </div>
  );
}
