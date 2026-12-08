import React, { useState, useEffect } from 'react';
import { toLocalDateString } from '../utils/dates';
import {
  TripBooking,
  TripVehicleAssignment,
  ExternalTripFleet,
  TripBookingStatus,
  ClientSettlementStatus,
} from '../types/tripBooking';
import { Driver, Vehicle } from '../types';
import { getArabicDayName } from '../services/tripBookingService';
import { X, Plus, Trash2, Calendar, MapPin, User, Car, DollarSign, CheckCircle2, AlertCircle } from 'lucide-react';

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
  const getTodayStr = () => toLocalDateString();

  const [tripStartDate, setTripStartDate] = useState<string>(getTodayStr());
  const [tripEndDate, setTripEndDate] = useState<string>(getTodayStr());
  const [route, setRoute] = useState<string>('');
  const [clientName, setClientName] = useState<string>('');
  const [clientPhone, setClientPhone] = useState<string>('');
  const [vehiclesCount, setVehiclesCount] = useState<number>(1);
  const [assignedVehicles, setAssignedVehicles] = useState<TripVehicleAssignment[]>([
    { vehicleId: '', vehicleName: '', driverId: '', driverName: '', driverAdvance: 0, vehicleRate: 0 },
  ]);
  const [vehicleRate, setVehicleRate] = useState<number>(0);
  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [depositAmount, setDepositAmount] = useState<number>(0);
  const [depositReceiver, setDepositReceiver] = useState<string>('احمد');
  const [status, setStatus] = useState<TripBookingStatus>('confirmed');
  const [clientSettlementStatus, setClientSettlementStatus] = useState<ClientSettlementStatus>('not_received');
  const [notes, setNotes] = useState<string>('');

  // Quick external driver modal inside booking modal
  const [isAddExternalOpen, setIsAddExternalOpen] = useState(false);
  const [extDriverName, setExtDriverName] = useState('');
  const [extDriverPhone, setExtDriverPhone] = useState('');
  const [extVehicleName, setExtVehicleName] = useState('');
  const [extPlateNumber, setExtPlateNumber] = useState('');
  const [extNotes, setExtNotes] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (initialBooking) {
      setTripStartDate(initialBooking.tripStartDate);
      setTripEndDate(initialBooking.tripEndDate || initialBooking.tripStartDate);
      setRoute(initialBooking.route || '');
      setClientName(initialBooking.clientName || '');
      setClientPhone(initialBooking.clientPhone || '');
      setVehiclesCount(initialBooking.vehiclesCount || 1);
      setAssignedVehicles(
        initialBooking.assignedVehicles && initialBooking.assignedVehicles.length > 0
          ? initialBooking.assignedVehicles
          : [{ vehicleId: '', vehicleName: '', driverId: '', driverName: '', driverAdvance: 0, vehicleRate: initialBooking.vehicleRate || 0 }]
      );
      setVehicleRate(initialBooking.vehicleRate || 0);
      setTotalAmount(initialBooking.totalAmount || 0);
      setDepositAmount(initialBooking.depositAmount || 0);
      setDepositReceiver(initialBooking.depositReceiver || 'احمد');
      setStatus(initialBooking.status || 'confirmed');
      setClientSettlementStatus(initialBooking.clientSettlementStatus || 'not_received');
      setNotes(initialBooking.notes || '');
    } else {
      const start = initialDate || getTodayStr();
      setTripStartDate(start);
      setTripEndDate(start);
      setRoute('');
      setClientName('');
      setClientPhone('');
      setVehiclesCount(1);
      setAssignedVehicles([
        { vehicleId: '', vehicleName: '', driverId: '', driverName: '', driverAdvance: 0, vehicleRate: 0 },
      ]);
      setVehicleRate(0);
      setTotalAmount(0);
      setDepositAmount(0);
      setDepositReceiver('احمد');
      setStatus('confirmed');
      setClientSettlementStatus('not_received');
      setNotes('');
    }
    setErrorMessage('');
  }, [initialBooking, initialDate, isOpen]);

  // Sync count of assigned vehicles when vehiclesCount changes
  const handleVehiclesCountChange = (newCount: number) => {
    const validCount = Math.max(1, newCount);
    setVehiclesCount(validCount);

    setAssignedVehicles((prev) => {
      const next = [...prev];
      if (next.length < validCount) {
        while (next.length < validCount) {
          next.push({
            vehicleId: '',
            vehicleName: '',
            driverId: '',
            driverName: '',
            driverAdvance: 0,
            vehicleRate: vehicleRate || 0,
          });
        }
      } else if (next.length > validCount) {
        next.splice(validCount);
      }
      return next;
    });

    if (vehicleRate > 0) {
      setTotalAmount(vehicleRate * validCount);
    }
  };

  const handleVehicleRateChange = (rate: number) => {
    setVehicleRate(rate);
    setTotalAmount(rate * vehiclesCount);
    // update individual vehicle rates
    setAssignedVehicles((prev) =>
      prev.map((v) => ({
        ...v,
        vehicleRate: v.vehicleRate && v.vehicleRate > 0 ? v.vehicleRate : rate,
      }))
    );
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
      updateAssignedVehicle(index, {
        vehicleId: '',
        vehicleName: '',
        driverId: '',
        driverName: '',
        isExternal: false,
      });
      return;
    }

    if (selectedValue.startsWith('ext_')) {
      const extId = selectedValue.replace('ext_', '');
      const found = externalFleet.find((f) => f.id === extId);
      if (found) {
        updateAssignedVehicle(index, {
          vehicleId: found.id,
          vehicleName: `${found.vehicleName} (${found.plateNumber || 'خارجي'})`,
          driverId: found.id,
          driverName: found.driverName,
          isExternal: true,
        });
      }
    } else {
      // Company fleet: driver_id or vehicle_id
      // Format: comp_vehId_drvId
      const parts = selectedValue.split('__');
      const vId = parts[1] || '';
      const dId = parts[2] || '';

      const matchedVeh = vehicles.find((v) => v.id === vId);
      const matchedDrv = drivers.find((d) => d.id === dId);

      updateAssignedVehicle(index, {
        vehicleId: vId,
        vehicleName: matchedVeh ? matchedVeh.name : 'سيارة مارسيليا',
        driverId: dId,
        driverName: matchedDrv ? matchedDrv.name : 'سائق مارسيليا',
        isExternal: false,
      });
    }
  };

  const handleCreateExternalFleet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extDriverName || !extVehicleName) return;

    const newExt: ExternalTripFleet = {
      id: `ext_${Date.now()}`,
      driverName: extDriverName.trim(),
      driverPhone: extDriverPhone.trim(),
      vehicleName: extVehicleName.trim(),
      plateNumber: extPlateNumber.trim(),
      notes: extNotes.trim(),
      createdAt: new Date().toISOString(),
    };

    await onAddExternalFleet(newExt);
    setIsAddExternalOpen(false);
    setExtDriverName('');
    setExtDriverPhone('');
    setExtVehicleName('');
    setExtPlateNumber('');
    setExtNotes('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!route.trim()) {
      setErrorMessage('يرجى كتابة خط السير أو وجهة الرحلة');
      return;
    }
    if (!tripStartDate) {
      setErrorMessage('يرجى تحديد تاريخ الرحلة');
      return;
    }

    setIsSaving(true);
    setErrorMessage('');

    try {
      const dayName = getArabicDayName(tripStartDate);
      const effectiveEndDate = tripEndDate >= tripStartDate ? tripEndDate : tripStartDate;
      const remaining = Math.max(0, (totalAmount || 0) - (depositAmount || 0));

      const bookingToSave: TripBooking = {
        id: initialBooking ? initialBooking.id : `trip_${Date.now()}`,
        tripStartDate,
        tripEndDate: effectiveEndDate,
        dayName,
        route: route.trim(),
        clientName: clientName.trim() || 'عميل نقدي',
        clientPhone: clientPhone.trim(),
        vehiclesCount,
        assignedVehicles,
        vehicleRate,
        totalAmount,
        depositAmount,
        depositReceiver: depositReceiver.trim(),
        remainingAmount: remaining,
        status,
        clientSettlementStatus,
        notes: notes.trim(),
        createdAt: initialBooking ? initialBooking.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await onSave(bookingToSave);
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'حدث خطأ أثناء حفظ حجز الرحلة');
    } finally {
      setIsSaving(false);
    }
  };

  const routeSuggestions = [
    'العين السخنة (مبيت)',
    'ميت غمر ← القاهرة',
    'ميت غمر ← إسكندرية',
    'القاهرة',
    'شرم الشيخ',
    'مرسى مطروح',
    'الغردقة',
    'الفيوم - وادي الريان',
    'المنصورة ← الإسكندرية',
    'بورسعيد',
  ];

  if (!isOpen) return null;

  const currentDayName = getArabicDayName(tripStartDate);
  const remainingCalculated = Math.max(0, (totalAmount || 0) - (depositAmount || 0));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto" dir="rtl">
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-6">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30">
              <Car className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-tight">
                {initialBooking ? 'تعديل بيانات حجز الرحلة' : 'تسجيل حجز رحلة جديدة'}
              </h2>
              <p className="text-xs text-slate-400">
                إدارة حجوزات السياحة والرحلات الخاصة والسيارات المشغلة
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMessage && (
          <div className="m-4 p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-sm flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0 text-slate-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Section 1: Dates & Route */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-slate-700" />
              <span>الموعد وخط السير</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  تاريخ بداية الرحلة <span className="text-slate-500">*</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={tripStartDate}
                    onChange={(e) => {
                      setTripStartDate(e.target.value);
                      if (tripEndDate < e.target.value) {
                        setTripEndDate(e.target.value);
                      }
                    }}
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                  {currentDayName && (
                    <span className="px-2.5 py-1.5 bg-slate-200 text-slate-800 text-xs font-bold rounded-lg whitespace-nowrap">
                      {currentDayName}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  تاريخ الرجوع / نهاية الرحلة
                </label>
                <input
                  type="date"
                  value={tripEndDate}
                  min={tripStartDate}
                  onChange={(e) => setTripEndDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  خط السير / الوجهة <span className="text-slate-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="مثال: العين السخنة (مبيت)"
                  value={route}
                  onChange={(e) => setRoute(e.target.value)}
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            {/* Quick Suggestions for Route */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-semibold text-slate-500">اقتراحات سريعة:</span>
              {routeSuggestions.map((sug) => (
                <button
                  type="button"
                  key={sug}
                  onClick={() => setRoute(sug)}
                  className="text-[11px] px-2 py-0.5 rounded-md bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 transition"
                >
                  {sug}
                </button>
              ))}
            </div>
          </div>

          {/* Section 2: Client & Contact */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
              <User className="w-4 h-4 text-slate-700" />
              <span>بيانات العميل / الوسيط</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  اسم العميل أو الوسيط
                </label>
                <input
                  type="text"
                  placeholder="مثال: عبده نزيه / سامح الروماني / أسامة"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  هاتف العميل / التواصل
                </label>
                <input
                  type="tel"
                  placeholder="0100..."
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  حالة الحساب مع العميل
                </label>
                <select
                  value={clientSettlementStatus}
                  onChange={(e) => setClientSettlementStatus(e.target.value as ClientSettlementStatus)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="not_received">لم يستلم (متبقي عليه)</option>
                  <option value="received">تم الاستلام (سدد بالكامل)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 3: Vehicles & Drivers Allocation */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                <Car className="w-4 h-4 text-slate-700" />
                <span>تخصيص السيارات والسائقين (أسطول مارسيليا وسائقين خارجيين)</span>
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddExternalOpen(true)}
                  className="px-2.5 py-1 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg flex items-center gap-1 transition shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ سائق / عربية خارجية</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  عدد العربيات المشغلة
                </label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={vehiclesCount}
                  onChange={(e) => handleVehiclesCountChange(parseInt(e.target.value, 10) || 1)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-bold text-center focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  تشغيلة العربية الواحدة (ج.م)
                </label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  placeholder="مثال: 9000"
                  value={vehicleRate || ''}
                  onChange={(e) => handleVehicleRateChange(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-bold focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  إجمالي التشغيلة للرحلة (ج.م)
                </label>
                <input
                  type="number"
                  min="0"
                  value={totalAmount || ''}
                  onChange={(e) => setTotalAmount(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            {/* List of Assigned Vehicles */}
            <div className="space-y-2.5 pt-2">
              {assignedVehicles.map((assigned, idx) => (
                <div
                  key={idx}
                  className="bg-white border border-slate-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center shadow-2xs"
                >
                  <div className="sm:col-span-1 text-center font-bold text-xs text-slate-500">
                    عربية {idx + 1}
                  </div>

                  <div className="sm:col-span-5">
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      اختيار العربية والسائق
                    </label>
                    <select
                      value={
                        assigned.isExternal
                          ? `ext_${assigned.vehicleId}`
                          : assigned.vehicleId && assigned.driverId
                          ? `comp__${assigned.vehicleId}__${assigned.driverId}`
                          : ''
                      }
                      onChange={(e) => handleSelectFleetOption(idx, e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                    >
                      <option value="">-- اختر السيارة والسائق --</option>
                      <optgroup label="أسطول وسائقي مارسيليا">
                        {vehicles.map((v) => {
                          const driver = drivers.find((d) => d.id === v.driver_id) || drivers[0];
                          return (
                            <option
                              key={`v_${v.id}`}
                              value={`comp__${v.id}__${driver ? driver.id : ''}`}
                            >
                              {v.name} {driver ? `- ${driver.name}` : ''}
                            </option>
                          );
                        })}
                      </optgroup>
                      {externalFleet.length > 0 && (
                        <optgroup label="سائقين وسيارات خارجية للرحلات">
                          {externalFleet.map((ext) => (
                            <option key={ext.id} value={`ext_${ext.id}`}>
                              {ext.vehicleName} - {ext.driverName} (خارجي)
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      تشغيلة هذه العربية (ج.م)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={assigned.vehicleRate || ''}
                      placeholder={vehicleRate ? String(vehicleRate) : '0'}
                      onChange={(e) =>
                        updateAssignedVehicle(idx, { vehicleRate: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white text-center font-bold"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                      عهدة السائق (مصاريف طريق)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={assigned.driverAdvance || ''}
                      placeholder="0"
                      onChange={(e) =>
                        updateAssignedVehicle(idx, { driverAdvance: parseFloat(e.target.value) || 0 })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white text-center font-bold text-amber-700"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 4: Financials & Deposits */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
              <DollarSign className="w-4 h-4 text-slate-700" />
              <span>الماليات والعربون والتحصيل</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  العربون المدفوع (ج.م)
                </label>
                <input
                  type="number"
                  min="0"
                  value={depositAmount || ''}
                  onChange={(e) => setDepositAmount(parseFloat(e.target.value) || 0)}
                  placeholder="0"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  المستلم / طريقة العربون
                </label>
                <input
                  type="text"
                  placeholder="مثال: أحمد / انستا باي - أيمن"
                  value={depositReceiver}
                  onChange={(e) => setDepositReceiver(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  المتبقي للتحصيل
                </label>
                <div className="px-3 py-2 border border-slate-200 rounded-lg text-sm bg-slate-100 font-black text-slate-800 text-center">
                  {remainingCalculated.toLocaleString('ar-EG')} ج.م
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  حالة الحجز
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TripBookingStatus)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-bold focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  <option value="confirmed">مؤكد</option>
                  <option value="pending_deposit">ناقص (عربون جزئي)</option>
                  <option value="completed">منتهي</option>
                  <option value="cancelled">ملغي</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 5: Notes */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              ملاحظات وتفاصيل إضافية (مبيت، الكارتة على الزبون، إلخ)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: مبيت - الرجوع السبت 31 أكتوبر، الكارتة والباركنج على الزبون، الحجز طرف أسامة..."
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200">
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
              className="px-6 py-2.5 text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl shadow-md transition flex items-center gap-2"
            >
              {isSaving ? (
                <span>جاري الحفظ...</span>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-slate-400" />
                  <span>{initialBooking ? 'تحديث حجز الرحلة' : 'حفظ حجز الرحلة'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Quick Modal: Add External Fleet */}
      {isAddExternalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-5 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <Car className="w-4 h-4 text-amber-600" />
                <span>إضافة سائق / عربية خارجية للرحلات</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAddExternalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateExternalFleet} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  اسم السائق الخارجي <span className="text-slate-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="مثال: عماد حسني"
                  value={extDriverName}
                  onChange={(e) => setExtDriverName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  هاتف السائق
                </label>
                <input
                  type="tel"
                  placeholder="010..."
                  value={extDriverPhone}
                  onChange={(e) => setExtDriverPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    موديل / اسم العربية <span className="text-slate-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="مثال: تويوتا هايس"
                    value={extVehicleName}
                    onChange={(e) => setExtVehicleName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    رقم اللوحة
                  </label>
                  <input
                    type="text"
                    placeholder="مثال: د ج 8412"
                    value={extPlateNumber}
                    onChange={(e) => setExtPlateNumber(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ملاحظات
                </label>
                <input
                  type="text"
                  placeholder="مثال: عربية 14 راكب مكيفة"
                  value={extNotes}
                  onChange={(e) => setExtNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddExternalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                >
                  حفظ السائق الخارجي
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
