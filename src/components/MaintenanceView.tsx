import { usePager } from '../services/usePager';
import Pager from './Pager';
import { useState, useEffect, useRef } from 'react';
import { toNumber } from '../utils/numbers';
import { MaintenanceRecord, Vehicle, Driver, DriverExpense } from '../types';
import { maintenanceExpenseMarker, findLinkedDriverExpense } from '../utils/maintenanceDriverExpense';
import {
  getMaintenanceRecords,
  createMaintenanceRecord,
  updateMaintenanceRecord,
  deleteMaintenanceRecord,
  getVehicles,
  createVehicle,
  getDrivers,
  STORAGE_KEYS,
  subscribeDataChanged,
  restoreRowById,
  getDriverExpenses,
  createDriverExpense,
  updateDriverExpense,
  deleteDriverExpense,
} from '../services/database';
import {
  formatCurrency,
  formatArabicDate,
  getTodayString,
} from '../utils/arabic';
import { printOfficialReport } from '../utils/printReport';
import { notifyError, notifyInfo, notifyUndo, arabicSaveError } from '../services/notify';
import ConfirmModal from './ConfirmModal';
import { X, Printer } from 'lucide-react';

export default function MaintenanceView() {
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);

  // Selected vehicle for details view (null = showing car cards grid)
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MaintenanceRecord | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Form Fields
  const [vehicleId, setVehicleId] = useState('');
  const [newVehicleName, setNewVehicleName] = useState('');
  const [isAddingNewVehicle, setIsAddingNewVehicle] = useState(false);
  const [date, setDate] = useState(getTodayString());
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [asDriverExpense, setAsDriverExpense] = useState(false);
  const [expenseDriverId, setExpenseDriverId] = useState('');
  const [driverExpenses, setDriverExpenses] = useState<DriverExpense[]>([]);

  // Delete State
  const [recordToDelete, setRecordToDelete] = useState<{ id: string; desc: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // PDF Export Ref & State
  const printRef = useRef<HTMLDivElement>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const loadData = async () => {
    const [recList, vehs, drvs, exps] = await Promise.all([
      getMaintenanceRecords(),
      getVehicles(),
      getDrivers(),
      getDriverExpenses(),
    ]);
    setDriverExpenses(exps);
    recList.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    setRecords(recList);
    setVehicles(vehs);
    setDrivers(drvs);
  };

  useEffect(() => {
    loadData();

    const handleDataChanged = () => {
      loadData();
    };
    // Only the tables this screen reads: a save elsewhere no longer reloads it.
    return subscribeDataChanged(
      [STORAGE_KEYS.MAINTENANCE, STORAGE_KEYS.VEHICLES, STORAGE_KEYS.DRIVERS, STORAGE_KEYS.DRIVER_EXPENSES],
      handleDataChanged
    );
  }, []);

  const handleOpenAdd = (preselectedVehId?: string) => {
    setEditingRecord(null);
    const targetVehId = preselectedVehId || selectedVehicleId || vehicles[0]?.id || '';
    setVehicleId(targetVehId);
    setIsAddingNewVehicle(vehicles.length === 0);
    setNewVehicleName('');
    setDate(getTodayString());
    setDescription('');
    setAmount('');
    setAsDriverExpense(false);
    setExpenseDriverId(vehicles.find((v) => v.id === targetVehId)?.driver_id || '');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleEdit = (item: MaintenanceRecord) => {
    setEditingRecord(item);
    setVehicleId(item.vehicle_id);
    setIsAddingNewVehicle(false);
    setNewVehicleName('');
    setDate(item.date);
    setDescription(item.description || item.type || '');
    setAmount(item.amount);
    const linked = findLinkedDriverExpense(driverExpenses, item.id);
    setAsDriverExpense(Boolean(linked));
    setExpenseDriverId(linked?.driver_id || vehicles.find((v) => v.id === item.vehicle_id)?.driver_id || '');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleDelete = (id: string, desc: string) => {
    setRecordToDelete({ id, desc });
  };

  const handleConfirmDelete = async () => {
    if (!recordToDelete) return;
    const targetId = recordToDelete.id;
    setIsDeleting(true);
    const removedRec = records.find((r) => r.id === targetId);
    // Optimistic state update
    setRecords((prev) => prev.filter((r) => r.id !== targetId));
    setRecordToDelete(null);
    setIsDeleting(false);
    const linkedExpense = findLinkedDriverExpense(driverExpenses, targetId);
    try {
      await deleteMaintenanceRecord(targetId);
      if (linkedExpense) await deleteDriverExpense(linkedExpense.id);
      await loadData();
      if (removedRec) {
        const gone = removedRec;
        notifyUndo('اتحذف سجل الصيانة', async () => {
          const result = await restoreRowById('maintenance', gone as unknown as Record<string, any>);
          if (result.ok && linkedExpense) await restoreRowById('driver_expenses', linkedExpense as unknown as Record<string, any>);
          if (result.ok) notifyInfo('رجع زي ما كان');
          else notifyError(result.message);
          await loadData();
        });
      }
    } catch (err) {
      console.error('Error deleting maintenance record:', err);
      notifyError(arabicSaveError(err, 'تعذر حذف سجل الصيانة'));
      await loadData();
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    let finalVehicleId = vehicleId;

    if (isAddingNewVehicle || !vehicleId) {
      if (!newVehicleName.trim()) {
        setFormError('يرجى كتابة اسم السيارة أو اختيار سيارة مسجلة');
        return;
      }
      try {
        const createdVeh = await createVehicle({
          name: newVehicleName.trim(),
          plate_number: newVehicleName.trim(),
          driver_id: '',
          notes: 'تمت إضافتها من شاشة الصيانة',
        });
        finalVehicleId = createdVeh.id;
      } catch (err) {
        console.error('Failed to create vehicle:', err);
        setFormError('فشل إنشاء السيارة');
        return;
      }
    }

    if (!finalVehicleId) {
      setFormError(' تحديد السيارة');
      return;
    }
    if (!description.trim()) {
      setFormError('نوع الصيانة');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setFormError('يرجى كتابة مبلغ صحيح ');
      return;
    }
    if (asDriverExpense && !expenseDriverId) {
      setFormError('يرجى اختيار السائق');
      return;
    }

    const payload = {
      vehicle_id: finalVehicleId,
      date,
      description: description.trim(),
      type: description.trim(),
      workshop: '',
      amount: Number(amount),
    };

    setIsSaving(true);
    try {
      const saved = editingRecord
        ? (await updateMaintenanceRecord(editingRecord.id, payload)) || editingRecord
        : await createMaintenanceRecord(payload);
      const linked = findLinkedDriverExpense(driverExpenses, saved.id);
      if (asDriverExpense) {
        const expensePayload = {
          date, driver_id: expenseDriverId, vehicle_id: finalVehicleId,
          category: description.trim(), description: description.trim(),
          amount: Number(amount), notes: maintenanceExpenseMarker(saved.id),
        };
        if (linked) await updateDriverExpense(linked.id, expensePayload);
        else await createDriverExpense({ ...expensePayload, status: 'unpaid', is_paid: false, receipt_url: '' });
      } else if (linked) {
        await deleteDriverExpense(linked.id);
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err) {
      console.error('Failed to save maintenance:', err);
      setFormError('حدث خطأ أثناء حفظ سجل الصيانة');
    } finally {
      setIsSaving(false);
    }
  };

  // Selected vehicle object and its records
  const activeVehicle = vehicles.find((v) => v.id === selectedVehicleId);
  const activeVehicleRecords = records.filter((r) => r.vehicle_id === selectedVehicleId);
  const activeVehicleTotal = activeVehicleRecords.reduce((sum, item) => sum + toNumber(item.amount), 0);
  const activeVehicleDriver = drivers.find((d) => d.id === activeVehicle?.driver_id);

  // PDF Export for active vehicle
  const handleExportPdf = async () => {
    if (!activeVehicle) return;
    setIsExportingPdf(true);
    try {
      const sortedRecords = [...filteredActiveRecords].sort((a, b) =>
        (a.date || '').localeCompare(b.date || '')
      );
      const totalAmt = sortedRecords.reduce((s, r) => s + (Number(r.amount) || 0), 0);
      await printOfficialReport({
        title: `كشف صيانة سيارة: ${activeVehicle.name} ${activeVehicle.plate_number ? `(${activeVehicle.plate_number})` : ''}`,
        metaItems: [
          { label: 'السيارة', value: activeVehicle.name },
          { label: 'السائق', value: activeVehicleDriver ? activeVehicleDriver.name : 'غير محدد' },
          { label: 'عدد عمليات الصيانة', value: `${sortedRecords.length} عملية` },
        ],
        summaryCards: [
          { label: 'إجمالي مصاريف صيانة السيارة', value: formatCurrency(totalAmt), highlight: true },
        ],
        tables: [
          {
            title: `سجل صيانة ${activeVehicle.name} (${sortedRecords.length} عملية)`,
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
              { header: 'التاريخ', key: 'date', align: 'center' },
              { header: 'الصيانة والتفاصيل', align: 'right', render: (r) => r.description || r.type || '—' },
              { header: 'المبلغ', align: 'left', render: (r) => formatCurrency(r.amount) },
            ],
            rows: sortedRecords,
            footerCells: [
              { colSpan: 3, content: `إجمالي صيانة ${activeVehicle.name}:`, align: 'right' },
              { content: formatCurrency(totalAmt), align: 'left' },
            ],
            emptyMessage: 'لا توجد صيانة لهذه السيارة',
          },
        ],
      });
    } catch (err) {
      console.error('Failed to export PDF:', err);
      notifyError('تعذر تجهيز ملف الـ PDF');
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Filtered records for the active vehicle (based on search)
  const filteredActiveRecords = activeVehicleRecords.filter((r) => {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    const descMatch = (r.description || '').toLowerCase().includes(q);
    const dateMatch = r.date.toLowerCase().includes(q);
    return descMatch || dateMatch;
  });
  const recordPager = usePager(filteredActiveRecords);

  // Filtered vehicles for the cards overview
  const filteredVehicles = vehicles.filter((v) => {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    const nameMatch = v.name.toLowerCase().includes(q);
    const plateMatch = (v.plate_number || '').toLowerCase().includes(q);
    const driver = drivers.find((d) => d.id === v.driver_id);
    const driverMatch = driver && driver.name.toLowerCase().includes(q);
    return nameMatch || plateMatch || driverMatch;
  });

  return (
    <div className="maintenance-view space-y-6 max-w-7xl mx-auto pb-10 select-none" dir="rtl">
      {/* VIEW 1: VEHICLE CARDS OVERVIEW (When no vehicle is selected) */}
      {!selectedVehicleId && (
        <>
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-line">
            <div>
              <h1 className="text-xl font-bold text-ink sm:text-2xl">
              الصيانة
              </h1>

            </div>

            <button
              onClick={() => handleOpenAdd()}
              className="w-7 h-7 flex items-center justify-center rounded-md bg-brand-700 hover:bg-brand-800 active:bg-slate-950 text-white text-base font-bold leading-none transition cursor-pointer shadow-card"
              title="إضافة صيانة جديدة"
              aria-label="إضافة صيانة"
            >
              +
            </button>
          </div>

          {/* Search Bar for Vehicles */}
          <div className="bg-white p-3.5 rounded-xl border border-line shadow-card flex items-center justify-between gap-3 text-xs">
            <div className="font-bold text-slate-700">
              <span>السيارات  ({filteredVehicles.length}):</span>
            </div>
            <div className="w-full sm:w-72">
              <input placeholder="بحث..."
                type="text"
                value={searchTerm} aria-label="بحث"
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full px-3 py-1.5 border border-line rounded-md bg-canvas text-xs outline-none focus:bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
              />
            </div>
          </div>

          {/* Vehicles Cards - Stacked Rectangular Cards (فوق بعض ومستطيلة) */}
          <div className="flex flex-col gap-3">
            {filteredVehicles.length === 0 ? (
              <div className="bg-white rounded-xl border border-line p-12 text-center text-slate-400 text-xs">
                <span>لا توجد سيارات</span>
              </div>
            ) : (
              filteredVehicles.map((v) => {
                const vehRecords = records.filter((r) => r.vehicle_id === v.id);
                const vehTotal = vehRecords.reduce((s, r) => s + toNumber(r.amount), 0);
                const assignedDriver = drivers.find((d) => d.id === v.driver_id);
                const lastService = vehRecords[vehRecords.length - 1];

                return (
                  <div
                    key={v.id}
                    onClick={() => {
                      setSelectedVehicleId(v.id);
                      setSearchTerm('');
                    }}
                    className="bg-white rounded-xl border border-line hover:border-slate-400 hover:shadow-sm transition-all duration-200 p-3.5 sm:p-4 cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-3 group"
                  >
                    {/* Right side: Vehicle Info */}
                    <div className="flex items-center gap-4 min-w-0">
                      <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h3 className="font-bold text-ink text-sm group-hover:text-slate-700 transition">
                            {v.name}
                          </h3>
                          {v.plate_number && (
                            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                              {v.plate_number}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700">
                            {vehRecords.length} صيانة
                          </span>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-slate-500 mt-1.5 flex-wrap">
                          <span>
                            السائق: <strong className="text-slate-800">{assignedDriver ? assignedDriver.name : 'غير محدد'}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            آخر صيانة: <strong className="text-slate-700 font-mono">{lastService ? formatArabicDate(lastService.date) : 'لا يوجد سجل'}</strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Left side: Cost + Action Button (أسود بدلاً من برتقالي) */}
                    <div className="flex items-center justify-between md:justify-end gap-5 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0">
                      <div className="text-right md:text-left">
                        <div className="text-[11px] text-slate-400 font-semibold">إجمالي مصاريف الصيانة</div>
                        <div className="text-base sm:text-base font-bold text-ink font-mono">
                          {formatCurrency(vehTotal)}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedVehicleId(v.id);
                          setSearchTerm('');
                        }}
                        className="px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <span>عرض الكشف</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* VIEW 2: INDIVIDUAL VEHICLE MAINTENANCE TABLE (When a vehicle is clicked/selected) */}
      {selectedVehicleId && activeVehicle && (
        <>
          {/* Breadcrumb / Back Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={() => {
                setSelectedVehicleId(null);
                setSearchTerm('');
              }}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold border border-line flex items-center gap-2 transition cursor-pointer shadow-card"
            >
              <span>العودة</span>
            </button>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={isExportingPdf || activeVehicleRecords.length === 0}
                className="download-action p-2 bg-slate-800 hover:bg-brand-800 active:bg-slate-950 text-white rounded-xl transition shadow-card cursor-pointer disabled:opacity-50 flex items-center justify-center"
                title="طباعة كشف صيانة هذه السيارة"
                aria-label="طباعة كشف صيانة السيارة"
              >
                <Printer className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => handleOpenAdd(activeVehicle.id)}
                className="w-7 h-7 flex items-center justify-center rounded-md bg-brand-700 hover:bg-brand-800 active:bg-slate-950 text-white text-base font-bold leading-none transition cursor-pointer shadow-card"
                title="إضافة صيانة لهذه السيارة"
                aria-label="إضافة صيانة"
              >
                +
              </button>
            </div>
          </div>

          {/* Active Car Banner */}
          <div className="bg-white p-5 rounded-xl border border-line shadow-card flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-ink">{activeVehicle.name}</h2>
                  {activeVehicle.plate_number && (
                    <span className="px-2 py-0.5 bg-slate-100 text-slate-700 rounded text-xs font-mono font-bold">
                      {activeVehicle.plate_number}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                  <span>
                    السائق: <strong className="text-slate-800">{activeVehicleDriver ? activeVehicleDriver.name : 'غير محدد'}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    عدد الصيانات : <strong className="text-slate-800">{activeVehicleRecords.length}</strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-canvas border border-line rounded-xl px-4 py-2.5 flex items-center gap-3">
              <div>
                <div className="text-[11px] text-slate-500 font-semibold">إجمالي صيانة هذه السيارة</div>
                <div className="text-lg font-bold text-slate-800 font-mono">
                  {formatCurrency(activeVehicleTotal)}
                </div>
              </div>
            </div>
          </div>

          {/* Filter & Search Bar within this car's records */}
          <div className="bg-white p-3 rounded-xl border border-line shadow-card flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="font-bold text-slate-700">
              <span>جدول  السيارة ({filteredActiveRecords.length}):</span>
            </div>

            <div className="w-full sm:w-64">
              <input placeholder="بحث..."
                type="text"
                value={searchTerm} aria-label="بحث"
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full px-3 py-1 border border-line rounded-md bg-canvas text-xs outline-none focus:bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
              />
            </div>
          </div>

          {/* Maintenance Records Table for this Car */}
          <div className="bg-white rounded-xl border border-line shadow-card overflow-hidden">
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-canvas text-slate-700 font-bold border-b border-line text-[11px]">
                  <tr>
                    <th className="py-2.5 px-3.5">التاريخ</th>
                    <th className="py-2.5 px-3.5">  الصيانة </th>
                    <th className="py-2.5 px-3.5">المبلغ</th>
                    <th className="py-2.5 px-3.5 text-center no-print">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredActiveRecords.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-slate-400">
                        <span>لا توجد صيانة</span>
                        <div className="mt-3">
                          <button
                            onClick={() => handleOpenAdd(activeVehicle.id)}
                            className="px-3.5 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-md text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <span>إضافة صيانة</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    recordPager.items.map((item) => (
                      <tr key={item.id} className="hover:bg-canvas/70 transition">
                        {/* التاريخ */}
                        <td className="py-3 px-3.5 whitespace-nowrap font-mono text-slate-700">
                          {formatArabicDate(item.date)}
                        </td>

                        {/* بيان الصيانة */}
                        <td className="py-3 px-3.5">
                          <span className="font-semibold text-ink">
                            {item.description || item.type || '-'}
                          </span>
                        </td>

                        {/* المبلغ */}
                        <td className="py-3 px-3.5 font-mono font-bold text-ink whitespace-nowrap">
                          {formatCurrency(item.amount)}
                        </td>

                        {/* الإجراءات */}
                        <td className="py-3 px-3.5 text-center whitespace-nowrap no-print">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => handleEdit(item)}
                              className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-700 hover:bg-canvas rounded-md transition cursor-pointer"
                              title="تعديل الصيانة"
                            >
                              تعديل
                            </button>
                            <button
                              onClick={() => handleDelete(item.id, item.description || 'الصيانة')}
                              className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-600 hover:bg-slate-100 rounded-md transition cursor-pointer"
                              title="حذف الصيانة"
                            >
                              حذف
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {filteredActiveRecords.length > 0 && (
                  <tfoot>
                    <tr className="bg-brand-800 text-white font-bold border-t-2 border-slate-800 text-xs">
                      <td colSpan={2} className="py-3 px-3.5 font-bold">
                        إجمالي صيانة {activeVehicle.name} ({filteredActiveRecords.length} عملية)
                      </td>
                      <td className="py-3 px-3.5 font-mono font-bold text-emerald-300">
                        {formatCurrency(filteredActiveRecords.reduce((s, r) => s + toNumber(r.amount), 0))}
                      </td>
                      <td className="no-print"></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {/* Mobile: same rows as cards so nothing needs sideways scrolling */}
            <div className="sm:hidden divide-y divide-slate-100">
              {filteredActiveRecords.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  <span>لا توجد صيانة</span>
                  <div className="mt-3">
                    <button
                      onClick={() => handleOpenAdd(activeVehicle.id)}
                      className="min-h-10 px-3.5 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-md text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <span>إضافة صيانة</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {recordPager.items.map((item) => (
                    <div key={item.id} className="py-3 px-3.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-ink text-xs">
                          {item.description || item.type || '-'}
                        </span>
                        <span className="font-mono font-bold text-ink text-xs shrink-0">
                          {formatCurrency(item.amount)}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-700">{formatArabicDate(item.date)}</div>
                      <div className="flex items-center gap-2 pt-0.5 no-print">
                        <button
                          onClick={() => handleEdit(item)}
                          className="min-h-10 px-3 py-1 text-xs font-semibold text-slate-600 hover:text-slate-700 bg-canvas hover:bg-slate-100 rounded-md transition cursor-pointer"
                          title="تعديل الصيانة"
                        >
                          تعديل
                        </button>
                        <button
                          onClick={() => handleDelete(item.id, item.description || 'الصيانة')}
                          className="min-h-10 px-3 py-1 text-xs font-semibold text-slate-600 hover:text-ink bg-canvas hover:bg-slate-100 rounded-md transition cursor-pointer"
                          title="حذف الصيانة"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="bg-brand-800 text-white font-bold text-xs flex items-center justify-between gap-2 py-3 px-3.5">
                    <span>
                      إجمالي صيانة {activeVehicle.name} ({filteredActiveRecords.length} عملية)
                    </span>
                    <span className="font-mono font-bold text-emerald-300 shrink-0">
                      {formatCurrency(filteredActiveRecords.reduce((sum, r) => sum + toNumber(r.amount), 0))}
                    </span>
                  </div>
                </>
              )}
            </div>
            <Pager pager={recordPager} />
          </div>
        </>
      )}

      {/* Add / Edit Maintenance Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-brand-800/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-sm border border-line animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-ink">
                  {editingRecord ? 'تعديل سجل الصيانة' : 'إضافة صيانة جديدة'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-500 hover:text-slate-800 p-1.5 rounded-md hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-3.5 p-2.5 bg-canvas border border-line text-slate-800 text-xs rounded-xl flex items-center gap-2">
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5">
              {/* 1. السيارة */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    السيارة
                  </label>
                  {vehicles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIsAddingNewVehicle(!isAddingNewVehicle)}
                      className="text-[11px] text-ink font-bold hover:underline cursor-pointer"
                    >
                      {isAddingNewVehicle ? 'اختيار من السيارات المسجلة' : '+ سيارة جديدة'}
                    </button>
                  )}
                </div>

                {isAddingNewVehicle || vehicles.length === 0 ? (
                  <div>
                    <input
                      type="text"
                      required
                      value={newVehicleName}
                      onChange={(e) => setNewVehicleName(e.target.value)}
                      className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-600 outline-none"
                    />
                                      </div>
                ) : (
                  <select
                    required
                    value={vehicleId}
                    onChange={(e) => setVehicleId(e.target.value)}
                    className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-semibold bg-canvas focus:bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-600 outline-none cursor-pointer"
                  >
                    <option value="">-- اختر السيارة --</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} {v.plate_number ? `(${v.plate_number})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* 2. التاريخ */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  التاريخ
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-600 outline-none font-mono"
                />
              </div>

              {/* 3. بيان الصيانة */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                   نوع الصيانة
                </label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-600 outline-none"
                  autoFocus
                />
              </div>

              {/* 4. المبلغ */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المبلغ (ج.م)
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  value={amount}
                  onChange={(e) =>
                    setAmount(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-mono font-bold bg-canvas focus:bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-600 outline-none"
                />
              </div>

              <div>
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700">
                  <input type="checkbox" checked={asDriverExpense}
                    onChange={(e) => setAsDriverExpense(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600 cursor-pointer" />
                  <span>مصاريف سائق</span>
                </label>
                {asDriverExpense && (
                  <select required value={expenseDriverId} onChange={(e) => setExpenseDriverId(e.target.value)}
                    className="mt-2 w-full px-3 py-1.5 border border-line rounded-md text-xs font-semibold bg-canvas focus:bg-white focus:border-brand-600 outline-none cursor-pointer">
                    <option value="">-- اختر السائق --</option>
                    {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isSaving}
                  className="px-3.5 py-1.5 border border-line text-slate-600 rounded-md font-medium hover:bg-canvas cursor-pointer disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-1.5 bg-brand-700 hover:bg-brand-800 active:bg-slate-950 text-white rounded-md font-semibold cursor-pointer shadow-card disabled:opacity-50 flex items-center gap-1.5"
                >
                  <span>{isSaving ? 'جاري الحفظ...' : 'حفظ الصيانة'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(recordToDelete)}
        title="حذف سجل صيانة"
        message={`هل أنت متأكد من حذف صيانة "${recordToDelete?.desc || ''}"؟.`}
        isDeleting={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setRecordToDelete(null)}
      />
    </div>
  );
}
