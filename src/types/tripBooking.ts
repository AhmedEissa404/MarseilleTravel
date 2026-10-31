export interface TripVehicleAssignment {
  vehicleId: string;
  vehicleName: string; // e.g. "مارسيليا 5612" or "MCV 3572"
  driverId: string;
  driverName: string; // e.g. "ابراهيم" or "طارق"
  isExternal?: boolean; // هل السائق/العربية من خارج الشركة
  driverAdvance?: number; // عهدة السائق (مصاريف الطريق / جاز / كارتة من يد السائق)
  vehicleRate?: number; // قيمة تشغيلة هذه العربية المحددة
}

export type TripBookingStatus = 'confirmed' | 'pending_deposit' | 'completed' | 'cancelled';
export type ClientSettlementStatus = 'received' | 'not_received';

export interface TripBooking {
  id: string;
  tripStartDate: string; // YYYY-MM-DD
  tripEndDate: string; // YYYY-MM-DD
  dayName: string; // الخميس، الجمعة، السبت...
  route: string; // خط السير / الوجهة (العين السخنة، القاهرة، شرم الشيخ، مطروح...)
  clientName: string; // اسم العميل أو الوسيط (عبده نزيه، سامح الروماني، أسامة...)
  clientPhone?: string;
  vehiclesCount: number; // عدد العربيات
  assignedVehicles: TripVehicleAssignment[]; // السيارات والسائقين المخصصين
  vehicleRate: number; // تشغيلة العربية الواحدة
  totalAmount: number; // إجمالي التشغيلة
  depositAmount: number; // العربون
  depositReceiver: string; // المستلم / طريقة دفع العربون (احمد، انستا باي - ايمن، كاش...)
  remainingAmount: number; // المتبقي
  status: TripBookingStatus; // مؤكد، ناقص، منتهي، ملغي
  notes: string; // ملاحظات (مبيت، الكارتة والباركنج على الزبون، إلخ)
  clientSettlementStatus: ClientSettlementStatus; // تم الاستلام / لم يستلم (لكشف حساب الوسيط أو العميل)
  createdAt?: string;
  updatedAt?: string;
}

export interface ExternalTripFleet {
  id: string;
  driverName: string;
  driverPhone: string;
  vehicleName: string;
  plateNumber: string;
  notes?: string;
  createdAt?: string;
}

export interface ClientStatementSummary {
  clientName: string;
  totalTripsCount: number;
  totalOperationAmount: number; // التشغيلة كلها
  totalDriverAdvance: number; // عهدة السواق
  totalReceived: number; // المستلم منه
  netRemainingBalance: number; // المتبقي لينا عنده
  items: {
    index: number;
    bookingId: string;
    date: string;
    dayName: string;
    vehicleName: string;
    driverName: string;
    route: string;
    operationAmount: number; // التشغيلة
    driverAdvance: number; // عهدة السواق
    remainingOperation: number; // باقي التشغيلة
    status: ClientSettlementStatus; // تم الاستلام / لم يستلم
    notes: string;
  }[];
}
