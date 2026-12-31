import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  Handshake,
  Monitor,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { DEFAULT_SITE_CONFIG } from '../data/goidhooAuthentic';
import {
  discardPartnerDraft,
  publishPartnersLive,
  savePartnerDraft,
} from '../services/firestoreService';
import type {
  CarouselSizePreset,
  MarqueeDirection,
  PartnerCategory,
  PartnerCategoryFilter,
  PartnersSectionConfig,
  SitePartner,
} from '../types/vsg';
import {
  DEFAULT_CAROUSEL_SIZING,
  MAX_PARTNER_RELATIONSHIP_LABEL_LENGTH,
  PARTNER_CAROUSEL_SIZE_PRESETS,
  PARTNER_RELATIONSHIP_PRESETS,
  detectCarouselSizePreset,
  normalizePartnerCarouselSizing,
  reorderPartnerList,
  sanitizeExternalUrl,
  sanitizePartnerLogoUrl,
  sanitizePartnerRelationshipLabel,
  validatePartnerSubmission,
} from '../utils/vsgLogic';
import { handleApiError } from '../utils/errorClassification';
import { PartnersCarousel } from './PartnersCarousel';
import { Button, FieldInput, FieldSelect, GlassCard } from './ui/GlassPrimitives';

export type PartnersDraftSettings = NonNullable<PartnersSectionConfig['draftSettings']>;

export interface PartnersDraftPayload {
  items: SitePartner[];
  settings: PartnersDraftSettings;
  dirty: boolean;
}

interface PartnersAdminPanelProps {
  livePartners: SitePartner[];
  liveConfig: PartnersSectionConfig;
  adminEmail: string;
  draftState?: PartnersDraftPayload | null;
  onDraftChange?: (next: PartnersDraftPayload | null) => void;
  onPreviewAsUser?: (override?: PartnersDraftPayload) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type DraftSettings = PartnersDraftSettings;

function extractLiveSettings(cfg: PartnersSectionConfig): DraftSettings {
  const sizing = normalizePartnerCarouselSizing(cfg);
  return {
    showSection: cfg.showSection ?? DEFAULT_SITE_CONFIG.partners.showSection,
    titleEn: cfg.titleEn || DEFAULT_SITE_CONFIG.partners.titleEn,
    titleDv: cfg.titleDv || DEFAULT_SITE_CONFIG.partners.titleDv,
    categoryFilter: cfg.categoryFilter || 'all',
    speedSeconds: cfg.speedSeconds || 28,
    direction: cfg.direction === 'ltr' ? 'ltr' : 'rtl',
    pauseOnHover: cfg.pauseOnHover ?? true,
    ...sizing,
  };
}

async function processUploadedLogoFile(file: File): Promise<string> {
  const isSvg =
    file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
  if (!isSvg && !file.type.startsWith('image/')) {
    throw new Error('Please upload a PNG, JPG, WebP, GIF, or SVG logo.');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Uploaded image file is too large (max 2 MB).');
  }

  let objectUrlToRevoke: string | null = null;
  const imageSourceUrl = isSvg
    ? (objectUrlToRevoke = URL.createObjectURL(file))
    : await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read uploaded file.'));
        reader.readAsDataURL(file);
      });

  // Rasterize and resize logos (including SVG -> transparent PNG/WebP) to prevent active SVG script storage
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = imageSourceUrl;
  }).finally(() => {
    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
    }
  });

  const maxW = 360;
  const maxH = 140;
  const naturalW = img.naturalWidth || img.width || maxW;
  const naturalH = img.naturalHeight || img.height || maxH;
  const scale = Math.min(1, maxW / naturalW, maxH / naturalH);
  const width = Math.max(1, Math.round(naturalW * scale));
  const height = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable in browser.');
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const webp = canvas.toDataURL('image/webp', 0.9);
  const candidate = webp.startsWith('data:image/webp')
    ? webp
    : canvas.toDataURL('image/png');

  if (!sanitizePartnerLogoUrl(candidate)) {
    throw new Error('Logo image is still too large after compression. Try a smaller file or image URL.');
  }
  return candidate;
}

export function PartnersAdminPanel({
  livePartners,
  liveConfig,
  adminEmail,
  draftState,
  onDraftChange,
  onPreviewAsUser,
  onRefreshData,
  onNotify,
}: PartnersAdminPanelProps) {
  const [items, setItems] = useState<SitePartner[]>(() => draftState?.items ?? []);
  const [settings, setSettings] = useState<DraftSettings>(
    () => draftState?.settings ?? extractLiveSettings(liveConfig),
  );
  const [dirtyLocal, setDirtyLocal] = useState(() => Boolean(draftState?.dirty));
  const [busyAction, setBusyAction] = useState<'draft' | 'publish' | 'discard' | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');

  // Add / Edit form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [websiteUrlInput, setWebsiteUrlInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<PartnerCategory>('sponsors');
  const [relationshipPresetInput, setRelationshipPresetInput] = useState<string>('');
  const [customRelationshipInput, setCustomRelationshipInput] = useState('');
  const [isActiveInput, setIsActiveInput] = useState(true);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync draft state when Firestore live data loads (unless user has unsaved in-memory edits)
  useEffect(() => {
    if (dirtyLocal) return;
    if (liveConfig.hasUnpublishedDraft && liveConfig.draftItems) {
      setItems(liveConfig.draftItems);
      setSettings(
        extractLiveSettings({
          ...liveConfig,
          ...(liveConfig.draftSettings ?? {}),
        }),
      );
    } else {
      setItems(livePartners);
      setSettings(extractLiveSettings(liveConfig));
    }
  }, [livePartners, liveConfig, dirtyLocal]);

  useEffect(() => {
    onDraftChange?.({ items, settings, dirty: dirtyLocal });
  }, [items, settings, dirtyLocal, onDraftChange]);

  const resetForm = () => {
    setEditingId(null);
    setNameInput('');
    setLogoUrlInput('');
    setWebsiteUrlInput('');
    setCategoryInput('sponsors');
    setRelationshipPresetInput('');
    setCustomRelationshipInput('');
    setIsActiveInput(true);
    setFormErrors([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setFormErrors([]);
    try {
      const processed = await processUploadedLogoFile(file);
      setLogoUrlInput(processed);
      onNotify(`Loaded logo "${file.name}" ready to add.`);
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'partners.logoUpload',
        fallbackMessage: 'Logo upload failed. Please try a smaller PNG, JPEG, or WebP file.',
      });
      setFormErrors([userMessage]);
    }
  };

  const handleSubmitEntry = (e: FormEvent) => {
    e.preventDefault();
    const rawRelationshipLabel =
      relationshipPresetInput === '__custom__'
        ? customRelationshipInput
        : relationshipPresetInput;
    const check = validatePartnerSubmission({
      name: nameInput,
      logo_url: logoUrlInput,
      website_url: websiteUrlInput,
      category: categoryInput,
      relationship_label: rawRelationshipLabel,
    });
    if (!check.valid) {
      setFormErrors(check.errors);
      return;
    }

    const cleanLogo = sanitizePartnerLogoUrl(logoUrlInput)!;
    const cleanWeb = websiteUrlInput.trim()
      ? sanitizeExternalUrl(websiteUrlInput.trim()) || ''
      : '';
    const cleanLabel = sanitizePartnerRelationshipLabel(rawRelationshipLabel);

    if (editingId) {
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== editingId) return item;
          const updated: SitePartner = {
            ...item,
            name: nameInput.trim(),
            logo_url: cleanLogo,
            website_url: cleanWeb,
            category: categoryInput,
            is_active: isActiveInput,
          };
          if (cleanLabel) {
            updated.relationship_label = cleanLabel;
          } else {
            delete updated.relationship_label;
          }
          return updated;
        }),
      );
      onNotify('Updated entry in preview draft.');
    } else {
      const tempId = `partner_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const nextItem: SitePartner = {
        id: tempId,
        name: nameInput.trim(),
        logo_url: cleanLogo,
        website_url: cleanWeb,
        category: categoryInput,
        display_order: items.length,
        is_active: isActiveInput,
      };
      if (cleanLabel) {
        nextItem.relationship_label = cleanLabel;
      }
      setItems((prev) => [...prev, nextItem]);
      onNotify('Added entry to preview draft.');
    }

    setDirtyLocal(true);
    resetForm();
  };

  const handleStartEdit = (item: SitePartner) => {
    const cleanLabel = sanitizePartnerRelationshipLabel(item.relationship_label);
    const isPreset = cleanLabel
      ? (PARTNER_RELATIONSHIP_PRESETS as readonly string[]).includes(cleanLabel)
      : false;
    setEditingId(item.id);
    setNameInput(item.name);
    setLogoUrlInput(item.logo_url);
    setWebsiteUrlInput(item.website_url ?? '');
    setCategoryInput(item.category);
    if (!cleanLabel) {
      setRelationshipPresetInput('');
      setCustomRelationshipInput('');
    } else if (isPreset) {
      setRelationshipPresetInput(cleanLabel);
      setCustomRelationshipInput('');
    } else {
      setRelationshipPresetInput('__custom__');
      setCustomRelationshipInput(cleanLabel);
    }
    setIsActiveInput(item.is_active);
    setFormErrors([]);
  };

  const handleToggleItemActive = (id: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, is_active: !it.is_active } : it)));
    setDirtyLocal(true);
  };

  const handleDeleteItem = (id: string) => {
    setItems((prev) =>
      prev.filter((it) => it.id !== id).map((it, idx) => ({ ...it, display_order: idx })),
    );
    if (editingId === id) resetForm();
    setDirtyLocal(true);
  };

  const handleMove = (from: number, to: number) => {
    setItems((prev) => reorderPartnerList(prev, from, to));
    setDirtyLocal(true);
  };

  const handleDropRow = (e: DragEvent<HTMLDivElement>, targetIndex: number) => {
    e.preventDefault();
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      return;
    }
    handleMove(dragIndex, targetIndex);
    setDragIndex(null);
  };

  const handleSaveDraft = async () => {
    if (busyAction) return;
    setBusyAction('draft');
    setFormErrors([]);
    try {
      await savePartnerDraft(liveConfig, items, settings, adminEmail);
      setDirtyLocal(false);
      await onRefreshData();
      onNotify('Sponsors & Partners draft saved (public homepage unchanged).');
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'partners.saveDraft',
        fallbackMessage: 'Could not save draft. Ensure Cloud Firestore is enabled.',
      });
      setFormErrors([userMessage]);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDiscardDraft = async () => {
    if (busyAction) return;
    setBusyAction('discard');
    setFormErrors([]);
    try {
      await discardPartnerDraft(liveConfig, adminEmail);
      setDirtyLocal(false);
      setItems(livePartners);
      setSettings(extractLiveSettings(liveConfig));
      await onRefreshData();
      onNotify('Draft discarded; synced with live homepage.');
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'partners.discardDraft',
        fallbackMessage: 'Could not discard draft.',
      });
      setFormErrors([userMessage]);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublishLive = async () => {
    if (busyAction) return;
    setBusyAction('publish');
    setFormErrors([]);
    try {
      await publishPartnersLive(items, settings, adminEmail);
      setDirtyLocal(false);
      await onRefreshData();
      onNotify('Sponsors & Partners carousel published live to homepage!');
    } catch (err) {
      const { userMessage } = handleApiError(err, {
        context: 'partners.publishLive',
        fallbackMessage: 'Could not publish partners. Ensure Cloud Firestore is enabled.',
      });
      setFormErrors([userMessage]);
    } finally {
      setBusyAction(null);
    }
  };

  const hasDraftState = dirtyLocal || Boolean(liveConfig.hasUnpublishedDraft);
  const liveSizing = normalizePartnerCarouselSizing(settings);
  const activeSizePreset = detectCarouselSizePreset(liveSizing);

  const applyCarouselPreset = (presetKey: Exclude<CarouselSizePreset, 'custom'>) => {
    const preset = PARTNER_CAROUSEL_SIZE_PRESETS[presetKey];
    setSettings((s) => ({
      ...s,
      logoHeightPx: preset.logoHeightPx,
      logoMaxWidthPx: preset.logoMaxWidthPx,
      itemGapPx: preset.itemGapPx,
      stripPaddingPx: preset.stripPaddingPx,
    }));
    setDirtyLocal(true);
  };

  return (
    <div className="space-y-6">
      {/* Publishing Status & Action Bar */}
      <GlassCard variant="solid" className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Handshake className="w-5 h-5 text-teal-500" />
            <h2 className="text-lg font-semibold">Sponsors & Partners Carousel</h2>
            <span
              className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                hasDraftState
                  ? 'border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300'
                  : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
              }`}
            >
              {hasDraftState ? 'Unpublished Draft' : 'Live Synced'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Save changes as a draft to preview safely, adjust carousel dimensions live, then publish immediately without redeployment.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasDraftState && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busyAction !== null}
              onClick={handleDiscardDraft}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Discard Draft
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            disabled={busyAction !== null}
            onClick={handleSaveDraft}
          >
            <Save className="w-3.5 h-3.5" />
            {busyAction === 'draft' ? 'Saving...' : 'Save Draft'}
          </Button>
          {onPreviewAsUser && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busyAction !== null}
              onClick={() => onPreviewAsUser({ items, settings, dirty: dirtyLocal })}
            >
              <Eye className="w-3.5 h-3.5" />
              Preview as User
            </Button>
          )}
          <Button
            size="sm"
            variant="primary"
            disabled={busyAction !== null}
            onClick={handlePublishLive}
          >
            <Check className="w-3.5 h-3.5" />
            {busyAction === 'publish' ? 'Publishing...' : 'Publish Changes'}
          </Button>
        </div>
      </GlassCard>

      {/* Live Preview */}
      <GlassCard variant="solid" className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Live Carousel Preview {!settings.showSection && '(Section Currently Hidden on Public Website Pages)'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {items.filter((i) => i.is_active).length} active · {liveSizing.logoHeightPx}×{liveSizing.logoMaxWidthPx}px · {liveSizing.itemGapPx}px gap · {settings.speedSeconds}s
            </span>
            <div className="inline-flex items-center rounded-xl glass-control p-0.5">
              <button
                type="button"
                onClick={() => setPreviewViewport('desktop')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  previewViewport === 'desktop'
                    ? 'bg-teal-500 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Monitor className="w-3 h-3" />
                Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('mobile')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  previewViewport === 'mobile'
                    ? 'bg-teal-500 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Smartphone className="w-3 h-3" />
                Mobile
              </button>
            </div>
          </div>
        </div>

        <div
          className={`transition-all duration-300 ${
            previewViewport === 'mobile'
              ? 'max-w-[390px] mx-auto rounded-2xl border border-slate-900/12 dark:border-white/15 px-3 bg-slate-950/5 dark:bg-white/[0.02]'
              : 'w-full'
          } ${!settings.showSection ? 'opacity-45' : ''}`}
        >
          <PartnersCarousel
            partners={items}
            lang="en"
            titleEn={settings.titleEn}
            titleDv={settings.titleDv}
            categoryFilter={settings.categoryFilter}
            speedSeconds={settings.speedSeconds}
            direction={settings.direction}
            pauseOnHover={settings.pauseOnHover}
            logoHeightPx={liveSizing.logoHeightPx}
            logoMaxWidthPx={liveSizing.logoMaxWidthPx}
            itemGapPx={liveSizing.itemGapPx}
            stripPaddingPx={liveSizing.stripPaddingPx}
            isPreview
          />
        </div>
      </GlassCard>

      {/* Live Carousel Size Adjustment */}
      <GlassCard variant="solid" className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-teal-500" />
              <h3 className="text-base font-semibold">Live Carousel Size Adjustment</h3>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-teal-500/30 bg-teal-500/10 text-teal-600 dark:text-teal-300 capitalize">
                {activeSizePreset === 'custom'
                  ? 'Custom Size'
                  : PARTNER_CAROUSEL_SIZE_PRESETS[activeSizePreset].label}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Drag sliders or select a preset to resize logos, spacing, and carousel strip height in real time.
            </p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => applyCarouselPreset('standard')}
            disabled={
              liveSizing.logoHeightPx === DEFAULT_CAROUSEL_SIZING.logoHeightPx &&
              liveSizing.logoMaxWidthPx === DEFAULT_CAROUSEL_SIZING.logoMaxWidthPx &&
              liveSizing.itemGapPx === DEFAULT_CAROUSEL_SIZING.itemGapPx &&
              liveSizing.stripPaddingPx === DEFAULT_CAROUSEL_SIZING.stripPaddingPx
            }
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Size
          </Button>
        </div>

        {/* One-Click Presets */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(['compact', 'standard', 'large', 'showcase'] as const).map((presetKey) => {
            const preset = PARTNER_CAROUSEL_SIZE_PRESETS[presetKey];
            const selected = activeSizePreset === presetKey;
            return (
              <button
                key={presetKey}
                type="button"
                onClick={() => applyCarouselPreset(presetKey)}
                className={`p-3 rounded-xl text-start border transition-all cursor-pointer ${
                  selected
                    ? 'border-teal-500 bg-teal-500/12 text-slate-900 dark:text-white shadow-sm'
                    : 'glass-control border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-teal-500/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{preset.label}</span>
                  {selected && <Check className="w-3.5 h-3.5 text-teal-500 shrink-0" />}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                  {preset.logoHeightPx}px H · {preset.logoMaxWidthPx}px W
                </p>
              </button>
            );
          })}
        </div>

        {/* Live Pixel Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-1">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="carousel-logo-height-slider"
                className="text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Logo Height
              </label>
              <span className="text-xs font-mono tabular-nums text-teal-600 dark:text-teal-400">
                {liveSizing.logoHeightPx}px
              </span>
            </div>
            <input
              id="carousel-logo-height-slider"
              type="range"
              min={20}
              max={96}
              step={2}
              value={liveSizing.logoHeightPx}
              onChange={(e) => {
                setSettings((s) => ({ ...s, logoHeightPx: Number(e.target.value) }));
                setDirtyLocal(true);
              }}
              className="w-full accent-teal-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 tabular-nums">
              <span>20px</span>
              <span>Default 36px</span>
              <span>96px</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="carousel-logo-width-slider"
                className="text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Max Logo Width
              </label>
              <span className="text-xs font-mono tabular-nums text-teal-600 dark:text-teal-400">
                {liveSizing.logoMaxWidthPx}px
              </span>
            </div>
            <input
              id="carousel-logo-width-slider"
              type="range"
              min={80}
              max={340}
              step={4}
              value={liveSizing.logoMaxWidthPx}
              onChange={(e) => {
                setSettings((s) => ({ ...s, logoMaxWidthPx: Number(e.target.value) }));
                setDirtyLocal(true);
              }}
              className="w-full accent-teal-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 tabular-nums">
              <span>80px</span>
              <span>Default 164px</span>
              <span>340px</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="carousel-item-gap-slider"
                className="text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Spacing Between Logos
              </label>
              <span className="text-xs font-mono tabular-nums text-teal-600 dark:text-teal-400">
                {liveSizing.itemGapPx}px
              </span>
            </div>
            <input
              id="carousel-item-gap-slider"
              type="range"
              min={16}
              max={96}
              step={4}
              value={liveSizing.itemGapPx}
              onChange={(e) => {
                setSettings((s) => ({ ...s, itemGapPx: Number(e.target.value) }));
                setDirtyLocal(true);
              }}
              className="w-full accent-teal-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 tabular-nums">
              <span>16px (Tight)</span>
              <span>Default 48px</span>
              <span>96px (Wide)</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="carousel-strip-padding-slider"
                className="text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Strip Vertical Padding
              </label>
              <span className="text-xs font-mono tabular-nums text-teal-600 dark:text-teal-400">
                {liveSizing.stripPaddingPx}px
              </span>
            </div>
            <input
              id="carousel-strip-padding-slider"
              type="range"
              min={8}
              max={48}
              step={2}
              value={liveSizing.stripPaddingPx}
              onChange={(e) => {
                setSettings((s) => ({ ...s, stripPaddingPx: Number(e.target.value) }));
                setDirtyLocal(true);
              }}
              className="w-full accent-teal-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400 tabular-nums">
              <span>8px (Slim)</span>
              <span>Default 20px</span>
              <span>48px (Tall)</span>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* Display & Animation Settings */}
      <GlassCard variant="solid" className="p-6 space-y-4">
        <h3 className="text-base font-semibold">Visibility, Speed & Direction Controls</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-slate-500 dark:text-slate-400">Section Heading (English)</label>
            <FieldInput
              value={settings.titleEn}
              onChange={(e) => {
                setSettings((s) => ({ ...s, titleEn: e.target.value }));
                setDirtyLocal(true);
              }}
              placeholder="Sponsors & Partners"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-500 dark:text-slate-400">Section Heading (Dhivehi)</label>
            <FieldInput
              dir="rtl"
              lang="dv"
              value={settings.titleDv}
              onChange={(e) => {
                setSettings((s) => ({ ...s, titleDv: e.target.value }));
                setDirtyLocal(true);
              }}
              placeholder="ސްޕޮންސަރުންނާއި ބައިވެރިން"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-slate-500 dark:text-slate-400">Category Filter</label>
            <FieldSelect
              value={settings.categoryFilter}
              onChange={(e) => {
                setSettings((s) => ({
                  ...s,
                  categoryFilter: e.target.value as PartnerCategoryFilter,
                }));
                setDirtyLocal(true);
              }}
            >
              <option value="all">All (Sponsors & Partners)</option>
              <option value="sponsors">Sponsors Only</option>
              <option value="partners">Partners Only</option>
            </FieldSelect>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-slate-500 dark:text-slate-400">Scroll Direction</label>
            <FieldSelect
              value={settings.direction}
              onChange={(e) => {
                setSettings((s) => ({ ...s, direction: e.target.value as MarqueeDirection }));
                setDirtyLocal(true);
              }}
            >
              <option value="rtl">Right to Left (Standard)</option>
              <option value="ltr">Left to Right</option>
            </FieldSelect>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <div className="flex items-center justify-between">
              <label className="text-xs text-slate-500 dark:text-slate-400">
                Scroll Loop Duration ({settings.speedSeconds}s — lower is faster)
              </label>
              <span className="text-xs font-mono tabular-nums text-teal-600 dark:text-teal-400">
                {settings.speedSeconds}s
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={60}
              step={2}
              value={settings.speedSeconds}
              onChange={(e) => {
                setSettings((s) => ({ ...s, speedSeconds: Number(e.target.value) }));
                setDirtyLocal(true);
              }}
              className="w-full accent-teal-500 cursor-pointer mt-2"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-2 text-sm">
          <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.showSection}
              onChange={(e) => {
                setSettings((s) => ({ ...s, showSection: e.target.checked }));
                setDirtyLocal(true);
              }}
            />
            Show Sponsors & Partners Section on Public Website Pages
          </label>
          <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.pauseOnHover}
              onChange={(e) => {
                setSettings((s) => ({ ...s, pauseOnHover: e.target.checked }));
                setDirtyLocal(true);
              }}
            />
            Pause Carousel on Hover
          </label>
        </div>
      </GlassCard>

      {/* Add / Edit Sponsor or Partner */}
      <GlassCard variant="solid" className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">
            {editingId ? 'Edit Sponsor / Partner Entry' : 'Add Sponsor or Partner'}
          </h3>
          {editingId && (
            <Button size="sm" variant="ghost" onClick={resetForm}>
              Cancel Edit
            </Button>
          )}
        </div>

        <form onSubmit={handleSubmitEntry} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <FieldInput
            placeholder="Organization Name *"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            required
          />
          <FieldSelect
            aria-label="Organization category"
            value={categoryInput}
            onChange={(e) => setCategoryInput(e.target.value as PartnerCategory)}
          >
            <option value="sponsors">Sponsor</option>
            <option value="partners">Partner</option>
          </FieldSelect>

          <FieldSelect
            aria-label="Relationship label type"
            value={relationshipPresetInput}
            onChange={(e) => {
              const next = e.target.value;
              setRelationshipPresetInput(next);
              if (next !== '__custom__') {
                setCustomRelationshipInput('');
              }
            }}
          >
            <option value="">No Relationship Label (Hidden)</option>
            {PARTNER_RELATIONSHIP_PRESETS.map((preset) => (
              <option key={preset} value={preset}>
                {preset}
              </option>
            ))}
            <option value="__custom__">Custom Relationship Label...</option>
          </FieldSelect>

          {relationshipPresetInput === '__custom__' ? (
            <FieldInput
              aria-label="Custom relationship label"
              placeholder="Custom label (e.g. Founding Partner)"
              maxLength={MAX_PARTNER_RELATIONSHIP_LABEL_LENGTH}
              value={customRelationshipInput}
              onChange={(e) => setCustomRelationshipInput(e.target.value)}
            />
          ) : (
            <div className="flex items-center px-1 text-xs text-slate-500 dark:text-slate-400">
              {relationshipPresetInput
                ? `Displayed above logo: "${relationshipPresetInput}"`
                : 'No label will be shown above this logo.'}
            </div>
          )}

          <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <div className="sm:col-span-8">
              <FieldInput
                placeholder="Paste Logo Image URL (https://...) or upload a logo *"
                value={logoUrlInput}
                onChange={(e) => setLogoUrlInput(e.target.value)}
                required
              />
            </div>
            <div className="sm:col-span-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
                className="hidden"
                id="vsg-partner-logo-upload"
              />
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-4 h-4" />
                Upload Logo File
              </Button>
            </div>
          </div>

          <FieldInput
            placeholder="Optional Website URL (https://...)"
            value={websiteUrlInput}
            onChange={(e) => setWebsiteUrlInput(e.target.value)}
          />

          <div className="flex items-center justify-between gap-3 px-1">
            <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={isActiveInput}
                onChange={(e) => setIsActiveInput(e.target.checked)}
              />
              Enabled in Carousel
            </label>
            {sanitizePartnerLogoUrl(logoUrlInput) && (
              <img
                src={sanitizePartnerLogoUrl(logoUrlInput)!}
                alt="Logo preview"
                className="h-8 w-auto max-w-[110px] object-contain"
              />
            )}
          </div>

          {formErrors.length > 0 && (
            <div className="sm:col-span-2 text-xs text-rose-500 space-y-0.5">
              {formErrors.map((err) => (
                <p key={err}>{err}</p>
              ))}
            </div>
          )}

          <div className="sm:col-span-2">
            <Button type="submit" size="sm">
              <Plus className="w-4 h-4" />
              {editingId ? 'Update Entry in Draft' : 'Add Entry to Draft'}
            </Button>
          </div>
        </form>
      </GlassCard>

      {/* Drag & Drop Ordering List */}
      <GlassCard variant="solid" className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold">Logo Order & Visibility ({items.length})</h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Drag rows or use arrows to reorder
          </span>
        </div>

        {items.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No sponsors or partners added yet. Use the form above to add verified organizations.
          </p>
        ) : (
          <div className="space-y-2.5">
            {items.map((item, idx) => {
              const safeLogo = sanitizePartnerLogoUrl(item.logo_url);
              const safeWeb = sanitizeExternalUrl(item.website_url);
              return (
                <div
                  key={item.id}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDropRow(e, idx)}
                  onDragEnd={() => setDragIndex(null)}
                  className={`p-3.5 rounded-2xl glass-control flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-opacity ${
                    dragIndex === idx ? 'opacity-50' : ''
                  } ${!item.is_active ? 'opacity-65' : ''}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      title="Drag to reorder"
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>

                    <div className="w-24 h-10 flex items-center justify-center shrink-0">
                      {safeLogo ? (
                        <img
                          src={safeLogo}
                          alt={item.name}
                          className="max-h-8 w-auto max-w-[88px] object-contain grayscale"
                        />
                      ) : (
                        <span className="text-[11px] text-rose-500">Invalid URL</span>
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{item.name}</p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        {sanitizePartnerRelationshipLabel(item.relationship_label) && (
                          <>
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {sanitizePartnerRelationshipLabel(item.relationship_label)}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="capitalize">{item.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>#{idx + 1}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.is_active ? 'Active' : 'Disabled'}</span>
                        {safeWeb && (
                          <>
                            <span aria-hidden="true">·</span>
                            <a
                              href={safeWeb}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400 hover:underline truncate max-w-[180px]"
                            >
                              Link <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={idx === 0}
                      aria-label={`Move ${item.name} up`}
                      onClick={() => handleMove(idx, idx - 1)}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={idx === items.length - 1}
                      aria-label={`Move ${item.name} down`}
                      onClick={() => handleMove(idx, idx + 1)}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleToggleItemActive(item.id)}
                    >
                      {item.is_active ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          Disable
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          Enable
                        </>
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleStartEdit(item)}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${item.name}`}
                      onClick={() => handleDeleteItem(item.id)}
                    >
                      <Trash2 className="w-4 h-4 text-rose-500" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>
    </div>
  );
}
