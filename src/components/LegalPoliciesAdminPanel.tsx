import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Cookie,
  Eye,
  FileText,
  History,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { saveSiteConfigSection } from '../services/firestoreService';
import type { SiteConfigPayload } from '../types/vsg';
import { handleApiError } from '../utils/errorClassification';
import {
  mergeLegalPoliciesStore,
  POLICY_SLUGS,
  publishUpdatedPolicy,
  type LegalPoliciesStore,
  type LegalPolicyDocument,
  type PolicySection,
  type PolicySlug,
} from '../utils/legalPolicies';
import { LegalPolicyView } from './LegalPolicyView';
import { Button, FieldInput, FieldTextarea, GlassCard } from './ui/GlassPrimitives';

interface LegalPoliciesAdminPanelProps {
  siteConfig: SiteConfigPayload;
  adminEmail: string;
  onRefreshData: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const LABELS: Record<PolicySlug, { label: string; icon: typeof ShieldCheck }> = {
  'privacy-policy': { label: 'Privacy Policy', icon: ShieldCheck },
  'terms-and-conditions': { label: 'Terms & Conditions', icon: FileText },
  'cookie-policy': { label: 'Cookie Policy', icon: Cookie },
};

export function LegalPoliciesAdminPanel({
  siteConfig,
  adminEmail,
  onRefreshData,
  onNotify,
}: LegalPoliciesAdminPanelProps) {
  const store: LegalPoliciesStore = useMemo(
    () => mergeLegalPoliciesStore(siteConfig.settings.legalPolicies),
    [siteConfig.settings.legalPolicies],
  );

  const [activeSlug, setActiveSlug] = useState<PolicySlug>('privacy-policy');
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftSubtitle, setDraftSubtitle] = useState('');
  const [draftEffectiveDate, setDraftEffectiveDate] = useState('');
  const [draftChangeSummary, setDraftChangeSummary] = useState('');
  const [draftSections, setDraftSections] = useState<PolicySection[]>([]);

  const currentDoc = store.policies[activeSlug];

  useEffect(() => {
    setDraftTitle(currentDoc.title);
    setDraftSubtitle(currentDoc.subtitle);
    setDraftEffectiveDate(currentDoc.effectiveDate);
    setDraftChangeSummary('');
    setDraftSections(currentDoc.sections.map((s) => ({ ...s, paragraphs: [...s.paragraphs], bullets: s.bullets ? [...s.bullets] : undefined })));
    setErrorMsg(null);
    setPreviewMode(false);
  }, [activeSlug, currentDoc]);

  const previewDoc: LegalPolicyDocument = useMemo(
    () => ({
      slug: activeSlug,
      title: draftTitle.trim() || currentDoc.title,
      subtitle: draftSubtitle.trim() || currentDoc.subtitle,
      version: `${currentDoc.version} (preview)`,
      effectiveDate: draftEffectiveDate || currentDoc.effectiveDate,
      lastUpdated: new Date().toISOString().slice(0, 10),
      publishedBy: adminEmail || 'Superadmin',
      changeSummary: draftChangeSummary.trim() || 'Draft update ready to publish.',
      sections: draftSections,
    }),
    [activeSlug, adminEmail, currentDoc, draftChangeSummary, draftEffectiveDate, draftSections, draftSubtitle, draftTitle],
  );

  const policyHistory = useMemo(
    () => store.history.filter((h) => h.slug === activeSlug),
    [activeSlug, store.history],
  );

  const updateSection = (idx: number, patch: Partial<PolicySection>) => {
    setDraftSections((prev) =>
      prev.map((sec, i) => (i === idx ? { ...sec, ...patch } : sec)),
    );
  };

  const moveSection = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= draftSections.length) return;
    setDraftSections((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const addSection = () => {
    setDraftSections((prev) => [
      ...prev,
      {
        id: `section-${Date.now()}`,
        heading: `${prev.length + 1}. New Section`,
        paragraphs: ['Enter clear, plain-language policy details here.'],
      },
    ]);
  };

  const removeSection = (idx: number) => {
    if (draftSections.length <= 1) return;
    setDraftSections((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePublish = async () => {
    setErrorMsg(null);
    if (!draftTitle.trim()) {
      setErrorMsg('Policy title is required before publishing.');
      return;
    }
    if (draftSections.length === 0) {
      setErrorMsg('Keep at least one section in the policy.');
      return;
    }
    setSaving(true);
    try {
      const nextStore = publishUpdatedPolicy(
        store,
        activeSlug,
        {
          title: draftTitle,
          subtitle: draftSubtitle,
          effectiveDate: draftEffectiveDate || currentDoc.effectiveDate,
          changeSummary: draftChangeSummary.trim() || `Published updated ${LABELS[activeSlug].label}.`,
          sections: draftSections,
        },
        adminEmail || 'Superadmin',
      );
      await saveSiteConfigSection(
        'settings',
        {
          ...siteConfig.settings,
          legalPolicies: nextStore,
        },
        adminEmail || 'Superadmin',
      );
      await onRefreshData();
      onNotify(
        `${LABELS[activeSlug].label} published (v${nextStore.policies[activeSlug].version}). Previous version archived.`,
      );
      setDraftChangeSummary('');
      setPreviewMode(false);
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'policies.publish',
        fallbackMessage: 'Could not publish policy update. Please try again.',
      });
      setErrorMsg(userMessage);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <GlassCard variant="dashboard" className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Legal & Policy Management
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Superadmin-only publishing for Privacy Policy, Terms & Conditions, and Cookie Policy.
              Publishing automatically archives the previous version into read-only history.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setPreviewMode((v) => !v)}
            >
              <Eye className="w-3.5 h-3.5" />
              {previewMode ? 'Back to Editor' : 'Preview Changes'}
            </Button>
            <Button size="sm" disabled={saving} onClick={handlePublish}>
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Publishing...' : 'Publish Updated Policy'}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-900/10 dark:border-white/10">
          <div className="inline-flex flex-wrap items-center gap-1.5 glass-control p-1 rounded-xl">
            {POLICY_SLUGS.map((slug) => {
              const Icon = LABELS[slug].icon;
              const active = slug === activeSlug;
              return (
                <button
                  key={slug}
                  type="button"
                  onClick={() => setActiveSlug(slug)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{LABELS[slug].label}</span>
                  <span className="opacity-75 font-mono text-[10px]">
                    v{store.policies[slug].version}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {showHistory ? 'Hide' : 'Show'} Version History ({policyHistory.length})
            </span>
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </GlassCard>

      {showHistory && (
        <GlassCard variant="dashboard" className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Archived Versions — {LABELS[activeSlug].label}
          </h3>
          {policyHistory.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No archived versions yet. The first time you publish an update, v{currentDoc.version}{' '}
              will be preserved here automatically.
            </p>
          ) : (
            <div className="space-y-2">
              {policyHistory.map((snap) => (
                <div
                  key={snap.snapshotId}
                  className="rounded-xl border border-slate-900/10 dark:border-white/10 p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono">
                      v{snap.version}
                    </span>
                    <span className="mx-2 opacity-40">·</span>
                    <span className="text-slate-600 dark:text-slate-300">
                      Updated {snap.lastUpdated} by {snap.publishedBy}
                    </span>
                    {snap.changeSummary && (
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {snap.changeSummary}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {snap.sections.length} sections
                  </span>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}

      {previewMode ? (
        <LegalPolicyView
          slug={activeSlug}
          store={store}
          lang="en"
          contactEmail={siteConfig.about.contactEmail}
          overrideDocument={previewDoc}
          isPreview
        />
      ) : (
        <div className="space-y-5">
          <GlassCard variant="dashboard" className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Policy Title
              </label>
              <FieldInput
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Effective Date
              </label>
              <FieldInput
                type="date"
                value={draftEffectiveDate}
                onChange={(e) => setDraftEffectiveDate(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Summary / Intro Subtitle
              </label>
              <FieldTextarea
                rows={2}
                value={draftSubtitle}
                onChange={(e) => setDraftSubtitle(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Version Change Note (recorded in Version History)
              </label>
              <FieldInput
                placeholder="e.g., Clarified analytics consent disclosure and contact details"
                value={draftChangeSummary}
                onChange={(e) => setDraftChangeSummary(e.target.value)}
              />
            </div>
          </GlassCard>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Sections ({draftSections.length})
              </h3>
              <Button size="sm" variant="secondary" onClick={addSection}>
                <Plus className="w-3.5 h-3.5" />
                Add Section
              </Button>
            </div>

            {draftSections.map((sec, idx) => (
              <GlassCard key={`${sec.id}-${idx}`} variant="dashboard" className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <FieldInput
                    value={sec.heading}
                    onChange={(e) => updateSection(idx, { heading: e.target.value })}
                    className="flex-1 min-w-[200px] font-medium"
                  />
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSection(idx, -1)}
                      aria-label="Move section up"
                      className="p-1.5 rounded-lg hover:bg-slate-900/10 dark:hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draftSections.length - 1}
                      onClick={() => moveSection(idx, 1)}
                      aria-label="Move section down"
                      className="p-1.5 rounded-lg hover:bg-slate-900/10 dark:hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={draftSections.length <= 1}
                      onClick={() => removeSection(idx)}
                      aria-label="Remove section"
                      className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-35 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Paragraphs (separate paragraphs with a blank line)
                  </label>
                  <FieldTextarea
                    rows={4}
                    value={sec.paragraphs.join('\n\n')}
                    onChange={(e) =>
                      updateSection(idx, {
                        paragraphs: e.target.value
                          .split(/\n{2,}/)
                          .map((p) => p.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Optional Bullet Points (one per line)
                  </label>
                  <FieldTextarea
                    rows={2}
                    value={(sec.bullets ?? []).join('\n')}
                    onChange={(e) => {
                      const items = e.target.value
                        .split('\n')
                        .map((b) => b.trim())
                        .filter(Boolean);
                      updateSection(idx, { bullets: items.length > 0 ? items : undefined });
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(sec.requiresLegalReview)}
                      onChange={(e) =>
                        updateSection(idx, { requiresLegalReview: e.target.checked })
                      }
                      className="accent-amber-500 rounded cursor-pointer"
                    />
                    <span>Flag section for legal review</span>
                  </label>
                </div>

                {sec.requiresLegalReview && (
                  <FieldInput
                    placeholder="Legal review note..."
                    value={sec.reviewNote ?? ''}
                    onChange={(e) => updateSection(idx, { reviewNote: e.target.value })}
                  />
                )}
              </GlassCard>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
