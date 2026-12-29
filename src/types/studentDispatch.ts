export interface StudentRegistration {
  id: string;
  timestamp: string;
  studentName: string;
  /** رقم الطالب on the ID card. */
  studentNumber?: string;
  phone: string;
  university: string;
  station: string;
  lineId: string; // 'line-mit-ghamr' | 'line-mit-elamel'
  timeSlot: string; // e.g. "06:30 ص"
  /** جامعي / سكن / معيد */
  subscriptionType?: string;
  /** سعر الاشتراك */
  price?: number;
  /** المبلغ المدفوع */
  paid?: number;
  /** سعر الاشتراك - المدفوع. The database owns this number. */
  remaining?: number;
  paymentMethod?: string;
  collectedBy?: string;
  termId?: string;
  sourceChannel?: string;
  receiptUrl?: string;
  photoUrl?: string;
  idPhotoUrl?: string;
  registrationStatus?: string;
  alertNote?: string;
  laterPaid?: number;
  /** YYYY-MM-DD, تاريخ آخر دفعة. */
  lastPaymentDate?: string;
  importKey?: string;
  idCardDelivered?: boolean;
  /** YYYY-MM-DD, the day of the subscription. */
  date?: string;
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
  /** Legacy single link. Its original purpose was فورم الخطوط, so it migrates there. */
  googleSheetUrl?: string;
  /** فورم الخطوط: who rides which line at which time. Dispatch only, never money. */
  dispatchGoogleSheetUrl: string;
  /** فورم الاشتراك: subscription data + receipt + personal photo for the ID card. */
  subscriptionFormGoogleSheetUrl: string;
  /** Bumped when the subscription form sheet default moves to a new term. */
  subscriptionFormSheetVersion?: number;
  timeSlots: TimeSlotConfig[];
  universities: string[];
  lines: DispatchLine[];
}
