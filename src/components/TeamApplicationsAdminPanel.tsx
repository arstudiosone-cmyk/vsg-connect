import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Inbox,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  deleteTeamApplicationAdmin,
  fetchTeamApplicationsAdmin,
  updateTeamApplicationAdmin,
} from '../services/firestoreService';
import type { TeamApplication, TeamApplicationStatus } from '../types/vsg';
import {
  filterTeamApplications,
  JOIN_AREAS_OF_INTEREST,
  TEAM_APPLICATION_STATUS_OPTIONS,
} from '../utils/aboutAndPageBuilder';
import { formatTelephoneHref, sanitizeExternalUrl, sanitizeMailtoHref } from '../utils/vsgLogic';
import {
  Button,
  FieldInput,
  FieldSelect,
  FieldTextarea,
  GlassCard,
  ModalPortal,
} from './ui/GlassPrimitives';

interface TeamApplicationsAdminPanelProps {
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
  onCountChange?: (newCount: number, totalCount: number) => void;
}

const STATUS_BADGE_CLASS: Record<TeamApplicationStatus, string> = {
  new: 'border-teal-500/35 bg-teal-500/12 text-teal-700 dark:text-teal-300',
  under_review: 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300',
  shortlisted: 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300',
  accepted: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  rejected: 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
};

function formatApplicationDate(ts: unknown): string {
  if (!ts) return 'Recently submitted';
  try {
    if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      return (ts as { toDate: () => Date }).toDate().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
    if (ts instanceof Date) {
      return ts.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    }
  } catch {
    // Ignore formatting fallback
  }
  return 'Submitted';
}

export function TeamApplicationsAdminPanel({
  onNotify,
  onError,
  onCountChange,
}: TeamApplicationsAdminPanelProps) {
  const [applications, setApplications] = useState<TeamApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<TeamApplicationStatus | 'all'>('all');
  const [interestFilter, setInterestFilter] = useState<string>('all');

  const [selectedApp, setSelectedApp] = useState<TeamApplication | null>(null);
  const [editStatus, setEditStatus] = useState<TeamApplicationStatus>('new');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const onCountChangeRef = useRef(onCountChange);
  const onErrorRef = useRef(onError);
  const selectedAppIdRef = useRef<string | null>(null);

  useEffect(() => {
    onCountChangeRef.current = onCountChange;
    onErrorRef.current = onError;
    selectedAppIdRef.current = selectedApp?.id ?? null;
  }, [onCountChange, onError, selectedApp]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadApplications = useCallback(async () => {
    if (mountedRef.current) setLoading(true);
    try {
      const list = await fetchTeamApplicationsAdmin();
      if (!mountedRef.current) return;
      setApplications(list);
      const newCount = list.filter((a) => a.status === 'new').length;
      onCountChangeRef.current?.(newCount, list.length);
      const currentSelectedId = selectedAppIdRef.current;
      if (currentSelectedId) {
        const refreshed = list.find((item) => item.id === currentSelectedId) ?? null;
        setSelectedApp(refreshed);
        if (refreshed) {
          setEditStatus(refreshed.status);
          setEditNotes(refreshed.adminNotes ?? '');
        }
      }
    } catch (err) {
      if (mountedRef.current) onErrorRef.current(err, 'Could not load team applications.');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const filtered = useMemo(
    () =>
      filterTeamApplications(applications, {
        query: searchQuery,
        status: statusFilter,
        interest: interestFilter,
      }),
    [applications, searchQuery, statusFilter, interestFilter],
  );

  const counts = useMemo(() => {
    return {
      total: applications.length,
      newCount: applications.filter((a) => a.status === 'new').length,
      underReview: applications.filter((a) => a.status === 'under_review').length,
      shortlisted: applications.filter((a) => a.status === 'shortlisted').length,
      accepted: applications.filter((a) => a.status === 'accepted').length,
    };
  }, [applications]);

  const openDetail = (app: TeamApplication) => {
    setSelectedApp(app);
    setEditStatus(app.status);
    setEditNotes(app.adminNotes ?? '');
    setConfirmDeleteId(null);
  };

  const handleSaveReview = async () => {
    if (!selectedApp || saving) return;
    setSaving(true);
    try {
      await updateTeamApplicationAdmin(selectedApp.id, {
        status: editStatus,
        adminNotes: editNotes,
      });
      if (!mountedRef.current) return;
      onNotify(`Updated application from ${selectedApp.fullName}.`);
      await loadApplications();
    } catch (err) {
      if (mountedRef.current) onError(err, 'Could not update team application.');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handleDelete = async (applicationId: string, fullName: string) => {
    if (saving) return;
    setSaving(true);
    try {
      await deleteTeamApplicationAdmin(applicationId);
      if (!mountedRef.current) return;
      setConfirmDeleteId(null);
      if (selectedAppIdRef.current === applicationId) {
        setSelectedApp(null);
      }
      onNotify(`Deleted application from ${fullName}.`);
      await loadApplications();
    } catch (err) {
      if (mountedRef.current) onError(err, 'Could not delete team application.');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary Metrics */}
      <GlassCard variant="solid" className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-teal-500" />
              <h2 className="text-lg font-semibold">Voluntary Team Applications</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Review resident and contributor applications submitted via the public Join Our Team form on the About Us page.
            </p>
          </div>
          <Button size="sm" variant="secondary" disabled={loading} onClick={loadApplications}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Total', value: counts.total },
            { label: 'New', value: counts.newCount },
            { label: 'Under Review', value: counts.underReview },
            { label: 'Shortlisted', value: counts.shortlisted },
            { label: 'Accepted', value: counts.accepted },
          ].map((stat) => (
            <div key={stat.label} className="p-3.5 rounded-2xl glass-control space-y-0.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{stat.label}</p>
              <p className="text-xl font-semibold tabular-nums">{stat.value}</p>
            </div>
          ))}
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
          <div className="sm:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <FieldInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, contact, skills, or reason..."
              className="ps-10"
            />
          </div>
          <div className="sm:col-span-3">
            <FieldSelect
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as TeamApplicationStatus | 'all')}
            >
              <option value="all">All Statuses</option>
              {TEAM_APPLICATION_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </FieldSelect>
          </div>
          <div className="sm:col-span-4">
            <FieldSelect
              aria-label="Filter by area of interest"
              value={interestFilter}
              onChange={(e) => setInterestFilter(e.target.value)}
            >
              <option value="all">All Areas of Interest</option>
              {JOIN_AREAS_OF_INTEREST.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </FieldSelect>
          </div>
        </div>
      </GlassCard>

      {/* Applications List */}
      <GlassCard variant="solid" className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">
            Submissions ({filtered.length}
            {filtered.length !== applications.length ? ` of ${applications.length}` : ''})
          </h3>
        </div>

        {loading && applications.length === 0 ? (
          <p className="text-sm text-slate-500">Loading applications...</p>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center rounded-2xl glass-control space-y-2">
            <Inbox className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No team applications match your current filter.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Applications submitted from the public About Us page appear here immediately.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((app) => {
              const statusLabel =
                TEAM_APPLICATION_STATUS_OPTIONS.find((o) => o.value === app.status)?.label ?? app.status;
              return (
                <div
                  key={app.id}
                  className="p-4 rounded-2xl glass-control flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {app.fullName}
                      </p>
                      <span
                        className={`text-[11px] font-medium px-2.5 py-0.5 rounded-lg border ${
                          STATUS_BADGE_CLASS[app.status]
                        }`}
                      >
                        {statusLabel}
                      </span>
                      <span className="text-[11px] px-2 py-0.5 rounded-lg bg-slate-900/5 dark:bg-white/8 text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-teal-500" />
                        {app.livingInGoidhoo ? 'Living in Goidhoo' : 'Not currently in Goidhoo'}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {app.contactNumber}
                      {app.email ? ` · ${app.email}` : ''}
                      {' · '}
                      {formatApplicationDate(app.createdAt)}
                    </p>

                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {app.areasOfInterest.slice(0, 4).map((area) => (
                        <span
                          key={area}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/20"
                        >
                          {area}
                        </span>
                      ))}
                      {app.areasOfInterest.length > 4 && (
                        <span className="text-[11px] text-slate-500">
                          +{app.areasOfInterest.length - 4} more
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button size="sm" variant="secondary" onClick={() => openDetail(app)}>
                      Review Details
                    </Button>
                    {confirmDeleteId === app.id ? (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={saving}
                          onClick={() => handleDelete(app.id, app.fullName)}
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
                        aria-label={`Delete application from ${app.fullName}`}
                        onClick={() => setConfirmDeleteId(app.id)}
                      >
                        <Trash2 className="w-4 h-4 text-rose-500" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>

      {/* Application Detail & Status Modal */}
      {selectedApp && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
            <GlassCard
              variant="solid"
              className="w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5 rounded-3xl"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                    {selectedApp.fullName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Submitted {formatApplicationDate(selectedApp.createdAt)} ·{' '}
                    {selectedApp.livingInGoidhoo
                      ? 'Currently living in Shaviyani Goidhoo'
                      : 'Outside Shaviyani Goidhoo'}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close application details"
                  onClick={() => setSelectedApp(null)}
                  className="p-2 rounded-xl hover:bg-slate-900/10 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Contact & Quick Links */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl glass-control space-y-1">
                  <p className="text-slate-500 dark:text-slate-400 font-medium">Contact Number / WhatsApp</p>
                  <a
                    href={formatTelephoneHref(selectedApp.contactNumber) ?? undefined}
                    className="inline-flex items-center gap-1.5 font-semibold text-teal-600 dark:text-teal-300 hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    {selectedApp.contactNumber}
                  </a>
                </div>
                <div className="p-3 rounded-xl glass-control space-y-1">
                  <p className="text-slate-500 dark:text-slate-400 font-medium">Email</p>
                  {selectedApp.email && sanitizeMailtoHref(selectedApp.email) ? (
                    <a
                      href={sanitizeMailtoHref(selectedApp.email)!}
                      className="inline-flex items-center gap-1.5 font-semibold text-teal-600 dark:text-teal-300 hover:underline break-all"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      {selectedApp.email}
                    </a>
                  ) : (
                    <span className="text-slate-500">{selectedApp.email || 'Not provided'}</span>
                  )}
                </div>
              </div>

              {selectedApp.availability && (
                <div className="p-3 rounded-xl glass-control text-xs space-y-1">
                  <p className="text-slate-500 dark:text-slate-400 font-medium">Availability</p>
                  <p className="text-slate-800 dark:text-slate-200">{selectedApp.availability}</p>
                </div>
              )}

              {selectedApp.portfolioUrl && sanitizeExternalUrl(selectedApp.portfolioUrl) && (
                <div className="p-3 rounded-xl glass-control text-xs space-y-1">
                  <p className="text-slate-500 dark:text-slate-400 font-medium">Portfolio / Social Profile</p>
                  <a
                    href={sanitizeExternalUrl(selectedApp.portfolioUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-teal-600 dark:text-teal-300 hover:underline break-all"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    {selectedApp.portfolioUrl}
                  </a>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Areas of Interest
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedApp.areasOfInterest.map((area) => (
                    <span
                      key={area}
                      className="text-xs px-2.5 py-1 rounded-lg bg-teal-500/12 text-teal-700 dark:text-teal-300 border border-teal-500/25"
                    >
                      {area}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Why do you want to join Visit Shaviyani Goidhoo?
                </p>
                <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line p-3.5 rounded-xl glass-control">
                  {selectedApp.reasonToJoin}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Skills / Relevant Experience
                </p>
                <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-line p-3.5 rounded-xl glass-control">
                  {selectedApp.skillsExperience}
                </p>
              </div>

              <div className="flex flex-wrap gap-3 text-xs text-emerald-700 dark:text-emerald-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Voluntary non-salaried terms acknowledged
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Applicant confirmed accuracy
                </span>
              </div>

              {/* Superadmin Status & Internal Notes */}
              <div className="pt-4 border-t border-slate-900/10 dark:border-white/10 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                      Application Status
                    </label>
                    <FieldSelect
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as TeamApplicationStatus)}
                    >
                      {TEAM_APPLICATION_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </FieldSelect>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                    Internal Superadmin Notes (private)
                  </label>
                  <FieldTextarea
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Record interview follow-up, availability confirmation, or notes..."
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div>
                    {confirmDeleteId === selectedApp.id ? (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={saving}
                          onClick={() => handleDelete(selectedApp.id, selectedApp.fullName)}
                        >
                          Confirm Delete
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmDeleteId(null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(selectedApp.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                        Delete Application
                      </Button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setSelectedApp(null)}>
                      Close
                    </Button>
                    <Button size="sm" disabled={saving} onClick={handleSaveReview}>
                      {saving ? 'Saving...' : 'Save Review'}
                    </Button>
                  </div>
                </div>
              </div>
            </GlassCard>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
