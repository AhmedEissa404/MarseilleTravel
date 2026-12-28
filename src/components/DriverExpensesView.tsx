import { usePager } from '../services/usePager';
import Pager from './Pager';
import { useState, useEffect } from 'react';
import { toNumber } from '../utils/numbers';
import {
  isDriverExpenseDue,
  isDriverExpenseRejected,
  isDriverExpenseSettled,
  sumDueDriverExpenses,
} from '../utils/driverExpenseStatus';
import { DriverExpense, DriverPayment, Driver, Vehicle } from '../types';
import { isAdvanceOutstanding } from '../utils/driverAdvances';
import { linkedMaintenanceId } from '../utils/maintenanceDriverExpense';
import {
  getDriverExpenses,
  createDriverExpense,
  updateDriverExpense,
  deleteDriverExpense,
  getDriverPayments,
  createDriverPayment,
  updateDriverPayment,
  deleteDriverPayment,
  getDrivers,
  getVehicles,
  STORAGE_KEYS,
  subscribeDataChanged,
  restoreRowById,
  updateMaintenanceRecord,
  deleteMaintenanceRecord,
  getMaintenanceRecords,
} from '../services/database';
import {
  formatCurrency,
  formatArabicDate,
  getTodayString,
} from '../utils/arabic';
import { printOfficialReport } from '../utils/printReport';
import { notifyError, notifyInfo, notifyUndo, arabicSaveError } from '../services/notify';
import { validateImageFile, imageBytesLookValid } from '../utils/fileGuards';
import ConfirmModal from './ConfirmModal';
import { X, Printer } from 'lucide-react';

export default function DriverExpensesView() {
  const [expenses, setExpenses] = useState<DriverExpense[]>([]);
  const [payments, setPayments] = useState<DriverPayment[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);

  // Filters
  const [filterDriverId, setFilterDriverId] = useState('');
  // null = driver cards; open one driver to see his expenses/advances
  const [openDriverId, setOpenDriverId] = useState<string | null>(null);
  const [filterVehicleId, setFilterVehicleId] = useState('');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState<'all' | 'unpaid' | 'paid' | 'advances'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Expense Modal State (Add & Edit)
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<DriverExpense | null>(null);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Advance (سلفة) Modal State
  const [isAdvanceModalOpen, setIsAdvanceModalOpen] = useState(false);
  const [editingAdvance, setEditingAdvance] = useState<DriverPayment | null>(null);
  const [advanceDriverId, setAdvanceDriverId] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState<number | ''>('');
  const [advanceDate, setAdvanceDate] = useState(getTodayString());
  const [advanceNotes, setAdvanceNotes] = useState('');
  const [advanceError, setAdvanceError] = useState('');
  const [isSavingAdvance, setIsSavingAdvance] = useState(false);

  // Delete State
  const [itemToDelete, setItemToDelete] = useState<{ id: string; desc: string; type: 'expense' | 'advance' } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Form Fields
  const [date, setDate] = useState(getTodayString());
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [isPaid, setIsPaid] = useState<boolean>(false);
  const [receiptUrl, setReceiptUrl] = useState<string>('');

  // Receipt image viewer modal
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // PDF Export
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const loadData = async () => {
    const [expList, payList, drvs, vehs] = await Promise.all([
      getDriverExpenses(),
      getDriverPayments(),
      getDrivers(),
      getVehicles(),
    ]);
    expList.sort((a, b) => b.date.localeCompare(a.date));
    payList.sort((a, b) => b.date.localeCompare(a.date));
    setExpenses(expList);
    setPayments(payList);
    setDrivers(drvs);
    setVehicles(vehs);
  };

  useEffect(() => {
    loadData();
    const handleChanged = () => loadData();
    window.addEventListener('marsilia-expenses-changed', handleChanged);
    // Only the tables this screen reads.
    const unsubscribeDataChanged = subscribeDataChanged(
      [STORAGE_KEYS.DRIVER_EXPENSES, STORAGE_KEYS.DRIVER_PAYMENTS, STORAGE_KEYS.DRIVERS, STORAGE_KEYS.VEHICLES],
      handleChanged
    );
    return () => {
      window.removeEventListener('marsilia-expenses-changed', handleChanged);
      unsubscribeDataChanged();
    };
  }, []);

  const handleDriverSelect = (dId: string) => {
    setDriverId(dId);
    const assigned = vehicles.find((v) => v.driver_id === dId);
    if (assigned && !vehicleId) {
      setVehicleId(assigned.id);
    }
  };

  const handleOpenAdd = () => {
    setEditingExpense(null);
    setDate(getTodayString());
    const firstDriver = filterDriverId || drivers[0]?.id || '';
    setDriverId(firstDriver);
    const defVeh = vehicles.find((v) => v.driver_id === firstDriver) || vehicles[0];
    setVehicleId(defVeh?.id || '');
    setDescription('');
    setAmount('');
    setIsPaid(false);
    setReceiptUrl('');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleOpenAdvanceModal = () => {
    setEditingAdvance(null);
    const firstDriver = filterDriverId || drivers[0]?.id || '';
    setAdvanceDriverId(firstDriver);
    setAdvanceAmount('');
    setAdvanceDate(getTodayString());
    setAdvanceNotes('');
    setAdvanceError('');
    setIsAdvanceModalOpen(true);
  };

  const handleEditAdvance = (pay: DriverPayment) => {
    setEditingAdvance(pay);
    setAdvanceDriverId(pay.driver_id);
    setAdvanceAmount(pay.amount);
    setAdvanceDate(pay.date || getTodayString());
    setAdvanceNotes(pay.notes || pay.description || '');
    setAdvanceError('');
    setIsAdvanceModalOpen(true);
  };

  const handleSaveAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdvanceError('');

    if (!advanceDriverId) {
      setAdvanceError('يرجى اختيار السائق');
      return;
    }
    if (!advanceAmount || Number(advanceAmount) <= 0) {
      setAdvanceError('يرجى كتابة مبلغ صحيح أكبر من الصفر');
      return;
    }

    setIsSavingAdvance(true);
    try {
      const amt = Number(advanceAmount);
      const selectedDrv = drivers.find((d) => d.id === advanceDriverId);
      const cleanNotes = advanceNotes.trim();

      if (editingAdvance) {
        await updateDriverPayment(editingAdvance.id, {
          driver_id: advanceDriverId,
          amount: amt,
          date: advanceDate,
          notes: cleanNotes || 'سلفة نقدية',
        });
      } else {
        await createDriverPayment({
          driver_id: advanceDriverId,
          amount: amt,
          date: advanceDate,
          notes: cleanNotes || 'سلفة نقدية',
        });
      }

      window.dispatchEvent(new CustomEvent('marsilia-expenses-changed'));
      window.dispatchEvent(new CustomEvent('marsilia_data_changed'));

      setIsAdvanceModalOpen(false);
      setEditingAdvance(null);
      await loadData();
    } catch (err) {
      console.error('Error saving advance:', err);
      setAdvanceError('فشل حفظ السلفة');
    } finally {
      setIsSavingAdvance(false);
    }
  };

  const handleEdit = (item: DriverExpense) => {
    setEditingExpense(item);
    setDate(item.date);
    setDriverId(item.driver_id);
    setVehicleId(item.vehicle_id);
    setDescription(item.description || item.category || '');
    setAmount(item.amount);
    const paidState = isDriverExpenseSettled(item);
    setIsPaid(paidState);
    setReceiptUrl(item.receipt_url || '');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleTogglePaid = async (item: DriverExpense) => {
    const currentPaid = isDriverExpenseSettled(item);
    const nextPaid = !currentPaid;
    await updateDriverExpense(item.id, {
      is_paid: nextPaid,
      status: nextPaid ? 'paid' : 'unpaid',
    });
    await loadData();
  };

  const handleToggleAdvanceRepaid = async (pay: DriverPayment) => {
    await updateDriverPayment(pay.id, { is_repaid: isAdvanceOutstanding(pay) });
    window.dispatchEvent(new CustomEvent('marsilia-expenses-changed'));
    await loadData();
  };

  const handleDeleteExpense = (id: string, desc?: string) => {
    setItemToDelete({ id, desc: desc || 'هذا المصروف', type: 'expense' });
  };

  const handleDeleteAdvance = (id: string, desc?: string) => {
    setItemToDelete({ id, desc: desc || 'هذه السلفة', type: 'advance' });
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    const isExpense = itemToDelete.type === 'expense';
    const removedItem: any = isExpense
      ? expenses.find((e) => e.id === itemToDelete.id)
      : payments.find((p) => p.id === itemToDelete.id);
    const linkedMaintId = isExpense ? linkedMaintenanceId(removedItem?.notes) : null;
    const linkedMaint = linkedMaintId
      ? (await getMaintenanceRecords()).find((m) => m.id === linkedMaintId)
      : undefined;
    if (isExpense) {
      await deleteDriverExpense(itemToDelete.id);
      if (linkedMaintId) await deleteMaintenanceRecord(linkedMaintId);
    } else {
      await deleteDriverPayment(itemToDelete.id);
    }
    setIsDeleting(false);
    setItemToDelete(null);
    await loadData();
    if (removedItem) {
      notifyUndo(isExpense ? 'اتحذف المصروف' : 'اتحذفت السلفة', async () => {
        const result = await restoreRowById(isExpense ? 'driver_expenses' : 'driver_payments', removedItem);
        if (result.ok && linkedMaint) await restoreRowById('maintenance', linkedMaint as unknown as Record<string, any>);
        if (result.ok) notifyInfo('رجع زي ما كان');
        else notifyError(result.message);
        await loadData();
      });
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const refusal = validateImageFile(file);
    if (refusal) { setFormError(refusal); return; }
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (!imageBytesLookValid(head)) {
      setFormError('الملف ده مش صورة حقيقية. اختار صورة PNG أو JPG أو WebP.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      const result = uploadEvent.target?.result as string;
      setReceiptUrl(result);
    };
    reader.onerror = () => setFormError('مش قادر أقرا الصورة من الجهاز. جرّب تاني.');
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!amount || Number(amount) <= 0) {
      setFormError('يرجى كتابة مبلغ صحيح أكبر من الصفر');
      return;
    }
    if (!driverId) {
      setFormError('يرجى اختيار السائق');
      return;
    }
    if (!description.trim()) {
      setFormError('يرجى كتابة تفاصيل ما صرفه السائق');
      return;
    }

    const payload = {
      date,
      driver_id: driverId,
      vehicle_id: vehicleId,
      category: description.trim(),
      description: description.trim(),
      amount: Number(amount),
      // Editing a rejected expense must not quietly resurrect it as due.
      status: (isPaid ? 'paid' : isDriverExpenseRejected(editingExpense) ? 'rejected' : 'unpaid') as
        | 'paid'
        | 'unpaid'
        | 'rejected',
      is_paid: isPaid,
      receipt_url: receiptUrl,
      notes: editingExpense?.notes || '',
    };

    setIsSaving(true);
    try {
      if (editingExpense) {
        await updateDriverExpense(editingExpense.id, payload);
        const maintId = linkedMaintenanceId(editingExpense.notes);
        if (maintId) {
          await updateMaintenanceRecord(maintId, {
            date, vehicle_id: vehicleId, description: description.trim(),
            type: description.trim(), amount: Number(amount),
          });
        }
      } else {
        await createDriverExpense(payload);
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err) {
      console.error('Error saving driver expense:', err);
      setFormError('فشل حفظ المصروف');
    } finally {
      setIsSaving(false);
    }
  };

  const checkIsPaid = (item: DriverExpense) => isDriverExpenseSettled(item);

  const unpaidCount = expenses.filter(isDriverExpenseDue).length;
  const paidCount = expenses.filter((e) => checkIsPaid(e)).length;

  const filteredExpenses = expenses.filter((item) => {
    if (filterDriverId && item.driver_id !== filterDriverId) return false;
    if (filterVehicleId && item.vehicle_id !== filterVehicleId) return false;
    if (startDate && item.date < startDate) return false;
    if (endDate && item.date > endDate) return false;

    if (filterPaymentStatus === 'unpaid' && !isDriverExpenseDue(item)) return false;
    if (filterPaymentStatus === 'paid' && !checkIsPaid(item)) return false;

    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const driver = drivers.find((d) => d.id === item.driver_id);
      const vehicle = vehicles.find((v) => v.id === item.vehicle_id);
      const driverMatch = (driver?.name || '').toLowerCase().includes(q);
      const vehMatch = (vehicle?.name || '').toLowerCase().includes(q);
      const descMatch = (item.description || item.category || '').toLowerCase().includes(q);
      return driverMatch || vehMatch || descMatch;
    }
    return true;
  });
  const expensePager = usePager(filteredExpenses);

  const filteredPayments = payments.filter((item) => {
    if (filterDriverId && item.driver_id !== filterDriverId) return false;
    if (startDate && item.date < startDate) return false;
    if (endDate && item.date > endDate) return false;

    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const driver = drivers.find((d) => d.id === item.driver_id);
      const driverMatch = (driver?.name || '').toLowerCase().includes(q);
      const notesMatch = (item.notes || item.description || '').toLowerCase().includes(q);
      return driverMatch || notesMatch;
    }
    return true;
  });
  const paymentPager = usePager(filteredPayments);

  const totalUnpaidAmount = sumDueDriverExpenses(filteredExpenses);
  const totalPaidAmount = filteredExpenses
    .filter((item) => checkIsPaid(item))
    .reduce((sum, item) => sum + toNumber(item.amount), 0);
  // Rejected expenses count in neither total, so the grand total is the sum
  // of the two — never a third, larger figure.
  const totalExpenseAmount = totalUnpaidAmount + totalPaidAmount;
  const totalAdvancesAmount = filteredPayments.reduce((sum, item) => sum + toNumber(item.amount), 0);

  // PDF Export
  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const activeDriverName = drivers.find((d) => d.id === filterDriverId)?.name || 'كافة السائقين';
      const activeVehicleName = vehicles.find((v) => v.id === filterVehicleId)?.name || 'كافة السيارات';
      const statusLabel =
        filterPaymentStatus === 'unpaid'
          ? 'غير الخالصة'
          : filterPaymentStatus === 'paid'
          ? 'الخالصة'
          : filterPaymentStatus === 'advances'
          ? 'السلف'
          : 'كافة المصاريف والسلف';
      const sortedForPrint = [...filteredExpenses].sort((a, b) => a.date.localeCompare(b.date));
      const sortedAdvancesForPrint = [...filteredPayments].sort((a, b) => a.date.localeCompare(b.date));

      await printOfficialReport({
        title: `تقرير مصاريف السائقين — ${statusLabel}`,
        period:
          startDate && endDate
            ? `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`
            : `حتى تاريخ ${formatArabicDate(getTodayString())}`,
        metaItems: [
          { label: 'السائق', value: activeDriverName },
          { label: 'السيارة', value: activeVehicleName },
          { label: 'عدد المصاريف', value: `${sortedForPrint.length} مصروف` },
        ],
        summaryCards: [
          { label: 'إجمالي المصاريف', value: formatCurrency(totalExpenseAmount) },
          { label: 'غير خالص (مستحق)', value: formatCurrency(totalUnpaidAmount), highlight: totalUnpaidAmount > 0 },
          { label: 'خالص (تم السداد)', value: formatCurrency(totalPaidAmount) },
          ...(sortedAdvancesForPrint.length > 0
            ? [{ label: 'إجمالي السلف', value: formatCurrency(totalAdvancesAmount) }]
            : []),
        ],
        tables: [
          ...(filterPaymentStatus !== 'advances'
            ? [
                {
                  title: `بيان مصاريف السائقين (${activeDriverName})`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'التاريخ', align: 'center' as const, render: (item: any) => formatArabicDate(item.date) },
                    {
                      header: 'السائق',
                      align: 'right' as const,
                      render: (item: any) => drivers.find((d) => d.id === item.driver_id)?.name || '—',
                    },
                    {
                      header: 'السيارة',
                      align: 'right' as const,
                      render: (item: any) => vehicles.find((v) => v.id === item.vehicle_id)?.name || '—',
                    },
                    {
                      header: 'تفاصيل المصروف',
                      align: 'right' as const,
                      render: (item: any) => item.description || item.category || '—',
                    },
                    { header: 'المبلغ', align: 'left' as const, render: (item: any) => formatCurrency(item.amount) },
                    {
                      header: 'حالة السداد',
                      align: 'center' as const,
                      render: (item: any) =>
                        isDriverExpenseRejected(item) ? 'مرفوض' : checkIsPaid(item) ? 'خالص' : 'غير خالص',
                    },
                  ],
                  rows: sortedForPrint,
                  footerCells: [
                    { colSpan: 5, content: 'إجمالي المصاريف:', align: 'right' as const },
                    { content: formatCurrency(totalExpenseAmount), align: 'left' as const },
                    { content: '', align: 'center' as const },
                  ],
                },
              ]
            : []),
          ...(sortedAdvancesForPrint.length > 0 && (filterPaymentStatus === 'all' || filterPaymentStatus === 'advances')
            ? [
                {
                  title: `بيان سلف السائقين (${activeDriverName})`,
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'التاريخ', align: 'center' as const, render: (item: any) => formatArabicDate(item.date) },
                    {
                      header: 'السائق',
                      align: 'right' as const,
                      render: (item: any) => drivers.find((d) => d.id === item.driver_id)?.name || '—',
                    },
                    {
                      header: 'السلفة',
                      align: 'right' as const,
                      render: (item: any) => item.notes || item.description || 'سلفة',
                    },
                    { header: 'المبلغ', align: 'left' as const, render: (item: any) => formatCurrency(item.amount) },
                    {
                      header: 'الحالة',
                      align: 'center' as const,
                      render: (item: any) => (item.is_repaid ? 'تم السداد' : 'لسه'),
                    },
                  ],
                  rows: sortedAdvancesForPrint,
                  footerCells: [
                    { colSpan: 4, content: 'إجمالي السلف:', align: 'right' as const },
                    { content: formatCurrency(totalAdvancesAmount), align: 'left' as const },
                  ],
                },
              ]
            : []),
        ],
      });
    } catch (err) {
      console.error('Error exporting driver expenses PDF:', err);
      notifyError('تعذر تجهيز ملف الـ PDF');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const openDriver = (id: string) => { setOpenDriverId(id); setFilterDriverId(id); setSearchTerm(''); };
  const closeDriver = () => { setOpenDriverId(null); setFilterDriverId(''); setSearchTerm(''); };
  const cardDriverIds = Array.from(new Set([
    ...drivers.map((d) => d.id),
    ...expenses.map((e) => e.driver_id),
    ...payments.map((e) => e.driver_id),
  ].filter(Boolean)));
  const visibleCardDrivers = cardDriverIds.filter((id) => {
    if (!searchTerm) return true;
    const name = drivers.find((d) => d.id === id)?.name || '';
    return name.toLowerCase().includes(searchTerm.toLowerCase());
  });
  const allUnpaid = sumDueDriverExpenses(expenses);
  const allPaid = expenses.filter(checkIsPaid).reduce((sum, i) => sum + toNumber(i.amount), 0);
  const allAdvances = payments.filter(isAdvanceOutstanding).reduce((sum, i) => sum + toNumber(i.amount), 0);

  return (
    <div className="driver-expenses-view space-y-6 max-w-7xl mx-auto pb-10 select-none" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-line">
        <div>
          <h1 className="text-xl font-bold text-ink sm:text-2xl">
            مصاريف السائقين
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-3.5 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <span>إضافة مصاريف</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAdvanceModal}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-line rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <span>تسجيل سلفة</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={isExportingPdf || (filteredExpenses.length === 0 && filteredPayments.length === 0)}
            className="download-action p-2 bg-slate-800 hover:bg-brand-800 active:bg-slate-950 text-white rounded-xl transition shadow-card cursor-pointer disabled:opacity-50 flex items-center justify-center"
            title="طباعة كشف مصاريف السائقين"
            aria-label="طباعة كشف مصاريف السائقين"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!openDriverId && (
        <>
          <div className="bg-white p-3.5 rounded-xl border border-line shadow-card flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 font-mono font-bold text-slate-700 flex-wrap">
              <span>الإجمالي: <strong className="text-ink">{formatCurrency(allUnpaid + allPaid)}</strong></span>
              <span className="text-slate-300">|</span>
              <span>غير خالص: <strong className="text-ink">{formatCurrency(allUnpaid)}</strong></span>
              <span className="text-slate-300">|</span>
              <span>خالص: <strong className="text-slate-700">{formatCurrency(allPaid)}</strong></span>
              <span className="text-slate-300">|</span>
              <span>السلف: <strong className="text-ink">{formatCurrency(allAdvances)}</strong></span>
            </div>
            <div className="w-full sm:w-72">
              <input type="text" value={searchTerm} aria-label="بحث" placeholder="بحث..."
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full px-3 py-1.5 border border-line rounded-md bg-canvas text-xs outline-none focus:bg-white focus:border-slate-400" />
            </div>
          </div>
          <div className="flex flex-col gap-3">
            {visibleCardDrivers.length === 0 ? (
              <div className="bg-white rounded-xl border border-line p-12 text-center text-slate-400 text-xs">لا يوجد سائقون</div>
            ) : visibleCardDrivers.map((id) => {
              const driver = drivers.find((d) => d.id === id);
              const vehicle = vehicles.find((v) => v.driver_id === id);
              const own = expenses.filter((e) => e.driver_id === id);
              const ownUnpaid = sumDueDriverExpenses(own);
              const ownTotal = ownUnpaid + own.filter(checkIsPaid).reduce((sum, i) => sum + toNumber(i.amount), 0);
              const ownAdvances = payments.filter((e) => e.driver_id === id && isAdvanceOutstanding(e))
                .reduce((sum, i) => sum + toNumber(i.amount), 0);
              return (
                <div key={id} onClick={() => openDriver(id)}
                  className="bg-white rounded-xl border border-line hover:border-slate-400 hover:shadow-sm transition p-3.5 sm:p-4 cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="font-bold text-ink text-sm">{driver?.name || 'غير محدد'}</h3>
                      <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-700">{own.length} مصروف</span>
                    </div>
                    {vehicle && <div className="text-xs text-slate-500 mt-1.5">السيارة: <strong className="text-slate-800">{vehicle.name}</strong></div>}
                  </div>
                  <div className="flex items-center justify-between md:justify-end gap-5 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0 text-xs">
                    <div><div className="text-[11px] text-slate-400 font-semibold">الإجمالي</div>
                      <div className="font-bold text-ink font-mono">{formatCurrency(ownTotal)}</div></div>
                    <div><div className="text-[11px] text-slate-400 font-semibold">غير خالص</div>
                      <div className="font-bold text-ink font-mono">{formatCurrency(ownUnpaid)}</div></div>
                    <div><div className="text-[11px] text-slate-400 font-semibold">السلف</div>
                      <div className="font-bold text-ink font-mono">{formatCurrency(ownAdvances)}</div></div>
                    <button type="button" onClick={(e) => { e.stopPropagation(); openDriver(id); }}
                      className="px-3 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-xl text-xs font-bold transition cursor-pointer">عرض الكشف</button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {openDriverId && (<>
      {/* Filter Row & Status Tabs */}
      <div className="bg-white p-3 rounded-xl border border-line shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setFilterPaymentStatus('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                filterPaymentStatus === 'all'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              الكل ({expenses.length})
            </button>

            <button
              type="button"
              onClick={() => setFilterPaymentStatus('unpaid')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                filterPaymentStatus === 'unpaid'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              غير خالص ({unpaidCount})
            </button>

            <button
              type="button"
              onClick={() => setFilterPaymentStatus('paid')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                filterPaymentStatus === 'paid'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              خالص ({paidCount})
            </button>

            <button
              type="button"
              onClick={() => setFilterPaymentStatus('advances')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                filterPaymentStatus === 'advances'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              السلف ({payments.length})
            </button>
          </div>

          {/* Quick Metrics */}
          <div className="flex items-center gap-3 text-xs font-mono font-bold text-slate-700 flex-wrap">
            <span>الإجمالي: <strong className="text-ink">{formatCurrency(totalExpenseAmount)}</strong></span>
            <span className="text-slate-300">|</span>
            <span>غير خالص: <strong className="text-ink">{formatCurrency(totalUnpaidAmount)}</strong></span>
            <span className="text-slate-300">|</span>
            <span>خالص: <strong className="text-slate-700">{formatCurrency(totalPaidAmount)}</strong></span>
            {totalAdvancesAmount > 0 && (
              <>
                <span className="text-slate-300">|</span>
                <span>السلف: <strong className="text-ink">{formatCurrency(totalAdvancesAmount)}</strong></span>
              </>
            )}
          </div>
        </div>

        {/* Filters and search */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="button" onClick={closeDriver}
              className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 rounded-md text-xs font-bold border border-line transition cursor-pointer">
              رجوع للسواقين
            </button>
            <span className="font-bold text-ink">{drivers.find((d) => d.id === openDriverId)?.name || 'غير محدد'}</span>

            <span className="text-slate-300">|</span>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium">السيارة:</span>
              <select
                value={filterVehicleId}
                onChange={(e) => setFilterVehicleId(e.target.value)}
                className="px-2.5 py-1 border border-line rounded-md bg-canvas outline-none text-slate-800 focus:bg-white focus:border-slate-400 cursor-pointer"
              >
                <option value="">كل السيارات ({vehicles.length})</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>

            <span className="text-slate-300">|</span>

            <div className="flex items-center gap-1.5 bg-canvas px-2 py-0.5 rounded border border-line">
              <span className="text-slate-500 text-[11px]">من:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent border-none text-xs outline-none font-mono"
              />
              <span className="text-slate-500 text-[11px]">إلى:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-transparent border-none text-xs outline-none font-mono"
              />
            </div>
          </div>

          <div className="w-full sm:w-64 relative">
            <input
              type="text"
              value={searchTerm} aria-label="بحث" placeholder="بحث..."
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full px-3 py-1 border border-line rounded-md bg-canvas text-xs outline-none focus:bg-white focus:border-slate-400"
            />
          </div>
        </div>
      </div>

      {/* Driver Expenses Table */}
      {filterPaymentStatus !== 'advances' && (
        <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-canvas text-slate-700 font-bold border-b border-line text-[11px]">
                  <th className="py-2.5 px-3.5">التاريخ</th>
                  <th className="py-2.5 px-3.5">اسم السائق</th>
                  <th className="py-2.5 px-3.5">السيارة</th>
                  <th className="py-2.5 px-3.5">المصاريف</th>
                  <th className="py-2.5 px-3.5 text-ink">المبلغ</th>
                  <th className="py-2.5 px-3.5 text-center">حالة السداد</th>
                  <th className="py-2.5 px-3.5 text-center no-print">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400 text-xs">
                      لا توجد مصاريف
                    </td>
                  </tr>
                ) : (
                  expensePager.items.map((item) => {
                    const driver = drivers.find((d) => d.id === item.driver_id);
                    const vehicle = vehicles.find((v) => v.id === item.vehicle_id);
                    const isItemPaid = checkIsPaid(item);

                    return (
                      <tr key={item.id} className="hover:bg-canvas/70 transition">
                        <td className="py-2.5 px-3.5 font-mono text-slate-600 whitespace-nowrap">
                          {formatArabicDate(item.date)}
                        </td>

                        <td className="py-2.5 px-3.5 font-bold text-ink">
                          {driver ? driver.name : '—'}
                        </td>

                        <td className="py-2.5 px-3.5 text-slate-700">
                          {vehicle ? vehicle.name : '—'}
                        </td>

                        <td className="py-2.5 px-3.5 font-medium text-slate-800">
                          {item.description || item.category || 'مصاريف تشغيل'}
                        </td>

                        <td className="py-2.5 px-3.5 font-mono font-bold whitespace-nowrap text-ink">
                          {formatCurrency(item.amount)}
                        </td>

                        <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                          {isDriverExpenseRejected(item) ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-semibold bg-white text-slate-600 border border-line">
                              مرفوض
                            </span>
                          ) : isItemPaid ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-800 border border-line">
                              خالص
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-semibold bg-white text-slate-600 border border-line">
                              غير خالص
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-3.5 text-center whitespace-nowrap no-print">
                          <div className="inline-flex items-center gap-1">
                            {!isItemPaid ? (
                              <button
                                type="button"
                                onClick={() => handleTogglePaid(item)}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-line rounded text-[11px] font-semibold transition cursor-pointer"
                                title="تسجيل كخالص"
                              >
                                تسجيل كخالص
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleTogglePaid(item)}
                                className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-ink hover:bg-slate-100 rounded transition cursor-pointer"
                                title="إرجاع الحالة كغير خالص"
                              >
                                إرجاع
                              </button>
                            )}

                            <span className="text-slate-200 mx-0.5">|</span>

                            {item.receipt_url && (
                              <button
                                type="button"
                                onClick={() => setPreviewImage(item.receipt_url || null)}
                                className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-ink hover:bg-slate-100 rounded transition cursor-pointer"
                                title="عرض صورة الإيصال"
                              >
                                الإيصال
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleEdit(item)}
                              className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-ink hover:bg-slate-100 rounded transition cursor-pointer"
                              title="تعديل"
                            >
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(item.id, item.description)}
                              className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-600 hover:bg-slate-100 rounded transition cursor-pointer"
                              title="حذف"
                            >
                              حذف
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile: same rows as cards so nothing needs sideways scrolling */}
          <div className="sm:hidden divide-y divide-slate-100">
            {filteredExpenses.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">لا توجد مصاريف</div>
            ) : (
              expensePager.items.map((item) => {
                const driver = drivers.find((d) => d.id === item.driver_id);
                const vehicle = vehicles.find((v) => v.id === item.vehicle_id);
                const isItemPaid = checkIsPaid(item);
                return (
                  <div key={item.id} className="py-3 px-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink text-xs">
                        {item.description || item.category || 'مصاريف تشغيل'}
                      </span>
                      {isDriverExpenseRejected(item) ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-semibold bg-white text-slate-600 border border-line shrink-0">
                          مرفوض
                        </span>
                      ) : isItemPaid ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-800 border border-line shrink-0">
                          خالص
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-semibold bg-white text-slate-600 border border-line shrink-0">
                          غير خالص
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600">
                        {driver ? driver.name : '—'} • {vehicle ? vehicle.name : '—'}
                      </span>
                      <span className="font-mono font-bold text-ink">{formatCurrency(item.amount)}</span>
                    </div>
                    <div className="text-xs font-mono text-slate-600">{formatArabicDate(item.date)}</div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5 no-print">
                      {!isItemPaid ? (
                        <button
                          type="button"
                          onClick={() => handleTogglePaid(item)}
                          className="min-h-10 px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-line rounded text-[11px] font-semibold transition cursor-pointer"
                          title="تسجيل كخالص"
                        >
                          تسجيل كخالص
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleTogglePaid(item)}
                          className="min-h-10 px-3 py-1 text-xs font-semibold text-slate-600 hover:text-ink bg-canvas hover:bg-slate-100 rounded transition cursor-pointer"
                          title="إرجاع الحالة كغير خالص"
                        >
                          إرجاع
                        </button>
                      )}
                      {item.receipt_url && (
                        <button
                          type="button"
                          onClick={() => setPreviewImage(item.receipt_url || null)}
                          className="min-h-10 px-3 py-1 text-xs font-semibold text-slate-600 hover:text-ink bg-canvas hover:bg-slate-100 rounded transition cursor-pointer"
                          title="عرض صورة الإيصال"
                        >
                          الإيصال
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleEdit(item)}
                        className="min-h-10 px-3 py-1 text-xs font-semibold text-slate-600 hover:text-ink bg-canvas hover:bg-slate-100 rounded transition cursor-pointer"
                        title="تعديل"
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(item.id, item.description)}
                        className="min-h-10 px-3 py-1 text-xs font-semibold text-slate-600 hover:text-ink bg-canvas hover:bg-slate-100 rounded transition cursor-pointer"
                        title="حذف"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <Pager pager={expensePager} />
        </div>
      )}

      {/* Driver Advances (السلف) Table */}
      {(filterPaymentStatus === 'advances' || (filterPaymentStatus === 'all' && filteredPayments.length > 0)) && (
        <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
          <div className="p-3 bg-canvas border-b border-line flex items-center justify-between text-xs">
            <h3 className="font-bold text-slate-800">سلف السائقين</h3>
            <span className="font-mono font-bold text-ink">
              الإجمالي: {formatCurrency(totalAdvancesAmount)}
            </span>
          </div>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-canvas text-slate-700 font-bold border-b border-line text-[11px]">
                  <th className="py-2.5 px-3.5">التاريخ</th>
                  <th className="py-2.5 px-3.5">اسم السائق</th>
                  <th className="py-2.5 px-3.5">السلفة</th>
                  <th className="py-2.5 px-3.5 text-ink">المبلغ</th>
                  <th className="py-2.5 px-3.5 text-center">تم السداد</th>
                  <th className="py-2.5 px-3.5 text-center no-print">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400 text-xs">
                      لا توجد سلف مسجلة
                    </td>
                  </tr>
                ) : (
                  paymentPager.items.map((pay) => {
                    const driver = drivers.find((d) => d.id === pay.driver_id);
                    return (
                      <tr key={pay.id} className="hover:bg-canvas/70 transition">
                        <td className="py-2.5 px-3.5 font-mono text-slate-600 whitespace-nowrap">
                          {formatArabicDate(pay.date)}
                        </td>
                        <td className="py-2.5 px-3.5 font-bold text-ink">
                          {driver ? driver.name : '—'}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-700">
                          {pay.notes || pay.description || 'سلفة نقدية'}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono font-bold text-ink whitespace-nowrap">
                          {formatCurrency(pay.amount)}
                        </td>
                        <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={pay.is_repaid === true}
                              onChange={() => handleToggleAdvanceRepaid(pay)}
                              className="w-4 h-4 accent-emerald-600 cursor-pointer"
                            />
                            <span>{pay.is_repaid ? 'تم السداد' : 'لسه'}</span>
                          </label>
                        </td>
                        <td className="py-2.5 px-3.5 text-center whitespace-nowrap no-print">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditAdvance(pay)}
                              className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-ink hover:bg-slate-100 rounded transition cursor-pointer"
                              title="تعديل السلفة"
                            >
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAdvance(pay.id, pay.notes || 'سلفة')}
                              className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-600 hover:bg-slate-100 rounded transition cursor-pointer"
                              title="حذف السلفة"
                            >
                              حذف
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile: same rows as cards so nothing needs sideways scrolling */}
          <div className="sm:hidden divide-y divide-slate-100">
            {filteredPayments.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs">لا توجد سلف مسجلة</div>
            ) : (
              paymentPager.items.map((pay) => {
                const driver = drivers.find((d) => d.id === pay.driver_id);
                return (
                  <div key={pay.id} className="py-3 px-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink text-xs">{driver ? driver.name : '—'}</span>
                      <span className="font-mono font-bold text-ink text-xs">{formatCurrency(pay.amount)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-700">{pay.notes || pay.description || 'سلفة نقدية'}</span>
                      <span className="font-mono text-slate-600 shrink-0">{formatArabicDate(pay.date)}</span>
                    </div>
                    <label className="flex items-center gap-1.5 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={pay.is_repaid === true}
                        onChange={() => handleToggleAdvanceRepaid(pay)}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                      <span>{pay.is_repaid ? 'تم السداد' : 'لسه'}</span>
                    </label>
                    <div className="flex items-center gap-2 pt-0.5 no-print">
                      <button
                        type="button"
                        onClick={() => handleEditAdvance(pay)}
                        className="min-h-10 px-3 py-1 text-xs font-semibold text-slate-600 hover:text-ink bg-canvas hover:bg-slate-100 rounded transition cursor-pointer"
                        title="تعديل السلفة"
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAdvance(pay.id, pay.notes || 'سلفة')}
                        className="min-h-10 px-3 py-1 text-xs font-semibold text-slate-600 hover:text-ink bg-canvas hover:bg-slate-100 rounded transition cursor-pointer"
                        title="حذف السلفة"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <Pager pager={paymentPager} />
        </div>
      )}

      </>)}

      {/* Add / Edit Expense Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-brand-800/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-sm border border-line">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h3 className="font-bold text-sm text-ink">
                {editingExpense ? 'تعديل مصاريف سائق' : 'إضافة مصاريف'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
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
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  التاريخ
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-slate-400 outline-none font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اسم السائق
                </label>
                <select
                  required
                  value={driverId}
                  onChange={(e) => handleDriverSelect(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-semibold bg-canvas focus:bg-white focus:border-slate-400 outline-none cursor-pointer"
                >
                  <option value="">-- اختر السائق --</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  السيارة
                </label>
                <select
                  value={vehicleId}
                  onChange={(e) => setVehicleId(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-slate-400 outline-none cursor-pointer"
                >
                  <option value="">-- سيارة غير محددة --</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} {v.plate_number ? `(${v.plate_number})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المصاريف
                </label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-slate-400 outline-none"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المبلغ (ج.م)
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="any"
                  value={amount}
                  onChange={(e) =>
                    setAmount(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-mono font-bold bg-canvas focus:bg-white focus:border-slate-400 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الحالة
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPaid(false)}
                    className={`py-2 px-3 text-xs font-bold rounded-md border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      !isPaid
                        ? 'bg-brand-800 text-white border-brand-700'
                        : 'bg-canvas text-slate-600 border-line'
                    }`}
                  >
                    <span>غير خالص</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsPaid(true)}
                    className={`py-2 px-3 text-xs font-bold rounded-md border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      isPaid
                        ? 'bg-brand-800 text-white border-brand-700'
                        : 'bg-canvas text-slate-600 border-line'
                    }`}
                  >
                    <span>خالص</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  صورة الإيصال
                </label>
                {receiptUrl ? (
                  <div className="flex items-center justify-between p-2 border border-line rounded-md bg-canvas">
                    <img src={receiptUrl} alt="إيصال" className="h-10 w-14 object-cover rounded" />
                    <button
                      type="button"
                      onClick={() => setReceiptUrl('')}
                      className="text-xs text-slate-600 hover:text-slate-800 font-semibold cursor-pointer"
                    >
                      إزالة
                    </button>
                  </div>
                ) : (
                  <label className="border border-dashed border-line rounded-md p-2.5 flex items-center justify-center gap-2 cursor-pointer bg-canvas hover:bg-slate-100 transition">
                    <span className="text-xs text-slate-600">رفع صورة الإيصال</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 border border-line text-slate-600 rounded-md font-medium hover:bg-canvas cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-md font-semibold cursor-pointer"
                >
                  {isSaving ? 'جاري الحفظ...' : 'حفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Advance (تسجيل سلفة) Modal */}
      {isAdvanceModalOpen && (
        <div className="fixed inset-0 bg-brand-800/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-sm border border-line">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h3 className="font-bold text-sm text-ink">
                {editingAdvance ? 'تعديل سلفة السائق' : 'تسجيل سلفة للسائق'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsAdvanceModalOpen(false);
                  setEditingAdvance(null);
                }}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {advanceError && (
              <div className="mb-3.5 p-2.5 bg-canvas border border-line text-slate-800 text-xs rounded-xl flex items-center gap-2">
                <span>{advanceError}</span>
              </div>
            )}

            <form onSubmit={handleSaveAdvance} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اسم السائق
                </label>
                <select
                  required
                  value={advanceDriverId}
                  onChange={(e) => setAdvanceDriverId(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-semibold bg-canvas focus:bg-white focus:border-slate-400 outline-none cursor-pointer"
                >
                  <option value="">-- اختر السائق --</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المبلغ (ج.م)
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  value={advanceAmount}
                  onChange={(e) => setAdvanceAmount(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-mono font-bold bg-canvas focus:bg-white focus:border-slate-400 outline-none"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  تاريخ استلام السلفة
                </label>
                <input
                  type="date"
                  required
                  value={advanceDate}
                  onChange={(e) => setAdvanceDate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-slate-400 outline-none font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                   السلفة
                </label>
                <input
                  type="text"
                  value={advanceNotes}
                  onChange={(e) => setAdvanceNotes(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-slate-400 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setIsAdvanceModalOpen(false);
                    setEditingAdvance(null);
                  }}
                  className="px-3 py-1.5 border border-line text-slate-600 rounded-md font-medium hover:bg-canvas cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingAdvance}
                  className="px-4 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-md font-semibold cursor-pointer"
                >
                  {isSavingAdvance ? 'جاري الحفظ...' : (editingAdvance ? 'حفظ التعديل' : 'تسجيل السلفة')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Preview Modal */}
      {previewImage && (
        <div className="fixed inset-0 bg-brand-800/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-4 shadow-sm relative border border-line">
            <div className="flex items-center justify-between pb-2 mb-2 border-b">
              <span className="text-xs font-bold text-slate-800">صورة الإيصال المرفقة</span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[70vh] overflow-auto flex items-center justify-center bg-canvas rounded-md p-2">
              <img src={previewImage} alt="الإيصال" className="max-h-[65vh] object-contain rounded" />
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={Boolean(itemToDelete)}
        title="حذف"
        message={`هل أنت متأكد من حذف "${itemToDelete?.desc || ''}"؟`}
        isDeleting={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setItemToDelete(null)}
      />
    </div>
  );
}
