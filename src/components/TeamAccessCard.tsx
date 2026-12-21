import { useCallback, useEffect, useMemo, useState } from 'react';
import { LoadingState } from './ui/primitives';
import {
  ACCESS_SECTION_GROUPS,
  OPERATIONS_SECTION_IDS,
  displaySectionIds,
  isSectionGrantOn,
  toggleSectionGrant,
  inviteAppUser,
  listPendingSupervisorCodes,
  ownerSetPendingSections,
  ownerSetManager,
  ownerSetUsername,
  rejectSupervisorRequest,
  renewSupervisorActivationCode,
  isOwnerEmail,
  OWNER_EMAIL,
  listAppUsers,
  removeAppUser,
  saveAppUser,
  sectionLabel,
  type AppUserRow,
} from '../services/accessControl';
import { Check, Mail, Plus, Power, RefreshCw, Trash2, X } from 'lucide-react';
import type { PendingSupervisorCode } from '../services/accessControl';
import { activationCodeSecondsLeft, formatCountdown } from '../utils/supervisorUsername';
import ConfirmModal from './ConfirmModal';
import { useAccess } from '../context/AccessContext';

/**
 * «الإيميل + الشاشات اللي تفتح».
 *
 * One row per email, one tick per screen. Nothing here mentions roles: the
 * screen he sees is the email and the screens, and nothing else.
 */

interface Draft {
  email: string;
  username: string;
  sections: string[];
  isNew: boolean;
  isManager: boolean;
}

const OWNER_PLACEHOLDER: AppUserRow = {
  email: '',
  role: 'admin',
  sections: [],
  active: true,
  user_id: null,
  display_name: null,
  note: null,
};

function statusOf(row: AppUserRow): { label: string; tone: string } {
  if (row.approval_status === 'pending') return { label: 'بانتظار الموافقة', tone: 'bg-amber-50 text-slate-700 border-amber-200' };
  if (row.approval_status === 'rejected') return { label: 'مرفوض', tone: 'bg-canvas text-slate-800 border-line' };
  if (!row.active) return { label: 'موقوف', tone: 'bg-canvas text-slate-800 border-line' };
  if (!row.user_id) return { label: 'لسه ما دخلش', tone: 'bg-amber-50 text-slate-700 border-amber-200' };
  return { label: 'مفعّل', tone: 'bg-canvas text-slate-800 border-line' };
}

function SectionPicker({
  selected,
  onToggle,
}: {
  selected: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="space-y-3">
      {ACCESS_SECTION_GROUPS.map((group) => (
        <div key={group.title}>
          <div className="text-[11px] font-bold text-slate-400 mb-1.5">{group.title}</div>
          <div className="grid grid-cols-1 gap-1.5 min-[480px]:grid-cols-2 lg:grid-cols-3">
            {group.sections
              .filter((section) => section.id === 'universities' || !OPERATIONS_SECTION_IDS.includes(section.id))
              .map((section) => {
              const on = isSectionGrantOn(selected, section.id);
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => onToggle(section.id)}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-semibold text-right transition cursor-pointer ${
                    on
                      ? 'bg-brand-800 text-white border-brand-700'
                      : 'bg-white text-slate-600 border-line hover:border-slate-400'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      on ? 'bg-white/20 border-white/40' : 'border-slate-300'
                    }`}
                  >
                    {on && <Check className="w-3 h-3" />}
                  </span>
                  <span className="min-w-0 break-words">{section.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function TeamAccessCard() {
  const access = useAccess();
  const isOwner = isOwnerEmail(access.email);
  const [rows, setRows] = useState<AppUserRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [busyEmail, setBusyEmail] = useState('');
  const [pendingDelete, setPendingDelete] = useState<AppUserRow | null>(null);
  const [pendingReject, setPendingReject] = useState<AppUserRow | null>(null);
  const [pendingCodes, setPendingCodes] = useState<PendingSupervisorCode[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadCodes = useCallback(async () => {
    if (!isOwner) {
      setPendingCodes([]);
      return;
    }
    const result = await listPendingSupervisorCodes();
    if (result.ok) setPendingCodes(result.rows);
  }, [isOwner]);

  const load = useCallback(async () => {
    setIsLoading(true);
    const result = await listAppUsers();
    setRows(result.rows);
    setLoadError(result.ok ? '' : result.message);
    setIsLoading(false);
    await loadCodes();
  }, [loadCodes]);

  useEffect(() => {
    void load();
  }, [load]);

  // Owner watching pending requests: tick the countdown every second and
  // refresh the codes periodically so a new request appears on its own.
  useEffect(() => {
    if (!isOwner) return;
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    const refresh = window.setInterval(() => void loadCodes(), 10000);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(refresh);
    };
  }, [isOwner, loadCodes]);

  const ownerRow = useMemo(() => rows.find((row) => isOwnerEmail(row.email)) || null, [rows]);
  const pendingRows = useMemo(
    () => rows.filter((row) => row.approval_status === 'pending'),
    [rows]
  );
  const otherRows = useMemo(
    () => rows.filter((row) => !isOwnerEmail(row.email) && row.approval_status !== 'pending'),
    [rows]
  );

  const flash = (tone: 'ok' | 'bad', text: string) => {
    setNotice({ tone, text });
    window.setTimeout(() => setNotice(null), 4000);
  };

  const startNew = () => {
    setDraft({ email: '', username: '', sections: [], isNew: true, isManager: false });
    setNotice(null);
  };

  const startEdit = (row: AppUserRow) => {
    setDraft({ email: row.email, username: row.username || '', sections: [...(row.sections || [])], isNew: false, isManager: row.role === 'manager' });
    setNotice(null);
  };

  const toggleSection = (id: string) => {
    setDraft((current) => {
      if (!current) return current;
      return { ...current, sections: toggleSectionGrant(current.sections, id) };
    });
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    if (!draft.isNew && draft.username.trim()) {
      const named = await ownerSetUsername(draft.email, draft.username);
      if (!named.ok) {
        setSaving(false);
        flash('bad', named.message);
        return;
      }
    }
    const result = await saveAppUser({ email: draft.email, sections: draft.isManager ? [] : draft.sections });
    if (result.ok && isOwner && !draft.isNew) {
      const mgr = await ownerSetManager(draft.email, draft.isManager);
      if (!mgr.ok) { setSaving(false); flash('bad', mgr.message); return; }
    }
    setSaving(false);
    if (!result.ok) {
      flash('bad', result.message);
      return;
    }
    setDraft(null);
    flash('ok', 'تم الحفظ.');
    await load();
  };

  const handleInvite = async (email: string) => {
    setBusyEmail(email);
    const result = await inviteAppUser(email);
    setBusyEmail('');
    flash(result.ok ? 'ok' : 'bad', result.message);
  };

  const handleToggleActive = async (row: AppUserRow) => {
    setBusyEmail(row.email);
    const result = await saveAppUser({
      email: row.email,
      sections: row.sections || [],
      active: !row.active,
    });
    setBusyEmail('');
    if (!result.ok) {
      flash('bad', result.message);
      return;
    }
    flash('ok', row.active ? 'تم إيقاف الحساب.' : 'تم تشغيل الحساب.');
    await load();
  };

  const handlePendingSection = async (row: AppUserRow, id: string) => {
    const current = row.sections || [];
    const next = toggleSectionGrant(current, id);
    setRows((rowsNow) => rowsNow.map((r) => (r.email === row.email ? { ...r, sections: next } : r)));
    const result = await ownerSetPendingSections(row.email, next);
    if (!result.ok) {
      flash('bad', result.message);
      await load();
    }
  };

  const handleReject = async (row: AppUserRow) => {
    setBusyEmail(row.email);
    const result = await rejectSupervisorRequest(row.email);
    setBusyEmail('');
    setPendingReject(null);
    flash(result.ok ? 'ok' : 'bad', result.message);
    if (result.ok) await load();
  };

  const handleRenewCode = async (row: AppUserRow) => {
    setBusyEmail(row.email);
    const result = await renewSupervisorActivationCode(row.email);
    setBusyEmail('');
    flash(result.ok ? 'ok' : 'bad', result.message);
    if (result.ok) await loadCodes();
  };

  const handleDelete = async (row: AppUserRow) => {
    setBusyEmail(row.email);
    const result = await removeAppUser(row.email);
    setBusyEmail('');
    setPendingDelete(null);
    if (!result.ok) {
      flash('bad', result.message);
      return;
    }
    flash('ok', 'تم الحذف.');
    await load();
  };

  const renderRow = (row: AppUserRow, isOwner: boolean) => {
    const status = statusOf(row);
    const sections = row.sections || [];
    return (
      <div
        key={row.email}
        className="flex flex-col sm:flex-row sm:items-center gap-3 px-3.5 py-3 rounded-xl border border-line bg-white"
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            {row.username ? (
              <span className="text-sm font-bold text-ink truncate" dir="ltr">{row.username}</span>
            ) : (
              <>
                {row.display_name ? (
                  <span className="text-sm font-bold text-ink truncate">{row.display_name}</span>
                ) : null}
                <span className="min-w-0 break-all text-sm font-bold text-ink" dir="ltr">
                  {row.email}
                </span>
              </>
            )}
            <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded border ${status.tone}`}>
              {status.label}
            </span>
            {isOwner && (
              <span className="text-[11px] font-bold px-1.5 py-0.5 rounded border border-line bg-canvas text-slate-600">
                صاحب المنظومة
              </span>
            )}
            {row.role === 'manager' && (
              <span className="text-[11px] font-bold px-1.5 py-0.5 rounded border border-line bg-canvas text-slate-600">
                مدير
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {isOwner ? (
              <span className="text-[11px] font-semibold text-slate-500">كل الشاشات</span>
            ) : sections.length === 0 ? (
              <span className="text-[11px] font-semibold text-slate-400">مفيش شاشات مفتوحة</span>
            ) : (
              displaySectionIds(sections).map((id) => (
                <span
                  key={id}
                  className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-line"
                >
                  {sectionLabel(id)}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {!isOwner && (
            <>
              <button
                onClick={() => startEdit(row)}
                className="px-2.5 py-1.5 text-[11px] font-bold rounded-xl border border-line text-slate-700 hover:bg-canvas transition cursor-pointer"
              >
                تعديل
              </button>
              <button
                onClick={() => handleToggleActive(row)}
                disabled={busyEmail === row.email}
                className="px-2.5 py-1.5 text-[11px] font-bold rounded-xl border border-line text-slate-700 hover:bg-canvas transition cursor-pointer disabled:opacity-50 flex items-center gap-1"
                title={row.active ? 'إيقاف الحساب' : 'تشغيل الحساب'}
              >
                <Power className="w-3 h-3" />
                <span>{row.active ? 'إيقاف' : 'تشغيل'}</span>
              </button>
              {!row.username && (
              <button
                onClick={() => handleInvite(row.email)}
                disabled={busyEmail === row.email}
                className="px-2.5 py-1.5 text-[11px] font-bold rounded-xl border border-line text-slate-700 hover:bg-canvas transition cursor-pointer disabled:opacity-50 flex items-center gap-1"
                title="إرسال دعوة على الإيميل"
              >
                <Mail className="w-3 h-3" />
                <span>دعوة</span>
              </button>
              )}
              <button
                onClick={() => setPendingDelete(row)}
                disabled={busyEmail === row.email}
                className="p-1.5 rounded-xl border border-line text-slate-600 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                title="حذف الإيميل"
                aria-label="حذف الإيميل"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white border border-line/90 rounded-xl p-4 sm:p-5 shadow-card space-y-4" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-ink">
            <span>الإيميلات والشاشات اللي تفتح</span>
          </h2>
                  </div>
        {!draft && (
          <button
            onClick={startNew}
            className="px-3 py-2 text-xs font-bold rounded-xl bg-brand-800 text-white hover:bg-slate-800 transition cursor-pointer flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة إيميل</span>
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`px-3 py-2 rounded-xl border text-xs font-semibold ${
            notice.tone === 'ok'
              ? 'bg-canvas border-line text-slate-800'
              : 'bg-canvas border-line text-slate-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {loadError && (
        <div className="px-3 py-2 rounded-xl border bg-canvas border-line text-slate-800 text-xs font-semibold">
          {loadError}
        </div>
      )}

      {draft && (
        <div className="rounded-xl border border-slate-300 bg-canvas/60 p-3.5 space-y-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1.5">الإيميل</label>
            <input
              type="email"
              value={draft.email}
              disabled={!draft.isNew}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
              dir="ltr"
              className="w-full px-3 py-2 bg-white border border-line focus:border-line rounded-xl text-sm text-slate-800 outline-none disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          {!draft.isNew && isOwner && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1.5">اسم المستخدم</label>
              <input
                type="text"
                value={draft.username}
                onChange={(e) => setDraft({ ...draft, username: e.target.value })}
                dir="ltr"
                className="w-full px-3 py-2 bg-white border border-line focus:border-line rounded-xl text-sm text-slate-800 outline-none"
              />
            </div>
          )}

          {isOwner && !draft.isNew && (
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draft.isManager}
                onChange={(e) => setDraft({ ...draft, isManager: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 cursor-pointer"
              />
              مدير
            </label>
          )}

          {!draft.isManager && (
          <div>
            <div className="text-[11px] font-bold text-slate-600 mb-1.5">الشاشات اللي تفتح</div>
            <SectionPicker selected={draft.sections} onToggle={toggleSection} />
          </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-3 py-2 text-xs font-bold rounded-xl bg-brand-800 text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-60 flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'جاري الحفظ…' : 'حفظ'}</span>
            </button>
            <button
              onClick={() => setDraft(null)}
              className="px-3 py-2 text-xs font-bold rounded-xl border border-line text-slate-600 hover:bg-white transition cursor-pointer flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" />
              <span>إلغاء</span>
            </button>
          </div>
        </div>
      )}

      {!isLoading && pendingRows.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-extrabold text-ink">طلبات الحسابات ({pendingRows.length})</h3>
          {pendingRows.map((row) => {
            const codeRow = pendingCodes.find((entry) => entry.email === row.email);
            const secondsLeft = activationCodeSecondsLeft(codeRow?.expiresAt, nowMs);
            const liveCode = codeRow?.code && secondsLeft > 0 ? codeRow.code : null;
            return (
            <div
              key={row.email}
              className="flex flex-col sm:flex-row sm:items-center gap-3 px-3.5 py-3 rounded-xl border border-amber-200 bg-amber-50/60"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-ink truncate" dir="ltr">
                    {row.username || codeRow?.username || row.email}
                  </span>
                  <span className="text-[11px] font-bold px-1.5 py-0.5 rounded border bg-amber-50 text-slate-700 border-amber-200">
                    بانتظار التفعيل
                  </span>
                </div>
                {row.created_at ? (
                  <div className="text-[11px] font-semibold text-slate-500">
                    {new Date(row.created_at).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </div>
                ) : null}
                {isOwner && (
                  <div className="pt-2 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={row.role === 'manager'}
                        onChange={async (e) => {
                          const result = await ownerSetManager(row.email, e.target.checked);
                          if (!result.ok) flash('bad', result.message);
                          await load();
                        }}
                        className="w-4 h-4 rounded border-slate-300 cursor-pointer"
                      />
                      مدير
                    </label>
                    {row.role !== 'manager' && (
                      <SectionPicker selected={row.sections || []} onToggle={(id) => void handlePendingSection(row, id)} />
                    )}
                  </div>
                )}
              </div>
              {isOwner ? (
                <div className="flex w-full flex-wrap items-center gap-2 shrink-0 sm:w-auto">
                  {liveCode ? (
                    <span className="flex flex-1 items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-1.5 sm:flex-none sm:justify-start">
                      <span className="text-lg font-extrabold tracking-[0.3em] text-ink" dir="ltr">{liveCode}</span>
                      <span className="text-[11px] font-bold text-slate-500" dir="ltr">{formatCountdown(secondsLeft)}</span>
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-danger-700">الكود انتهى</span>
                  )}
                  <button
                    onClick={() => handleRenewCode(row)}
                    disabled={busyEmail === row.email}
                    className="px-3 py-1.5 text-[11px] font-bold rounded-xl bg-brand-800 text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-50 flex items-center gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>تجديد الكود</span>
                  </button>
                  <button
                    onClick={() => setPendingReject(row)}
                    disabled={busyEmail === row.email}
                    className="px-3 py-1.5 text-[11px] font-bold rounded-xl border border-line bg-white text-slate-700 hover:bg-canvas transition cursor-pointer disabled:opacity-50"
                  >
                    رفض
                  </button>
                  <button
                    onClick={() => setPendingDelete(row)}
                    disabled={busyEmail === row.email}
                    className="p-1.5 rounded-xl border border-line bg-white text-slate-600 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
                    title="حذف الطلب"
                    aria-label="حذف الطلب"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <span className="text-[11px] font-bold text-slate-500 shrink-0">بانتظار صاحب المنظومة</span>
              )}
            </div>
            );
          })}
        </div>
      )}

      {isLoading ? (
        <LoadingState compact />
      ) : (
        <div className="space-y-2">
          {ownerRow ? renderRow(ownerRow, true) : renderRow({ ...OWNER_PLACEHOLDER, email: OWNER_EMAIL, role: 'admin' }, true)}
          {otherRows.length === 0 ? (
            <div className="py-4 text-center text-xs font-semibold text-slate-400">
              لسه مفيش إيميلات تانية.
            </div>
          ) : (
            otherRows.map((row) => renderRow(row, false))
          )}
        </div>
      )}

      <ConfirmModal
        isOpen={pendingReject !== null}
        title="رفض الطلب؟"
        object={pendingReject?.username || pendingReject?.email}
        confirmText="رفض"
        cancelText="إلغاء"
        isDeleting={pendingReject !== null && busyEmail === pendingReject.email}
        onConfirm={() => {
          if (pendingReject) void handleReject(pendingReject);
        }}
        onCancel={() => setPendingReject(null)}
      />
      <ConfirmModal
        isOpen={pendingDelete !== null}
        title="حذف الحساب؟"
        object={pendingDelete?.username || pendingDelete?.email}
        confirmText="حذف"
        cancelText="إلغاء"
        isDeleting={pendingDelete !== null && busyEmail === pendingDelete.email}
        onConfirm={() => {
          if (pendingDelete) void handleDelete(pendingDelete);
        }}
        onCancel={() => setPendingDelete(null)}
      />
          </div>
  );
}
