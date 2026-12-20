import { usePager } from '../services/usePager';
import { findVehicleWithPlate, plateKey } from '../services/duplicates';
import Pager from './Pager';
import { useState, useEffect } from 'react';
import { toNumber } from '../utils/numbers';
import { isDriverExpenseDue } from '../utils/driverExpenseStatus';
import { Driver, Vehicle, University } from '../types';
import {
  getDrivers,
  createDriver,
  updateDriver,
  deleteDriver,
  getVehicles,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  getUniversities,
  getOperations,
  getDriverExpenses,
  getDriverPayments,
  STORAGE_KEYS,
  subscribeDataChanged,
} from '../services/database';
import { formatCurrency, normalizeArabicText } from '../utils/arabic';
import ConfirmModal from './ConfirmModal';
import { X } from 'lucide-react';

interface DriversViewProps {
  onNavigateToWeekly: (driverId: string) => void;
}

interface DriverStat {
  driver: Driver;
  assignedVehicles: Vehicle[];
  assignedUniversities: University[];
  totalUniversityPay: number;
  totalTripPay: number;
  totalExpenses: number;
  totalPaid: number;
  outstandingAdvances: number;
  balanceDue: number;
}

export default function DriversView({ onNavigateToWeekly }: DriversViewProps) {
  const [activeTab, setActiveTab] = useState<'drivers' | 'vehicles'>('drivers');

  const [driverStats, setDriverStats] = useState<DriverStat[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [universities, setUniversities] = useState<University[]>([]);

  // Driver Modal State
  const [isDriverModalOpen, setIsDriverModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverDefaultVehicleId, setDriverDefaultVehicleId] = useState('');
  const [driverNotes, setDriverNotes] = useState('');
  const [driverFormError, setDriverFormError] = useState('');

  // Vehicle Modal State
  const [isVehicleModalOpen, setIsVehicleModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vehicleName, setVehicleName] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [vehicleDriverId, setVehicleDriverId] = useState('');
  const [vehicleNotes, setVehicleNotes] = useState('');
  const [vehicleFormError, setVehicleFormError] = useState('');

  // Search
  const [searchTerm, setSearchTerm] = useState('');

  // Delete State
  const [itemToDelete, setItemToDelete] = useState<{
    type: 'driver' | 'vehicle';
    id: string;
    label: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = async () => {
    const [driversList, vehiclesList, universitiesList, allOps, allExpenses, allPayments] =
      await Promise.all([
        getDrivers(),
        getVehicles(),
        getUniversities(),
        getOperations(),
        getDriverExpenses(),
        getDriverPayments(),
      ]);

    const seenDrv = new Set<string>();
    const uniqueDrivers = driversList.filter((d) => {
      if (!d.id || seenDrv.has(d.id)) return false;
      seenDrv.add(d.id);
      return true;
    });

    const seenVeh = new Set<string>();
    const uniqueVehicles = vehiclesList.filter((v) => {
      if (!v.id || seenVeh.has(v.id)) return false;
      seenVeh.add(v.id);
      return true;
    });

    setDrivers(uniqueDrivers);
    setVehicles(uniqueVehicles);
    setUniversities(universitiesList);

    const stats: DriverStat[] = uniqueDrivers.map((d) => {
      // Find vehicles explicitly assigned or linked
      const assignedVehicles = vehiclesList.filter(
        (v) => v.driver_id === d.id || v.id === d.default_vehicle_id
      );
      const uniIds = assignedVehicles
        .map((v) => v.university_id)
        .filter((id): id is string => Boolean(id));
      const assignedUniversities = universitiesList.filter((u) => uniIds.includes(u.id));

      const driverOps = allOps.filter((o) => o.driver_id === d.id);
      const totalUniversityPay = driverOps
        .filter((o) => o.operation_type === 'university')
        .reduce((sum, o) => sum + toNumber(o.driver_amount), 0);

      const totalTripPay = driverOps
        .filter((o) => o.operation_type === 'trip')
        .reduce((sum, o) => sum + toNumber(o.driver_amount), 0);

      // Only expenses still due are part of the outstanding balance
      const driverExpenses = allExpenses.filter(
        (e) => e.driver_id === d.id && isDriverExpenseDue(e)
      );
      const totalExpenses = driverExpenses.reduce((sum, e) => sum + toNumber(e.amount), 0);

      const driverPayments = allPayments.filter((p) => p.driver_id === d.id);
      const totalPaid = driverPayments.reduce((sum, p) => sum + toNumber(p.amount), 0);
      const outstandingAdvances = driverPayments
        .filter((p) => p.is_repaid !== true)
        .reduce((sum, p) => sum + toNumber(p.amount), 0);

      const totalEntitled = totalUniversityPay + totalTripPay + totalExpenses;
      const balanceDue = totalEntitled - totalPaid;

      return {
        driver: d,
        assignedVehicles,
        assignedUniversities,
        totalUniversityPay,
        totalTripPay,
        totalExpenses,
        totalPaid,
        outstandingAdvances,
        balanceDue,
      };
    });

    setDriverStats(stats);
  };

  useEffect(() => {
    loadData();
    const handleUpdate = () => loadData();
    // Only the tables this screen reads.
    return subscribeDataChanged(
      [
        STORAGE_KEYS.DRIVERS,
        STORAGE_KEYS.VEHICLES,
        STORAGE_KEYS.DRIVER_EXPENSES,
        STORAGE_KEYS.DRIVER_PAYMENTS,
        STORAGE_KEYS.OPERATIONS,
      ],
      handleUpdate
    );
  }, []);

  // Open Driver Modal
  const handleOpenAddDriver = () => {
    setEditingDriver(null);
    setDriverName('');
    setDriverPhone('');
    setDriverDefaultVehicleId('');
    setDriverNotes('');
    setDriverFormError('');
    setIsDriverModalOpen(true);
  };

  const handleEditDriver = (d: Driver) => {
    setEditingDriver(d);
    setDriverName(d.name);
    setDriverPhone(d.phone);
    const assignedVeh = vehicles.find((v) => v.driver_id === d.id || v.id === d.default_vehicle_id);
    setDriverDefaultVehicleId(d.default_vehicle_id || assignedVeh?.id || '');
    setDriverNotes(d.notes || '');
    setDriverFormError('');
    setIsDriverModalOpen(true);
  };

  // Open Vehicle Modal
  const handleOpenAddVehicle = () => {
    setEditingVehicle(null);
    setVehicleName('');
    setVehiclePlate('');
    setVehicleDriverId('');
    setVehicleNotes('');
    setVehicleFormError('');
    setIsVehicleModalOpen(true);
  };

  const handleEditVehicle = (v: Vehicle) => {
    setEditingVehicle(v);
    setVehicleName(v.name);
    setVehiclePlate(v.plate_number || '');
    setVehicleDriverId(v.driver_id || '');
    setVehicleNotes(v.notes || '');
    setVehicleFormError('');
    setIsVehicleModalOpen(true);
  };

  // Save Driver
  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverName.trim()) {
      setDriverFormError('يرجى إدخال اسم السائق');
      return;
    }

    let savedDriverId = editingDriver?.id || '';

    if (editingDriver) {
      await updateDriver(editingDriver.id, {
        name: driverName.trim(),
        phone: driverPhone.trim(),
        default_vehicle_id: driverDefaultVehicleId || undefined,
        notes: driverNotes.trim(),
      });
    } else {
      const created = await createDriver({
        name: driverName.trim(),
        phone: driverPhone.trim(),
        default_vehicle_id: driverDefaultVehicleId || undefined,
        notes: driverNotes.trim(),
      });
      savedDriverId = created.id;
    }

    // Link vehicle to driver if selected
    if (driverDefaultVehicleId) {
      await updateVehicle(driverDefaultVehicleId, { driver_id: savedDriverId });
    }

    setIsDriverModalOpen(false);
    await loadData();
  };

  // Save Vehicle
  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleName.trim()) {
      setVehicleFormError('يرجى كتابة اسم السيارة أو الموديل');
      return;
    }
    // Same plate on two vehicles is refused. Editing a vehicle whose plate did
    // not change is left alone, so old data never blocks an unrelated edit.
    const plateChanged = !editingVehicle || plateKey(editingVehicle.plate_number) !== plateKey(vehiclePlate);
    const samePlate = plateChanged ? findVehicleWithPlate(vehicles, vehiclePlate, editingVehicle?.id) : undefined;
    if (samePlate) {
      setVehicleFormError(`اللوحة دي مسجلة بالفعل على «${samePlate.name}»`);
      return;
    }

    if (editingVehicle) {
      await updateVehicle(editingVehicle.id, {
        name: vehicleName.trim(),
        plate_number: vehiclePlate.trim(),
        driver_id: vehicleDriverId || undefined,
        notes: vehicleNotes.trim(),
      });
      // Also update default_vehicle_id on driver if assigned
      if (vehicleDriverId) {
        await updateDriver(vehicleDriverId, { default_vehicle_id: editingVehicle.id });
      }
    } else {
      const created = await createVehicle({
        name: vehicleName.trim(),
        plate_number: vehiclePlate.trim(),
        driver_id: vehicleDriverId || undefined,
        notes: vehicleNotes.trim(),
      });
      if (vehicleDriverId) {
        await updateDriver(vehicleDriverId, { default_vehicle_id: created.id });
      }
    }

    setIsVehicleModalOpen(false);
    await loadData();
  };

  // Confirm Delete
  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    if (itemToDelete.type === 'driver') {
      await deleteDriver(itemToDelete.id);
    } else {
      await deleteVehicle(itemToDelete.id);
    }
    setIsDeleting(false);
    setItemToDelete(null);
    await loadData();
  };

  const filteredStats = driverStats.filter((s) => {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    return (
      s.driver.name.toLowerCase().includes(q) ||
      s.driver.phone.includes(q) ||
      s.assignedVehicles.some((v) => v.name.toLowerCase().includes(q) || v.plate_number.includes(q))
    );
  });
  const statPager = usePager(filteredStats);

  const filteredVehicles = vehicles.filter((v) => {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    const d = drivers.find((drv) => drv.id === v.driver_id);
    return (
      v.name.toLowerCase().includes(q) ||
      (v.plate_number || '').toLowerCase().includes(q) ||
      (d?.name || '').toLowerCase().includes(q)
    );
  });
  const vehPager = usePager(filteredVehicles);

  return (
    <div className="space-y-6 drivers-view max-w-7xl mx-auto pb-10" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-line">
        <div>
          <h1 className="text-xl font-bold text-ink sm:text-2xl">
               السائقين و السيارات
          </h1>

        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={activeTab === 'drivers' ? handleOpenAddDriver : handleOpenAddVehicle}
            className="w-7 h-7 flex items-center justify-center rounded-md bg-brand-700 hover:bg-brand-800 active:bg-slate-950 text-white text-base font-bold leading-none transition cursor-pointer shadow-card"
            title={activeTab === 'drivers' ? 'إضافة سائق' : 'إضافة سيارة جديدة'}
            aria-label={activeTab === 'drivers' ? 'إضافة سائق' : 'إضافة سيارة جديدة'}
          >
            +
          </button>
        </div>
      </div>

      {/* Navigation Tabs: Drivers vs Vehicles */}
      <div className="flex items-center justify-between bg-white p-2 rounded-xl border border-line flex-wrap gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('drivers')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'drivers'
                ? 'bg-brand-800 text-white'
                : 'text-slate-600 hover:text-ink hover:bg-slate-100'
            }`}
          >
            <span>السائقين</span>
            <span className={`text-[11px] font-mono px-1.5 py-0.2 rounded ${activeTab === 'drivers' ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-600'}`}>
              {drivers.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('vehicles')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-2 ${
              activeTab === 'vehicles'
                ? 'bg-brand-800 text-white'
                : 'text-slate-600 hover:text-ink hover:bg-slate-100'
            }`}
          >
            <span> السيارات</span>
            <span className={`text-[11px] font-mono px-1.5 py-0.2 rounded ${activeTab === 'vehicles' ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-600'}`}>
              {vehicles.length}
            </span>
          </button>
        </div>

        {/* Search Input */}
        <div className="w-full sm:w-72 relative">
          <input placeholder="بحث..."
            type="text"
            value={searchTerm} aria-label="بحث"
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full px-3 py-1.5 border border-line rounded-md bg-canvas text-xs outline-none focus:bg-white focus:border-line"
          />
        </div>
      </div>

      {/* TAB 1: DRIVERS LIST */}
      {activeTab === 'drivers' ? (
        <div className="bg-white rounded-xl border border-line overflow-hidden">
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-canvas text-slate-700 font-semibold border-b border-line text-[11px]">
                  <th className="py-2.5 px-3">اسم السائق</th>
                  <th className="py-2.5 px-3">الهاتف</th>
                  <th className="py-2.5 px-3">السيارة</th>
                  {/* <th className="py-2.5 px-3">الجامعة</th> */}
                  <th className="py-2.5 px-3 font-mono">شغل الجامعة</th>
                  <th className="py-2.5 px-3 font-mono">المشاوير</th>
                  <th className="py-2.5 px-3 font-mono">المصاريف</th>
                  <th className="py-2.5 px-3 font-mono">المدفوع</th>
                  <th className="py-2.5 px-3 font-mono">سلف لسه</th>
                  <th className="py-2.5 px-3 font-mono">المتبقي له</th>
                  <th className="py-2.5 px-3 text-center no-print">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                {filteredStats.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400 text-xs">
                      لا يوجد 
                    </td>
                  </tr>
                ) : (
                  statPager.items.map((item) => (
                    <tr key={item.driver.id} className="hover:bg-canvas/70 transition">
                      {/* اسم السائق */}
                      <td className="py-2.5 px-3">
                        <div>
                          <span className="font-semibold text-ink block">{item.driver.name}</span>
                          {item.driver.notes && (
                            <span className="text-[11px] text-slate-400 block">{item.driver.notes}</span>
                          )}
                        </div>
                      </td>

                      {/* رقم التليفون */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {item.driver.phone ? (
                          <a
                            href={`tel:${item.driver.phone}`}
                            className="text-slate-600 font-mono hover:text-slate-700 text-xs"
                          >
                            <span>{item.driver.phone}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400 text-xs">—</span>
                        )}
                      </td>

                      {/* السيارة الحالية المسندة */}
                      <td className="py-2.5 px-3">
                        {item.assignedVehicles.length > 0 ? (
                          <span className="text-slate-800 font-medium text-xs">
                            {item.assignedVehicles.map((v) => v.name).join(', ')}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-xs">غير محددة</span>
                        )}
                      </td>

                      {/* خط السير / الجامعة */}
                      {/* <td className="py-2.5 px-3 text-slate-600">
                        {item.assignedUniversities.length > 0 ? (
                          <span>{item.assignedUniversities.map((u) => u.name).join(', ')}</span>
                        ) : (
                          <span className="text-slate-400 text-xs">—</span>
                        )}
                      </td> */}

                      {/* شغل الجامعة */}
                      <td className="py-2.5 px-3 font-mono font-medium whitespace-nowrap text-slate-700">
                        {formatCurrency(item.totalUniversityPay)}
                      </td>

                      {/* المشاوير */}
                      <td className="py-2.5 px-3 font-mono font-medium whitespace-nowrap text-slate-700">
                        {formatCurrency(item.totalTripPay)}
                      </td>

                      {/* المصروفات */}
                      <td className="py-2.5 px-3 font-mono font-medium whitespace-nowrap text-slate-700">
                        {formatCurrency(item.totalExpenses)}
                      </td>

                      {/* المدفوع */}
                      <td className="py-2.5 px-3 font-mono font-medium whitespace-nowrap text-slate-700">
                        {formatCurrency(item.totalPaid)}
                      </td>

                      {/* سلف لسه */}
                      <td className="py-2.5 px-3 font-mono font-medium whitespace-nowrap text-slate-700">
                        {formatCurrency(item.outstandingAdvances)}
                      </td>

                      {/* المتبقي المستحق له */}
                      <td className="py-2.5 px-3 font-mono font-bold whitespace-nowrap">
                        <span className={item.balanceDue > 0 ? 'text-slate-800' : 'text-slate-600'}>
                          {formatCurrency(item.balanceDue)}
                        </span>
                      </td>

                      {/* الإجراءات */}
                      <td className="py-2.5 px-3 text-center whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onNavigateToWeekly(item.driver.id)}
                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold transition cursor-pointer"
                            title="عرض كشف الحساب الأسبوعي"
                          >
                            <span>كشف حساب</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditDriver(item.driver)}
                            className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-ink hover:bg-slate-100 rounded transition cursor-pointer"
                            title="تعديل بيانات السائق"
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setItemToDelete({
                                type: 'driver',
                                id: item.driver.id,
                                label: `السائق (${item.driver.name})`,
                              })
                            }
                            className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-600 hover:bg-slate-100 rounded transition cursor-pointer"
                            title="حذف السائق"
                          >
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile: the same rows as cards so nothing scrolls sideways */}
          <div className="sm:hidden divide-y divide-slate-100">
            {filteredStats.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs">لا يوجد</div>
            ) : (
              statPager.items.map((item) => (
                <div key={item.driver.id} className="py-3 px-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-ink text-xs block">{item.driver.name}</span>
                      {item.driver.notes && (
                        <span className="text-[11px] text-slate-400 block">{item.driver.notes}</span>
                      )}
                    </div>
                    <div className="text-left">
                      {item.driver.phone ? (
                        <a href={`tel:${item.driver.phone}`} className="text-slate-600 font-mono text-[11px]">
                          {item.driver.phone}
                        </a>
                      ) : (
                        <span className="text-slate-400 text-[11px]">—</span>
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    السيارة:{' '}
                    <span className="text-slate-800 font-medium">
                      {item.assignedVehicles.length > 0
                        ? item.assignedVehicles.map((v) => v.name).join(', ')
                        : 'غير محددة'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">شغل الجامعة</span>
                      <span className="font-mono text-slate-700">{formatCurrency(item.totalUniversityPay)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">المشاوير</span>
                      <span className="font-mono text-slate-700">{formatCurrency(item.totalTripPay)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">المصاريف</span>
                      <span className="font-mono text-slate-700">{formatCurrency(item.totalExpenses)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">المدفوع</span>
                      <span className="font-mono text-slate-700">{formatCurrency(item.totalPaid)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">سلف لسه</span>
                      <span className="font-mono text-slate-700">{formatCurrency(item.outstandingAdvances)}</span>
                    </div>
                    <div className="flex items-center justify-between col-span-2 border-t border-slate-100 pt-1">
                      <span className="text-slate-500">المتبقي له</span>
                      <span className="font-mono font-bold text-slate-800">{formatCurrency(item.balanceDue)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onNavigateToWeekly(item.driver.id)}
                      className="min-h-10 px-3 py-1 bg-slate-100 text-slate-700 rounded text-[11px] font-semibold transition cursor-pointer"
                    >
                      كشف حساب
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditDriver(item.driver)}
                      className="min-h-10 px-3 py-1 text-[11px] font-semibold text-slate-600 bg-canvas rounded transition cursor-pointer"
                    >
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setItemToDelete({
                          type: 'driver',
                          id: item.driver.id,
                          label: `السائق (${item.driver.name})`,
                        })
                      }
                      className="min-h-10 px-3 py-1 text-[11px] font-semibold text-slate-600 bg-canvas rounded transition cursor-pointer"
                    >
                      حذف
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          <Pager pager={statPager} />
        </div>
      ) : (
        /* TAB 2: VEHICLES FLEET */
        <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-canvas text-slate-700 font-bold border-b border-line text-[11px]">
                  <th className="py-2.5 px-3.5">اسم السيارة</th>
                  <th className="py-2.5 px-3.5">رقم السيارة</th>
                  <th className="py-2.5 px-3.5">السائق</th>
                  <th className="py-2.5 px-3.5">ملاحظات</th>
                  <th className="py-2.5 px-3.5 text-center no-print">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                {filteredVehicles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400 text-xs">
                      لا توجد سيارات
                    </td>
                  </tr>
                ) : (
                  vehPager.items.map((veh) => {
                    const assignedDriver = drivers.find((d) => d.id === veh.driver_id);
                    return (
                      <tr key={veh.id} className="hover:bg-canvas/70 transition">
                        <td className="py-2.5 px-3.5">
                          <span className="font-bold text-ink block">{veh.name}</span>
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-slate-700">
                          {veh.plate_number || '—'}
                        </td>
                        <td className="py-2.5 px-3.5">
                          {assignedDriver ? (
                            <span className="inline-flex items-center gap-1 font-bold text-slate-800">
                              <span>{assignedDriver.name}</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 text-xs">غير محدد</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-500">
                          {veh.notes || '—'}
                        </td>
                        <td className="py-2.5 px-3.5 text-center whitespace-nowrap no-print">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditVehicle(veh)}
                              className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-ink hover:bg-slate-100 rounded transition cursor-pointer"
                              title="تعديل بيانات السيارة"
                            >
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setItemToDelete({
                                  type: 'vehicle',
                                  id: veh.id,
                                  label: `السيارة (${veh.name})`,
                                })
                              }
                              className="px-2 py-1 text-xs font-semibold text-slate-600 hover:text-slate-600 hover:bg-slate-100 rounded transition cursor-pointer"
                              title="حذف السيارة"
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

          {/* Mobile: vehicles as cards */}
          <div className="sm:hidden divide-y divide-slate-100">
            {filteredVehicles.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs">لا توجد سيارات</div>
            ) : (
              vehPager.items.map((veh) => {
                const assignedDriver = drivers.find((d) => d.id === veh.driver_id);
                return (
                  <div key={veh.id} className="py-3 px-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink text-xs">{veh.name}</span>
                      <span className="font-mono text-[11px] text-slate-600">{veh.plate_number || '—'}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      السائق:{' '}
                      <span className="text-slate-800 font-medium">
                        {assignedDriver ? assignedDriver.name : 'غير محدد'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      ملاحظات: <span className="text-slate-700">{veh.notes || '—'}</span>
                    </div>
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleEditVehicle(veh)}
                        className="min-h-10 px-3 py-1 text-[11px] font-semibold text-slate-600 bg-canvas rounded transition cursor-pointer"
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setItemToDelete({
                            type: 'vehicle',
                            id: veh.id,
                            label: `السيارة (${veh.name})`,
                          })
                        }
                        className="min-h-10 px-3 py-1 text-[11px] font-semibold text-slate-600 bg-canvas rounded transition cursor-pointer"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <Pager pager={vehPager} />
        </div>
      )}

      {/* MODAL: ADD / EDIT DRIVER */}
      {isDriverModalOpen && (
        <div className="fixed inset-0 bg-brand-800/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-sm border border-line">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h3 className="font-bold text-sm text-ink">
                {editingDriver ? 'تعديل بيانات السائق' : 'إضافة سائق'}
              </h3>
              <button
                type="button"
                onClick={() => setIsDriverModalOpen(false)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {driverFormError && (
              <div className="mb-3.5 p-2.5 bg-canvas border border-line text-slate-800 text-xs rounded-xl flex items-center gap-2">
                <span>{driverFormError}</span>
              </div>
            )}

            <form onSubmit={handleSaveDriver} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اسم السائق <span className="text-slate-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-slate-300 outline-none"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  رقم التليفون
                </label>
                <input
                  type="tel"
                  value={driverPhone}
                  onChange={(e) => setDriverPhone(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-mono bg-canvas focus:bg-white focus:border-slate-300 outline-none"
                />
              </div>

              {/* Vehicle Selection from Registered Cars */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  السيارة 
                </label>
                <select
                  value={driverDefaultVehicleId}
                  onChange={(e) => setDriverDefaultVehicleId(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-medium bg-canvas focus:bg-white focus:border-slate-300 outline-none cursor-pointer"
                >
                  <option value="">بدون سيارة حالياً</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} {v.plate_number ? `(رقم : ${v.plate_number})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ملاحظات
                </label>
                <input
                  type="text"
                  
                  value={driverNotes}
                  onChange={(e) => setDriverNotes(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-slate-300 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => setIsDriverModalOpen(false)}
                  className="px-3 py-1.5 border border-line text-slate-600 rounded-md font-medium hover:bg-canvas cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-md font-semibold cursor-pointer shadow-card"
                >
                  {editingDriver ? 'حفظ التعديلات' : 'حفظ السائق'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT VEHICLE */}
      {isVehicleModalOpen && (
        <div className="fixed inset-0 bg-brand-800/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 shadow-sm border border-line">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h3 className="font-bold text-sm text-ink">
                {editingVehicle ? 'تعديل بيانات السيارة' : 'إضافة سيارة'}
              </h3>
              <button
                type="button"
                onClick={() => setIsVehicleModalOpen(false)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {vehicleFormError && (
              <div className="mb-3.5 p-2.5 bg-canvas border border-line text-slate-800 text-xs rounded-xl flex items-center gap-2">
                <span>{vehicleFormError}</span>
              </div>
            )}

            <form onSubmit={handleSaveVehicle} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  اسم السيارة<span className="text-slate-500">*</span>
                </label>
                <input
                  type="text"
                  required
                 
                  value={vehicleName}
                  onChange={(e) => setVehicleName(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-slate-300 outline-none"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  رقم السيارة
                </label>
                <input
                  type="text"
                
                  value={vehiclePlate}
                  onChange={(e) => setVehiclePlate(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-mono bg-canvas focus:bg-white focus:border-slate-300 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  السائق
                </label>
                <select
                  value={vehicleDriverId}
                  onChange={(e) => setVehicleDriverId(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs font-medium bg-canvas focus:bg-white focus:border-slate-300 outline-none cursor-pointer"
                >
                  <option value="">بدون سائق مخصص</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {/* {d.name} ({d.phone || 'بدون هاتف'}) */}
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ملاحظات
                </label>
                <input
                  type="text"
                  value={vehicleNotes}
                  onChange={(e) => setVehicleNotes(e.target.value)}
                  className="w-full px-3 py-1.5 border border-line rounded-md text-xs bg-canvas focus:bg-white focus:border-slate-300 outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={() => setIsVehicleModalOpen(false)}
                  className="px-3 py-1.5 border border-line text-slate-600 rounded-md font-medium hover:bg-canvas cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-brand-700 hover:bg-brand-800 text-white rounded-md font-semibold cursor-pointer shadow-card"
                >
                  {editingVehicle ? 'حفظ التعديلات' : 'حفظ السيارة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={Boolean(itemToDelete)}
        title={itemToDelete?.type === 'driver' ? 'حذف سائق' : 'حذف سيارة'}
        message={`هل أنت متأكد من حذف ${itemToDelete?.label || ''}؟.`}
        isDeleting={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setItemToDelete(null)}
      />
    </div>
  );
}
