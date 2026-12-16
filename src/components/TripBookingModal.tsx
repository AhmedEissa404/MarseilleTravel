import React, { useState, useEffect } from 'react';
import { toLocalDateString } from '../utils/dates';
import {
  TripBooking,
  TripVehicleAssignment,
  ExternalTripFleet,
  TripBookingStatus,
} from '../types/tripBooking';
import { Driver, Vehicle } from '../types';
import { getArabicDayName, validateTripBookingEssentials } from '../services/tripBookingService';
import { X, Plus, CheckCircle2, AlertCircle } from 'lucide-react';

interface TripBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (booking: TripBooking) => Promise<void>;
  initialBooking?: TripBooking | null;
  drivers: Driver[];
  vehicles: Vehicle[];
  externalFleet: ExternalTripFleet[];
  onAddExternalFleet: (fleet: ExternalTripFleet) => Promise<void>;
  initialDate?: string;
}

const emptyAssignment = (): TripVehicleAssignment => ({
  vehicleId: '',
  vehicleName: '',
  driverId: '',
  driverName: '',
});

export default function TripBookingModal({
  isOpen,
  onClose,
  onSave,
  initialBooking,
  drivers,
  vehicles,
  externalFleet,
  onAddExternalFleet,
  initialDate,
}: TripBookingModalProps) {
  const [tripStartDate, setTripStartDate] = useState<string>(toLocalDateString());
  const [tripEndDate, setTripEndDate] = useState<string>(toLocalDateString());
  const [route, setRoute] = useState<string>('');
  const [clientName, setClientName] = useState<string>('');
  const [vehiclesCount, setVehiclesCount] = useState<number>(1);
  const [assignedVehicles, setAssignedVehicles] = useState<TripVehicleAssignment[]>([emptyAssignment()]);
  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [depositAmount, setDepositAmount] = useState<number>(0);
  const [status, setStatus] = useState<TripBookingStatus>('confirmed');

  const [isAddExternalOpen, setIsAddExternalOpen] = useState(false);
  const [extDriverName, setExtDriverName] = useState('');
  const [extVehicleName, setExtVehicleName] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (initialBooking) {
      setTripStartDate(initialBooking.tripStartDate);
      setTripEndDate(initialBooking.tripEndDate || initialBooking.tripStartDate);
      setRoute(initialBooking.route || '');
      setClientName(initialBooking.clientName || '');
      setVehiclesCount(initialBooking.vehiclesCount || 1);
      setAssignedVehicles(
        initialBooking.assignedVehicles && initialBooking.assignedVehicles.length > 0
          ? initialBooking.assignedVehicles
          : [emptyAssignment()]
      );
      setTotalAmount(initialBooking.totalAmount || 0);
      setDepositAmount(initialBooking.depositAmount || 0);
      setStatus(initialBooking.status || 'confirmed');
    } else {
      const start = initialDate || toLocalDateString();
      setTripStartDate(start);
      setTripEndDate(start);
      setRoute('');
      setClientName('');
      setVehiclesCount(1);
      setAssignedVehicles([emptyAssignment()]);
      setTotalAmount(0);
      setDepositAmount(0);
      setStatus('confirmed');
    }
    setErrorMessage('');
  }, [initialBooking, initialDate, isOpen]);

  const handleVehiclesCountChange = (newCount: number) => {
    const validCount = Math.max(1, newCount);
    setVehiclesCount(validCount);
    setAssignedVehicles((prev) => {
      const next = [...prev];
      while (next.length < validCount) next.push(emptyAssignment());
      return next.slice(0, validCount);
    });
  };

  const updateAssignedVehicle = (index: number, updates: Partial<TripVehicleAssignment>) => {
    setAssignedVehicles((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], ...updates };
      return next;
    });
  };

  const handleSelectFleetOption = (index: number, selectedValue: string) => {
    if (!selectedValue) {
      updateAssignedVehicle(index, { vehicleId: '', vehicleName: '', driverId: '', driverName: '', isExternal: false });
      return;
    }
    if (selectedValue.startsWith('ext_')) {
      const found = externalFleet.find((f) => f.id === selectedValue.replace('ext_', ''));
      if (found) {
        updateAssignedVehicle(index, {
          vehicleId: found.id,
          vehicleName: found.vehicleName,
          driverId: found.id,
          driverName: found.driverName,
          isExternal: true,
        });
      }
      return;
    }
    const parts = selectedValue.split('__');
    const vId = parts[1] || '';
    const dId = parts[2] || '';
    const matchedVeh = vehicles.find((v) => v.id === vId);
    const matchedDrv = drivers.find((d) => d.id === dId);
    updateAssignedVehicle(index, {
      vehicleId: vId,
      vehicleName: matchedVeh ? matchedVeh.name : '',
      driverId: dId,
      driverName: matchedDrv ? matchedDrv.name : '',
      isExternal: false,
    });
  };

  const handleCreateExternalFleet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extDriverName.trim() || !extVehicleName.trim()) return;
    await onAddExternalFleet({
      id: `ext_${Date.now()}`,
      driverName: extDriverName.trim(),
      vehicleName: extVehicleName.trim(),
      createdAt: new Date().toISOString(),
    });
    setIsAddExternalOpen(false);
    setExtDriverName('');
    setExtVehicleName('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateTripBookingEssentials({ route, tripStartDate });
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }
    setIsSaving(true);
    setErrorMessage('');
    try {
      const effectiveEndDate = tripEndDate >= tripStartDate ? tripEndDate : tripStartDate;
      await onSave({
        id: initialBooking ? initialBooking.id : `trip_${Date.now()}`,
        tripStartDate,
        tripEndDate: effectiveEndDate,
        dayName: getArabicDayName(tripStartDate),
        route: route.trim(),
        clientName: clientName.trim(),
        vehiclesCount,
        assignedVehicles,
        totalAmount,
        depositAmount,
        remainingAmount: Math.max(0, (totalAmount || 0) - (depositAmount || 0)),
        status,
        createdAt: initialBooking ? initialBooking.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'حدث خطأ أثناء حفظ حجز الرحلة');
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const currentDayName = getArabicDayName(tripStartDate);
  const remainingCalculated = Math.max(0, (totalAmount || 0) - (depositAmount || 0));
  const inputClass =
    'w-full px-3 py-2 border border-slate-300 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand-600';
  const labelClass = 'block text-xs font-bold text-slate-700 mb-1';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-brand-800/60 backdrop-blur-xs overflow-y-auto" dir="rtl">
      <div className="relative w-full max-w-2xl bg-white rounded-xl shadow-sm border border-line overflow-hidden my-6">
        <div className="px-5 py-4 bg-brand-800 text-white flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight">
            {initialBooking ? 'تعديل حجز الرحلة' : 'حجز رحلة جديدة'}
          </h2>
          <button onClick={onClose} aria-label="إغلاق" className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMessage && (
          <div className="m-4 p-3 rounded-xl bg-canvas border border-line text-slate-800 text-sm flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0 text-slate-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>تاريخ الرحلة *</label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={tripStartDate}
                  onChange={(e) => {
                    setTripStartDate(e.target.value);
                    if (tripEndDate < e.target.value) setTripEndDate(e.target.value);
                  }}
                  required
                  className={inputClass}
                />
                {currentDayName && (
                  <span className="px-2.5 py-1.5 bg-slate-200 text-slate-800 text-xs font-bold rounded-xl whitespace-nowrap">
                    {currentDayName}
                  </span>
                )}
              </div>
            </div>
            <div>
              <label className={labelClass}>تاريخ الرجوع</label>
              <input
                type="date"
                value={tripEndDate}
                min={tripStartDate}
                onChange={(e) => setTripEndDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>خط السير / الوجهة *</label>
              <input type="text" value={route} onChange={(e) => setRoute(e.target.value)} required className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>العميل / الوسيط</label>
              <input type="text" value={clientName} onChange={(e) => setClientName(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-end gap-3">
              <div className="w-32">
                <label className={labelClass}>عدد العربيات</label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={vehiclesCount}
                  onChange={(e) => handleVehiclesCountChange(parseInt(e.target.value, 10) || 1)}
                  className={`${inputClass} text-center font-bold`}
                />
              </div>
              <button
                type="button"
                onClick={() => setIsAddExternalOpen(true)}
                className="px-2.5 py-2 text-xs font-bold bg-brand-800 text-ink rounded-xl flex items-center gap-1 transition shadow-card"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>سائق خارجي</span>
              </button>
            </div>

            {assignedVehicles.map((assigned, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500 w-14 shrink-0">عربية {idx + 1}</span>
                <select
                  aria-label={`العربية والسائق ${idx + 1}`}
                  value={
                    assigned.isExternal
                      ? `ext_${assigned.vehicleId}`
                      : assigned.vehicleId && assigned.driverId
                      ? `comp__${assigned.vehicleId}__${assigned.driverId}`
                      : ''
                  }
                  onChange={(e) => handleSelectFleetOption(idx, e.target.value)}
                  className={inputClass}
                >
                  <option value="">اختر السيارة والسائق</option>
                  <optgroup label="مارسيليا">
                    {vehicles.map((v) => {
                      const driver = drivers.find((d) => d.id === v.driver_id) || drivers[0];
                      return (
                        <option key={`v_${v.id}`} value={`comp__${v.id}__${driver ? driver.id : ''}`}>
                          {v.name} {driver ? `- ${driver.name}` : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                  {externalFleet.length > 0 && (
                    <optgroup label="خارجي">
                      {externalFleet.map((ext) => (
                        <option key={ext.id} value={`ext_${ext.id}`}>
                          {ext.vehicleName} - {ext.driverName}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className={labelClass}>إجمالي التشغيلة (ج.م)</label>
              <input
                type="number"
                min="0"
                value={totalAmount || ''}
                onChange={(e) => setTotalAmount(parseFloat(e.target.value) || 0)}
                className={`${inputClass} font-bold`}
              />
            </div>
            <div>
              <label className={labelClass}>العربون (ج.م)</label>
              <input
                type="number"
                min="0"
                value={depositAmount || ''}
                onChange={(e) => setDepositAmount(parseFloat(e.target.value) || 0)}
                className={`${inputClass} font-bold`}
              />
            </div>
            <div>
              <label className={labelClass}>المتبقي</label>
              <div className="px-3 py-2 border border-line rounded-xl text-sm bg-slate-100 font-bold text-slate-800 text-center">
                {remainingCalculated.toLocaleString('ar-EG')} ج.م
              </div>
            </div>
            <div>
              <label className={labelClass}>الحالة</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as TripBookingStatus)} className={`${inputClass} font-bold`}>
                <option value="confirmed">مؤكد</option>
                <option value="pending_deposit">ناقص</option>
                <option value="completed">منتهي</option>
                <option value="cancelled">ملغي</option>
              </select>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-5 py-2 text-sm font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-6 py-2.5 text-sm font-bold text-white bg-brand-700 hover:bg-brand-800 rounded-xl shadow-card transition flex items-center gap-2"
            >
              {isSaving ? (
                <span>جاري الحفظ...</span>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-slate-400" />
                  <span>{initialBooking ? 'تحديث الحجز' : 'حفظ الحجز'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {isAddExternalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-xl p-5 max-w-md w-full shadow-sm border border-line space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-sm text-ink">سائق خارجي</h3>
              <button type="button" onClick={() => setIsAddExternalOpen(false)} aria-label="إغلاق" className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateExternalFleet} className="space-y-3">
              <div>
                <label className={labelClass}>اسم السائق *</label>
                <input type="text" required value={extDriverName} onChange={(e) => setExtDriverName(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>اسم العربية *</label>
                <input type="text" required value={extVehicleName} onChange={(e) => setExtVehicleName(e.target.value)} className={inputClass} />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setIsAddExternalOpen(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-xl">
                  إلغاء
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 rounded-xl">
                  حفظ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
