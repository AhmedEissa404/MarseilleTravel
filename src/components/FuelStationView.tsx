import { usePager } from '../services/usePager';
import { arabicUserError } from '../services/notify';
import Pager from './Pager';
import { useState, useEffect, useMemo } from 'react';
import {
  Vehicle,
  Driver,
  Operation,
  FuelStationPayment,
  FuelStationOilEntry,
  FuelStationSettings,
} from '../types';
import { getSystemPricing } from '../services/systemPricing';
import {
  getVehicles,
  getDrivers,
  getOperations,
  getFuelStationSettings,
  saveFuelStationSettings,
  getFuelStationPayments,
  createFuelStationPayment,
  updateFuelStationPayment,
  deleteFuelStationPayment,
  getFuelStationOilEntries,
  createFuelStationOilEntry,
  updateFuelStationOilEntry,
  deleteFuelStationOilEntry,
  STORAGE_KEYS,
  subscribeDataChanged,
} from '../services/database';
import {
  formatCurrency,
  formatArabicDate,
  formatNumber,
  getTodayString,
  getArabicDayName,
  getMonthDateRange,
} from '../utils/arabic';
import { printOfficialReport } from '../utils/printReport';
import {
  computeFuelStationBalance,
  manualOilEntryCost,
  operationFuelOil,
  parseOilQuantity,
  type FuelOilPricing,
  type StationConsumptionEntry,
} from '../utils/fuelOilCalc';
import ConfirmModal from './ConfirmModal';
import PriceDraftInput from './PriceDraftInput';
import { Printer, Settings, X } from 'lucide-react';

export default function FuelStationView() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [payments, setPayments] = useState<FuelStationPayment[]>([]);
  const [oilEntries, setOilEntries] = useState<FuelStationOilEntry[]>([]);
  const [settings, setSettings] = useState<FuelStationSettings>({
    station_name: 'محطة موبيل اجا',
    opening_balance: 0,
    opening_balance_date: '',
    fuel_price_per_liter: 20.5,
    smoke_price_per_liter: 0.20,
    oil_price_per_jerrican: 0,
    oil_price_small_jerrican: 0,
  });

  // Active Tab
  const [activeTab, setActiveTab] = useState<'summary' | 'daily_solar' | 'daily_oil' | 'payments'>('summary');

  // Date Filters
  const currentMonth = (() => {
    const now = new Date();
    return getMonthDateRange(now.getFullYear(), now.getMonth() + 1);
  })();

  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedVehicleFilter, setSelectedVehicleFilter] = useState<string>('all');

  // Modals State
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<FuelStationPayment | null>(null);
  const [paymentDate, setPaymentDate] = useState(getTodayString());
  const [paymentAmount, setPaymentAmount] = useState<number | ''>('');
  const [paymentMethod, setPaymentMethod] = useState('كاش عن طريق احمد');
  const [paymentDetails, setPaymentDetails] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [isSavingPayment, setIsSavingPayment] = useState(false);
  const [highlightPaymentId, setHighlightPaymentId] = useState<string | null>(null);

  const [isOilModalOpen, setIsOilModalOpen] = useState(false);
  const [editingOil, setEditingOil] = useState<FuelStationOilEntry | null>(null);
  const [oilDate, setOilDate] = useState(getTodayString());
  const [oilVehicleId, setOilVehicleId] = useState('');
  const [oilJerricans, setOilJerricans] = useState<number | ''>(1);
  const [oilSize, setOilSize] = useState<'large' | 'small'>('large');
  const [oilPrice, setOilPrice] = useState<number | ''>('');
  const [oilNotes, setOilNotes] = useState('');
  const [oilError, setOilError] = useState('');
  const [isSavingOil, setIsSavingOil] = useState(false);

  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [editStationName, setEditStationName] = useState('');
  const [editOpeningBalance, setEditOpeningBalance] = useState<number | ''>('');
  const [editOpeningDate, setEditOpeningDate] = useState('');
  const [editFuelPrice, setEditFuelPrice] = useState<number | ''>('');
  const [editSmokePrice, setEditSmokePrice] = useState<number | ''>('');
  const [editOilPrice, setEditOilPrice] = useState<number | ''>('');
  const [editSmallOilPrice, setEditSmallOilPrice] = useState<number | ''>('');
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Deletion state
  const [itemToDelete, setItemToDelete] = useState<{
    id: string;
    type: 'payment' | 'oil';
    title: string;
    desc: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // PDF Exporting
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const loadAllData = async () => {
    try {
      const [vList, dList, ops, stg, pays, oils] = await Promise.all([
        getVehicles(),
        getDrivers(),
        getOperations(),
        getFuelStationSettings(),
        getFuelStationPayments(),
        getFuelStationOilEntries(),
      ]);

      setVehicles(vList);
      setDrivers(dList);
      setOperations(ops);
      setSettings(stg);
      setPayments(pays);
      setOilEntries(oils);
    } catch (err) {
      console.error('Error loading fuel station data:', err);
    }
  };

  useEffect(() => {
    loadAllData();

    const handleUpdate = () => loadAllData();
    window.addEventListener('marsilia-fuel-station-changed', handleUpdate);
    // Only the tables this screen reads.
    const unsubscribeDataChanged = subscribeDataChanged(
      [
        STORAGE_KEYS.FUEL_STATION_PAYMENTS,
        STORAGE_KEYS.FUEL_STATION_OIL,
        STORAGE_KEYS.FUEL_STATION_SETTINGS,
        STORAGE_KEYS.DRIVERS,
        STORAGE_KEYS.VEHICLES,
      ],
      handleUpdate
    );
    return () => {
      window.removeEventListener('marsilia-fuel-station-changed', handleUpdate);
      unsubscribeDataChanged();
    };
  }, []);

  // Filtered Operations (live synced from التشغيلات تلقائياً)
  const filteredOperations = operations.filter((op) => {
    // If opening_balance_date is set, exclude all operations prior to this date
    // because they belong to the previous settled/closed account period
    if (settings.opening_balance_date && op.date < settings.opening_balance_date) return false;
    if (startDate && op.date < startDate) return false;
    if (endDate && op.date > endDate) return false;
    if (selectedVehicleFilter !== 'all' && op.vehicle_id !== selectedVehicleFilter) return false;
    const hasFuel = (Number(op.fuel_liters) || 0) > 0;
    const hasOil = parseOilQuantity(op.oil_liters) > 0;
    return hasFuel || hasOil;
  });

  // Filtered Payments (payments must NEVER be hidden by opening_balance_date)
  const filteredPayments = payments.filter((p) => {
    if (startDate && p.date < startDate) return false;
    if (endDate && p.date > endDate) return false;
    return true;
  });
  const [payQuery, setPayQuery] = useState('');
  // Search only narrows the rows shown; balances and totals still use every payment.
  const shownPayments = payQuery.trim()
    ? filteredPayments.filter((p) =>
        [p.date, String(p.amount ?? ''), p.payment_method, p.details, p.notes]
          .filter(Boolean)
          .join(' ')
          .includes(payQuery.trim())
      )
    : filteredPayments;
  const payPager = usePager(shownPayments);

  // Filtered Oil Entries
  const filteredOilEntries = oilEntries.filter((o) => {
    // If opening_balance_date is set, exclude manual oil entries prior to this date
    if (settings.opening_balance_date && o.date < settings.opening_balance_date) return false;
    if (startDate && o.date < startDate) return false;
    if (endDate && o.date > endDate) return false;
    if (selectedVehicleFilter !== 'all' && o.vehicle_id !== selectedVehicleFilter) return false;
    return true;
  });

  const effectiveBaseFuelPrice = Number(settings.fuel_price_per_liter) || 20.5;
  // A missing smoke price falls back to the system price; an explicit 0
  // means no smoke charge and stays 0.
  const effectiveSmokePrice =
    settings.smoke_price_per_liter === undefined || settings.smoke_price_per_liter === null
      ? getSystemPricing().smokePricePerLiter
      : Number(settings.smoke_price_per_liter) || 0;
  const effectiveFuelPriceWithSmoke = effectiveBaseFuelPrice + effectiveSmokePrice;

  const effectiveOilPrice = useMemo(() => {
    if (Number(settings.oil_price_per_jerrican) > 0) return Number(settings.oil_price_per_jerrican);
    const saved = getSystemPricing().oilPriceLargeCan;
    if (saved > 0) return saved;
    const withPrice = oilEntries.find((o) => (o.oil_size !== 'small') && Number(o.price_per_jerrican) > 0);
    return withPrice ? Number(withPrice.price_per_jerrican) : 1500;
  }, [settings.oil_price_per_jerrican, oilEntries]);

  const effectiveSmallOilPrice = useMemo(() => {
    if (Number(settings.oil_price_small_jerrican) > 0) return Number(settings.oil_price_small_jerrican);
    const saved = getSystemPricing().oilPriceSmallCan;
    if (saved > 0) return saved;
    const withPrice = oilEntries.find((o) => o.oil_size === 'small' && Number(o.price_per_jerrican) > 0);
    return withPrice ? Number(withPrice.price_per_jerrican) : (effectiveOilPrice > 0 ? Math.round(effectiveOilPrice * 0.7) : 1000);
  }, [settings.oil_price_small_jerrican, oilEntries, effectiveOilPrice]);

  // One pricing bundle for the shared diesel/smoke/oil calculation.
  const fuelOilPricing: FuelOilPricing = {
    fuelPricePerLiter: effectiveBaseFuelPrice,
    smokePricePerLiter: effectiveSmokePrice,
    oilPriceLargeCan: effectiveOilPrice,
    oilPriceSmallCan: effectiveSmallOilPrice,
  };

  // Initialize for all vehicles or filtered vehicle
  const targetVehicles = useMemo(() => {
    return selectedVehicleFilter === 'all'
      ? vehicles
      : vehicles.filter((v) => v.id === selectedVehicleFilter);
  }, [vehicles, selectedVehicleFilter]);

  type VehicleFuelStat = {
    vehicle: Vehicle;
    solarLiters: number;
    solarAmount: number;
    smokeAmount: number;
    oilJerricans: number;
    oilAmount: number;
    totalAmount: number;
  };

  const buildVehicleStats = (
    listVehicles: Vehicle[],
    ops: Operation[],
    manualOil: FuelStationOilEntry[]
  ): VehicleFuelStat[] => {
    const map: Record<string, VehicleFuelStat> = {};
    listVehicles.forEach((v) => {
      map[v.id] = {
        vehicle: v,
        solarLiters: 0,
        solarAmount: 0,
        smokeAmount: 0,
        oilJerricans: 0,
        oilAmount: 0,
        totalAmount: 0,
      };
    });

    ops.forEach((op) => {
      const row = map[op.vehicle_id];
      if (!row) return;
      const calc = operationFuelOil(op, fuelOilPricing);
      row.solarLiters += calc.liters;
      row.solarAmount += calc.fuelWithSmokeCost;
      row.smokeAmount += calc.smokeCost;
      row.oilJerricans += calc.oilCans;
      row.oilAmount += calc.oilCost;
      row.totalAmount += calc.totalCost;
    });

    manualOil.forEach((oil) => {
      const row = map[oil.vehicle_id];
      if (!row) return;
      const val = manualOilEntryCost(oil, fuelOilPricing);
      row.oilJerricans += parseOilQuantity(oil.jerricans_count);
      row.oilAmount += val;
      row.totalAmount += val;
    });

    return Object.values(map).sort(
      (a, b) => b.totalAmount - a.totalAmount || a.vehicle.name.localeCompare(b.vehicle.name)
    );
  };

  // Breakdown for the selected vehicle/date filters (tables and matrices).
  const vehicleStatsList = useMemo(
    () => buildVehicleStats(targetVehicles, filteredOperations, filteredOilEntries),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [targetVehicles, filteredOperations, filteredOilEntries, effectiveBaseFuelPrice, effectiveSmokePrice, effectiveOilPrice, effectiveSmallOilPrice]
  );

  // Whole-station breakdown for the selected period, whatever vehicle the
  // tables are filtered to: the station account and its printout.
  const stationPeriodOperations = operations.filter((op) => {
    if (settings.opening_balance_date && op.date < settings.opening_balance_date) return false;
    if (startDate && op.date < startDate) return false;
    if (endDate && op.date > endDate) return false;
    return (Number(op.fuel_liters) || 0) > 0 || parseOilQuantity(op.oil_liters) > 0;
  });
  const stationPeriodOilEntries = oilEntries.filter((o) => {
    if (settings.opening_balance_date && o.date < settings.opening_balance_date) return false;
    if (startDate && o.date < startDate) return false;
    if (endDate && o.date > endDate) return false;
    return true;
  });
  const stationVehicleStatsList = buildVehicleStats(
    vehicles,
    stationPeriodOperations,
    stationPeriodOilEntries
  );

  // Overall Totals
  const totalSolarLitersAll = vehicleStatsList.reduce((sum, v) => sum + v.solarLiters, 0);
  const totalSolarCostAll = vehicleStatsList.reduce((sum, v) => sum + v.solarAmount, 0);
  const totalOilJerricansAll = vehicleStatsList.reduce((sum, v) => sum + v.oilJerricans, 0);
  const totalOilCostAll = vehicleStatsList.reduce((sum, v) => sum + v.oilAmount, 0);
  const totalVehiclesExpense = totalSolarCostAll + totalOilCostAll;

  // Payments list total (the payments tab shows every payment in the date
  // filter, including any from before the opening-balance date).
  const totalPaymentsAll = filteredPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const openingBal = Number(settings.opening_balance) || 0;

  // Station balance over one scope and period: carried opening + period
  // consumption − period payments. Opening and payments carry no vehicle,
  // so the consumption here is the whole station's — filtering the tables
  // to one vehicle must not shrink what is owed to the station, and a
  // month filter first carries the earlier movement into the opening.
  const stationConsumption: StationConsumptionEntry[] = [
    ...operations.map((op) => {
      const calc = operationFuelOil(op, fuelOilPricing);
      return {
        date: op.date,
        solarLiters: calc.liters,
        solarAmount: calc.fuelWithSmokeCost,
        smokeAmount: calc.smokeCost,
        oilJerricans: calc.oilCans,
        oilAmount: calc.oilCost,
      };
    }),
    ...oilEntries.map((oil) => ({
      date: oil.date,
      oilJerricans: parseOilQuantity(oil.jerricans_count),
      oilAmount: manualOilEntryCost(oil, fuelOilPricing),
    })),
  ];
  const stationBalance = computeFuelStationBalance({
    openingBalance: openingBal,
    openingBalanceDate: settings.opening_balance_date,
    startDate,
    endDate,
    consumption: stationConsumption,
    payments,
  });
  const remainingDueToStation = stationBalance.remainingDue;
  // Date the carried opening is settled up to, for its card/print label.
  const carriedOpeningDate =
    startDate && (!settings.opening_balance_date || startDate > settings.opening_balance_date)
      ? (() => {
          const d = new Date(`${startDate}T12:00:00`);
          d.setDate(d.getDate() - 1);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        })()
      : settings.opening_balance_date;
  const stationPeriodPayments = payments.filter((pay) => {
    if (settings.opening_balance_date && pay.date < settings.opening_balance_date) return false;
    if (startDate && pay.date < startDate) return false;
    if (endDate && pay.date > endDate) return false;
    return true;
  });

  // Last payment
  const sortedPayments = [...payments].sort((a, b) => b.date.localeCompare(a.date));
  const lastPayment = sortedPayments[0] || null;

  // ---------------------------------------------------------------------------
  // DAILY SOLAR MATRIX (صفحة 2 من الإكسل: الأيام في الصفوف والعربيات في الأعمدة)
  // ---------------------------------------------------------------------------
  const dailySolarMatrix = useMemo(() => {
    const distinctSolarDates = Array.from(
      new Set(
        filteredOperations
          .filter((op) => (Number(op.fuel_liters) || 0) > 0)
          .map((op) => op.date)
      )
    ).sort((a, b) => a.localeCompare(b));

    return distinctSolarDates.map((d) => {
      const dayOps = filteredOperations.filter(
        (op) => op.date === d && (Number(op.fuel_liters) || 0) > 0
      );
      let dayTotalLiters = 0;
      const vehicleLiters: Record<string, number> = {};

      targetVehicles.forEach((v) => {
        const vOps = dayOps.filter((op) => op.vehicle_id === v.id);
        const sumLiters = vOps.reduce((acc, curr) => acc + (Number(curr.fuel_liters) || 0), 0);
        vehicleLiters[v.id] = sumLiters;
        dayTotalLiters += sumLiters;
      });

      // Priced per operation, like the summary — not at today's list price.
      const dayCost = dayOps
        .filter((op) => targetVehicles.some((v) => v.id === op.vehicle_id))
        .reduce((acc, op) => acc + operationFuelOil(op, fuelOilPricing).fuelWithSmokeCost, 0);

      return {
        date: d,
        vehicleLiters,
        totalLiters: dayTotalLiters,
        pricePerLiter: dayTotalLiters > 0 ? dayCost / dayTotalLiters : effectiveFuelPriceWithSmoke,
        basePricePerLiter: effectiveBaseFuelPrice,
        smokePricePerLiter: effectiveSmokePrice,
        totalCost: dayCost,
      };
    });
  }, [filteredOperations, targetVehicles, effectiveFuelPriceWithSmoke, effectiveBaseFuelPrice, effectiveSmokePrice, effectiveOilPrice, effectiveSmallOilPrice]); // fuelOilPricing is derived from the effective prices

  // ---------------------------------------------------------------------------
  // DAILY OIL MATRIX (صفحة 3 من الإكسل: جراكن الزيت اليومية)
  // ---------------------------------------------------------------------------
  const dailyOilMatrix = useMemo(() => {
    const opOilDates = filteredOperations
      .filter((op) => parseOilQuantity(op.oil_liters) > 0)
      .map((op) => op.date);
    const manualOilDates = filteredOilEntries.map((o) => o.date);
    const distinctOilDates = Array.from(
      new Set([...opOilDates, ...manualOilDates])
    ).sort((a, b) => a.localeCompare(b));

    return distinctOilDates.map((d) => {
      const dayOps = filteredOperations.filter(
        (op) => op.date === d && parseOilQuantity(op.oil_liters) > 0
      );
      const dayOils = filteredOilEntries.filter((o) => o.date === d);
      let dayTotalJerricans = 0;
      let dayTotalCost = 0;
      const vehicleJerricans: Record<string, number> = {};

      targetVehicles.forEach((v) => {
        const vOps = dayOps.filter((op) => op.vehicle_id === v.id);
        const vOpsJerricans = vOps.reduce((acc, curr) => acc + parseOilQuantity(curr.oil_liters), 0);

        const vOils = dayOils.filter((o) => o.vehicle_id === v.id);
        const vOilsJerricans = vOils.reduce((acc, curr) => acc + parseOilQuantity(curr.jerricans_count), 0);
        const vOilsCost = vOils.reduce((acc, curr) => acc + manualOilEntryCost(curr, fuelOilPricing), 0);

        const vOpsCost = vOps.reduce(
          (acc, curr) => acc + operationFuelOil(curr, fuelOilPricing).oilCost,
          0
        );

        const totalVehicleJerricans = vOpsJerricans + vOilsJerricans;
        const totalVehicleCost = vOilsCost + vOpsCost;

        vehicleJerricans[v.id] = totalVehicleJerricans;
        dayTotalJerricans += totalVehicleJerricans;
        dayTotalCost += totalVehicleCost;
      });

      return {
        date: d,
        vehicleJerricans,
        totalJerricans: dayTotalJerricans,
        totalCost: dayTotalCost,
      };
    });
  }, [filteredOperations, filteredOilEntries, targetVehicles, effectiveBaseFuelPrice, effectiveSmokePrice, effectiveOilPrice, effectiveSmallOilPrice]); // fuelOilPricing is derived from the effective prices

  // ---------------------------------------------------------------------------
  // HANDLERS
  // ---------------------------------------------------------------------------
  const handleOpenAddPayment = () => {
    setEditingPayment(null);
    setPaymentDate(getTodayString());
    setPaymentAmount('');
    setPaymentMethod('نقدي عن طريق احمد');
    setPaymentDetails('دفعة من الحساب');
    setPaymentError('');
    setIsPaymentModalOpen(true);
  };

  const handleOpenEditPayment = (p: FuelStationPayment) => {
    setEditingPayment(p);
    setPaymentDate(p.date || getTodayString());
    setPaymentAmount(p.amount || '');
    setPaymentMethod(p.payment_method || 'كاش');
    setPaymentDetails(p.details || '');
    setPaymentError('');
    setIsPaymentModalOpen(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentError('');

    if (!paymentAmount || Number(paymentAmount) <= 0) {
      setPaymentError('يرجى إدخال مبلغ صحيح أكبر من الصفر');
      return;
    }

    setIsSavingPayment(true);
    try {
      let savedId = '';
      if (editingPayment) {
        savedId = editingPayment.id;
        const updatedData = {
          date: paymentDate,
          amount: Number(paymentAmount),
          payment_method: paymentMethod.trim() || 'كاش',
          details: paymentDetails.trim(),
        };
        // Optimistic update
        setPayments((prev) =>
          prev.map((p) => (p.id === editingPayment.id ? { ...p, ...updatedData } : p))
        );
        await updateFuelStationPayment(editingPayment.id, updatedData);
      } else {
        const created = await createFuelStationPayment({
          date: paymentDate,
          amount: Number(paymentAmount),
          payment_method: paymentMethod.trim() || 'كاش',
          details: paymentDetails.trim(),
        });
        savedId = created.id;
        setPayments((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      }
      setIsPaymentModalOpen(false);

      // If the current date filter would hide the new payment, reset it so it's guaranteed visible
      if (startDate && paymentDate < startDate) setStartDate('');
      if (endDate && paymentDate > endDate) setEndDate('');

      // Auto-switch to payments tab so user immediately sees the payment in the table
      setActiveTab('payments');

      if (savedId) {
        setHighlightPaymentId(savedId);
        setTimeout(() => setHighlightPaymentId(null), 4000);
      }

      await loadAllData();
    } catch (err: any) {
      setPaymentError(arabicUserError(err, 'حدث خطأ أثناء حفظ الدفعة. حاول تاني.'));
    } finally {
      setIsSavingPayment(false);
    }
  };

  const handleOpenAddOil = () => {
    setEditingOil(null);
    setOilDate(getTodayString());
    setOilVehicleId(vehicles[0]?.id || '');
    setOilJerricans(1);
    setOilSize('large');
    setOilPrice(settings.oil_price_per_jerrican || '');
    setOilNotes('');
    setOilError('');
    setIsOilModalOpen(true);
  };

  const handleOpenEditOil = (o: FuelStationOilEntry) => {
    setEditingOil(o);
    setOilDate(o.date);
    setOilVehicleId(o.vehicle_id);
    setOilJerricans(o.jerricans_count);
    setOilSize(o.oil_size || 'large');
    setOilPrice(o.price_per_jerrican);
    setOilNotes(o.notes || '');
    setOilError('');
    setIsOilModalOpen(true);
  };

  const handleSaveOil = async (e: React.FormEvent) => {
    e.preventDefault();
    setOilError('');

    if (!oilVehicleId) {
      setOilError('يرجى اختيار السيارة');
      return;
    }

    const count = Number(oilJerricans) || 0;
    const price = Number(oilPrice) || 0;
    const total = count * price;

    setIsSavingOil(true);
    try {
      const assignedDriver = vehicles.find((v) => v.id === oilVehicleId)?.driver_id;
      if (editingOil) {
        const updatedData = {
          date: oilDate,
          vehicle_id: oilVehicleId,
          driver_id: assignedDriver || '',
          jerricans_count: count,
          oil_size: oilSize,
          price_per_jerrican: price,
          total_price: total,
          notes: oilNotes.trim(),
        };
        setOilEntries((prev) =>
          prev.map((o) => (o.id === editingOil.id ? { ...o, ...updatedData } : o))
        );
        await updateFuelStationOilEntry(editingOil.id, updatedData);
      } else {
        const created = await createFuelStationOilEntry({
          date: oilDate,
          vehicle_id: oilVehicleId,
          driver_id: assignedDriver || '',
          jerricans_count: count,
          oil_size: oilSize,
          price_per_jerrican: price,
          total_price: total,
          notes: oilNotes.trim(),
        });
        setOilEntries((prev) => [created, ...prev.filter((o) => o.id !== created.id)]);
      }
      setIsOilModalOpen(false);
      await loadAllData();
    } catch (err: any) {
      setOilError(arabicUserError(err, 'حدث خطأ أثناء حفظ قيد الزيت. حاول تاني.'));
    } finally {
      setIsSavingOil(false);
    }
  };

  const handleOpenSettings = () => {
    setEditStationName(settings.station_name || 'محطة موبيل اجا');
    setEditOpeningBalance(settings.opening_balance ?? 0);
    setEditOpeningDate(settings.opening_balance_date || getTodayString());
    setEditFuelPrice(settings.fuel_price_per_liter ?? 20.5);
    setEditSmokePrice(settings.smoke_price_per_liter !== undefined ? settings.smoke_price_per_liter : 0.20);
    setEditOilPrice(settings.oil_price_per_jerrican ?? 0);
    setEditSmallOilPrice(settings.oil_price_small_jerrican ?? '');
    setIsSettingsModalOpen(true);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    try {
      const smokeVal = Number(editSmokePrice) || 0;
      localStorage.setItem('marsilia_smoke_per_liter', String(smokeVal));
      // An empty box is not a price: leave the saved one alone instead of writing 0.
      if (editOilPrice !== '' && Number(editOilPrice) > 0) {
        localStorage.setItem('marsilia_oil_can_price', String(Number(editOilPrice)));
      }
      if (editSmallOilPrice !== '' && Number(editSmallOilPrice) > 0) {
        localStorage.setItem('marsilia_oil_small_can_price', String(Number(editSmallOilPrice)));
      }
      const updated = await saveFuelStationSettings({
        station_name: editStationName.trim() || 'محطة موبيل اجا',
        opening_balance: Number(editOpeningBalance) || 0,
        opening_balance_date: editOpeningDate || getTodayString(),
        fuel_price_per_liter: Number(editFuelPrice) || 20.5,
        smoke_price_per_liter: smokeVal,
        oil_price_per_jerrican: Number(editOilPrice) || 0,
        oil_price_small_jerrican: Number(editSmallOilPrice) || 0,
      });
      setSettings(updated);
      setIsSettingsModalOpen(false);
      await loadAllData();
    } catch (err) {
      console.error('Error saving fuel station settings:', err);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    const target = itemToDelete;
    setIsDeleting(true);

    // Optimistically update UI immediately so item vanishes without delay
    if (target.type === 'payment') {
      setPayments((prev) => prev.filter((p) => p.id !== target.id));
    } else {
      setOilEntries((prev) => prev.filter((o) => o.id !== target.id));
    }
    setItemToDelete(null);

    try {
      if (target.type === 'payment') {
        await deleteFuelStationPayment(target.id);
      } else {
        await deleteFuelStationOilEntry(target.id);
      }
      await loadAllData();
    } catch (err) {
      console.error('Error deleting item:', err);
    } finally {
      setIsDeleting(false);
    }
  };

  // ---------------------------------------------------------------------------
  // PRINT REPORT (مطابق لتقرير الإكسل على ورق مارسيليا تراڤيل الرسمي)
  // ---------------------------------------------------------------------------
  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      const periodLabel =
        startDate && endDate
          ? `من ${formatArabicDate(startDate)} إلى ${formatArabicDate(endDate)}`
          : startDate
          ? `من ${formatArabicDate(startDate)} إلى اليوم`
          : endDate
          ? `حتى تاريخ ${formatArabicDate(endDate)}`
          : `حتى تاريخ ${formatArabicDate(getTodayString())}`;

      await printOfficialReport({
        title: `حساب البنزينة — ${settings.station_name || 'محطة موبيل اجا'}`,
        period: periodLabel,
        metaItems: [
          { label: 'المحطة', value: settings.station_name || 'محطة موبيل اجا' },
          { label: 'سعر لتر السولار', value: `${effectiveBaseFuelPrice} ج.م` },
          { label: 'دخان لكل لتر', value: `${effectiveSmokePrice} ج.م` },
          { label: 'سعر اللتر بالدخان', value: `${effectiveFuelPriceWithSmoke.toFixed(2)} ج.م/لتر` },
          { label: 'الحساب السابق', value: `${formatCurrency(stationBalance.carriedOpening)} (لغاية ${formatArabicDate(carriedOpeningDate)})` },
          ...(lastPayment
            ? [{ label: 'آخر دفعة مسددة', value: `${formatCurrency(lastPayment.amount)} بتاريخ ${formatArabicDate(lastPayment.date)}` }]
            : []),
        ],
        summaryCards: [
          { label: '1. الحساب السابق / رصيد قديم', value: formatCurrency(stationBalance.carriedOpening) },
          {
            label: '2. إجمالي السولار بالدخان (+)',
            value: formatCurrency(stationBalance.periodSolarCost),
            subValue: `${formatNumber(stationBalance.periodSolarLiters)} لتر`,
          },
          { label: '3. إجمالي الزيت (+)', value: formatCurrency(stationBalance.periodOilCost), subValue: `${formatNumber(stationBalance.periodOilJerricans)} جركن` },
          { label: '4. إجمالي المدفوع للبنزينة (−)', value: formatCurrency(stationBalance.periodPayments) },
          { label: 'المتبقي علينا للبنزينة', value: formatCurrency(remainingDueToStation), highlight: true },
        ],
        tables: [
          // Table 1: الحساب لكل عربية
          {
            title: 'الحساب الإجمالي لكل عربية',
            columns: [
              { header: 'م', width: '25px', align: 'center', render: (_, i) => String(i + 1) },
              { header: 'العربية', align: 'right', render: (row) => row.vehicle.name },
              { header: 'لترات السولار', align: 'center', render: (row) => (row.solarLiters > 0 ? `${formatNumber(row.solarLiters)} لتر` : '—') },
              { header: 'قيمة السولار', align: 'left', render: (row) => (row.solarAmount > 0 ? formatCurrency(row.solarAmount) : '—') },
              { header: 'جراكن الزيت', align: 'center', render: (row) => (row.oilJerricans > 0 ? `${row.oilJerricans} جركن` : '0') },
              { header: 'قيمة الزيت', align: 'left', render: (row) => formatCurrency(row.oilAmount) },
              { header: 'إجمالي العربية', align: 'left', render: (row) => formatCurrency(row.totalAmount) },
              {
                header: '%',
                align: 'center',
                render: (row) => {
                  if (stationBalance.periodConsumption <= 0) return '0%';
                  const pct = Math.round((row.totalAmount / stationBalance.periodConsumption) * 100);
                  return `${pct}%`;
                },
              },
            ],
            rows: stationVehicleStatsList,
            footerCells: [
              { colSpan: 2, content: 'الإجمالي:', align: 'right' },
              { content: `${formatNumber(stationBalance.periodSolarLiters)} لتر`, align: 'center' },
              { content: formatCurrency(stationBalance.periodSolarCost), align: 'left' },
              { content: `${formatNumber(stationBalance.periodOilJerricans)} جركن`, align: 'center' },
              { content: formatCurrency(stationBalance.periodOilCost), align: 'left' },
              { content: formatCurrency(stationBalance.periodConsumption), align: 'left' },
              { content: '100%', align: 'center' },
            ],
          },
          // Table 2: سجل المدفوعات المسددة
          ...(stationPeriodPayments.length > 0
            ? [
                {
                  title: 'سجل الدفعات',
                  columns: [
                    { header: 'م', width: '25px', align: 'center' as const, render: (_: any, i: number) => String(i + 1) },
                    { header: 'التاريخ', align: 'center' as const, render: (p: any) => formatArabicDate(p.date) },
                    { header: 'المبلغ المدفوع', align: 'left' as const, render: (p: any) => formatCurrency(p.amount) },
                    { header: 'طريقة الدفع', align: 'right' as const, key: 'payment_method' },
                    { header: ' ملاحظات', align: 'right' as const, render: (p: any) => p.details || p.notes || '—' },
                  ],
                  rows: [...stationPeriodPayments].sort((a, b) => a.date.localeCompare(b.date)),
                  footerCells: [
                    { colSpan: 2, content: 'إجمالي المدفوع:', align: 'right' as const },
                    { content: formatCurrency(stationBalance.periodPayments), align: 'left' as const },
                    { content: '', align: 'center' as const },
                    { content: '', align: 'center' as const },
                  ],
                },
              ]
            : []),
        ],
      });
    } catch (err) {
      console.error('PDF export failed:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6 fuel-view max-w-7xl mx-auto pb-12 select-none" dir="rtl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-line">
        <div>
          <div className="flex items-baseline gap-3 flex-wrap">
            <h1 className="text-xl font-bold text-ink sm:text-2xl">
              حساب البنزينة
            </h1>
            <span className="text-slate-300">·</span>
            <span className="text-xs font-semibold text-slate-600">
              {settings.station_name || 'محطة موبيل اجا'}
            </span>
          </div>
        </div>

        {/* Top Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleOpenSettings}
            className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-line rounded-xl transition shadow-card cursor-pointer flex items-center justify-center"
            title="إعدادات المحطة والرصيد السابق"
            aria-label="إعدادات المحطة"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={isExportingPdf}
            className="download-action p-2 bg-slate-800 hover:bg-brand-800 active:bg-slate-950 text-white rounded-xl transition shadow-card cursor-pointer disabled:opacity-50 flex items-center justify-center"
            title="طباعة تقرير حساب البنزينة"
            aria-label="طباعة كشف البنزينة"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Financial Summary Cards (مطابق لصندوق ملخص الحساب في شيت الإكسل صفحة 1) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* 1. الحساب السابق */}
        <div className="bg-white border border-line rounded-xl p-3 text-right shadow-card">
          <span className="text-[11px] text-slate-500 font-medium block">
            الحساب السابق (لغاية {carriedOpeningDate ? formatArabicDate(carriedOpeningDate) : 'البداية'})
          </span>
          <span className="text-base sm:text-lg font-bold font-mono text-ink mt-1 block">
            {formatCurrency(stationBalance.carriedOpening)}
          </span>
        </div>

        {/* 2. إجمالي السولار */}
        <div className="bg-white border border-line rounded-xl p-3 text-right shadow-card">
          <span className="text-[11px] text-slate-500 font-medium block">
            إجمالي السولار (بالدخان)
          </span>
          <span className="text-base sm:text-lg font-bold font-mono text-ink mt-1 block">
            {formatCurrency(stationBalance.periodSolarCost)}
          </span>
          <span className="text-[11px] text-slate-500 font-mono block">
            {formatNumber(stationBalance.periodSolarLiters)} لتر ({(stationBalance.periodSolarLiters > 0 ? stationBalance.periodSolarCost / stationBalance.periodSolarLiters : effectiveFuelPriceWithSmoke).toFixed(2)} ج.م/لتر)
          </span>
          {stationBalance.periodSmokeCost > 0 && (
            <span className="text-[11px] text-slate-700 font-medium block">
              دخان: {formatCurrency(stationBalance.periodSmokeCost)} ({effectiveSmokePrice} ج.م/ل)
            </span>
          )}
        </div>

        {/* 3. إجمالي الزيت */}
        <div className="bg-white border border-line rounded-xl p-3 text-right shadow-card">
          <span className="text-[11px] text-slate-500 font-medium block">
            إجمالي الزيت
          </span>
          <span className="text-base sm:text-lg font-bold font-mono text-ink mt-1 block">
            {formatCurrency(stationBalance.periodOilCost)}
          </span>
          <span className="text-[11px] text-slate-400 font-mono block">
            {formatNumber(stationBalance.periodOilJerricans)} جركن
          </span>
        </div>

        {/* 4. إجمالي المدفوع للبنزينة */}
        <div
          onClick={() => setActiveTab('payments')}
          className="bg-white border border-line rounded-xl p-3 text-right shadow-card hover:border-slate-400 hover:bg-canvas/70 transition-all cursor-pointer group"
          title="سجل المدفوعات"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500 font-medium block">
              إجمالي المدفوع
            </span>
            {/* <span className="text-[11px] text-slate-400 group-hover:text-ink transition-colors font-medium">
              عرض السجل ←
            </span> */}
          </div>
          <span className="text-base sm:text-lg font-bold font-mono text-ink mt-1 block">
            {formatCurrency(stationBalance.periodPayments)}
          </span>
          <span className="text-[11px] text-slate-400 block">
            {stationBalance.periodPaymentCount} دفعات مسددة
          </span>
        </div>

        {/* 5. المتبقي علينا للبنزينة (Highlight) */}
        <div className="bg-brand-800 border border-slate-800 rounded-xl p-3 text-right shadow-card text-white">
          <span className="text-[11px] text-slate-300 font-bold block">
            المتبقي علينا للبنزينة
          </span>
          <span className="text-base sm:text-lg font-bold font-mono text-white mt-1 block">
            {formatCurrency(remainingDueToStation)}
          </span>
        </div>

        {/* 6. آخر دفعة */}
        <div
          onClick={() => setActiveTab('payments')}
          className="bg-white border border-line rounded-xl p-3 text-right shadow-card hover:border-slate-400 hover:bg-canvas/70 transition-all cursor-pointer group"
          title="سجل المدفوعات"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500 font-medium block">
              آخر دفعة مسددة
            </span>
            {lastPayment && (
              <span className="text-[11px] text-slate-400 group-hover:text-ink transition-colors font-medium">
              </span>
            )}
          </div>
          {lastPayment ? (
            <>
              <span className="text-base sm:text-lg font-bold font-mono text-slate-800 mt-1 block">
                {formatCurrency(lastPayment.amount)}
              </span>
              <span className="text-[11px] text-slate-400 font-mono block">
                {formatArabicDate(lastPayment.date)}
              </span>
            </>
          ) : (
            <span className="text-xs text-slate-400 mt-2 block">لا توجد دفعات</span>
          )}
        </div>
      </div>

      {/* Filters & Tabs Bar */}
      <div className="bg-white p-3 rounded-xl border border-line shadow-card space-y-3">
        {/* Navigation Tabs (Text-only, Segmented Control) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab('summary')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                activeTab === 'summary'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              الحساب لكل عربية
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('daily_solar')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                activeTab === 'daily_solar'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              كشف السولار اليومي
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('daily_oil')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                activeTab === 'daily_oil'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              كشف الزيت اليومي
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('payments')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                activeTab === 'payments'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              سجل الدفعات ({payments.length})
            </button>
          </div>

          {/* Quick Month Filter Buttons */}
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setStartDate(currentMonth.startDate);
                setEndDate(currentMonth.endDate);
              }}
              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md font-medium cursor-pointer"
            >
              الشهر الحالي
            </button>
            {(startDate || endDate || selectedVehicleFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                  setSelectedVehicleFilter('all');
                }}
                className="text-xs text-slate-600 font-bold hover:underline px-1.5 cursor-pointer"
              >
                عرض الكل
              </button>
            )}
          </div>
        </div>

        {/* Date Filter & Vehicle Filter Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500 font-medium">من:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1 border border-line rounded-md bg-canvas text-xs font-mono outline-none focus:border-slate-300 focus:bg-white"
            />

            <span className="text-slate-500 font-medium">إلى:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1 border border-line rounded-md bg-canvas text-xs font-mono outline-none focus:border-slate-300 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-2">
          
            <select
              value={selectedVehicleFilter}
              onChange={(e) => setSelectedVehicleFilter(e.target.value)}
              className="px-2.5 py-1 border border-line rounded-md bg-canvas text-xs text-slate-800 outline-none focus:border-slate-300 focus:bg-white"
            >
              <option value="all">جميع السيارات ({vehicles.length})</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} {v.plate_number ? `(${v.plate_number})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* --------------------------------------------------------------------- */}
      {/* TAB 1: الحساب لكل عربية (صفحة 1 من الإكسل) */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'summary' && (
        <>
        <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
          <div className="p-3 bg-canvas border-b border-line flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-800">
              الحساب الإجمالي لكل عربية
            </h2>
            <span className="text-[11px] text-slate-500 font-mono">
              سعر السولار بالدخان: {effectiveFuelPriceWithSmoke.toFixed(2)} ج.م/لتر (لتر: {effectiveBaseFuelPrice} + دخان: {effectiveSmokePrice})
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-canvas border-b border-line text-slate-700 font-bold">
                <tr>
                  <th className="py-2.5 px-3 text-center w-10">م</th>
                  <th className="py-2.5 px-3">العربية</th>
                  <th className="py-2.5 px-3 text-center">لترات السولار</th>
                  <th className="py-2.5 px-3 text-left">قيمة السولار</th>
                  <th className="py-2.5 px-3 text-center">جراكن الزيت</th>
                  <th className="py-2.5 px-3 text-left">قيمة الزيت</th>
                  <th className="py-2.5 px-3 text-left">إجمالي العربية</th>
                  <th className="py-2.5 px-3 text-center w-16">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vehicleStatsList.map((item, idx) => {
                  const pct = totalVehiclesExpense > 0
                    ? Math.round((item.totalAmount / totalVehiclesExpense) * 100)
                    : 0;

                  return (
                    <tr key={item.vehicle.id} className="hover:bg-canvas/80 transition-colors">
                      <td className="py-2 px-3 text-center text-slate-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 font-semibold text-ink">
                        {item.vehicle.name}
                        {item.vehicle.plate_number && (
                          <span className="text-slate-400 text-[11px] mr-1.5 font-normal">
                            ({item.vehicle.plate_number})
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center font-mono">
                        {item.solarLiters > 0 ? `${formatNumber(item.solarLiters)} لتر` : '—'}
                      </td>
                      <td className="py-2 px-3 text-left font-mono font-medium text-slate-700">
                        {item.solarAmount > 0 ? formatCurrency(item.solarAmount) : '—'}
                      </td>
                      <td className="py-2 px-3 text-center font-mono">
                        {item.oilJerricans > 0 ? `${item.oilJerricans} جركن` : '0'}
                      </td>
                      <td className="py-2 px-3 text-left font-mono text-slate-700">
                        {item.oilAmount > 0 ? formatCurrency(item.oilAmount) : '—'}
                      </td>
                      <td className="py-2 px-3 text-left font-mono font-bold text-ink">
                        {item.totalAmount > 0 ? formatCurrency(item.totalAmount) : '—'}
                      </td>
                      <td className="py-2 px-3 text-center font-mono text-xs font-bold text-slate-600">
                        {pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="bg-canvas border-t-2 border-slate-300 font-bold text-ink">
                <tr>
                  <td colSpan={2} className="py-2.5 px-3 text-right">
                    الإجمالي:
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono">
                    {formatNumber(totalSolarLitersAll)} لتر
                  </td>
                  <td className="py-2.5 px-3 text-left font-mono">
                    {formatCurrency(totalSolarCostAll)}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono">
                    {formatNumber(totalOilJerricansAll)} جركن
                  </td>
                  <td className="py-2.5 px-3 text-left font-mono">
                    {formatCurrency(totalOilCostAll)}
                  </td>
                  <td className="py-2.5 px-3 text-left font-mono text-slate-800">
                    {formatCurrency(totalVehiclesExpense)}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono">
                    100%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Recent Payments Section on Summary Page */}
        <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card mt-4">
          <div className="p-3 bg-canvas border-b border-line flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold text-slate-800">
                سجل الدفعات المسددة لمحطة البنزين
              </h2>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-mono font-bold">
                {payments.length} دفعات مسددة
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleOpenAddPayment}
                className="px-2.5 py-1 bg-brand-700 hover:bg-brand-800 text-white rounded text-xs font-semibold cursor-pointer"
              >
                + تسجيل دفعة جديدة
              </button>
              {/* {payments.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('payments')}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-line rounded text-xs font-semibold cursor-pointer"
                >
                  عرض كامل السجل ({payments.length}) ←
                </button>
              )} */}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-canvas border-b border-line text-slate-700 font-bold whitespace-nowrap">
                <tr>
                  <th className="py-2.5 px-3 text-center w-12">م</th>
                  <th className="py-2.5 px-3 text-center">التاريخ</th>
                  <th className="py-2.5 px-3 text-left">المبلغ المدفوع</th>
                  <th className="py-2.5 px-3">طريقة الدفع</th>
                  <th className="py-2.5 px-3">تفاصيل / ملاحظات</th>
                  <th className="py-2.5 px-3 text-center w-24">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                      لا توجد دفعات مسجلة
                    </td>
                  </tr>
                ) : (
                  payments.slice(0, 10).map((p, idx) => (
                    <tr
                      key={p.id}
                      className={`transition-colors ${
                        p.id === highlightPaymentId ? 'bg-amber-100/80 font-bold' : 'hover:bg-canvas/80'
                      }`}
                    >
                      <td className="py-2 px-3 text-center text-slate-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 text-center font-mono text-slate-800">
                        {getArabicDayName(p.date)} {formatArabicDate(p.date)}
                      </td>
                      <td className="py-2 px-3 text-left font-mono font-bold text-ink">
                        {formatCurrency(p.amount)}
                      </td>
                      <td className="py-2 px-3 text-slate-700 font-medium">
                        {p.payment_method || 'كاش'}
                      </td>
                      <td className="py-2 px-3 text-slate-600">
                        {p.details || p.notes || '—'}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEditPayment(p)}
                            className="text-xs text-slate-700 hover:text-ink font-semibold cursor-pointer"
                          >
                            تعديل
                          </button>
                          <span className="text-slate-200">|</span>
                          <button
                            type="button"
                            onClick={() =>
                              setItemToDelete({
                                id: p.id,
                                type: 'payment',
                                title: 'تأكيد حذف الدفعة',
                                desc: `هل أنت متأكد من حذف دفعة مبلغ ${formatCurrency(p.amount)} المسددة بتاريخ ${formatArabicDate(p.date)}؟`,
                              })
                            }
                            className="text-xs text-slate-600 hover:text-slate-800 font-semibold cursor-pointer"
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
            {payments.length > 10 && (
              <div className="p-2.5 bg-canvas border-t border-line text-center">
                <button
                  type="button"
                  onClick={() => setActiveTab('payments')}
                  className="text-xs font-bold text-slate-700 hover:text-ink cursor-pointer"
                >
                  عرض جميع الدفعات ({payments.length} دفعة) ←
                </button>
              </div>
            )}
          </div>
        </div>
        </>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* TAB 2: كشف السولار اليومي (صفحة 2 من الإكسل: مصفوفة الأيام والعربيات) */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'daily_solar' && (
        <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
          <div className="p-3 bg-canvas border-b border-line flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-800">
              جدول التفويل لكل سيارة  
            </h2>
            <span className="text-[11px] text-slate-500 font-mono">
              {dailySolarMatrix.length} يوم تشغيل
            </span>
          </div>

          {dailySolarMatrix.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              لا توجد تفويلات
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-canvas border-b border-line text-slate-700 font-bold whitespace-nowrap">
                  <tr>
                    <th className="py-2.5 px-3 text-center">التاريخ</th>
                    {targetVehicles.map((v) => (
                      <th key={v.id} className="py-2.5 px-3 text-center">
                        {v.name}
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-center bg-slate-100 font-bold">إجمالي اللترات</th>
                    <th className="py-2.5 px-3 text-center">سعر اللتر</th>
                    <th className="py-2.5 px-3 text-left bg-slate-100 font-bold">قيمة السولار</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 whitespace-nowrap">
                  {dailySolarMatrix.map((row) => (
                    <tr key={row.date} className="hover:bg-canvas/80 transition-colors">
                      <td className="py-2 px-3 text-center font-mono text-ink font-medium">
                        {getArabicDayName(row.date)} {formatArabicDate(row.date)}
                      </td>
                      {targetVehicles.map((v) => {
                        const liters = row.vehicleLiters[v.id] || 0;
                        return (
                          <td
                            key={v.id}
                            className={`py-2 px-3 text-center font-mono ${
                              liters > 0 ? 'font-bold text-ink bg-amber-50/40' : 'text-slate-300'
                            }`}
                          >
                            {liters > 0 ? `${liters} لتر` : '—'}
                          </td>
                        );
                      })}
                      <td className="py-2 px-3 text-center font-mono font-bold text-ink bg-canvas">
                        {formatNumber(row.totalLiters)} لتر
                      </td>
                      <td className="py-2 px-3 text-center font-mono text-slate-600">
                        {formatCurrency(row.pricePerLiter)}
                      </td>
                      <td className="py-2 px-3 text-left font-mono font-bold text-slate-800 bg-canvas">
                        {formatCurrency(row.totalCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-canvas border-t-2 border-slate-300 font-bold text-ink whitespace-nowrap">
                  <tr>
                    <td className="py-2.5 px-3 text-center">
                      الإجمالي:
                    </td>
                    {targetVehicles.map((v) => {
                      const totalV = filteredOperations
                        .filter((op) => op.vehicle_id === v.id)
                        .reduce((acc, curr) => acc + (Number(curr.fuel_liters) || 0), 0);
                      return (
                        <td key={v.id} className="py-2.5 px-3 text-center font-mono">
                          {totalV > 0 ? `${formatNumber(totalV)} لتر` : '0'}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-ink bg-slate-100">
                      {formatNumber(totalSolarLitersAll)} لتر
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono text-slate-500">
                      —
                    </td>
                    <td className="py-2.5 px-3 text-left font-mono font-bold text-slate-800 bg-slate-100">
                      {formatCurrency(totalSolarCostAll)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* TAB 3: كشف الزيت اليومي (صفحة 3 من الإكسل: جراكن الزيت) */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'daily_oil' && (
        <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
          <div className="p-3 bg-canvas border-b border-line flex items-center justify-between">
            <div>
              <h2 className="text-xs font-bold text-slate-800">
                كشف جراكن الزيت اليومي لكل سيارة
              </h2>
                          </div>
          </div>

          {dailyOilMatrix.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              لا توجد قيود زيت
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-canvas border-b border-line text-slate-700 font-bold whitespace-nowrap">
                  <tr>
                    <th className="py-2.5 px-3 text-center">التاريخ</th>
                    {targetVehicles.map((v) => (
                      <th key={v.id} className="py-2.5 px-3 text-center">
                        {v.name}
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-center bg-slate-100 font-bold">إجمالي الجراكن</th>
                    <th className="py-2.5 px-3 text-left bg-slate-100 font-bold">إجمالي قيمة الزيت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 whitespace-nowrap">
                  {dailyOilMatrix.map((row) => (
                    <tr key={row.date} className="hover:bg-canvas/80 transition-colors">
                      <td className="py-2 px-3 text-center font-mono text-ink font-medium">
                        {getArabicDayName(row.date)} {formatArabicDate(row.date)}
                      </td>
                      {targetVehicles.map((v) => {
                        const count = row.vehicleJerricans[v.id] || 0;
                        return (
                          <td
                            key={v.id}
                            className={`py-2 px-3 text-center font-mono ${
                              count > 0 ? 'font-bold text-ink bg-amber-50/40' : 'text-slate-300'
                            }`}
                          >
                            {count > 0 ? `${count} جركن` : '—'}
                          </td>
                        );
                      })}
                      <td className="py-2 px-3 text-center font-mono font-bold text-ink bg-canvas">
                        {row.totalJerricans} جركن
                      </td>
                      <td className="py-2 px-3 text-left font-mono font-bold text-slate-800 bg-canvas">
                        {formatCurrency(row.totalCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-canvas border-t-2 border-slate-300 font-bold text-ink whitespace-nowrap">
                  <tr>
                    <td className="py-2.5 px-3 text-center">
                      الإجمالي:
                    </td>
                    {targetVehicles.map((v) => {
                      const totalManual = filteredOilEntries
                        .filter((o) => o.vehicle_id === v.id)
                        .reduce((acc, curr) => acc + parseOilQuantity(curr.jerricans_count), 0);
                      const totalOps = filteredOperations
                        .filter((op) => op.vehicle_id === v.id)
                        .reduce((acc, curr) => acc + parseOilQuantity(curr.oil_liters), 0);
                      const totalJ = totalManual + totalOps;
                      return (
                        <td key={v.id} className="py-2.5 px-3 text-center font-mono">
                          {totalJ > 0 ? `${totalJ} جركن` : '0'}
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-ink bg-slate-100">
                      {formatNumber(totalOilJerricansAll)} جركن
                    </td>
                    <td className="py-2.5 px-3 text-left font-mono font-bold text-ink bg-slate-100">
                      {formatCurrency(totalOilCostAll)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* TAB 4: سجل المدفوعات المسددة للمحطة (صفحة 4 من الإكسل) */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'payments' && (
        <div className="bg-white rounded-xl border border-line overflow-hidden shadow-card">
          <div className="p-3 bg-canvas border-b border-line flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-800">
            المبالغ المدفوعة للبنزينة
            </h2>
            <button
              type="button"
              onClick={handleOpenAddPayment}
              className="px-2.5 py-1 bg-brand-700 hover:bg-brand-800 text-white rounded text-xs font-semibold cursor-pointer"
            >
          تسجيل دفعة جديدة
            </button>
          </div>

          {/* Filter Notice Banner if some payments are hidden by date filter */}
          {payments.length > 0 && filteredPayments.length < payments.length && filteredPayments.length > 0 && (
            <div className="px-3 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between text-xs text-amber-900">
              <div className="flex items-center gap-1.5">
                <span>{filteredPayments.length} / {payments.length} دفعات</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                }}
                className="font-bold underline hover:text-amber-950 cursor-pointer"
              >
                عرض كل الدفعات ({payments.length})
              </button>
            </div>
          )}

          {payments.length === 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-canvas border-b border-line text-slate-700 font-bold whitespace-nowrap">
                  <tr>
                    <th className="py-2.5 px-3 text-center w-12">م</th>
                    <th className="py-2.5 px-3 text-center">التاريخ</th>
                    <th className="py-2.5 px-3 text-left">المبلغ المدفوع</th>
                    <th className="py-2.5 px-3">طريقة الدفع</th>
                    <th className="py-2.5 px-3">تفاصيل / ملاحظات</th>
                    <th className="py-2.5 px-3 text-center w-24">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 text-xs">
                      لا توجد دفعات
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : filteredPayments.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-600 space-y-3">
              <p className="font-semibold text-slate-700">لا توجد دفعات</p>
              
              <button
                type="button"
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                }}
                className="px-3.5 py-1.5 bg-brand-800 text-white rounded text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                إلغاء فلتر التاريخ وعرض كل الدفعات ({payments.length})
              </button>
            </div>
          ) : (
            <div>
              <div className="p-2.5 border-b border-slate-100 no-print">
                <input placeholder="بحث..."
                  type="text"
                  value={payQuery} aria-label="بحث في الدفعات"
                  onChange={(e) => setPayQuery(e.target.value)}
                  className="w-full sm:w-64 px-3 py-1 border border-line rounded-md bg-canvas text-xs outline-none focus:bg-white focus:border-slate-400"
                />
              </div>
              <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-canvas border-b border-line text-slate-700 font-bold whitespace-nowrap">
                  <tr>
                    <th className="py-2.5 px-3 text-center w-12">م</th>
                    <th className="py-2.5 px-3 text-center">التاريخ</th>
                    <th className="py-2.5 px-3 text-left">المبلغ المدفوع</th>
                    <th className="py-2.5 px-3">طريقة الدفع</th>
                    <th className="py-2.5 px-3">تفاصيل / ملاحظات</th>
                    <th className="py-2.5 px-3 text-center w-24">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payPager.items.map((p, idx) => (
                    <tr
                      key={p.id}
                      className={`transition-colors ${
                        p.id === highlightPaymentId ? 'bg-amber-100/80 font-bold' : 'hover:bg-canvas/80'
                      }`}
                    >
                      <td className="py-2 px-3 text-center text-slate-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>
                      <td className="py-2 px-3 text-center font-mono text-slate-800">
                        {getArabicDayName(p.date)} {formatArabicDate(p.date)}
                      </td>
                      <td className="py-2 px-3 text-left font-mono font-bold text-ink">
                        {formatCurrency(p.amount)}
                      </td>
                      <td className="py-2 px-3 text-slate-700 font-medium">
                        {p.payment_method || 'كاش'}
                      </td>
                      <td className="py-2 px-3 text-slate-600">
                        {p.details || p.notes || '—'}
                      </td>
                      <td className="py-2 px-3 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEditPayment(p)}
                            className="text-xs text-slate-700 hover:text-ink font-semibold cursor-pointer"
                          >
                            تعديل
                          </button>
                          <span className="text-slate-200">|</span>
                          <button
                            type="button"
                            onClick={() =>
                              setItemToDelete({
                                id: p.id,
                                type: 'payment',
                                title: 'تأكيد حذف الدفعة',
                                desc: `هل أنت متأكد من حذف دفعة مبلغ ${formatCurrency(p.amount)} المسددة بتاريخ ${formatArabicDate(p.date)}؟`,
                              })
                            }
                            className="text-xs text-slate-600 hover:text-slate-800 font-semibold cursor-pointer"
                          >
                            حذف
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-canvas border-t-2 border-slate-300 font-bold text-ink">
                  <tr>
                    <td colSpan={2} className="py-2.5 px-3 text-right">
                      إجمالي الدفعات المسددة:
                    </td>
                    <td className="py-2.5 px-3 text-left font-mono text-slate-800">
                      {formatCurrency(totalPaymentsAll)}
                    </td>
                    <td colSpan={3} className="py-2.5 px-3"></td>
                  </tr>
                </tfoot>
              </table>
              </div>

              {/* Mobile: same rows as cards so nothing needs sideways scrolling */}
              <div className="sm:hidden divide-y divide-slate-100">
                {payPager.items.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`py-3 px-3 space-y-1.5 ${
                      p.id === highlightPaymentId ? 'bg-amber-100/80 font-bold' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-slate-800">
                        <span className="text-slate-400 text-[11px]">{idx + 1} • </span>
                        {getArabicDayName(p.date)} {formatArabicDate(p.date)}
                      </span>
                      <span className="font-mono font-bold text-ink text-xs shrink-0">
                        {formatCurrency(p.amount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-700 font-medium">{p.payment_method || 'كاش'}</span>
                      <span className="text-slate-600">{p.details || p.notes || '—'}</span>
                    </div>
                    <div className="flex items-center gap-2 pt-0.5 no-print">
                      <button
                        type="button"
                        onClick={() => handleOpenEditPayment(p)}
                        className="min-h-10 px-3 py-1 text-xs text-slate-700 hover:text-ink font-semibold bg-canvas hover:bg-slate-100 rounded transition cursor-pointer"
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setItemToDelete({
                            id: p.id,
                            type: 'payment',
                            title: 'تأكيد حذف الدفعة',
                            desc: `هل أنت متأكد من حذف دفعة مبلغ ${formatCurrency(p.amount)} المسددة بتاريخ ${formatArabicDate(p.date)}؟`,
                          })
                        }
                        className="min-h-10 px-3 py-1 text-xs text-slate-600 hover:text-slate-800 font-semibold bg-canvas hover:bg-slate-100 rounded transition cursor-pointer"
                      >
                        حذف
                      </button>
                    </div>
                  </div>
                ))}
                <div className="bg-canvas border-t-2 border-slate-300 font-bold text-ink text-xs flex items-center justify-between gap-2 py-2.5 px-3">
                  <span>إجمالي الدفعات المسددة:</span>
                  <span className="font-mono text-slate-800">{formatCurrency(totalPaymentsAll)}</span>
                </div>
              </div>
              <Pager pager={payPager} />
            </div>
          )}
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL: تسجيل دفعة جديدة للمحطة */}
      {/* --------------------------------------------------------------------- */}
      {isPaymentModalOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-brand-800/60 backdrop-blur-xs select-none"
          dir="rtl"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-5 border border-line shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-ink">
                {editingPayment ? 'تعديل دفعة للمحطة' : 'تسجيل دفعة سداد للبنزينة'}
              </h3>
              <button
                onClick={() => setIsPaymentModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {paymentError && (
              <div className="p-2.5 bg-canvas border border-line text-slate-800 text-xs rounded-md font-medium">
                {paymentError}
              </div>
            )}

            <form onSubmit={handleSavePayment} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  تاريخ الدفعة
                </label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono outline-none focus:border-slate-300 focus:bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  المبلغ المدفوع
                </label>
                <input
                  type="number" min="0"
                  step="any"
                  required
            
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono font-bold text-ink outline-none focus:border-slate-300 focus:bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  طريقة الدفع
                </label>
                <input
                  type="text"
                
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas outline-none focus:border-slate-300 focus:bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  تفاصيل
                </label>
                <input
                  type="text"
                
                  value={paymentDetails}
                  onChange={(e) => setPaymentDetails(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas outline-none focus:border-slate-300 focus:bg-white text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingPayment}
                  className="px-4 py-1.5 rounded-md text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 disabled:opacity-50 cursor-pointer"
                >
                  {isSavingPayment ? 'جاري الحفظ...' : 'حفظ الدفعة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL: إضافة / تعديل استهلاك زيت */}
      {/* --------------------------------------------------------------------- */}
      {isOilModalOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-brand-800/60 backdrop-blur-xs select-none"
          dir="rtl"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-5 border border-line shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-ink">
                {editingOil ? 'تعديل استهلاك زيت' : 'إضافة صرف جركن زيت لسيارة'}
              </h3>
              <button
                onClick={() => setIsOilModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {oilError && (
              <div className="p-2.5 bg-canvas border border-line text-slate-800 text-xs rounded-md font-medium">
                {oilError}
              </div>
            )}

            <form onSubmit={handleSaveOil} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  التاريخ
                </label>
                <input
                  type="date"
                  required
                  value={oilDate}
                  onChange={(e) => setOilDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono outline-none focus:border-slate-300 focus:bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  السيارة
                </label>
                <select
                  required
                  value={oilVehicleId}
                  onChange={(e) => setOilVehicleId(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas text-ink outline-none focus:border-slate-300 focus:bg-white text-xs"
                >
                  <option value="">اختر السيارة...</option>
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} {v.plate_number ? `(${v.plate_number})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  حجم / نوع الجركن
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOilSize('large');
                      if (settings.oil_price_per_jerrican) setOilPrice(settings.oil_price_per_jerrican);
                    }}
                    className={`py-1.5 px-3 rounded-md text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      oilSize === 'large'
                        ? 'bg-brand-800 text-white border-brand-700 shadow-card'
                        : 'bg-canvas text-slate-700 border-line hover:bg-slate-100'
                    }`}
                  >
                    <span>جركن كبير</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOilSize('small');
                      if (settings.oil_price_small_jerrican) {
                        setOilPrice(settings.oil_price_small_jerrican);
                      } else if (settings.oil_price_per_jerrican) {
                        setOilPrice(Math.round(settings.oil_price_per_jerrican * 0.7));
                      }
                    }}
                    className={`py-1.5 px-3 rounded-md text-xs font-bold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      oilSize === 'small'
                        ? 'bg-slate-800 text-white border-slate-800 shadow-card'
                        : 'bg-canvas text-slate-700 border-line hover:bg-slate-100'
                    }`}
                  >
                    <span>جركن صغير</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    عدد الجراكن
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={oilJerricans}
                    onChange={(e) => setOilJerricans(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono font-bold text-ink outline-none focus:border-slate-300 focus:bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    سعر الجركن ({oilSize === 'small' ? 'صغير' : 'كبير'})
                  </label>
                  <input
                    type="number" min="0"
                    step="any"
                    value={oilPrice}
                    onChange={(e) => setOilPrice(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono text-ink outline-none focus:border-slate-300 focus:bg-white text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                  ملاحظات
                </label>
                <input
                  type="text"
                 
                  value={oilNotes}
                  onChange={(e) => setOilNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas outline-none focus:border-slate-300 focus:bg-white text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsOilModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingOil}
                  className="px-4 py-1.5 rounded-md text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 disabled:opacity-50 cursor-pointer"
                >
                  {isSavingOil ? 'جاري الحفظ...' : 'حفظ القيد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL: إعدادات المحطة والرصيد السابق */}
      {/* --------------------------------------------------------------------- */}
      {isSettingsModalOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-brand-800/60 backdrop-blur-xs select-none"
          dir="rtl"
        >
          <div className="bg-white rounded-xl max-w-md w-full p-5 border border-line shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-ink">
                إعدادات حساب البنزينة  
              </h3>
              <button
                onClick={() => setIsSettingsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">
                 البنزينة
                </label>
                <input
                  type="text"
                  required
                
                  value={editStationName}
                  onChange={(e) => setEditStationName(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas outline-none focus:border-slate-300 focus:bg-white text-xs font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-600 font-semibold">
                      الرصيد السابق
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditOpeningBalance(0)}
                      className="text-[11px] text-slate-700 hover:text-ink bg-slate-100 hover:bg-slate-200 px-1.5 py-0.5 rounded cursor-pointer font-bold transition"
                      title="تصفير الرصيد"
                    >
                      تصفير
                    </button>
                  </div>
                  <input
                    type="number" min="0"
                    step="any"
                    required
                    value={editOpeningBalance}
                    onChange={(e) => setEditOpeningBalance(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono font-bold text-ink outline-none focus:border-slate-300 focus:bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    تاريخ بدء الحساب
                  </label>
                  <input
                    type="date"
                    required
                    value={editOpeningDate}
                    onChange={(e) => setEditOpeningDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono outline-none focus:border-slate-300 focus:bg-white text-xs"
                  />
                  {/* <p className="text-[11px] text-slate-500 mt-1 leading-tight">
                    أي سولار مسجل قبل هذا التاريخ في تشغيل مارسيليا لن يدخل في الحساب.
                  </p> */}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    سعر لتر السولار
                  </label>
                  <PriceDraftInput
                    value={Number(editFuelPrice) || 0}
                    onCommit={setEditFuelPrice}
                    wrapperClassName="w-full"
                    className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono font-bold text-ink outline-none focus:border-slate-300 focus:bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-semibold mb-1">
                    دخان لكل لتر
                  </label>
                  <PriceDraftInput
                    value={Number(editSmokePrice) || 0}
                    onCommit={setEditSmokePrice}
                    wrapperClassName="w-full"
                    className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono font-bold text-ink outline-none focus:border-slate-300 focus:bg-white text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    سعر جركن الزيت (كبير)
                  </label>
                  <PriceDraftInput
                    value={Number(editOilPrice) || 0}
                    onCommit={setEditOilPrice}
                    wrapperClassName="w-full"
                    className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono text-ink outline-none focus:border-slate-800 focus:bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">
                    سعر جركن الزيت (صغير)
                  </label>
                  <PriceDraftInput
                    value={Number(editSmallOilPrice) || 0}
                    onCommit={setEditSmallOilPrice}
                    wrapperClassName="w-full"
                    className="w-full px-2.5 py-1.5 border border-line rounded-md bg-canvas font-mono text-ink outline-none focus:border-slate-800 focus:bg-white text-xs"
                  />
                </div>
              </div>

              {/* معاينة السعر الإجمالي شامل الدخان */}
              <div className="bg-slate-100 p-2.5 rounded-xl border border-line flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">سعر اللتر الإجمالي شامل الدخان:</span>
                <span className="font-mono font-bold text-ink text-sm">
                  {((Number(editFuelPrice) || 0) + (Number(editSmokePrice) || 0)).toFixed(2)} ج.م/لتر
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsSettingsModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-md text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSavingSettings}
                  className="px-4 py-1.5 rounded-md text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 disabled:opacity-50 cursor-pointer"
                >
                  {isSavingSettings ? 'جاري الحفظ...' : 'حفظ الإعدادات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {itemToDelete && (
        <ConfirmModal
          isOpen={true}
          title={itemToDelete.title}
          message={itemToDelete.desc}
          isDeleting={isDeleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setItemToDelete(null)}
        />
      )}
    </div>
  );
}
