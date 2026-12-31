import { useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  Check,
  Edit3,
  History,
  Lock,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  assignOrUpdateStaffMemberAdmin,
  deleteCustomStaffRoleAdmin,
  removeStaffPrivilegesAdmin,
  saveCustomStaffRoleAdmin,
  setStaffAccessStatusAdmin,
} from '../services/firestoreService';
import type {
  AuditLogEntry,
  PermissionLevel,
  PermissionMatrix,
  PermissionModule,
  StaffActivityLog,
  StaffMembership,
  StaffRoleDefinition,
  UserProfile,
} from '../types/vsg';
import {
  ALL_PERMISSION_LEVELS,
  PERMISSION_MODULES,
  filterStaffMemberships,
  formatPermissionSummary,
  mergeRolePermissions,
  normalizePermissionMatrix,
  searchCandidateUsersForStaff,
} from '../utils/staffPermissions';
import { sanitizeExternalUrl } from '../utils/vsgLogic';
import { Button, FieldInput, FieldSelect, FieldTextarea, GlassCard } from './ui/GlassPrimitives';

interface StaffManagementPanelProps {
  currentUser: { uid: string; email: string; displayName: string };
  users: UserProfile[];
  staffMemberships: StaffMembership[];
  staffRoles: StaffRoleDefinition[];
  auditLogs: AuditLogEntry[];
  activityLogs: StaffActivityLog[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

function formatFirestoreDate(val: unknown): string {
  if (!val) return '—';
  try {
    if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
      return (val as { toDate: () => Date }).toDate().toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
    if (typeof val === 'object' && val !== null && 'seconds' in val) {
      return new Date(Number((val as { seconds: number }).seconds) * 1000).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    }
    if (typeof val === 'string' || typeof val === 'number') {
      const d = new Date(val);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
      }
    }
  } catch {
    return '—';
  }
  return '—';
}

function formatFirestoreDateTime(val: unknown): string {
  if (!val) return '—';
  try {
    if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
      return (val as { toDate: () => Date }).toDate().toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    if (typeof val === 'object' && val !== null && 'seconds' in val) {
      return new Date(Number((val as { seconds: number }).seconds) * 1000).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  } catch {
    return '—';
  }
  return '—';
}

function AvatarBadge({ name, photoURL }: { name: string; photoURL?: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'U';

  const safePhoto = sanitizeExternalUrl(photoURL);
  if (safePhoto) {
    return (
      <img
        src={safePhoto}
        alt={name}
        className="w-9 h-9 rounded-full object-cover border border-white/25 shrink-0"
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <div className="w-9 h-9 rounded-full bg-teal-500/20 border border-teal-500/35 text-teal-600 dark:text-teal-300 text-xs font-semibold flex items-center justify-center shrink-0">
      {initials}
    </div>
  );
}

export function StaffManagementPanel({
  currentUser,
  users,
  staffMemberships,
  staffRoles,
  auditLogs,
  activityLogs,
  onRefresh,
  onNotify,
  onError,
}: StaffManagementPanelProps) {
  const [subView, setSubView] = useState<'directory' | 'roles' | 'audit'>('directory');
  const [staffSearch, setStaffSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [busy, setBusy] = useState(false);

  // Add Staff (Select Existing User) modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState<UserProfile | null>(null);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>(['editor']);
  const [draftPermissions, setDraftPermissions] = useState<PermissionMatrix>(() =>
    mergeRolePermissions(staffRoles, ['editor']),
  );
  const [appointmentNotes, setAppointmentNotes] = useState('');

  // Edit Role / Permissions / View Profile / Confirm Remove modal state
  const [editingMember, setEditingMember] = useState<StaffMembership | null>(null);
  const [editMode, setEditMode] = useState<'role' | 'permissions' | 'profile'>('profile');
  const [editRoleIds, setEditRoleIds] = useState<string[]>([]);
  const [editPermissions, setEditPermissions] = useState<PermissionMatrix>({});
  const [editNotes, setEditNotes] = useState('');
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);

  // Custom role modal/form state
  const [customRoleEditingId, setCustomRoleEditingId] = useState<string | undefined>(undefined);
  const [customRoleName, setCustomRoleName] = useState('');
  const [customRoleDesc, setCustomRoleDesc] = useState('');
  const [customRolePerms, setCustomRolePerms] = useState<PermissionMatrix>({
    news: ['view', 'create', 'edit'],
  });

  const userMap = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);
  const existingStaffUidSet = useMemo(
    () => new Set(staffMemberships.map((s) => s.uid)),
    [staffMemberships],
  );

  const candidateUsers = useMemo(
    () => searchCandidateUsersForStaff(users, existingStaffUidSet, userSearchQuery),
    [users, existingStaffUidSet, userSearchQuery],
  );

  const filteredStaff = useMemo(
    () => filterStaffMemberships(staffMemberships, staffSearch, statusFilter),
    [staffMemberships, staffSearch, statusFilter],
  );

  const toggleMatrixPermission = (
    setter: (fn: (prev: PermissionMatrix) => PermissionMatrix) => void,
    mod: PermissionModule,
    lvl: PermissionLevel,
  ) => {
    if (mod === 'staff') return;
    setter((prev) => {
      const current = new Set<PermissionLevel>(prev[mod] ?? []);
      if (current.has(lvl)) {
        current.delete(lvl);
      } else {
        current.add(lvl);
        if (lvl !== 'view') current.add('view');
      }
      const next = { ...prev };
      if (current.size === 0) {
        delete next[mod];
      } else {
        next[mod] = Array.from(current);
      }
      return next;
    });
  };

  const openAddStaffFlow = () => {
    setSelectedCandidate(null);
    setUserSearchQuery('');
    const defaultRole = staffRoles.find((r) => r.id === 'editor') ?? staffRoles[0];
    const initialRoleIds = defaultRole ? [defaultRole.id] : [];
    setSelectedRoleIds(initialRoleIds);
    setDraftPermissions(mergeRolePermissions(staffRoles, initialRoleIds));
    setAppointmentNotes('');
    setAddModalOpen(true);
  };

  const handleToggleAddRole = (roleId: string) => {
    setSelectedRoleIds((prev) => {
      const next = prev.includes(roleId)
        ? prev.filter((id) => id !== roleId)
        : [...prev, roleId];
      setDraftPermissions(mergeRolePermissions(staffRoles, next));
      return next;
    });
  };

  const handleConfirmAppointStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!selectedCandidate) {
      onError(new Error('Please select an existing registered user first.'), 'Select a user.');
      return;
    }
    if (selectedRoleIds.length === 0) {
      onError(new Error('Please assign at least one staff role.'), 'Assign a role.');
      return;
    }
    setBusy(true);
    try {
      const roleMap = new Map(staffRoles.map((r) => [r.id, r]));
      const roleNames = selectedRoleIds.map((id) => roleMap.get(id)?.name ?? id);
      await assignOrUpdateStaffMemberAdmin({
        targetUser: selectedCandidate,
        roleIds: selectedRoleIds,
        roleNames,
        permissions: normalizePermissionMatrix(draftPermissions),
        notes: appointmentNotes,
        actor: { uid: currentUser.uid, email: currentUser.email },
        auditAction: 'staff_appointed',
      });
      setAddModalOpen(false);
      await onRefresh();
      onNotify(`Promoted ${selectedCandidate.displayName} to ${roleNames.join(', ')}.`);
    } catch (err) {
      onError(err, 'Could not appoint staff member.');
    } finally {
      setBusy(false);
    }
  };

  const openMemberDrawer = (member: StaffMembership, mode: 'profile' | 'role' | 'permissions') => {
    setEditingMember(member);
    setEditMode(mode);
    setEditRoleIds(member.roleIds.length > 0 ? member.roleIds : [member.primaryRoleKey]);
    setEditPermissions(normalizePermissionMatrix(member.permissions));
    setEditNotes(member.notes ?? '');
  };

  const handleSaveMemberUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMember || busy) return;
    if (editRoleIds.length === 0) {
      onError(new Error('Select at least one role.'), 'Select a role.');
      return;
    }
    setBusy(true);
    try {
      const existingProfile = userMap.get(editingMember.uid);
      const targetUser: UserProfile = existingProfile ?? {
        id: editingMember.uid,
        uid: editingMember.uid,
        displayName: editingMember.displayName,
        email: editingMember.email,
        photoURL: editingMember.photoURL,
        preferredLanguage: 'en',
        role: 'resident',
        status: 'active',
      };
      const roleMap = new Map(staffRoles.map((r) => [r.id, r]));
      const roleNames = editRoleIds.map((id) => roleMap.get(id)?.name ?? id);

      await assignOrUpdateStaffMemberAdmin({
        targetUser,
        roleIds: editRoleIds,
        roleNames,
        permissions: normalizePermissionMatrix(editPermissions),
        notes: editNotes,
        actor: { uid: currentUser.uid, email: currentUser.email },
        auditAction: editMode === 'role' ? 'staff_role_changed' : 'staff_permissions_changed',
      });
      setEditingMember(null);
      await onRefresh();
      onNotify(`Updated staff permissions for ${editingMember.displayName}.`);
    } catch (err) {
      onError(err, 'Could not update staff member.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCustomRole = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const saved = await saveCustomStaffRoleAdmin(
        {
          id: customRoleEditingId,
          name: customRoleName,
          description: customRoleDesc,
          permissions: customRolePerms,
        },
        { uid: currentUser.uid, email: currentUser.email },
      );
      setCustomRoleEditingId(undefined);
      setCustomRoleName('');
      setCustomRoleDesc('');
      setCustomRolePerms({ news: ['view', 'create', 'edit'] });
      await onRefresh();
      onNotify(`Saved custom role "${saved.name}".`);
    } catch (err) {
      onError(err, 'Could not save custom staff role.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <GlassCard variant="solid" className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-teal-500" />
              <h2 className="text-lg font-semibold">Staff Management & User-to-Editor Promotion</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Promote existing registered VSG Connect users into staff roles with database-enforced granular permissions. Accounts keep their email, profile, and personal history intact.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="primary" onClick={openAddStaffFlow}>
              <UserPlus className="w-4 h-4" />
              Add Staff
            </Button>
          </div>
        </div>

        {/* Sub-Navigation Pills */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-900/10 dark:border-white/10">
          {(
            [
              { id: 'directory', label: `Staff Directory (${staffMemberships.length})`, icon: Users },
              { id: 'roles', label: `Roles & Custom Templates (${staffRoles.length})`, icon: ShieldCheck },
              { id: 'audit', label: `Audit & Activity Logs (${auditLogs.length + activityLogs.length})`, icon: History },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubView(item.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-500 text-white shadow-sm'
                    : 'glass-control text-slate-700 dark:text-slate-300 hover:border-teal-500/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </GlassCard>

      {/* Sub-View 1: Searchable Staff Table */}
      {subView === 'directory' && (
        <GlassCard variant="solid" className="p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <FieldInput
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                placeholder="Search staff by name, email, or assigned role..."
                className="ps-10"
              />
            </div>
            <div className="flex items-center gap-2">
              <FieldSelect
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
                className="min-w-[150px]"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="suspended">Suspended Only</option>
              </FieldSelect>
            </div>
          </div>

          {filteredStaff.length === 0 ? (
            <div className="p-8 text-center rounded-2xl glass-control space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {staffMemberships.length === 0
                  ? 'No staff members appointed yet.'
                  : 'No staff members match your search criteria.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click &ldquo;Add Staff&rdquo; above and select an existing registered user to promote them to an Editor, Moderator, or custom role.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-900/10 dark:border-white/10">
                  <tr>
                    <th className="py-2.5 pe-4">Staff Member</th>
                    <th className="py-2.5 pe-4">Email</th>
                    <th className="py-2.5 pe-4">Assigned Role(s)</th>
                    <th className="py-2.5 pe-4">Status</th>
                    <th className="py-2.5 pe-4">Appointed</th>
                    <th className="py-2.5 pe-4">Last Active</th>
                    <th className="py-2.5 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/10 dark:divide-white/10">
                  {filteredStaff.map((m) => {
                    const userRec = userMap.get(m.uid);
                    const lastActive = m.lastActiveAt ?? userRec?.lastActiveAt;
                    const confirmRemoving = confirmRemoveUid === m.uid;
                    return (
                      <tr key={m.uid} className="align-middle">
                        <td className="py-3 pe-4">
                          <div className="flex items-center gap-2.5 min-w-[160px]">
                            <AvatarBadge name={m.displayName} photoURL={m.photoURL || userRec?.photoURL} />
                            <div>
                              <p className="font-medium text-slate-900 dark:text-slate-100 leading-tight">
                                {m.displayName}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatPermissionSummary(m.permissions).length} permitted module(s)
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pe-4 text-xs text-slate-600 dark:text-slate-300">
                          {m.email}
                        </td>
                        <td className="py-3 pe-4">
                          <div className="flex flex-wrap gap-1.5">
                            {(m.roleNames.length > 0 ? m.roleNames : [m.primaryRoleName]).map((rName) => (
                              <span
                                key={rName}
                                className="px-2 py-0.5 rounded-lg text-[11px] font-medium bg-teal-500/12 text-teal-700 dark:text-teal-300 border border-teal-500/25"
                              >
                                {rName}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 pe-4">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap">
                            <span
                              aria-hidden="true"
                              className={`w-1.5 h-1.5 rounded-sm shrink-0 ${
                                m.status === 'active' ? 'bg-emerald-500' : 'bg-rose-500'
                              }`}
                            />
                            <span
                              className={
                                m.status === 'active'
                                  ? 'text-emerald-600 dark:text-emerald-300'
                                  : 'text-rose-600 dark:text-rose-300'
                              }
                            >
                              {m.status === 'active' ? 'Active' : 'Suspended'}
                            </span>
                          </span>
                        </td>
                        <td className="py-3 pe-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatFirestoreDate(m.appointedAt)}
                        </td>
                        <td className="py-3 pe-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatFirestoreDateTime(lastActive)}
                        </td>
                        <td className="py-3 text-end">
                          {!confirmRemoving ? (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openMemberDrawer(m, 'profile')}
                              >
                                View Profile
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => openMemberDrawer(m, 'role')}
                              >
                                Change Role
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => openMemberDrawer(m, 'permissions')}
                              >
                                Edit Permissions
                              </Button>
                              {m.status === 'active' ? (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await setStaffAccessStatusAdmin(m, 'suspended', {
                                        uid: currentUser.uid,
                                        email: currentUser.email,
                                      });
                                      await onRefresh();
                                      onNotify(`Suspended staff access for ${m.displayName}.`);
                                    } catch (err) {
                                      onError(err, 'Could not suspend staff access.');
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                >
                                  Suspend
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    try {
                                      await setStaffAccessStatusAdmin(m, 'active', {
                                        uid: currentUser.uid,
                                        email: currentUser.email,
                                      });
                                      await onRefresh();
                                      onNotify(`Reactivated staff access for ${m.displayName}.`);
                                    } catch (err) {
                                      onError(err, 'Could not reactivate staff access.');
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                >
                                  Reactivate
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setConfirmRemoveUid(m.uid)}
                              >
                                <UserMinus className="w-3.5 h-3.5 text-rose-500" />
                                Remove Staff
                              </Button>
                            </div>
                          ) : (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <span className="text-[11px] text-amber-600 dark:text-amber-300">
                                Keeps personal account:
                              </span>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await removeStaffPrivilegesAdmin(m, {
                                      uid: currentUser.uid,
                                      email: currentUser.email,
                                    });
                                    setConfirmRemoveUid(null);
                                    await onRefresh();
                                    onNotify(`Removed staff privileges for ${m.displayName}; registered account kept intact.`);
                                  } catch (err) {
                                    onError(err, 'Could not remove staff privileges.');
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                Confirm Remove
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setConfirmRemoveUid(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>
      )}

      {/* Sub-View 2: Built-In & Custom Roles Builder */}
      {subView === 'roles' && (
        <div className="space-y-6">
          <GlassCard variant="solid" className="p-6 space-y-4">
            <h3 className="text-base font-semibold">
              {customRoleEditingId ? 'Edit Custom Staff Role' : 'Create Custom Staff Role'}
            </h3>
            <form onSubmit={handleSaveCustomRole} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FieldInput
                  value={customRoleName}
                  onChange={(e) => setCustomRoleName(e.target.value)}
                  placeholder="Custom Role Name (e.g. Festival Coordinator)"
                  required
                />
                <FieldInput
                  value={customRoleDesc}
                  onChange={(e) => setCustomRoleDesc(e.target.value)}
                  placeholder="Short role description..."
                  required
                />
              </div>

              <PermissionMatrixEditor
                matrix={customRolePerms}
                onToggle={(mod, lvl) => toggleMatrixPermission(setCustomRolePerms, mod, lvl)}
              />

              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" disabled={busy}>
                  <Plus className="w-3.5 h-3.5" />
                  {customRoleEditingId ? 'Save Custom Role' : 'Create Custom Role'}
                </Button>
                {customRoleEditingId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setCustomRoleEditingId(undefined);
                      setCustomRoleName('');
                      setCustomRoleDesc('');
                      setCustomRolePerms({ news: ['view', 'create', 'edit'] });
                    }}
                  >
                    Cancel Edit
                  </Button>
                )}
              </div>
            </form>
          </GlassCard>

          <GlassCard variant="solid" className="p-6 space-y-3">
            <h3 className="text-base font-semibold">Configured Staff Roles ({staffRoles.length})</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {staffRoles.map((role) => (
                <div key={role.id} className="p-4 rounded-2xl glass-control space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold">{role.name}</p>
                        <span className="text-[10px] px-2 py-0.5 rounded-full border border-slate-500/25 text-slate-500 dark:text-slate-400">
                          {role.isSystem ? 'Built-in' : 'Custom'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        {role.description}
                      </p>
                    </div>
                    {!role.isSystem && (
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setCustomRoleEditingId(role.id);
                            setCustomRoleName(role.name);
                            setCustomRoleDesc(role.description);
                            setCustomRolePerms(normalizePermissionMatrix(role.permissions));
                          }}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={async () => {
                            if (busy) return;
                            setBusy(true);
                            try {
                              await deleteCustomStaffRoleAdmin(role.id, role.name, {
                                uid: currentUser.uid,
                                email: currentUser.email,
                              });
                              await onRefresh();
                              onNotify(`Deleted custom role "${role.name}".`);
                            } catch (err) {
                              onError(err, 'Could not delete custom role.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          <X className="w-3.5 h-3.5 text-rose-500" />
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {formatPermissionSummary(role.permissions).map((line) => (
                      <span
                        key={line}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-slate-900/5 dark:bg-white/8 text-slate-600 dark:text-slate-300"
                      >
                        {line}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      )}

      {/* Sub-View 3: Audit & Activity Logs */}
      {subView === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <GlassCard variant="solid" className="p-6 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-teal-500" />
              <h3 className="text-base font-semibold">Governance & Role Audit Log ({auditLogs.length})</h3>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No governance events recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pe-1">
                {auditLogs.map((log) => (
                  <div key={log.id} className="p-3 rounded-xl glass-control space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-teal-600 dark:text-teal-300">
                        {log.action.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatFirestoreDateTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {log.summary}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      By {log.actorEmail}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard variant="solid" className="p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-teal-500" />
              <h3 className="text-base font-semibold">Staff Activity Feed ({activityLogs.length})</h3>
            </div>
            {activityLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No staff operational activity recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pe-1">
                {activityLogs.map((act) => (
                  <div key={act.id} className="p-3 rounded-xl glass-control space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-sky-600 dark:text-sky-300">
                        {act.module} · {act.action}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatFirestoreDateTime(act.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {act.summary}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {act.staffName} ({act.staffEmail})
                    </p>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* Modal: Promote Existing Registered User to Staff */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-lg p-4 overflow-y-auto flex items-center justify-center">
          <div className="glass-panel-strong liquid-specular w-full max-w-4xl max-h-[90svh] overflow-y-auto no-scrollbar my-4 rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10">
              <div>
                <h3 className="text-lg font-semibold">Add Staff — Select Existing Registered User</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Promote an existing VSG Connect user without creating duplicate accounts or altering their personal login credentials.
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setAddModalOpen(false)}>
                <X className="w-4 h-4" />
              </Button>
            </div>

            <form onSubmit={handleConfirmAppointStaff} className="space-y-5">
              {/* Step 1: Search & Select Existing User */}
              <div className="space-y-2.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-teal-600 dark:text-teal-300 block">
                  1. Select Existing User
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <FieldInput
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    placeholder="Search registered users by full name or email address..."
                    className="ps-10"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 p-1">
                  {candidateUsers.length === 0 ? (
                    <p className="text-xs text-slate-500 col-span-2 p-3 rounded-xl glass-control">
                      No eligible non-staff users matched your search. Users must register/sign in with Google first before promotion.
                    </p>
                  ) : (
                    candidateUsers.map((u) => {
                      const picked = selectedCandidate?.uid === u.uid;
                      return (
                        <button
                          key={u.uid}
                          type="button"
                          onClick={() => setSelectedCandidate(u)}
                          className={`p-3 rounded-xl text-start flex items-center gap-3 transition-all cursor-pointer ${
                            picked
                              ? 'bg-teal-500/15 border border-teal-500/50'
                              : 'glass-control hover:border-teal-500/35'
                          }`}
                        >
                          <AvatarBadge name={u.displayName} photoURL={u.photoURL} />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium truncate">{u.displayName}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {u.email}
                            </p>
                          </div>
                          {picked && <Check className="w-4 h-4 text-teal-500 shrink-0" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Step 2: Assign Staff Role(s) */}
              <div className="space-y-2.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-teal-600 dark:text-teal-300 block">
                  2. Assign Staff Role(s) (Multi-role supported)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {staffRoles.map((r) => {
                    const checked = selectedRoleIds.includes(r.id);
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleToggleAddRole(r.id)}
                        className={`p-3 rounded-xl text-start border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-teal-500/15 border-teal-500/50 text-slate-900 dark:text-white'
                            : 'glass-control border-transparent text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold">{r.name}</span>
                          <input type="checkbox" readOnly checked={checked} />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                          {r.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Granular Permissions */}
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-teal-600 dark:text-teal-300 block">
                  3. Configure Granular Permissions
                </label>
                <PermissionMatrixEditor
                  matrix={draftPermissions}
                  onToggle={(mod, lvl) => toggleMatrixPermission(setDraftPermissions, mod, lvl)}
                />
              </div>

              <FieldTextarea
                rows={2}
                value={appointmentNotes}
                onChange={(e) => setAppointmentNotes(e.target.value)}
                placeholder="Optional internal appointment notes (visible to Superadmins only)..."
              />

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-900/10 dark:border-white/10">
                <Button type="button" size="sm" variant="ghost" onClick={() => setAddModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={busy || !selectedCandidate}>
                  <UserCheck className="w-4 h-4" />
                  Confirm Staff Appointment
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: View Profile / Change Role / Edit Permissions */}
      {editingMember && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-lg p-4 overflow-y-auto flex items-center justify-center">
          <div className="glass-panel-strong liquid-specular w-full max-w-4xl max-h-[90svh] overflow-y-auto no-scrollbar my-4 rounded-3xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-900/10 dark:border-white/10">
              <div className="flex items-center gap-3">
                <AvatarBadge
                  name={editingMember.displayName}
                  photoURL={editingMember.photoURL || userMap.get(editingMember.uid)?.photoURL}
                />
                <div>
                  <h3 className="text-lg font-semibold">{editingMember.displayName}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {editingMember.email} · Appointed by {editingMember.appointedByEmail}
                  </p>
                </div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setEditingMember(null)}>
                <X className="w-4 h-4" />
              </Button>
            </div>

            {editMode === 'profile' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl glass-control">
                    <span className="text-slate-500 block">Account Status</span>
                    <span className="font-semibold capitalize">{editingMember.status}</span>
                  </div>
                  <div className="p-3 rounded-xl glass-control">
                    <span className="text-slate-500 block">Date Appointed</span>
                    <span className="font-semibold">{formatFirestoreDate(editingMember.appointedAt)}</span>
                  </div>
                  <div className="p-3 rounded-xl glass-control">
                    <span className="text-slate-500 block">Last Active</span>
                    <span className="font-semibold">
                      {formatFirestoreDateTime(editingMember.lastActiveAt ?? userMap.get(editingMember.uid)?.lastActiveAt)}
                    </span>
                  </div>
                </div>
                {userMap.get(editingMember.uid)?.bio && (
                  <div className="p-3 rounded-xl glass-control text-xs">
                    <span className="text-slate-500 block mb-1">Registered Bio</span>
                    <p>{userMap.get(editingMember.uid)?.bio}</p>
                  </div>
                )}
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold">Effective Module Permissions</p>
                  <div className="flex flex-wrap gap-1.5">
                    {formatPermissionSummary(editingMember.permissions).map((line) => (
                      <span
                        key={line}
                        className="text-xs px-2.5 py-1 rounded-lg glass-control text-slate-700 dark:text-slate-200"
                      >
                        {line}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditMode('role')}>
                    Change Role
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditMode('permissions')}>
                    Edit Granular Permissions
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveMemberUpdate} className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-semibold uppercase tracking-wider text-teal-600 dark:text-teal-300 block">
                    Assigned Staff Role(s)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {staffRoles.map((r) => {
                      const checked = editRoleIds.includes(r.id);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setEditRoleIds((prev) => {
                              const next = prev.includes(r.id)
                                ? prev.filter((id) => id !== r.id)
                                : [...prev, r.id];
                              if (editMode === 'role') {
                                setEditPermissions(mergeRolePermissions(staffRoles, next));
                              }
                              return next;
                            });
                          }}
                          className={`p-2.5 rounded-xl text-start border transition-colors cursor-pointer ${
                            checked
                              ? 'bg-teal-500/15 border-teal-500/50'
                              : 'glass-control border-transparent'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                            <span>{r.name}</span>
                            <input type="checkbox" readOnly checked={checked} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wider text-teal-600 dark:text-teal-300">
                      Granular Permission Matrix
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditPermissions(mergeRolePermissions(staffRoles, editRoleIds))}
                    >
                      Apply Selected Role Defaults
                    </Button>
                  </div>
                  <PermissionMatrixEditor
                    matrix={editPermissions}
                    onToggle={(mod, lvl) => toggleMatrixPermission(setEditPermissions, mod, lvl)}
                  />
                </div>

                <FieldTextarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Optional staff notes..."
                />

                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditingMember(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={busy}>
                    Save Staff Changes
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PermissionMatrixEditor({
  matrix,
  onToggle,
}: {
  matrix: PermissionMatrix;
  onToggle: (mod: PermissionModule, lvl: PermissionLevel) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-900/10 dark:border-white/10">
      <table className="w-full text-xs text-left">
        <thead className="bg-slate-900/5 dark:bg-white/5 text-slate-600 dark:text-slate-300">
          <tr>
            <th className="py-2.5 px-3">Website Area / Module</th>
            {ALL_PERMISSION_LEVELS.map((lvl) => (
              <th key={lvl} className="py-2.5 px-2 text-center capitalize">
                {lvl}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-900/10 dark:divide-white/10">
          {PERMISSION_MODULES.map((mod) => {
            const isStaffGovernance = mod.key === 'staff';
            const activeLevels = matrix[mod.key] ?? [];
            return (
              <tr key={mod.key} className="hover:bg-slate-900/3 dark:hover:bg-white/3">
                <td className="py-2 px-3">
                  <p className="font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    {mod.label}
                    {isStaffGovernance && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-500">
                        <Lock className="w-2.5 h-2.5" /> Superadmin Only
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{mod.description}</p>
                </td>
                {ALL_PERMISSION_LEVELS.map((lvl) => (
                  <td key={lvl} className="py-2 px-2 text-center">
                    <input
                      type="checkbox"
                      disabled={isStaffGovernance}
                      checked={!isStaffGovernance && activeLevels.includes(lvl)}
                      onChange={() => onToggle(mod.key, lvl)}
                      aria-label={`${mod.label} ${lvl}`}
                      className="h-4 w-4 accent-teal-500 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
