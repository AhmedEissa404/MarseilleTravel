export interface TripVehicleAssignment {
  vehicleId: string;
  vehicleName: string;
  driverId: string;
  driverName: string;
  isExternal?: boolean;
}

export type TripBookingStatus = 'confirmed' | 'pending_deposit' | 'completed' | 'cancelled';

export interface TripBooking {
  id: string;
  tripStartDate: string;
  tripEndDate: string;
  dayName: string;
  route: string;
  clientName: string;
  vehiclesCount: number;
  assignedVehicles: TripVehicleAssignment[];
  totalAmount: number;
  depositAmount: number;
  remainingAmount: number;
  status: TripBookingStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExternalTripFleet {
  id: string;
  driverName: string;
  vehicleName: string;
  createdAt?: string;
}

export interface ClientStatementSummary {
  clientName: string;
  totalTripsCount: number;
  totalOperationAmount: number;
  totalDepositAmount: number;
  netRemainingBalance: number;
  items: {
    index: number;
    bookingId: string;
    date: string;
    dayName: string;
    vehicleName: string;
    driverName: string;
    route: string;
    operationAmount: number;
  }[];
}
