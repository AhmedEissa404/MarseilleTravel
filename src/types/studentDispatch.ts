export interface StudentRegistration {
  id: string;
  timestamp: string;
  studentName: string;
  phone: string;
  university: string;
  station: string;
  lineId: string; // 'line-mit-ghamr' | 'line-mit-elamel'
  timeSlot: string; // e.g. "06:30 ص"
  notes?: string;
}

export interface DispatchStation {
  id: string;
  name: string;
  order: number;
}

export interface DispatchLine {
  id: string;
  name: string;
  defaultDriverId?: string;
  defaultVehicleId?: string;
  stations: DispatchStation[];
}

export interface BusTripAssignment {
  id: string;
  busNumber: number;
  busName: string; // e.g. "باص 1 - جامعة الدلتا"
  lineId: string;
  lineName: string;
  timeSlot: string;
  driverId: string;
  driverName: string;
  vehicleId: string;
  vehicleName: string;
  vehiclePlate: string;
  targetUniversities: string[];
  capacity?: number;
  studentIds: string[];
}

export interface TimeSlotConfig {
  id: string;
  time: string; // e.g. "06:30 ص"
  label: string;
  isActive: boolean;
}

export interface StudentDispatchSettings {
  googleSheetUrl: string;
  timeSlots: TimeSlotConfig[];
  universities: string[];
  lines: DispatchLine[];
}
