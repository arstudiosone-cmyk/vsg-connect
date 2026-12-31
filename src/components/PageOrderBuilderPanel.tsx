import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  GripVertical,
  LayoutList,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  discardPageConfigurationDraftAdmin,
  publishPageConfigurationAdmin,
  resetPageConfigurationToDefaultAdmin,
  savePageConfigurationDraftAdmin,
} from '../services/firestoreService';
import type { MainSection, PageId, PageSectionConfig } from '../types/vsg';
import {
  addCustomPageSection,
  duplicatePageSection,
  mergePageConfigurationWithDefaults,
  movePageSection,
  moveSectionBlock,
  removePageSection,
  reorderPageSections,
  togglePageSectionVisibility,
} from '../utils/aboutAndPageBuilder';
import {
  Button,
  FieldInput,
  FieldSelect,
  FieldTextarea,
  GlassCard,
  ModalPortal,
} from './ui/GlassPrimitives';

interface PageOrderBuilderPanelProps {
  adminEmail: string;
  livePageConfigs: Record<PageId, PageSectionConfig[]>;
  draftPageConfigs: Partial<Record<PageId, PageSectionConfig[]>>;
  onDraftsChange: (next: Partial<Record<PageId, PageSectionConfig[]>>) => void;
  onPreviewPage?: (
    pageId: PageId,
    draftSections: PageSectionConfig[],
  ) => void;
  onRefreshAll: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

const PAGE_OPTIONS: Array<{ id: PageId; label: string; navTarget: MainSection }> = [
  { id: 'home', label: 'Home Page', navTarget: 'home' },
  { id: 'about', label: 'About Us Page', navTarget: 'about' },
  { id: 'gallery', label: 'Gallery & Reviews', navTarget: 'gallery' },
  { id: 'marketplace', label: 'Marketplace', navTarget: 'marketplace' },
];

const BLOCK_KEY_LABELS: Record<string, string> = {
  newsroom: 'Island Newsroom Column',
  events: 'Upcoming Events Column',
  mission: 'Our Mission Block',
  vision: 'Our Vision Block',
  facts: 'Quick Census Facts Grid',
  history_tourism: 'History & Tourism Narrative',
  landmarks: 'Landmarks Directory',
};

async function compressBannerImageToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a PNG, JPG, or WebP image.');
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read uploaded image.'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = rawUrl;
  });
  const maxW = 960;
  const maxH = 640;
  const scale = Math.min(1, maxW / (img.width || maxW), maxH / (img.height || maxH));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas processor unavailable.');
  ctx.drawImage(img, 0, 0, width, height);
  const encoded = canvas.toDataURL('image/jpeg', 0.8);
  return encoded.length > 245000 ? canvas.toDataURL('image/jpeg', 0.62) : encoded;
}

export function PageOrderBuilderPanel({
  adminEmail,
  livePageConfigs,
  draftPageConfigs,
  onDraftsChange,
  onPreviewPage,
  onRefreshAll,
  onNotify,
  onError,
}: PageOrderBuilderPanelProps) {
  const [selectedPage, setSelectedPage] = useState<PageId>('home');
  const [busy, setBusy] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add / Edit Section modal state
  const [editorMode, setEditorMode] = useState<'add' | 'edit' | null>(null);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingIsCore, setEditingIsCore] = useState(false);
  const [titleEn, setTitleEn] = useState('');
  const [titleDv, setTitleDv] = useState('');
  const [subtitleEn, setSubtitleEn] = useState('');
  const [subtitleDv, setSubtitleDv] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [bodyDv, setBodyDv] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageCredit, setImageCredit] = useState('');
  const [ctaLabelEn, setCtaLabelEn] = useState('');
  const [ctaLabelDv, setCtaLabelDv] = useState('');
  const [ctaTarget, setCtaTarget] = useState('');
  const sectionImageFileRef = useRef<HTMLInputElement | null>(null);

  const hasDraft = Boolean(draftPageConfigs[selectedPage]);
  const currentSections = mergePageConfigurationWithDefaults(
    selectedPage,
    draftPageConfigs[selectedPage] ?? livePageConfigs[selectedPage],
  );

  useEffect(() => {
    setConfirmPublishOpen(false);
    setConfirmResetOpen(false);
    setConfirmDeleteId(null);
  }, [selectedPage]);

  const updateWorkingSections = (nextSections: PageSectionConfig[]) => {
    onDraftsChange({
      ...draftPageConfigs,
      [selectedPage]: nextSections,
    });
  };

  const openAddCustomModal = () => {
    setEditorMode('add');
    setEditingSectionId(null);
    setEditingIsCore(false);
    setTitleEn('');
    setTitleDv('');
    setSubtitleEn('');
    setSubtitleDv('');
    setBodyEn('');
    setBodyDv('');
    setImageUrl('');
    setImageCredit('');
    setCtaLabelEn('');
    setCtaLabelDv('');
    setCtaTarget('');
  };

  const openEditSectionModal = (section: PageSectionConfig) => {
    setEditorMode('edit');
    setEditingSectionId(section.id);
    setEditingIsCore(section.isCore);
    setTitleEn(section.titleEn);
    setTitleDv(section.titleDv ?? '');
    setSubtitleEn(section.subtitleEn ?? '');
    setSubtitleDv(section.subtitleDv ?? '');
    setBodyEn(section.bodyEn ?? '');
    setBodyDv(section.bodyDv ?? '');
    setImageUrl(section.imageUrl ?? '');
    setImageCredit(section.imageCredit ?? '');
    setCtaLabelEn(section.ctaLabelEn ?? '');
    setCtaLabelDv(section.ctaLabelDv ?? '');
    setCtaTarget(section.ctaTarget ?? '');
  };

  const handleSaveSectionModal = (e: FormEvent) => {
    e.preventDefault();
    if (!titleEn.trim()) return;
    if (editorMode === 'add') {
      const next = addCustomPageSection(currentSections, {
        titleEn,
        titleDv,
        subtitleEn,
        subtitleDv,
        bodyEn: bodyEn.trim() || subtitleEn.trim() || 'Community editorial update from Visit Shaviyani Goidhoo.',
        bodyDv,
        imageUrl,
        imageCredit,
        ctaLabelEn,
        ctaLabelDv,
        ctaTarget,
      });
      updateWorkingSections(next);
      onNotify(`Added custom section "${titleEn.trim()}" to ${selectedPage} draft.`);
    } else if (editorMode === 'edit' && editingSectionId) {
      const next = currentSections.map((sec) =>
        sec.id === editingSectionId
          ? {
              ...sec,
              titleEn: titleEn.trim(),
              titleDv: titleDv.trim(),
              subtitleEn: subtitleEn.trim(),
              subtitleDv: subtitleDv.trim(),
              ...(!editingIsCore
                ? {
                    bodyEn: bodyEn.trim(),
                    bodyDv: bodyDv.trim(),
                    imageUrl: imageUrl.trim(),
                    imageCredit: imageCredit.trim(),
                    ctaLabelEn: ctaLabelEn.trim(),
                    ctaLabelDv: ctaLabelDv.trim(),
                    ctaTarget: ctaTarget.trim(),
                  }
                : {}),
            }
          : sec,
      );
      updateWorkingSections(next);
      onNotify(`Updated section "${titleEn.trim()}" in ${selectedPage} draft.`);
    }
    setEditorMode(null);
  };

  const handleDragStart = (index: number) => {
    setDragIndex(index);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleDrop = (targetIndex: number) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    const next = reorderPageSections(currentSections, dragIndex, targetIndex);
    updateWorkingSections(next);
    setDragIndex(null);
  };

  const handleSaveDraft = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await savePageConfigurationDraftAdmin(selectedPage, currentSections, adminEmail);
      onNotify(`Saved ${selectedPage} page order draft (live page unchanged).`);
    } catch (err) {
      onError(err, 'Could not save page order draft.');
    } finally {
      setBusy(false);
    }
  };

  const handleDiscardDraft = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await discardPageConfigurationDraftAdmin(selectedPage);
      const nextDrafts = { ...draftPageConfigs };
      delete nextDrafts[selectedPage];
      onDraftsChange(nextDrafts);
      onNotify(`Discarded ${selectedPage} draft; restored live layout.`);
    } catch (err) {
      onError(err, 'Could not discard page draft.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await publishPageConfigurationAdmin(selectedPage, currentSections, adminEmail);
      const nextDrafts = { ...draftPageConfigs };
      delete nextDrafts[selectedPage];
      onDraftsChange(nextDrafts);
      setConfirmPublishOpen(false);
      await onRefreshAll();
      onNotify(`Published ${selectedPage} page order and section changes live.`);
    } catch (err) {
      onError(err, 'Could not publish page configuration.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetToDefault = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await resetPageConfigurationToDefaultAdmin(selectedPage, adminEmail);
      const nextDrafts = { ...draftPageConfigs };
      delete nextDrafts[selectedPage];
      onDraftsChange(nextDrafts);
      setConfirmResetOpen(false);
      await onRefreshAll();
      onNotify(`Reset ${selectedPage} page order to verified defaults.`);
    } catch (err) {
      onError(err, 'Could not reset page order.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Selector & Action Bar */}
      <GlassCard variant="solid" className="p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <LayoutList className="w-5 h-5 text-teal-500" />
              <h2 className="text-lg font-semibold">Page Order &amp; Section Builder</h2>
              <span
                className={`text-[11px] font-medium px-2.5 py-0.5 rounded-lg border ${
                  hasDraft
                    ? 'border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300'
                    : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                }`}
              >
                {hasDraft ? 'Draft Unsaved/Pending' : 'Live Published'}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Drag and drop or use Move Up/Down to rearrange page sections, reorder inner blocks, hide/show blocks, or add custom editorial sections. Preview before publishing live.
            </p>
          </div>
          <Button size="sm" onClick={openAddCustomModal}>
            <Plus className="w-4 h-4" />
            Add Custom Section
          </Button>
        </div>

        {/* Page Tabs */}
        <div className="flex flex-wrap gap-2 pt-1">
          {PAGE_OPTIONS.map((page) => {
            const active = selectedPage === page.id;
            const pageHasDraft = Boolean(draftPageConfigs[page.id]);
            return (
              <button
                key={page.id}
                type="button"
                onClick={() => setSelectedPage(page.id)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'text-white bg-[linear-gradient(to_bottom,var(--accent-from),var(--accent-to))] shadow-sm'
                    : 'glass-control text-slate-700 dark:text-slate-200 hover:border-teal-500/40'
                }`}
              >
                <span>{page.label}</span>
                {pageHasDraft && (
                  <span
                    className={`w-2 h-2 rounded-full ${
                      active ? 'bg-amber-200' : 'bg-amber-500'
                    }`}
                    title="Has draft edits"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Workflow Actions */}
        <div className="pt-3 border-t border-slate-900/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {hasDraft && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={handleDiscardDraft}>
                Discard Draft
              </Button>
            )}
            <Button size="sm" variant="secondary" disabled={busy} onClick={handleSaveDraft}>
              <Save className="w-3.5 h-3.5" />
              Save Draft
            </Button>
            {onPreviewPage && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => onPreviewPage(selectedPage, currentSections)}
              >
                <Eye className="w-3.5 h-3.5" />
                Preview {PAGE_OPTIONS.find((p) => p.id === selectedPage)?.label}
              </Button>
            )}
            {!confirmPublishOpen ? (
              <Button
                size="sm"
                variant="primary"
                disabled={busy}
                onClick={() => setConfirmPublishOpen(true)}
              >
                <Check className="w-3.5 h-3.5" />
                Publish Order Live
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="primary" disabled={busy} onClick={handlePublish}>
                  Confirm Publish Live
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setConfirmPublishOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            )}
          </div>

          <div>
            {!confirmResetOpen ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => setConfirmResetOpen(true)}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset to Default Order
              </Button>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={handleResetToDefault}
                >
                  Confirm Reset
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setConfirmResetOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            )}
          </div>
        </div>
      </GlassCard>

      {/* Sections List */}
      <GlassCard variant="solid" className="p-6 space-y-3">
        {currentSections.map((section, index) => (
          <div
            key={section.id}
            draggable
            onDragStart={() => handleDragStart(index)}
            onDragOver={handleDragOver}
            onDrop={() => handleDrop(index)}
            className={`p-4 rounded-2xl glass-control space-y-3 transition-opacity ${
              !section.visible ? 'opacity-65' : ''
            } ${dragIndex === index ? 'ring-2 ring-teal-500/50' : ''}`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <span
                  title="Drag to reorder"
                  className="mt-0.5 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing shrink-0"
                >
                  <GripVertical className="w-4 h-4" />
                </span>
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      #{index + 1}
                    </span>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {section.titleEn}
                    </p>
                    <span
                      className={`text-[10.5px] font-medium px-2 py-0.5 rounded-md border ${
                        section.isCore
                          ? 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                          : 'border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300'
                      }`}
                    >
                      {section.isCore ? 'Core Section' : 'Custom / Duplicated'}
                    </span>
                    {section.id === 'home_island_profile' && (
                      <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                        Default bottom section before footer
                      </span>
                    )}
                    {!section.visible && (
                      <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-md border border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-400">
                        Hidden on Public Site
                      </span>
                    )}
                  </div>
                  {section.subtitleEn && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                      {section.subtitleEn}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={index === 0}
                  aria-label={`Move ${section.titleEn} up`}
                  onClick={() => updateWorkingSections(movePageSection(currentSections, section.id, 'up'))}
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={index === currentSections.length - 1}
                  aria-label={`Move ${section.titleEn} down`}
                  onClick={() => updateWorkingSections(movePageSection(currentSections, section.id, 'down'))}
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    updateWorkingSections(togglePageSectionVisibility(currentSections, section.id))
                  }
                >
                  {section.visible ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      Hide
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      Show
                    </>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => openEditSectionModal(section)}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    updateWorkingSections(duplicatePageSection(currentSections, section.id))
                  }
                >
                  <Copy className="w-3.5 h-3.5" />
                  Duplicate
                </Button>
                {!section.isCore && (
                  confirmDeleteId === section.id ? (
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          updateWorkingSections(removePageSection(currentSections, section.id));
                          setConfirmDeleteId(null);
                        }}
                      >
                        Confirm
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${section.titleEn}`}
                      onClick={() => setConfirmDeleteId(section.id)}
                    >
                      <Trash2 className="w-4 h-4 text-rose-500" />
                    </Button>
                  )
                )}
              </div>
            </div>

            {/* Inner Block Reorder Controls */}
            {Array.isArray(section.blockOrder) && section.blockOrder.length > 1 && (
              <div className="pt-2.5 border-t border-slate-900/8 dark:border-white/8 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Inner Block Order:
                </span>
                {section.blockOrder.map((blockKey, bIdx) => (
                  <div
                    key={blockKey}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/5 dark:bg-white/6 border border-slate-900/10 dark:border-white/10 text-xs"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {bIdx + 1}. {BLOCK_KEY_LABELS[blockKey] ?? blockKey}
                    </span>
                    <button
                      type="button"
                      disabled={bIdx === 0}
                      aria-label={`Move block ${blockKey} up`}
                      onClick={() => {
                        const nextOrder = moveSectionBlock(section.blockOrder, blockKey, 'up');
                        updateWorkingSections(
                          currentSections.map((s) =>
                            s.id === section.id ? { ...s, blockOrder: nextOrder } : s,
                          ),
                        );
                      }}
                      className="p-0.5 rounded hover:bg-slate-900/10 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={bIdx === (section.blockOrder?.length ?? 0) - 1}
                      aria-label={`Move block ${blockKey} down`}
                      onClick={() => {
                        const nextOrder = moveSectionBlock(section.blockOrder, blockKey, 'down');
                        updateWorkingSections(
                          currentSections.map((s) =>
                            s.id === section.id ? { ...s, blockOrder: nextOrder } : s,
                          ),
                        );
                      }}
                      className="p-0.5 rounded hover:bg-slate-900/10 dark:hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </GlassCard>

      {/* Add / Edit Section Modal */}
      {editorMode && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
            <GlassCard
              variant="solid"
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4 rounded-3xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold">
                  {editorMode === 'add'
                    ? 'Add Custom Editorial Section'
                    : editingIsCore
                      ? 'Edit Core Section Headings'
                      : 'Edit Custom Section Content'}
                </h3>
                <button
                  type="button"
                  aria-label="Close section editor"
                  onClick={() => setEditorMode(null)}
                  className="p-2 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveSectionModal} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                      Section Heading (EN) *
                    </label>
                    <FieldInput
                      value={titleEn}
                      onChange={(e) => setTitleEn(e.target.value)}
                      placeholder="Section title"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                      Section Heading (DV)
                    </label>
                    <FieldInput
                      dir="rtl"
                      lang="dv"
                      value={titleDv}
                      onChange={(e) => setTitleDv(e.target.value)}
                      placeholder="Dhivehi title (optional)"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FieldTextarea
                    rows={2}
                    value={subtitleEn}
                    onChange={(e) => setSubtitleEn(e.target.value)}
                    placeholder="Subtitle / Summary (EN)"
                  />
                  <FieldTextarea
                    dir="rtl"
                    lang="dv"
                    rows={2}
                    value={subtitleDv}
                    onChange={(e) => setSubtitleDv(e.target.value)}
                    placeholder="Subtitle / Summary (DV)"
                  />
                </div>

                {!editingIsCore && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FieldTextarea
                        rows={4}
                        value={bodyEn}
                        onChange={(e) => setBodyEn(e.target.value)}
                        placeholder="Editorial body copy (EN — separate paragraphs with blank lines)"
                      />
                      <FieldTextarea
                        dir="rtl"
                        lang="dv"
                        rows={4}
                        value={bodyDv}
                        onChange={(e) => setBodyDv(e.target.value)}
                        placeholder="Editorial body copy (DV)"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-8">
                        <FieldInput
                          value={imageUrl}
                          onChange={(e) => setImageUrl(e.target.value)}
                          placeholder="Optional image URL or upload file"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <input
                          ref={sectionImageFileRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              const dataUrl = await compressBannerImageToDataUrl(file);
                              setImageUrl(dataUrl);
                            } catch (err) {
                              onError(err, 'Could not upload section photo.');
                            } finally {
                              e.target.value = '';
                            }
                          }}
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-full"
                          onClick={() => sectionImageFileRef.current?.click()}
                        >
                          <Upload className="w-4 h-4" />
                          Upload Image
                        </Button>
                      </div>
                      <div className="sm:col-span-12">
                        <FieldInput
                          value={imageCredit}
                          onChange={(e) => setImageCredit(e.target.value)}
                          placeholder="Photo attribution / credit (optional)"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <FieldInput
                        value={ctaLabelEn}
                        onChange={(e) => setCtaLabelEn(e.target.value)}
                        placeholder="Optional Button Label (EN)"
                      />
                      <FieldInput
                        dir="rtl"
                        lang="dv"
                        value={ctaLabelDv}
                        onChange={(e) => setCtaLabelDv(e.target.value)}
                        placeholder="Button Label (DV)"
                      />
                      <FieldSelect
                        value={ctaTarget}
                        onChange={(e) => setCtaTarget(e.target.value)}
                      >
                        <option value="">No Button Target</option>
                        <option value="home">Navigate to Home</option>
                        <option value="marketplace">Navigate to Marketplace</option>
                        <option value="gallery">Navigate to Gallery &amp; Reviews</option>
                        <option value="about">Navigate to About Us</option>
                      </FieldSelect>
                    </div>
                  </>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setEditorMode(null)}>
                    Cancel
                  </Button>
                  <Button type="submit">
                    {editorMode === 'add' ? 'Add Section to Draft' : 'Update Section in Draft'}
                  </Button>
                </div>
              </form>
            </GlassCard>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
