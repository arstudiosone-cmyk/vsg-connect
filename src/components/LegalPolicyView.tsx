import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Cookie,
  FileText,
  History,
  Mail,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type { Language } from '../types/vsg';
import {
  POLICY_SLUGS,
  type LegalPoliciesStore,
  type LegalPolicyDocument,
  type LegalPolicyVersionSnapshot,
  type PolicySlug,
} from '../utils/legalPolicies';
import { sanitizeMailtoHref } from '../utils/vsgLogic';
import { Button, GlassCard } from './ui/GlassPrimitives';
import { PublicMaskedLine, PublicReveal } from './public/PublicMotion';

interface LegalPolicyViewProps {
  slug: PolicySlug;
  store: LegalPoliciesStore;
  lang: Language;
  contactEmail?: string;
  onSelectPolicy?: (slug: PolicySlug) => void;
  onOpenCookieSettings?: () => void;
  onBackHome?: () => void;
  overrideDocument?: LegalPolicyDocument;
  isPreview?: boolean;
}

const POLICY_META: Record<
  PolicySlug,
  { shortLabel: string; icon: typeof ShieldCheck }
> = {
  'privacy-policy': { shortLabel: 'Privacy Policy', icon: ShieldCheck },
  'terms-and-conditions': { shortLabel: 'Terms & Conditions', icon: FileText },
  'cookie-policy': { shortLabel: 'Cookie Policy', icon: Cookie },
};

export function LegalPolicyView({
  slug,
  store,
  contactEmail,
  onSelectPolicy,
  onOpenCookieSettings,
  onBackHome,
  overrideDocument,
  isPreview = false,
}: LegalPolicyViewProps) {
  const [selectedSnapshot, setSelectedSnapshot] = useState<LegalPolicyVersionSnapshot | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const liveDoc = overrideDocument ?? store.policies[slug];
  const activeDoc = selectedSnapshot
    ? {
        slug: selectedSnapshot.slug,
        title: selectedSnapshot.title,
        subtitle: selectedSnapshot.subtitle,
        version: selectedSnapshot.version,
        effectiveDate: selectedSnapshot.effectiveDate,
        lastUpdated: selectedSnapshot.lastUpdated,
        publishedBy: selectedSnapshot.publishedBy,
        changeSummary: selectedSnapshot.changeSummary,
        sections: selectedSnapshot.sections,
      }
    : liveDoc;

  const versionsForPolicy = useMemo(
    () => store.history.filter((entry) => entry.slug === slug),
    [slug, store.history],
  );

  const mailtoHref = sanitizeMailtoHref(contactEmail);
  const ActiveIcon = POLICY_META[slug].icon;

  return (
    <div className={isPreview ? 'space-y-6' : 'space-y-8 pb-12'}>
      {/* Top Bar: Back + Policy Switcher */}
      {!isPreview && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {onBackHome && (
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-300 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to VSG Connect</span>
            </button>
          )}

          {onSelectPolicy && (
            <nav
              aria-label="Legal policy pages"
              className="flex flex-nowrap overflow-x-auto no-scrollbar max-w-full sm:inline-flex sm:flex-wrap items-center gap-1 glass-control rounded-xl p-1"
            >
              {POLICY_SLUGS.map((itemSlug) => {
                const Icon = POLICY_META[itemSlug].icon;
                const active = itemSlug === slug;
                return (
                  <button
                    key={itemSlug}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      setSelectedSnapshot(null);
                      onSelectPolicy(itemSlug);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-600 text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{POLICY_META[itemSlug].shortLabel}</span>
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      )}

      {/* Header Card */}
      <GlassCard variant="elevated" className="p-4 sm:p-8 rounded-2xl sm:rounded-3xl space-y-3 sm:space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
          <div className="space-y-1.5 sm:space-y-2.5 max-w-3xl">
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-600 dark:text-teal-400">
              <ActiveIcon className="w-3.5 h-3.5" />
              <span>VSG Connect · Legal & Governance</span>
            </p>
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {isPreview ? activeDoc.title : <PublicMaskedLine>{activeDoc.title}</PublicMaskedLine>}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeDoc.subtitle}
            </p>
          </div>

          <div className="flex flex-col items-start sm:items-end gap-2 text-xs text-slate-600 dark:text-slate-300 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg glass-control font-mono tabular-nums">
              Version {activeDoc.version}
              {selectedSnapshot ? ' (Archived)' : ' (Current)'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-teal-500" />
              <span>Last updated: {activeDoc.lastUpdated}</span>
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Effective: {activeDoc.effectiveDate} · {activeDoc.publishedBy}
            </span>
          </div>
        </div>

        {activeDoc.changeSummary && (
          <p className="text-xs text-slate-600 dark:text-slate-300 pt-3 border-t border-slate-900/10 dark:border-white/10">
            <span className="font-semibold text-slate-800 dark:text-slate-100">Release note: </span>
            {activeDoc.changeSummary}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          {slug === 'cookie-policy' && onOpenCookieSettings && !isPreview && (
            <Button size="sm" onClick={onOpenCookieSettings}>
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Manage Cookie Preferences
            </Button>
          )}

          {versionsForPolicy.length > 0 && !isPreview && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setShowHistory((v) => !v)}
            >
              <History className="w-3.5 h-3.5" />
              {showHistory ? 'Hide Version History' : `Version History (${versionsForPolicy.length})`}
            </Button>
          )}

          {selectedSnapshot && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelectedSnapshot(null)}
            >
              Return to Current Version (v{liveDoc.version})
            </Button>
          )}
        </div>

        {showHistory && versionsForPolicy.length > 0 && (
          <div className="pt-3 border-t border-slate-900/10 dark:border-white/10 space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Previously Published Versions (Read-Only Archive)
            </p>
            <div className="flex flex-wrap gap-2">
              {versionsForPolicy.map((snap) => {
                const isSelected = selectedSnapshot?.snapshotId === snap.snapshotId;
                return (
                  <button
                    key={snap.snapshotId}
                    type="button"
                    onClick={() => setSelectedSnapshot(snap)}
                    className={`px-3 py-1.5 rounded-xl text-xs border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-teal-600 text-white border-teal-500'
                        : 'glass-control text-slate-700 dark:text-slate-200 hover:border-teal-500/45'
                    }`}
                  >
                    v{snap.version} · {snap.lastUpdated}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </GlassCard>

      {/* Main Content: Sticky Table of Contents + Legal Document Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside
          aria-label="Document sections"
          className="lg:col-span-4 lg:sticky lg:top-24"
        >
          <GlassCard variant="dashboard" className="p-4 sm:p-5 rounded-2xl space-y-2 sm:space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
              On This Page
            </h2>
            <ul className="space-y-1 sm:space-y-1.5 lg:max-h-[60vh] lg:overflow-y-auto no-scrollbar text-xs sm:text-[13px]">
              {activeDoc.sections.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#policy-${section.id}`}
                    className="block py-1 text-slate-600 dark:text-slate-300 hover:text-teal-600 dark:hover:text-teal-300 transition-colors leading-snug"
                  >
                    {section.heading}
                  </a>
                </li>
              ))}
            </ul>
          </GlassCard>
        </aside>

        <article className="lg:col-span-8 space-y-4 sm:space-y-5">
          {(() => {
            const policyCard = (
              <GlassCard variant="dashboard" className="p-4 sm:p-8 rounded-2xl sm:rounded-3xl space-y-5 sm:space-y-8">
                {activeDoc.sections.map((section) => (
                  <section
                    key={section.id}
                    id={`policy-${section.id}`}
                    className="scroll-mt-28 space-y-3 pb-7 border-b border-slate-900/8 dark:border-white/8 last:border-b-0 last:pb-0"
                  >
                    <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-50 leading-snug">
                      {section.heading}
                    </h2>

                    {section.paragraphs.map((paragraph, idx) => (
                      <p
                        key={idx}
                        className="text-sm sm:text-[15px] text-slate-700 dark:text-slate-300 leading-relaxed max-w-[70ch]"
                      >
                        {paragraph}
                      </p>
                    ))}

                    {section.bullets && section.bullets.length > 0 && (
                      <ul className="list-disc ps-5 space-y-2 text-sm sm:text-[15px] text-slate-700 dark:text-slate-300 leading-relaxed max-w-[68ch]">
                        {section.bullets.map((bullet, idx) => (
                          <li key={idx}>{bullet}</li>
                        ))}
                      </ul>
                    )}

                    {section.requiresLegalReview && (
                      <div
                        role="note"
                        className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200 max-w-[68ch]"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                        <div>
                          <span className="font-semibold">Flagged for legal review: </span>
                          <span>
                            {section.reviewNote ||
                              'This provision should be reviewed by qualified legal counsel before broad commercial expansion.'}
                          </span>
                        </div>
                      </div>
                    )}
                  </section>
                ))}

                {mailtoHref && (
                  <div className="pt-4 border-t border-slate-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
                    <span className="text-slate-600 dark:text-slate-300">
                      Have a question regarding this policy?
                    </span>
                    <a
                      href={mailtoHref}
                      className="inline-flex items-center gap-1.5 font-medium text-teal-600 dark:text-teal-400 hover:underline"
                    >
                      <Mail className="w-4 h-4" />
                      <span>{contactEmail}</span>
                    </a>
                  </div>
                )}
              </GlassCard>
            );
            return isPreview ? policyCard : <PublicReveal yOffset={12}>{policyCard}</PublicReveal>;
          })()}
        </article>
      </div>
    </div>
  );
}
