import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Plus,
  Save,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_TEAM_MEMBERS } from '../data/goidhooAuthentic';
import {
  deleteTeamMemberAdmin,
  fetchAllTeamMembersAdmin,
  reorderTeamMembersAdmin,
  saveTeamMemberAdmin,
} from '../services/firestoreService';
import type {
  AboutContentConfig,
  AboutFocusItem,
  AboutTimelineMilestone,
  SiteConfigPayload,
  TeamMember,
} from '../types/vsg';
import {
  reorderTeamMembers,
  sanitizeMediaImageUrl,
  validateTeamMemberInput,
} from '../utils/aboutAndPageBuilder';
import {
  Button,
  FieldInput,
  FieldSelect,
  FieldTextarea,
  GlassCard,
  ModalPortal,
} from './ui/GlassPrimitives';

interface AboutAndTeamAdminPanelProps {
  cmsDraft: SiteConfigPayload;
  cmsDirty: boolean;
  cmsHasSavedDraft: boolean;
  cmsBusy: boolean;
  onUpdateAbout: (updater: (prev: AboutContentConfig) => AboutContentConfig) => void;
  onSaveDraft: () => Promise<void>;
  onDiscardDraft: () => Promise<void>;
  onPublishLive: () => Promise<void>;
  onPreviewAsUser?: () => void;
  onRefreshAll: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 960,
  maxHeight = 720,
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please upload a PNG, JPG, or WebP image file.');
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

  const scale = Math.min(1, maxWidth / (img.width || maxWidth), maxHeight / (img.height || maxHeight));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas image processor unavailable.');
  }
  ctx.drawImage(img, 0, 0, width, height);
  const encoded = canvas.toDataURL('image/jpeg', 0.82);
  if (encoded.length > 250000) {
    return canvas.toDataURL('image/jpeg', 0.65);
  }
  return encoded;
}

function moveArrayItem<T>(list: T[], index: number, direction: 'up' | 'down'): T[] {
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

export function AboutAndTeamAdminPanel({
  cmsDraft,
  cmsDirty,
  cmsHasSavedDraft,
  cmsBusy,
  onUpdateAbout,
  onSaveDraft,
  onDiscardDraft,
  onPublishLive,
  onPreviewAsUser,
  onRefreshAll,
  onNotify,
  onError,
}: AboutAndTeamAdminPanelProps) {
  const [subTab, setSubTab] = useState<'team' | 'about_content'>('team');
  const [members, setMembers] = useState<TeamMember[]>(DEFAULT_TEAM_MEMBERS);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [memberBusy, setMemberBusy] = useState(false);

  // Team Member editor modal state
  const [editingMember, setEditingMember] = useState<Partial<TeamMember> | null>(null);
  const [memberName, setMemberName] = useState('');
  const [memberPosition, setMemberPosition] = useState('');
  const [memberBio, setMemberBio] = useState('');
  const [memberRespText, setMemberRespText] = useState('');
  const [memberPhotoUrl, setMemberPhotoUrl] = useState('');
  const [memberSocialFb, setMemberSocialFb] = useState('');
  const [memberSocialIg, setMemberSocialIg] = useState('');
  const [memberSocialX, setMemberSocialX] = useState('');
  const [memberSocialTt, setMemberSocialTt] = useState('');
  const [memberSocialLi, setMemberSocialLi] = useState('');
  const [memberSocialWeb, setMemberSocialWeb] = useState('');
  const [memberPublished, setMemberPublished] = useState(true);
  const [memberFormErrors, setMemberFormErrors] = useState<string[]>([]);
  const [confirmDeleteMemberId, setConfirmDeleteMemberId] = useState<string | null>(null);

  const memberPhotoFileRef = useRef<HTMLInputElement | null>(null);
  const aboutHeroFileRef = useRef<HTMLInputElement | null>(null);
  const storyPhotoFileRef = useRef<HTMLInputElement | null>(null);

  const about = cmsDraft.about;

  const mountedRef = useRef(true);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadMembers = useCallback(async () => {
    if (mountedRef.current) setLoadingMembers(true);
    try {
      const list = await fetchAllTeamMembersAdmin();
      if (mountedRef.current) setMembers(list);
    } catch (err) {
      if (mountedRef.current) onErrorRef.current(err, 'Could not load team members.');
    } finally {
      if (mountedRef.current) setLoadingMembers(false);
    }
  }, []);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  const openMemberModal = (member?: TeamMember) => {
    setMemberFormErrors([]);
    if (member) {
      setEditingMember(member);
      setMemberName(member.name);
      setMemberPosition(member.position);
      setMemberBio(member.bio);
      setMemberRespText((member.responsibilities ?? []).join('\n'));
      setMemberPhotoUrl(member.photoUrl ?? '');
      setMemberSocialFb(member.socialLinks?.facebook ?? '');
      setMemberSocialIg(member.socialLinks?.instagram ?? '');
      setMemberSocialX(member.socialLinks?.twitter ?? '');
      setMemberSocialTt(member.socialLinks?.tiktok ?? '');
      setMemberSocialLi(member.socialLinks?.linkedin ?? '');
      setMemberSocialWeb(member.socialLinks?.website ?? '');
      setMemberPublished(member.isPublished);
    } else {
      setEditingMember({});
      setMemberName('');
      setMemberPosition('');
      setMemberBio('');
      setMemberRespText('');
      setMemberPhotoUrl('');
      setMemberSocialFb('');
      setMemberSocialIg('');
      setMemberSocialX('');
      setMemberSocialTt('');
      setMemberSocialLi('');
      setMemberSocialWeb('');
      setMemberPublished(true);
    }
  };

  const handleSaveMember = async (e: FormEvent) => {
    e.preventDefault();
    if (memberBusy) return;
    const responsibilities = memberRespText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const check = validateTeamMemberInput({
      name: memberName,
      position: memberPosition,
      bio: memberBio,
      responsibilities,
      photoUrl: memberPhotoUrl,
      socialLinks: {
        facebook: memberSocialFb,
        instagram: memberSocialIg,
        twitter: memberSocialX,
        tiktok: memberSocialTt,
        linkedin: memberSocialLi,
        website: memberSocialWeb,
      },
    });
    if (!check.valid || !check.normalized) {
      setMemberFormErrors(check.errors);
      return;
    }

    setMemberBusy(true);
    setMemberFormErrors([]);
    try {
      await saveTeamMemberAdmin({
        id: editingMember?.id,
        name: check.normalized.name,
        position: check.normalized.position,
        bio: check.normalized.bio,
        responsibilities: check.normalized.responsibilities,
        photoUrl: check.normalized.photoUrl,
        socialLinks: check.normalized.socialLinks,
        displayOrder:
          typeof editingMember?.displayOrder === 'number'
            ? editingMember.displayOrder
            : members.length,
        isPublished: memberPublished,
      });
      if (!mountedRef.current) return;
      setEditingMember(null);
      await loadMembers();
      await onRefreshAll();
      onNotify(
        `Saved team profile "${check.normalized.name || check.normalized.position}".`,
      );
    } catch (err) {
      if (mountedRef.current) onError(err, 'Could not save team member.');
    } finally {
      if (mountedRef.current) setMemberBusy(false);
    }
  };

  const handleMoveMember = async (index: number, direction: 'up' | 'down') => {
    if (memberBusy) return;
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= members.length) return;
    const reordered = reorderTeamMembers(members, index, target);
    setMembers(reordered);
    setMemberBusy(true);
    try {
      await reorderTeamMembersAdmin(reordered);
      await onRefreshAll();
      if (mountedRef.current) onNotify('Updated team display order.');
    } catch (err) {
      if (mountedRef.current) {
        onError(err, 'Could not reorder team profiles.');
        await loadMembers();
      }
    } finally {
      if (mountedRef.current) setMemberBusy(false);
    }
  };

  const handleToggleMemberPublish = async (member: TeamMember) => {
    if (memberBusy) return;
    setMemberBusy(true);
    try {
      await saveTeamMemberAdmin({
        ...member,
        isPublished: !member.isPublished,
      });
      await loadMembers();
      await onRefreshAll();
      if (mountedRef.current) {
        onNotify(
          `${member.name || member.position} is now ${!member.isPublished ? 'published' : 'hidden'}.`,
        );
      }
    } catch (err) {
      if (mountedRef.current) onError(err, 'Could not update visibility.');
    } finally {
      if (mountedRef.current) setMemberBusy(false);
    }
  };

  const handleDeleteMember = async (member: TeamMember) => {
    if (memberBusy) return;
    setMemberBusy(true);
    try {
      await deleteTeamMemberAdmin(member.id);
      if (!mountedRef.current) return;
      setConfirmDeleteMemberId(null);
      await loadMembers();
      await onRefreshAll();
      onNotify(`Removed team profile "${member.name || member.position}".`);
    } catch (err) {
      if (mountedRef.current) onError(err, 'Could not delete team profile.');
    } finally {
      if (mountedRef.current) setMemberBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation between Team Management and About Us Content */}
      <GlassCard variant="solid" className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={subTab === 'team' ? 'primary' : 'secondary'}
            onClick={() => setSubTab('team')}
          >
            <Users className="w-4 h-4" />
            Team Members & Roles ({members.length})
          </Button>
          <Button
            size="sm"
            variant={subTab === 'about_content' ? 'primary' : 'secondary'}
            onClick={() => setSubTab('about_content')}
          >
            <FileText className="w-4 h-4" />
            About Us Page Content & Form Toggle
          </Button>
        </div>
        {onPreviewAsUser && (
          <Button size="sm" variant="secondary" onClick={onPreviewAsUser}>
            <Eye className="w-4 h-4" />
            Preview About Us Page
          </Button>
        )}
      </GlassCard>

      {subTab === 'team' && (
        <div className="space-y-6">
          <GlassCard variant="solid" className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">Team Profiles & Placeholder Roles</h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Manage who appears under &ldquo;Meet the Team&rdquo; on the public About Us page. Leave Display Name empty for open placeholder roles such as Marketing &amp; PR or Manager until someone fills the role.
                </p>
              </div>
              <Button size="sm" onClick={() => openMemberModal()}>
                <Plus className="w-4 h-4" />
                Add Team Member / Role
              </Button>
            </div>

            {loadingMembers ? (
              <p className="text-sm text-slate-500">Loading team profiles...</p>
            ) : (
              <div className="space-y-3">
                {members.map((member, index) => (
                  <div
                    key={member.id}
                    className="p-4 rounded-2xl glass-control flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      {sanitizeMediaImageUrl(member.photoUrl) ? (
                        <img
                          src={sanitizeMediaImageUrl(member.photoUrl)!}
                          alt={member.name || member.position}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-900/10 dark:border-white/10"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-teal-500/12 border border-teal-500/25 flex items-center justify-center shrink-0 text-teal-600 dark:text-teal-300 font-semibold text-sm">
                          {(member.name || member.position).slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {member.name || (
                              <span className="italic text-slate-500 dark:text-slate-400">
                                Open Role Placeholder
                              </span>
                            )}
                          </p>
                          <span className="text-xs font-medium text-teal-600 dark:text-teal-300">
                            {member.position}
                          </span>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-lg border ${
                              member.isPublished
                                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : 'border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {member.isPublished ? 'Published' : 'Hidden'}
                          </span>
                        </div>
                        {member.bio && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                            {member.bio}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {member.responsibilities?.length ?? 0} responsibilities · Order #{index + 1}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={memberBusy || index === 0}
                        aria-label={`Move ${member.name || member.position} up`}
                        onClick={() => handleMoveMember(index, 'up')}
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={memberBusy || index === members.length - 1}
                        aria-label={`Move ${member.name || member.position} down`}
                        onClick={() => handleMoveMember(index, 'down')}
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={memberBusy}
                        onClick={() => handleToggleMemberPublish(member)}
                      >
                        {member.isPublished ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            Hide
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            Publish
                          </>
                        )}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={memberBusy}
                        onClick={() => openMemberModal(member)}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </Button>
                      {confirmDeleteMemberId === member.id ? (
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={memberBusy}
                            onClick={() => handleDeleteMember(member)}
                          >
                            Confirm
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setConfirmDeleteMemberId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete ${member.name || member.position}`}
                          onClick={() => setConfirmDeleteMemberId(member.id)}
                        >
                          <Trash2 className="w-4 h-4 text-rose-500" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {subTab === 'about_content' && (
        <div className="space-y-6">
          {/* Save Draft / Preview / Publish Action Bar */}
          <GlassCard variant="solid" className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">About Us Editorial Content</h2>
                <span
                  className={`text-[11px] font-medium px-2.5 py-0.5 rounded-lg border ${
                    cmsDirty || cmsHasSavedDraft
                      ? 'border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-300'
                      : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                  }`}
                >
                  {cmsDirty || cmsHasSavedDraft ? 'Unpublished Draft' : 'Live Published'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Save drafts safely or publish updates directly to the About Us page.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(cmsDirty || cmsHasSavedDraft) && (
                <Button size="sm" variant="ghost" disabled={cmsBusy} onClick={onDiscardDraft}>
                  Discard Draft
                </Button>
              )}
              <Button size="sm" variant="secondary" disabled={cmsBusy} onClick={onSaveDraft}>
                <Save className="w-3.5 h-3.5" />
                Save Draft
              </Button>
              <Button size="sm" variant="primary" disabled={cmsBusy} onClick={onPublishLive}>
                <Check className="w-3.5 h-3.5" />
                Publish Changes
              </Button>
            </div>
          </GlassCard>

          {/* Join Our Team Settings & Hero */}
          <GlassCard variant="solid" className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10">
              <div>
                <h3 className="text-base font-semibold">Join Our Team Form & Hero Banner</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Control whether residents can submit new team applications on the public About Us page.
                </p>
              </div>
              <label className="inline-flex items-center gap-2.5 text-sm font-medium cursor-pointer px-3 py-2 rounded-xl glass-control">
                <input
                  type="checkbox"
                  checked={about.allowTeamApplications ?? true}
                  onChange={(e) =>
                    onUpdateAbout((prev) => ({ ...prev, allowTeamApplications: e.target.checked }))
                  }
                />
                Enable &ldquo;Join Our Team&rdquo; Form
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FieldInput
                value={about.aboutHeroTitleEn ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, aboutHeroTitleEn: e.target.value }))
                }
                placeholder="About Hero Title (EN)"
              />
              <FieldInput
                dir="rtl"
                lang="dv"
                value={about.aboutHeroTitleDv ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, aboutHeroTitleDv: e.target.value }))
                }
                placeholder="About Hero Title (DV)"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div className="sm:col-span-8">
                <FieldInput
                  value={about.aboutHeroImageUrl ?? ''}
                  onChange={(e) =>
                    onUpdateAbout((prev) => ({ ...prev, aboutHeroImageUrl: e.target.value }))
                  }
                  placeholder="About Hero Image URL"
                />
              </div>
              <div className="sm:col-span-4">
                <input
                  ref={aboutHeroFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const dataUrl = await compressImageFileToDataUrl(file);
                      onUpdateAbout((prev) => ({ ...prev, aboutHeroImageUrl: dataUrl }));
                      onNotify('Uploaded About hero image (Save Draft or Publish to apply).');
                    } catch (err) {
                      onError(err, 'Could not process uploaded image.');
                    } finally {
                      e.target.value = '';
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={() => aboutHeroFileRef.current?.click()}
                >
                  <Upload className="w-4 h-4" />
                  Upload Hero Photo
                </Button>
              </div>
              <div className="sm:col-span-12">
                <FieldInput
                  value={about.aboutHeroImageCredit ?? ''}
                  onChange={(e) =>
                    onUpdateAbout((prev) => ({ ...prev, aboutHeroImageCredit: e.target.value }))
                  }
                  placeholder="About Hero Image Credit"
                />
              </div>
            </div>
          </GlassCard>

          {/* Section 1: About Visit Shaviyani Goidhoo */}
          <GlassCard variant="solid" className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">1. About Visit Shaviyani Goidhoo</h3>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  onUpdateAbout((prev) => ({
                    ...prev,
                    introParagraphsEn: [...(prev.introParagraphsEn ?? []), ''],
                  }))
                }
              >
                <Plus className="w-3.5 h-3.5" />
                Add Paragraph
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FieldInput
                value={about.introSectionTitleEn ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, introSectionTitleEn: e.target.value }))
                }
                placeholder="Intro Heading (EN)"
              />
              <FieldInput
                dir="rtl"
                lang="dv"
                value={about.introSectionTitleDv ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, introSectionTitleDv: e.target.value }))
                }
                placeholder="Intro Heading (DV)"
              />
            </div>
            <div className="space-y-2.5">
              {(about.introParagraphsEn ?? []).map((para, idx) => (
                <div key={idx} className="flex gap-2 items-start">
                  <FieldTextarea
                    rows={2}
                    value={para}
                    onChange={(e) =>
                      onUpdateAbout((prev) => {
                        const next = [...(prev.introParagraphsEn ?? [])];
                        next[idx] = e.target.value;
                        return { ...prev, introParagraphsEn: next, introEn: next.join('\n\n') };
                      })
                    }
                    placeholder={`Intro paragraph ${idx + 1}`}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove intro paragraph ${idx + 1}`}
                    onClick={() =>
                      onUpdateAbout((prev) => {
                        const next = (prev.introParagraphsEn ?? []).filter((_, i) => i !== idx);
                        return { ...prev, introParagraphsEn: next, introEn: next.join('\n\n') };
                      })
                    }
                  >
                    <Trash2 className="w-4 h-4 text-rose-500" />
                  </Button>
                </div>
              ))}
            </div>
            <FieldTextarea
              dir="rtl"
              lang="dv"
              rows={2}
              value={about.introDv}
              onChange={(e) => onUpdateAbout((prev) => ({ ...prev, introDv: e.target.value }))}
              placeholder="Dhivehi Intro Translation"
            />
          </GlassCard>

          {/* Section 2: Our Story */}
          <GlassCard variant="solid" className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">2. Our Story & Photo</h3>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  onUpdateAbout((prev) => ({
                    ...prev,
                    storyParagraphsEn: [...(prev.storyParagraphsEn ?? []), ''],
                  }))
                }
              >
                <Plus className="w-3.5 h-3.5" />
                Add Story Paragraph
              </Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FieldInput
                value={about.storySectionTitleEn ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, storySectionTitleEn: e.target.value }))
                }
                placeholder="Our Story Heading (EN)"
              />
              <FieldInput
                dir="rtl"
                lang="dv"
                value={about.storySectionTitleDv ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, storySectionTitleDv: e.target.value }))
                }
                placeholder="Our Story Heading (DV)"
              />
            </div>
            <div className="space-y-2.5">
              {(about.storyParagraphsEn ?? []).map((para, idx) => (
                <div key={idx} className="flex gap-2 items-start">
                  <FieldTextarea
                    rows={2}
                    value={para}
                    onChange={(e) =>
                      onUpdateAbout((prev) => {
                        const next = [...(prev.storyParagraphsEn ?? [])];
                        next[idx] = e.target.value;
                        return { ...prev, storyParagraphsEn: next };
                      })
                    }
                    placeholder={`Story paragraph ${idx + 1}`}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove story paragraph ${idx + 1}`}
                    onClick={() =>
                      onUpdateAbout((prev) => ({
                        ...prev,
                        storyParagraphsEn: (prev.storyParagraphsEn ?? []).filter((_, i) => i !== idx),
                      }))
                    }
                  >
                    <Trash2 className="w-4 h-4 text-rose-500" />
                  </Button>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
              <div className="sm:col-span-8">
                <FieldInput
                  value={about.storyImageUrl ?? ''}
                  onChange={(e) =>
                    onUpdateAbout((prev) => ({ ...prev, storyImageUrl: e.target.value }))
                  }
                  placeholder="Our Story Photo URL"
                />
              </div>
              <div className="sm:col-span-4">
                <input
                  ref={storyPhotoFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const dataUrl = await compressImageFileToDataUrl(file);
                      onUpdateAbout((prev) => ({ ...prev, storyImageUrl: dataUrl }));
                      onNotify('Uploaded story image (Save Draft or Publish to apply).');
                    } catch (err) {
                      onError(err, 'Could not process story image.');
                    } finally {
                      e.target.value = '';
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={() => storyPhotoFileRef.current?.click()}
                >
                  <Upload className="w-4 h-4" />
                  Upload Story Photo
                </Button>
              </div>
              <div className="sm:col-span-12">
                <FieldInput
                  value={about.storyImageCredit ?? ''}
                  onChange={(e) =>
                    onUpdateAbout((prev) => ({ ...prev, storyImageCredit: e.target.value }))
                  }
                  placeholder="Story Photo Credit"
                />
              </div>
            </div>
          </GlassCard>

          {/* Section 3: Mission & Vision */}
          <GlassCard variant="solid" className="p-6 space-y-4">
            <h3 className="text-base font-semibold">3. Our Mission &amp; Our Vision</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FieldInput
                value={about.missionTitleEn ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, missionTitleEn: e.target.value }))
                }
                placeholder="Mission Heading (EN)"
              />
              <FieldInput
                dir="rtl"
                lang="dv"
                value={about.missionTitleDv ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, missionTitleDv: e.target.value }))
                }
                placeholder="Mission Heading (DV)"
              />
              <FieldTextarea
                rows={3}
                value={about.missionEn ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, missionEn: e.target.value }))
                }
                placeholder="Our Mission Statement (EN)"
              />
              <FieldTextarea
                dir="rtl"
                lang="dv"
                rows={3}
                value={about.missionDv ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, missionDv: e.target.value }))
                }
                placeholder="Our Mission Statement (DV)"
              />
              <FieldInput
                value={about.visionTitleEn ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, visionTitleEn: e.target.value }))
                }
                placeholder="Vision Heading (EN)"
              />
              <FieldInput
                dir="rtl"
                lang="dv"
                value={about.visionTitleDv ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, visionTitleDv: e.target.value }))
                }
                placeholder="Vision Heading (DV)"
              />
              <FieldTextarea
                rows={3}
                value={about.visionEn ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, visionEn: e.target.value }))
                }
                placeholder="Our Vision Statement (EN)"
              />
              <FieldTextarea
                dir="rtl"
                lang="dv"
                rows={3}
                value={about.visionDv ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, visionDv: e.target.value }))
                }
                placeholder="Our Vision Statement (DV)"
              />
            </div>
          </GlassCard>

          {/* Section 4: What We Focus On */}
          <GlassCard variant="solid" className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">4. What We Focus On</h3>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  onUpdateAbout((prev) => {
                    const nextItem: AboutFocusItem = {
                      id: `focus_${Date.now().toString(36)}`,
                      titleEn: 'New Focus Area',
                      descriptionEn: '',
                      iconName: 'Compass',
                    };
                    return { ...prev, focusItems: [...(prev.focusItems ?? []), nextItem] };
                  })
                }
              >
                <Plus className="w-3.5 h-3.5" />
                Add Focus Area
              </Button>
            </div>
            <div className="space-y-3">
              {(about.focusItems ?? []).map((item, idx) => (
                <div key={item.id} className="p-4 rounded-2xl glass-control space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-teal-600 dark:text-teal-300">
                      Pillar #{idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === 0}
                        onClick={() =>
                          onUpdateAbout((prev) => ({
                            ...prev,
                            focusItems: moveArrayItem(prev.focusItems ?? [], idx, 'up'),
                          }))
                        }
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === (about.focusItems?.length ?? 0) - 1}
                        onClick={() =>
                          onUpdateAbout((prev) => ({
                            ...prev,
                            focusItems: moveArrayItem(prev.focusItems ?? [], idx, 'down'),
                          }))
                        }
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          onUpdateAbout((prev) => ({
                            ...prev,
                            focusItems: (prev.focusItems ?? []).filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <FieldInput
                      value={item.titleEn}
                      onChange={(e) =>
                        onUpdateAbout((prev) => {
                          const next = [...(prev.focusItems ?? [])];
                          next[idx] = { ...next[idx], titleEn: e.target.value };
                          return { ...prev, focusItems: next };
                        })
                      }
                      placeholder="Title (EN)"
                    />
                    <FieldInput
                      dir="rtl"
                      lang="dv"
                      value={item.titleDv ?? ''}
                      onChange={(e) =>
                        onUpdateAbout((prev) => {
                          const next = [...(prev.focusItems ?? [])];
                          next[idx] = { ...next[idx], titleDv: e.target.value };
                          return { ...prev, focusItems: next };
                        })
                      }
                      placeholder="Title (DV)"
                    />
                    <FieldSelect
                      value={item.iconName ?? 'Compass'}
                      onChange={(e) =>
                        onUpdateAbout((prev) => {
                          const next = [...(prev.focusItems ?? [])];
                          next[idx] = { ...next[idx], iconName: e.target.value };
                          return { ...prev, focusItems: next };
                        })
                      }
                    >
                      <option value="Compass">Compass (Promotion)</option>
                      <option value="Store">Store (Businesses)</option>
                      <option value="MapPin">MapPin (Visitors)</option>
                      <option value="Newspaper">Newspaper (News &amp; Events)</option>
                      <option value="Globe">Globe (Media &amp; Growth)</option>
                    </FieldSelect>
                  </div>
                  <FieldTextarea
                    rows={2}
                    value={item.descriptionEn}
                    onChange={(e) =>
                      onUpdateAbout((prev) => {
                        const next = [...(prev.focusItems ?? [])];
                        next[idx] = { ...next[idx], descriptionEn: e.target.value };
                        return { ...prev, focusItems: next };
                      })
                    }
                    placeholder="Description (EN)"
                  />
                </div>
              ))}
            </div>
          </GlassCard>

          {/* Section 5: Our Journey / Timeline */}
          <GlassCard variant="solid" className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">5. Our Journey / Timeline</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Date / Period label is completely optional — leave empty if no exact date is recorded.
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  onUpdateAbout((prev) => {
                    const nextMilestone: AboutTimelineMilestone = {
                      id: `ms_${Date.now().toString(36)}`,
                      titleEn: 'New Milestone',
                      descriptionEn: '',
                      dateLabel: '',
                    };
                    return {
                      ...prev,
                      timelineMilestones: [...(prev.timelineMilestones ?? []), nextMilestone],
                    };
                  })
                }
              >
                <Plus className="w-3.5 h-3.5" />
                Add Milestone
              </Button>
            </div>
            <div className="space-y-3">
              {(about.timelineMilestones ?? []).map((ms, idx) => (
                <div key={ms.id} className="p-4 rounded-2xl glass-control space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-teal-600 dark:text-teal-300">
                      Stage {idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === 0}
                        onClick={() =>
                          onUpdateAbout((prev) => ({
                            ...prev,
                            timelineMilestones: moveArrayItem(prev.timelineMilestones ?? [], idx, 'up'),
                          }))
                        }
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={idx === (about.timelineMilestones?.length ?? 0) - 1}
                        onClick={() =>
                          onUpdateAbout((prev) => ({
                            ...prev,
                            timelineMilestones: moveArrayItem(prev.timelineMilestones ?? [], idx, 'down'),
                          }))
                        }
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          onUpdateAbout((prev) => ({
                            ...prev,
                            timelineMilestones: (prev.timelineMilestones ?? []).filter(
                              (_, i) => i !== idx,
                            ),
                          }))
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <FieldInput
                      value={ms.titleEn}
                      onChange={(e) =>
                        onUpdateAbout((prev) => {
                          const next = [...(prev.timelineMilestones ?? [])];
                          next[idx] = { ...next[idx], titleEn: e.target.value };
                          return { ...prev, timelineMilestones: next };
                        })
                      }
                      placeholder="Milestone Title (EN)"
                    />
                    <FieldInput
                      dir="rtl"
                      lang="dv"
                      value={ms.titleDv ?? ''}
                      onChange={(e) =>
                        onUpdateAbout((prev) => {
                          const next = [...(prev.timelineMilestones ?? [])];
                          next[idx] = { ...next[idx], titleDv: e.target.value };
                          return { ...prev, timelineMilestones: next };
                        })
                      }
                      placeholder="Milestone Title (DV)"
                    />
                    <FieldInput
                      value={ms.dateLabel ?? ''}
                      onChange={(e) =>
                        onUpdateAbout((prev) => {
                          const next = [...(prev.timelineMilestones ?? [])];
                          next[idx] = { ...next[idx], dateLabel: e.target.value };
                          return { ...prev, timelineMilestones: next };
                        })
                      }
                      placeholder="Optional Date / Period Label"
                    />
                  </div>
                  <FieldTextarea
                    rows={2}
                    value={ms.descriptionEn}
                    onChange={(e) =>
                      onUpdateAbout((prev) => {
                        const next = [...(prev.timelineMilestones ?? [])];
                        next[idx] = { ...next[idx], descriptionEn: e.target.value };
                        return { ...prev, timelineMilestones: next };
                      })
                    }
                    placeholder="Milestone Description (EN)"
                  />
                </div>
              ))}
            </div>
          </GlassCard>

          {/* Section 7 & 8: Voluntary Commitment & Join Our Team Text */}
          <GlassCard variant="solid" className="p-6 space-y-5">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold">7. Our Voluntary Commitment</h3>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    onUpdateAbout((prev) => ({
                      ...prev,
                      voluntaryParagraphsEn: [...(prev.voluntaryParagraphsEn ?? []), ''],
                    }))
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Paragraph
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FieldInput
                  value={about.voluntaryTitleEn ?? ''}
                  onChange={(e) =>
                    onUpdateAbout((prev) => ({ ...prev, voluntaryTitleEn: e.target.value }))
                  }
                  placeholder="Voluntary Commitment Heading (EN)"
                />
                <FieldInput
                  dir="rtl"
                  lang="dv"
                  value={about.voluntaryTitleDv ?? ''}
                  onChange={(e) =>
                    onUpdateAbout((prev) => ({ ...prev, voluntaryTitleDv: e.target.value }))
                  }
                  placeholder="Voluntary Commitment Heading (DV)"
                />
              </div>
              {(about.voluntaryParagraphsEn ?? []).map((para, idx) => (
                <div key={idx} className="flex gap-2 items-start">
                  <FieldTextarea
                    rows={2}
                    value={para}
                    onChange={(e) =>
                      onUpdateAbout((prev) => {
                        const next = [...(prev.voluntaryParagraphsEn ?? [])];
                        next[idx] = e.target.value;
                        return { ...prev, voluntaryParagraphsEn: next };
                      })
                    }
                    placeholder={`Voluntary statement paragraph ${idx + 1}`}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      onUpdateAbout((prev) => ({
                        ...prev,
                        voluntaryParagraphsEn: (prev.voluntaryParagraphsEn ?? []).filter(
                          (_, i) => i !== idx,
                        ),
                      }))
                    }
                  >
                    <Trash2 className="w-4 h-4 text-rose-500" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-900/10 dark:border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold">8. Join Our Team Introduction Copy</h3>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    onUpdateAbout((prev) => ({
                      ...prev,
                      joinTeamParagraphsEn: [...(prev.joinTeamParagraphsEn ?? []), ''],
                    }))
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Paragraph
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FieldInput
                  value={about.joinTeamTitleEn ?? ''}
                  onChange={(e) =>
                    onUpdateAbout((prev) => ({ ...prev, joinTeamTitleEn: e.target.value }))
                  }
                  placeholder="Join Our Team Heading (EN)"
                />
                <FieldInput
                  dir="rtl"
                  lang="dv"
                  value={about.joinTeamTitleDv ?? ''}
                  onChange={(e) =>
                    onUpdateAbout((prev) => ({ ...prev, joinTeamTitleDv: e.target.value }))
                  }
                  placeholder="Join Our Team Heading (DV)"
                />
              </div>
              <FieldInput
                value={about.joinTeamSubtitleEn ?? ''}
                onChange={(e) =>
                  onUpdateAbout((prev) => ({ ...prev, joinTeamSubtitleEn: e.target.value }))
                }
                placeholder="Join Our Team Subtitle (EN)"
              />
              {(about.joinTeamParagraphsEn ?? []).map((para, idx) => (
                <div key={idx} className="flex gap-2 items-start">
                  <FieldTextarea
                    rows={2}
                    value={para}
                    onChange={(e) =>
                      onUpdateAbout((prev) => {
                        const next = [...(prev.joinTeamParagraphsEn ?? [])];
                        next[idx] = e.target.value;
                        return { ...prev, joinTeamParagraphsEn: next };
                      })
                    }
                    placeholder={`Join Our Team paragraph ${idx + 1}`}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      onUpdateAbout((prev) => ({
                        ...prev,
                        joinTeamParagraphsEn: (prev.joinTeamParagraphsEn ?? []).filter(
                          (_, i) => i !== idx,
                        ),
                      }))
                    }
                  >
                    <Trash2 className="w-4 h-4 text-rose-500" />
                  </Button>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      )}

      {/* Team Member / Role Editor Modal */}
      {editingMember && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
            <GlassCard
              variant="solid"
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4 rounded-3xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold">
                  {editingMember.id ? 'Edit Team Member / Role' : 'Add Team Member / Role'}
                </h3>
                <button
                  type="button"
                  aria-label="Close team editor"
                  onClick={() => setEditingMember(null)}
                  className="p-2 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {memberFormErrors.length > 0 && (
                <div className="p-3 rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300 space-y-1">
                  {memberFormErrors.map((err) => (
                    <p key={err}>{err}</p>
                  ))}
                </div>
              )}

              <form onSubmit={handleSaveMember} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                      Display Name (optional for open roles)
                    </label>
                    <FieldInput
                      value={memberName}
                      onChange={(e) => setMemberName(e.target.value)}
                      placeholder="e.g. Abdulla Rilwan (or leave empty)"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                      Role / Position Title *
                    </label>
                    <FieldInput
                      value={memberPosition}
                      onChange={(e) => setMemberPosition(e.target.value)}
                      placeholder="e.g. Co-Founder, Marketing & PR, Manager"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                    Short Bio
                  </label>
                  <FieldTextarea
                    rows={3}
                    value={memberBio}
                    onChange={(e) => setMemberBio(e.target.value)}
                    placeholder="Concise description of their contribution to Visit Shaviyani Goidhoo..."
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                    Responsibilities (one per line)
                  </label>
                  <FieldTextarea
                    rows={4}
                    value={memberRespText}
                    onChange={(e) => setMemberRespText(e.target.value)}
                    placeholder={'Content strategy\nIsland community outreach\nPlatform growth'}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                    Profile Photo URL or Upload
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-8">
                      <FieldInput
                        value={memberPhotoUrl}
                        onChange={(e) => setMemberPhotoUrl(e.target.value)}
                        placeholder="https://... or upload image"
                      />
                    </div>
                    <div className="sm:col-span-4 flex gap-2">
                      <input
                        ref={memberPhotoFileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const dataUrl = await compressImageFileToDataUrl(file, 480, 480);
                            setMemberPhotoUrl(dataUrl);
                          } catch (err) {
                            onError(err, 'Could not upload profile photo.');
                          } finally {
                            e.target.value = '';
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        className="flex-1"
                        onClick={() => memberPhotoFileRef.current?.click()}
                      >
                        <Upload className="w-4 h-4" />
                        Upload
                      </Button>
                      {memberPhotoUrl && (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setMemberPhotoUrl('')}
                          aria-label="Clear photo"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                    Social Media Handles (@handle or https:// URL)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <FieldInput
                      value={memberSocialIg}
                      onChange={(e) => setMemberSocialIg(e.target.value)}
                      placeholder="Instagram (@handle or URL)"
                    />
                    <FieldInput
                      value={memberSocialFb}
                      onChange={(e) => setMemberSocialFb(e.target.value)}
                      placeholder="Facebook (@handle or URL)"
                    />
                    <FieldInput
                      value={memberSocialX}
                      onChange={(e) => setMemberSocialX(e.target.value)}
                      placeholder="X / Twitter (@handle or URL)"
                    />
                    <FieldInput
                      value={memberSocialTt}
                      onChange={(e) => setMemberSocialTt(e.target.value)}
                      placeholder="TikTok (@handle or URL)"
                    />
                    <FieldInput
                      value={memberSocialLi}
                      onChange={(e) => setMemberSocialLi(e.target.value)}
                      placeholder="LinkedIn (@handle or URL)"
                    />
                    <FieldInput
                      value={memberSocialWeb}
                      onChange={(e) => setMemberSocialWeb(e.target.value)}
                      placeholder="Website (https://...)"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={memberPublished}
                    onChange={(e) => setMemberPublished(e.target.checked)}
                  />
                  Publish this profile on the public About Us page
                </label>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setEditingMember(null)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={memberBusy}>
                    {memberBusy ? 'Saving...' : 'Save Team Profile'}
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
