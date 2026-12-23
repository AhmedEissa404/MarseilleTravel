import { useEffect, useState } from 'react';
import type { Driver, Vehicle } from '../types';
import { getDrivers, getVehicles, STORAGE_KEYS, subscribeDataChanged } from '../services/database';
import OilTrackingSection from './OilTrackingSection';

/** الزيت: its own tab inside تشغيل مارسيليا, linked to operations. */
export default function OilView() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);

  const load = async () => {
    const [vehs, drvs] = await Promise.all([getVehicles(), getDrivers()]);
    setVehicles(vehs);
    setDrivers(drvs);
  };

  useEffect(() => {
    void load();
    return subscribeDataChanged([STORAGE_KEYS.VEHICLES, STORAGE_KEYS.DRIVERS], () => void load());
  }, []);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10 select-none" dir="rtl">
      <div className="pb-2 border-b border-line">
        <h1 className="text-xl font-bold text-ink sm:text-2xl">الزيت</h1>
      </div>
      <OilTrackingSection vehicles={vehicles} drivers={drivers} onChanged={load} />
    </div>
  );
}
