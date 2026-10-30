import { useState, useEffect, useRef } from 'react';
import { Invoice } from '../types';
import {
  getInvoices,
  createInvoice,
  updateInvoice,
  deleteInvoice,
  markInvoicePaid,
} from '../services/database';
import {
  formatCurrency,
  formatArabicDate,
  getTodayString,
} from '../utils/arabic';
import { printOfficialReport } from '../utils/printReport';
import MarsiliaLogo from './MarsiliaLogo';
import ConfirmModal from './ConfirmModal';
import { X, Printer } from 'lucide-react';

export default function InvoicesView() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Modal State for Add / Edit
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);

  // Form Fields
  const [invoiceName, setInvoiceName] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [date, setDate] = useState(getTodayString());
  const [imageUrl, setImageUrl] = useState<string>('');
  const [isPaid, setIsPaid] = useState<boolean>(false);
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Delete State
  const [invoiceToDelete, setInvoiceToDelete] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // View Invoice Modal
  const [viewingInvoice, setViewingInvoice] = useState<Invoice | null>(null);

  // PDF Printing Target State
  const [activeInvoiceForPrint, setActiveInvoiceForPrint] = useState<Invoice | null>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const loadData = async () => {
    const list = await getInvoices();
    // Sort newest date first (من فوق لتحت)
    list.sort((a, b) => b.date.localeCompare(a.date));
    setInvoices(list);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenAdd = () => {
    setEditingInvoice(null);
    setInvoiceName('');
    setAmount('');
    setDate(getTodayString());
    setImageUrl('');
    setIsPaid(false);
    setFormError('');
    setIsModalOpen(true);
  };

  const handleEdit = (inv: Invoice) => {
    setEditingInvoice(inv);
    setInvoiceName(inv.client_name || inv.description || '');
    setAmount(inv.total_amount ?? inv.amount ?? '');
    setDate(inv.date);
    setImageUrl(inv.invoice_image_url || '');
    setIsPaid(inv.status === 'paid' || inv.status === 'مدفوعة');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleDelete = (id: string, name: string) => {
    setInvoiceToDelete({ id, name });
  };

  const handleConfirmDelete = async () => {
    if (!invoiceToDelete) return;
    setIsDeleting(true);
    await deleteInvoice(invoiceToDelete.id);
    setIsDeleting(false);
    setInvoiceToDelete(null);
    await loadData();
  };

  const handleTogglePaid = async (inv: Invoice) => {
    const isCurrentlyPaid = inv.status === 'paid' || inv.status === 'مدفوعة';
    const newStatus = isCurrentlyPaid ? 'unpaid' : 'paid';
    const total = inv.total_amount ?? inv.amount ?? 0;

    await updateInvoice(inv.id, {
      status: newStatus,
      paid_amount: newStatus === 'paid' ? total : 0,
      remaining_amount: newStatus === 'paid' ? 0 : total,
      paid_at: newStatus === 'paid' ? new Date().toISOString() : undefined,
    });
    loadData();
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (uploadEvent) => {
        setImageUrl(uploadEvent.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!invoiceName.trim()) {
      setFormError('يرجى كتابة اسم الفاتورة أو العميل');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setFormError('يرجى كتابة مبلغ صحيح أكبر من الصفر');
      return;
    }

    const numAmount = Number(amount);
    const invoiceStatus = isPaid ? 'paid' : 'unpaid';

    setIsSaving(true);
    try {
      if (editingInvoice) {
        await updateInvoice(editingInvoice.id, {
          client_name: invoiceName.trim(),
          description: invoiceName.trim(),
          date,
          total_amount: numAmount,
          amount: numAmount,
          paid_amount: isPaid ? numAmount : 0,
          remaining_amount: isPaid ? 0 : numAmount,
          status: invoiceStatus,
          invoice_image_url: imageUrl,
        });
      } else {
        await createInvoice({
          client_name: invoiceName.trim(),
          description: invoiceName.trim(),
          date,
          total_amount: numAmount,
          amount: numAmount,
          paid_amount: isPaid ? numAmount : 0,
          remaining_amount: isPaid ? 0 : numAmount,
          status: invoiceStatus,
          invoice_image_url: imageUrl,
        });
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err) {
      console.error('Failed to save invoice:', err);
      setFormError('فشل حفظ بيانات الفاتورة');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadPdf = async (inv: Invoice) => {
    setIsExportingPdf(true);
    try {
      const invAmount = inv.total_amount ?? inv.amount ?? 0;
      const isPaidItem = inv.status === 'paid' || inv.status === 'مدفوعة';
      await printOfficialReport({
        title: `فاتورة نقدية — ${inv.client_name || inv.description || 'فاتورة'}`,
        period: `تاريخ الفاتورة: ${formatArabicDate(inv.date)}`,
        metaItems: [
          { label: 'اسم الفاتورة / العميل', value: inv.client_name || inv.description || '—' },
          { label: 'التاريخ', value: formatArabicDate(inv.date) },
          { label: 'حالة السداد', value: isPaidItem ? 'تم السداد' : 'مستحقة للدفع' },
        ],
        summaryCards: [
          { label: 'المبلغ الإجمالي للفاتورة', value: formatCurrency(invAmount), highlight: true },
          { label: 'حالة الدفع', value: isPaidItem ? 'تم السداد' : 'مستحقة للدفع' },
        ],
        tables: [
          {
            title: 'تفاصيل الفاتورة',
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
              { header: 'التاريخ', align: 'center', render: (r) => formatArabicDate(r.date) },
              { header: 'اسم الفاتورة / العميل', align: 'right', render: (r) => r.client_name || r.description || '—' },
              { header: 'المبلغ', align: 'left', render: (r) => formatCurrency(r.total_amount ?? r.amount ?? 0) },
              {
                header: 'حالة السداد',
                align: 'center',
                render: (r) => (r.status === 'paid' || r.status === 'مدفوعة' ? 'تم السداد' : 'مستحقة للدفع'),
              },
            ],
            rows: [inv],
            footerCells: [
              { colSpan: 3, content: 'الإجمالي:', align: 'right' },
              { content: formatCurrency(invAmount), align: 'left' },
              { content: '', align: 'center' },
            ],
          },
        ],
      });
    } catch (err) {
      console.error(err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const filteredInvoices = invoices.filter((i) => {
    const isPaidItem = i.status === 'paid' || i.status === 'مدفوعة';
    if (filterStatus === 'paid' && !isPaidItem) return false;
    if (filterStatus === 'unpaid' && isPaidItem) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const nameMatch = (i.client_name || '').toLowerCase().includes(q);
      const descMatch = (i.description || '').toLowerCase().includes(q);
      return nameMatch || descMatch;
    }
    return true;
  });

  const totalFilteredAmount = filteredInvoices.reduce(
    (sum, inv) => sum + (inv.total_amount ?? inv.amount ?? 0),
    0
  );
  const paidFilteredAmount = filteredInvoices
    .filter((inv) => inv.status === 'paid' || inv.status === 'مدفوعة')
    .reduce((sum, inv) => sum + (inv.total_amount ?? inv.amount ?? 0), 0);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10 select-none" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            سجل الفواتير والمطالبات
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            إصدار ومتابعة الفواتير النقدية، رفع صور المستندات والإيصالات، وتتبع حالة السداد
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-md text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-2xs whitespace-nowrap self-start sm:self-auto"
        >
          <span>إضافة فاتورة جديدة</span>
        </button>
      </div>

      {/* Filter and Search Row */}
      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Status Pills */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setFilterStatus('')}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
              filterStatus === ''
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            الكل ({invoices.length})
          </button>
          <button
            onClick={() => setFilterStatus('paid')}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
              filterStatus === 'paid'
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            تم السداد
          </button>
          <button
            onClick={() => setFilterStatus('unpaid')}
            className={`px-3 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
              filterStatus === 'unpaid'
                ? 'bg-rose-700 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            مستحقة للدفع
          </button>
        </div>

        {/* Quick Summary Pill */}
        <div className="flex items-center gap-2.5 text-xs">
          <div className="bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-md text-slate-700">
            <span className="text-[11px] text-slate-500">إجمالي الفواتير: </span>
            <strong className="font-mono text-slate-900 font-bold mr-1">{formatCurrency(totalFilteredAmount)}</strong>
          </div>
          <span className="text-slate-300">|</span>
          <div className="bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-md text-slate-700">
            <span className="text-[11px] text-slate-500">تم تحصيل: </span>
            <strong className="font-mono text-emerald-700 font-bold mr-1">{formatCurrency(paidFilteredAmount)}</strong>
          </div>
        </div>

        {/* Search Input */}
        <div className="w-full sm:w-64">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full px-3 py-1 border border-slate-200 rounded-md bg-slate-50 text-xs outline-none focus:bg-white focus:border-orange-500"
          />
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                <th className="py-2.5 px-3.5">اسم الفاتورة / العميل</th>
                <th className="py-2.5 px-3.5">التاريخ</th>
                <th className="py-2.5 px-3.5">المبلغ</th>
                <th className="py-2.5 px-3.5 text-center">المستند المرفق</th>
                <th className="py-2.5 px-3.5 text-center">حالة السداد</th>
                <th className="py-2.5 px-3.5 text-center no-print">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 text-xs">
                    لا توجد فواتير مسجلة
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((inv) => {
                  const isPaidItem = inv.status === 'paid' || inv.status === 'مدفوعة';
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 transition">
                      {/* اسم الفاتورة */}
                      <td className="py-2.5 px-3.5">
                        <span className="font-bold text-slate-900">
                          {inv.client_name || inv.description || 'فاتورة'}
                        </span>
                      </td>

                      {/* التاريخ */}
                      <td className="py-2.5 px-3.5 font-mono text-slate-600 whitespace-nowrap">
                        {formatArabicDate(inv.date)}
                      </td>

                      {/* المبلغ */}
                      <td className="py-2.5 px-3.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatCurrency(inv.total_amount ?? inv.amount ?? 0)}
                      </td>

                      {/* صورة الفاتورة / عرض الفاتورة */}
                      <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                        <button
                          onClick={() => setViewingInvoice(inv)}
                          className={`px-2.5 py-1 rounded text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer ${
                            inv.invoice_image_url
                              ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200'
                              : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <span>{inv.invoice_image_url ? 'عرض المستند' : 'التفاصيل'}</span>
                        </button>
                      </td>

                      {/* حالة الدفع */}
                      <td className="py-2.5 px-3.5 text-center whitespace-nowrap">
                        <button
                          onClick={() => handleTogglePaid(inv)}
                          title="انقر لتغيير حالة الدفع"
                          className={`px-2.5 py-0.5 rounded text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer border ${
                            isPaidItem
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          {isPaidItem ? (
                            <span>تم السداد</span>
                          ) : (
                            <span>مستحقة للدفع</span>
                          )}
                        </button>
                      </td>

                      {/* الإجراءات */}
                      <td className="py-2.5 px-3.5 text-center whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDownloadPdf(inv)}
                            className="p-1.5 text-slate-700 hover:text-slate-950 bg-slate-100 hover:bg-slate-200 rounded-md transition cursor-pointer flex items-center justify-center"
                            title="طباعة الفاتورة PDF"
                            aria-label="طباعة الفاتورة"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleEdit(inv)}
                            className="px-2 py-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition cursor-pointer"
                            title="تعديل"
                          >
                            تعديل
                          </button>
                          <button
                            onClick={() => handleDelete(inv.id, inv.client_name || 'الفاتورة')}
                            className="px-2 py-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 rounded transition cursor-pointer"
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
      </div>

      {/* Add / Edit Invoice Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-md w-full p-5 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900">
                {editingInvoice ? 'تعديل بيانات الفاتورة' : 'إضافة فاتورة جديدة'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-3.5 p-2.5 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-lg flex items-center gap-2">
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3.5">
              {/* اسم الفاتورة */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اسم الفاتورة / العميل
                </label>
                <input
                  type="text"
                  required
                  value={invoiceName}
                  onChange={(e) => setInvoiceName(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-xs bg-slate-50 focus:bg-white focus:border-orange-500 outline-none"
                  autoFocus
                />
              </div>

              {/* المبلغ والتاريخ */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    المبلغ (ج.م)
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={amount}
                    onChange={(e) =>
                      setAmount(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-xs font-mono font-bold bg-slate-50 focus:bg-white focus:border-orange-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    التاريخ
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-200 rounded-md text-xs bg-slate-50 focus:bg-white focus:border-orange-500 outline-none font-mono"
                  />
                </div>
              </div>

              {/* رفع صورة الفاتورة */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  المستند المرفق (اختياري)
                </label>
                {imageUrl ? (
                  <div className="border border-slate-200 rounded-md p-2 bg-slate-50 flex items-center justify-between">
                    <img
                      src={imageUrl}
                      alt="صورة الفاتورة"
                      className="h-12 w-16 object-cover rounded"
                    />
                    <span className="text-xs text-slate-600 font-medium">مستند مرفق</span>
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      className="px-2 py-0.5 bg-rose-50 text-rose-600 rounded text-xs font-semibold hover:bg-rose-100"
                    >
                      إزالة
                    </button>
                  </div>
                ) : (
                  <label className="border border-dashed border-slate-200 hover:border-slate-400 rounded-md p-3 flex flex-col items-center justify-center gap-1 cursor-pointer bg-slate-50 hover:bg-slate-100 transition">
                    <span className="text-xs font-medium text-slate-700">
                      اضغط لإرفاق صورة الفاتورة أو الإيصال
                    </span>
                    <span className="text-[10px] text-slate-400">PNG, JPG, JPEG</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageFileChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* حالة الدفع */}
              <div className="pt-1">
                <label className="flex items-center gap-2 cursor-pointer select-none bg-slate-50 p-2.5 rounded-md border border-slate-200">
                  <input
                    type="checkbox"
                    checked={isPaid}
                    onChange={(e) => setIsPaid(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
                  />
                  <span className="text-xs font-semibold text-slate-800">
                    تم سداد وتحصيل هذه الفاتورة بالفعل
                  </span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 border border-slate-200 text-slate-600 rounded-md font-medium hover:bg-slate-50 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-md font-semibold cursor-pointer shadow-2xs"
                >
                  حفظ الفاتورة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Invoice Modal */}
      {viewingInvoice && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-lg w-full p-5 shadow-xl border border-slate-200 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-slate-900">
                  تفاصيل الفاتورة: {viewingInvoice.client_name || viewingInvoice.description}
                </h3>
              </div>
              <button
                onClick={() => setViewingInvoice(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {/* Quick Details Card */}
              <div className="grid grid-cols-3 gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md text-center">
                <div>
                  <span className="text-[10px] text-slate-500 block">التاريخ</span>
                  <span className="text-xs font-semibold text-slate-800 font-mono">
                    {formatArabicDate(viewingInvoice.date)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">المبلغ</span>
                  <span className="text-xs font-bold text-slate-900 font-mono">
                    {formatCurrency(viewingInvoice.total_amount ?? viewingInvoice.amount ?? 0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">الحالة</span>
                  <span
                    className={`text-xs font-semibold ${
                      viewingInvoice.status === 'paid' || viewingInvoice.status === 'مدفوعة'
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {viewingInvoice.status === 'paid' || viewingInvoice.status === 'مدفوعة'
                      ? 'تم السداد'
                      : 'مستحقة للدفع'}
                  </span>
                </div>
              </div>

              {/* Uploaded Image or Placeholder */}
              {viewingInvoice.invoice_image_url ? (
                <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-950 flex items-center justify-center p-1">
                  <img
                    src={viewingInvoice.invoice_image_url}
                    alt="صورة الفاتورة"
                    className="max-h-80 w-auto object-contain rounded"
                  />
                </div>
              ) : (
                <div className="border border-dashed border-slate-200 rounded-md p-6 text-center bg-slate-50">
                  <p className="text-xs font-semibold text-slate-600">لا توجد صورة مرفقة لهذه الفاتورة</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    يمكنك تعديل بيانات الفاتورة وإرفاق صورة المستند
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 mt-2 border-t border-slate-100 text-xs">
              <button
                onClick={() => {
                  handleTogglePaid(viewingInvoice);
                  setViewingInvoice((prev) =>
                    prev
                      ? {
                          ...prev,
                          status:
                            prev.status === 'paid' || prev.status === 'مدفوعة'
                              ? 'unpaid'
                              : 'paid',
                        }
                      : null
                  );
                }}
                className={`px-3 py-1.5 rounded-md font-semibold transition cursor-pointer flex items-center gap-1 border ${
                  viewingInvoice.status === 'paid' || viewingInvoice.status === 'مدفوعة'
                    ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                }`}
              >
                <span>
                  {viewingInvoice.status === 'paid' || viewingInvoice.status === 'مدفوعة'
                    ? 'تحويل إلى مستحقة للدفع'
                    : 'تسجيل كـ تم السداد'}
                </span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleDownloadPdf(viewingInvoice)}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md font-medium flex items-center gap-1 cursor-pointer"
                >
                  <span>تحميل PDF</span>
                </button>
                <button
                  onClick={() => setViewingInvoice(null)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-md font-medium cursor-pointer flex items-center justify-center gap-1"
                  title="إغلاق"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hidden Printable PDF Container */}
      <div className="hidden">
        <div ref={printRef} className="p-8 bg-white text-slate-900 font-sans" dir="rtl">
          {activeInvoiceForPrint && (
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b pb-4">
                <MarsiliaLogo size="md" />
                <div className="text-left font-mono">
                  <p className="text-sm font-bold text-slate-500">فاتورة نقدية</p>
                  <p className="text-xs text-slate-400">{formatArabicDate(activeInvoiceForPrint.date)}</p>
                </div>
              </div>

              <div className="border border-slate-200 rounded-md p-4 bg-slate-50">
                <h2 className="text-lg font-black text-slate-900 mb-2">
                  {activeInvoiceForPrint.client_name || activeInvoiceForPrint.description}
                </h2>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-slate-500">المبلغ الإجمالي:</span>
                    <span className="font-mono font-bold text-base text-slate-900 mr-2">
                      {formatCurrency(
                        activeInvoiceForPrint.total_amount ?? activeInvoiceForPrint.amount ?? 0
                      )}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">حالة الدفع:</span>
                    <span className="font-bold mr-2">
                      {activeInvoiceForPrint.status === 'paid' ||
                      activeInvoiceForPrint.status === 'مدفوعة'
                        ? 'تم السداد بنجاح'
                        : 'مستحقة للدفع'}
                    </span>
                  </div>
                </div>
              </div>

              {activeInvoiceForPrint.invoice_image_url && (
                <div className="border border-slate-200 rounded-md p-2 text-center">
                  <p className="text-xs font-bold text-slate-500 mb-2">صورة الإيصال المرفقة:</p>
                  <img
                    src={activeInvoiceForPrint.invoice_image_url}
                    alt="صورة الإيصال"
                    className="max-h-80 mx-auto object-contain rounded"
                  />
                </div>
              )}

              <div className="pt-8 border-t text-center text-xs text-slate-400">
                Marsilia Travel • نظام إدارة الرحلات والتشغيل
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={Boolean(invoiceToDelete)}
        title="حذف فاتورة"
        message={`هل أنت متأكد من حذف الفاتورة "${invoiceToDelete?.name || ''}"؟.`}
        isDeleting={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setInvoiceToDelete(null)}
      />
    </div>
  );
}
