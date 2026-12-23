import { useEffect, useState } from 'react';
import type { Driver, OilChange, Operation, Vehicle } from '../types';
import {
  createOilChange,
  deleteOilChange,
  getOilChanges,
  getOilRouteDistances,
  saveOilRouteDistances,
  getOperations,
  setVehicleOilState,
  STORAGE_KEYS,
  subscribeDataChanged,
} from '../services/database';
import { formatArabicDate, getTodayString } from '../utils/arabic';
import { isCustomOilRoute, oilStatesSorted, routeKmSinceOilChange, type OilRouteDistance, type OilState } from '../utils/oilTracking';
import { notifyError, notifyInfo, arabicSaveError } from '../services/notify';
import { X } from 'lucide-react';

const STATUS_LABEL: Record<OilState['status'], string> = {
  ok: 'ضمن الفترة',
  soon: 'يقترب الموعد',
  overdue: 'تجاوز الموعد',
  unset: 'غير مسجل',
};
const STATUS_CLASS: Record<OilState['status'], string> = {
  ok: 'bg-canvas text-slate-700',
  soon: 'bg-canvas text-slate-700',
  overdue: 'bg-red-50 text-red-700',
  unset: 'bg-canvas text-slate-500',
};

function km(n: number | null | undefined): string {
  return n === null || n === undefined ? '—' : `${Number(n).toLocaleString('en-US')} كم`;
}

export default function OilTrackingSection({
  vehicles,
  drivers,
  onChanged,
}: {
  vehicles: Vehicle[];
  drivers: Driver[];
  onChanged: () => void;
}) {
  const [changes, setChanges] = useState<OilChange[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [distances, setDistances] = useState<OilRouteDistance[]>([]);
  const [distancesOpen, setDistancesOpen] = useState(false);
  const [distanceDraft, setDistanceDraft] = useState<OilRouteDistance[]>([]);
  const [modal, setModal] = useState<OilState | null>(null);
  const [historyFor, setHistoryFor] = useState<OilState | null>(null);
  const [date, setDate] = useState(getTodayString());
  const [intervalKm, setIntervalKm] = useState<number | ''>('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = async () => {
    const [oilChanges, ops, dists] = await Promise.all([
      getOilChanges(), getOperations(), getOilRouteDistances(),
    ]);
    setChanges(oilChanges);
    setOperations(ops);
    setDistances(dists);
  };
  useEffect(() => {
    void load();
    return subscribeDataChanged(
      [STORAGE_KEYS.OIL_CHANGES, STORAGE_KEYS.VEHICLES, STORAGE_KEYS.OPERATIONS, STORAGE_KEYS.OIL_ROUTE_DISTANCES],
      () => void load()
    );
  }, []);

  const routeKmByVehicle = new Map<string, number>();
  const routeInfoByVehicle = new Map<string, { countedOps: number; uncountedOps: number }>();
  for (const v of vehicles) {
    const last = changes
      .filter((c) => c.vehicle_id === v.id)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0] || null;
    const result = routeKmSinceOilChange(v.id, last, operations, distances, v.oil_origin);
    routeKmByVehicle.set(v.id, result.km);
    routeInfoByVehicle.set(v.id, result);
  }
  const states = oilStatesSorted(vehicles, changes, routeKmByVehicle);

  const openModal = (state: OilState) => {
    setModal(state);
    setDate(getTodayString());
    setIntervalKm(state.intervalKm);
    setFormError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    if (!date) {
      setFormError('يرجى تحديد تاريخ التغيير');
      return;
    }
    const interval = Number(intervalKm) > 0 ? Number(intervalKm) : modal.intervalKm;
    setIsSaving(true);
    try {
      await createOilChange({ vehicle_id: modal.vehicle.id, date, notes: '' });
      await setVehicleOilState(modal.vehicle.id, interval, modal.vehicle.oil_origin ?? null);
      setModal(null);
      await load();
      onChanged();
      notifyInfo('تم تسجيل تغيير الزيت');
    } catch (err) {
      notifyError(arabicSaveError(err, 'تعذر الحفظ'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteChange = async (change: OilChange) => {
    await deleteOilChange(change.id);
    await load();
    onChanged();
  };

  if (vehicles.length === 0) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-ink">الزيت</h2>
        <button
          type="button"
          onClick={() => { setDistanceDraft(distances); setDistancesOpen(true); }}
          className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-md text-xs font-bold border border-line cursor-pointer"
        >
          مسافات المسارات
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {states.map((state) => {
          const driver = drivers.find((d) => d.id === state.vehicle.driver_id);
          const pct =
            state.drivenKm === null
              ? 0
              : Math.min(100, Math.max(0, (state.drivenKm / state.intervalKm) * 100));
          return (
            <div key={state.vehicle.id} className="bg-white rounded-xl border border-line shadow-card p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-ink text-sm">
                  {state.vehicle.name}
                  {driver ? <span className="text-slate-500 font-semibold text-xs"> — {driver.name}</span> : null}
                </div>
                <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${STATUS_CLASS[state.status]}`}>
                  {STATUS_LABEL[state.status]}
                </span>
              </div>
              <div className="text-xs text-slate-600 space-y-1">
                <div>
                  آخر تغيير:{' '}
                  <strong className="text-slate-800">
                    {state.lastChange ? formatArabicDate(state.lastChange.date) : 'غير مسجل'}
                  </strong>
                </div>
                <div>
                  فترة التغيير: <strong className="text-slate-800">{km(state.intervalKm)}</strong>
                </div>
                <div>
                  المتبقي:{' '}
                  <strong className={state.status === 'overdue' ? 'text-red-700' : 'text-slate-800'}>
                    {state.remainingKm === null
                      ? '—'
                      : state.remainingKm <= 0
                        ? `تجاوز بمقدار ${km(Math.abs(state.remainingKm))}`
                        : km(state.remainingKm)}
                  </strong>
                </div>
                {state.lastChange && (
                  <div>
                    المسافة منذ آخر تغيير: <strong className="text-slate-800">{km(state.drivenKm)}</strong>
                    {' '}({routeInfoByVehicle.get(state.vehicle.id)?.countedOps || 0} رحلة)
                  </div>
                )}
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    state.status === 'overdue' ? 'bg-red-400' : 'bg-brand-700'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label className="font-semibold text-slate-600" htmlFor={`oil-origin-${state.vehicle.id}`}>نقطة الانطلاق</label>
                <select
                  id={`oil-origin-${state.vehicle.id}`}
                  value={state.vehicle.oil_origin === 'ميت العامل' ? 'ميت العامل' : 'ميت غمر'}
                  onChange={async (e) => {
                    await setVehicleOilState(
                      state.vehicle.id,
                      state.intervalKm,
                      e.target.value
                    );
                    await load();
                    onChanged();
                  }}
                  className="px-2 py-1 border border-line rounded-md bg-canvas text-xs font-bold outline-none cursor-pointer"
                >
                  <option value="ميت غمر">ميت غمر</option>
                  <option value="ميت العامل">ميت العامل</option>
                </select>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => openModal(state)}
                  className="px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-md text-xs font-bold cursor-pointer"
                >
                  تسجيل تغيير الزيت
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryFor(state)}
                  className="px-3 py-1.5 bg-canvas hover:bg-slate-100 text-slate-700 rounded-md text-xs font-bold cursor-pointer"
                >
                  سجل التغييرات
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {modal && (
        <div className="fixed inset-0 bg-brand-800/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-sm border border-line">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h3 className="font-bold text-sm text-ink">
                تسجيل تغيير الزيت — {modal.vehicle.name}
              </h3>
              <button onClick={() => setModal(null)} className="text-slate-500 hover:text-slate-800 p-1.5 rounded-md hover:bg-slate-100 cursor-pointer" aria-label="إغلاق">
                <X className="w-5 h-5" />
              </button>
            </div>
            {formError && (
              <div className="mb-3.5 p-2.5 bg-canvas border border-line text-slate-800 text-xs rounded-xl">{formError}</div>
            )}
            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">تاريخ التغيير</label>
                <input type="date" required autoFocus value={date} onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white outline-none font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">فترة التغيير (كم)</label>
                <input type="number" required min="1" step="any" value={intervalKm}
                  onChange={(e) => setIntervalKm(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-mono font-bold bg-canvas focus:bg-white outline-none" />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
                <button type="button" onClick={() => setModal(null)} disabled={isSaving}
                  className="px-3.5 py-1.5 border border-line text-slate-600 rounded-md font-medium hover:bg-canvas cursor-pointer disabled:opacity-50">
                  إلغاء
                </button>
                <button type="submit" disabled={isSaving}
                  className="px-5 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-md font-semibold cursor-pointer disabled:opacity-50">
                  {isSaving ? 'جاري الحفظ...' : 'حفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyFor && (
        <div className="fixed inset-0 bg-brand-800/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-sm border border-line max-h-[80dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
              <h3 className="font-bold text-sm text-ink">سجل تغييرات الزيت — {historyFor.vehicle.name}</h3>
              <button onClick={() => setHistoryFor(null)} className="text-slate-500 hover:text-slate-800 p-1.5 rounded-md hover:bg-slate-100 cursor-pointer" aria-label="إغلاق">
                <X className="w-5 h-5" />
              </button>
            </div>
            {changes.filter((c) => c.vehicle_id === historyFor.vehicle.id).length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs">لا توجد تغييرات مسجلة</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {changes
                  .filter((c) => c.vehicle_id === historyFor.vehicle.id)
                  .map((c) => (
                    <div key={c.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-700">{formatArabicDate(c.date)}</span>
                      <button type="button" onClick={() => void handleDeleteChange(c)}
                        className="px-2 py-1 font-semibold text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer">
                        حذف
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}
      {distancesOpen && (
        <div className="fixed inset-0 bg-brand-800/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-sm border border-line max-h-[85dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
              <h3 className="font-bold text-sm text-ink">مسافات المسارات — ذهابًا وإيابًا (كم)</h3>
              <button onClick={() => setDistancesOpen(false)} className="text-slate-500 hover:text-slate-800 p-1.5 rounded-md hover:bg-slate-100 cursor-pointer" aria-label="إغلاق">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              {distanceDraft.map((row, i) => isCustomOilRoute(row) ? (
                <div key={row.id} className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">نقطة الانطلاق</label>
                    <input
                      type="text" value={row.origin}
                      aria-label="نقطة الانطلاق"
                      onChange={(e) => {
                        const next = [...distanceDraft];
                        next[i] = { ...row, origin: e.target.value };
                        setDistanceDraft(next);
                      }}
                      className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-semibold bg-canvas focus:bg-white outline-none"
                    />
                  </div>
                  <div className="flex-1">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">الوجهة</label>
                    <input
                      type="text" value={row.destination}
                      aria-label="الوجهة"
                      onChange={(e) => {
                        const next = [...distanceDraft];
                        next[i] = { ...row, destination: e.target.value };
                        setDistanceDraft(next);
                      }}
                      className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-semibold bg-canvas focus:bg-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">المسافة</label>
                    <input
                      type="number" min="1" step="any" value={row.round_trip_km > 0 ? row.round_trip_km : ''}
                      aria-label="المسافة"
                      onChange={(e) => {
                        const next = [...distanceDraft];
                        next[i] = { ...row, round_trip_km: Number(e.target.value) || 0 };
                        setDistanceDraft(next);
                      }}
                      className="w-20 px-3 py-1.5 border border-line rounded-md text-xs font-mono font-bold bg-canvas focus:bg-white outline-none"
                    />
                  </div>
                  <button type="button" aria-label="حذف المسار"
                    onClick={() => setDistanceDraft(distanceDraft.filter((_, j) => j !== i))}
                    className="px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer">
                    حذف
                  </button>
                </div>
              ) : (
                <div key={row.id} className="flex items-center justify-between gap-3">
                  <label className="text-xs font-semibold text-slate-700">
                    {row.origin} — {row.destination}
                  </label>
                  <input
                    type="number" min="1" step="any" value={row.round_trip_km > 0 ? row.round_trip_km : ''}
                    aria-label={`${row.origin} ${row.destination}`}
                    onChange={(e) => {
                      const next = [...distanceDraft];
                      next[i] = { ...row, round_trip_km: Number(e.target.value) || 0 };
                      setDistanceDraft(next);
                    }}
                    className="w-24 px-3 py-1.5 border border-line rounded-md text-xs font-mono font-bold bg-canvas focus:bg-white outline-none"
                  />
                </div>
              ))}
              <button type="button"
                onClick={() => setDistanceDraft([
                  ...distanceDraft,
                  { id: `custom-${Date.now()}`, origin: '', destination: '', round_trip_km: 0 },
                ])}
                className="px-3.5 py-1.5 border border-line text-slate-700 rounded-md text-xs font-semibold hover:bg-canvas cursor-pointer">
                إضافة مسار
              </button>
            </div>
            <div className="flex items-center justify-end gap-2 pt-4 mt-4 border-t border-slate-100 text-xs">
              <button type="button" onClick={() => setDistancesOpen(false)}
                className="px-3.5 py-1.5 border border-line text-slate-600 rounded-md font-medium hover:bg-canvas cursor-pointer">
                إلغاء
              </button>
              <button
                type="button"
                onClick={async () => {
                  const incomplete = distanceDraft.some((r) => isCustomOilRoute(r) &&
                    (r.origin.trim() || r.destination.trim() || r.round_trip_km > 0) &&
                    !(r.origin.trim() && r.destination.trim() && r.round_trip_km > 0));
                  if (incomplete) {
                    notifyError('يرجى استكمال بيانات المسار');
                    return;
                  }
                  await saveOilRouteDistances(
                    distanceDraft
                      .filter((r) => r.round_trip_km > 0 && r.origin.trim() && r.destination.trim())
                      .map((r) => isCustomOilRoute(r)
                        ? { ...r, origin: r.origin.trim(), destination: r.destination.trim(), id: `${r.origin.trim()}|${r.destination.trim()}` }
                        : r)
                  );
                  setDistancesOpen(false);
                  await load();
                  onChanged();
                  notifyInfo('تم حفظ المسافات');
                }}
                className="px-5 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-md font-semibold cursor-pointer"
              >
                حفظ
              </button>
            </div>
          </div>
        </div>
      )}

    </section>
  );
}
