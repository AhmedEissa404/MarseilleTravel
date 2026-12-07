export interface DayDefinition {
  key: string;       // e.g. 'sat', 'sun', 'mon', 'tue', 'wed', 'thu'
  dayName: string;   // e.g. 'السبت', 'الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'
  dateLabel: string; // e.g. '١٠/١٠' or '10/10'
  fullDate?: string; // e.g. 'السبت ١٠ أكتوبر ٢٠٢٦'
}

export interface ExternalOwnerSummary {
  ownerName: string;
  isMarsilia?: boolean;
  totalCars: number;
  totalDays?: number;
  ratePerDay: number;
  totalAmount: number;
  dailyCounts: Record<string, number>;
  dailyAmounts: Record<string, number>;
  lines: string[];
  vehicles: string[];
  notes?: string;
}

export interface CarCountRow {
  ownerName: string;
  isMarsilia?: boolean;
  counts: Record<string, number>;
  total: number;
}

export interface WeeklyCalculationRow {
  ownerName: string;
  isMarsilia?: boolean;
  carsCount: number;
  ratePerDay: number;
  totalAmount: number;
  notes?: string;
}

export interface FinalDailySettlementRow {
  ownerName: string;
  dailyAmounts: Record<string, number>;
  totalAmount: number;
}

export interface ExpenseRow {
  description: string;
  dailyAmounts: Record<string, number>;
  totalAmount: number;
  /**
   * Explicit row type. Set by the user (or by the Excel import), never re-derived
   * from the description text, so renaming a row cannot silently move it between
   * the expenses table and the meetings table.
   */
  isMeeting?: boolean;
}

export interface LineCarCountRow {
  lineName: string;
  counts: Record<string, number>;
  total: number;
}

export interface DailyCarItem {
  id: number;
  lineName: string;
  ownerName: string;
  carName: string;
}

export interface DailyExpenseItem {
  id: number;
  description: string;
  amount: number;
}

export interface DailyBreakdown {
  dayKey: string;
  dayName: string;
  dateLabel: string;
  fullDate: string;
  cars: DailyCarItem[];
  expenses: DailyExpenseItem[];
  totalExpenses: number;
  carsCount: number;
}

export interface CarRateItem {
  ownerName: string;
  ratePerDay: number;
  notes?: string;
}

export interface ExternalWeeklyData {
  title: string;
  period: string;
  days: DayDefinition[];
  
  // External Contractors separation
  externalOwners: ExternalOwnerSummary[];
  marsiliaOwner?: ExternalOwnerSummary;

  // Report Summary Statistics for Cards
  stats: {
    totalExternalAmount: number;
    totalMarsiliaAmount?: number;
    totalCarsAmount?: number;
    totalExternalCars: number;
    totalMarsiliaCars: number;
    totalAllCars: number;
    totalExpenses: number;
    totalExpensesOnly?: number;
    totalMeetingsOnly?: number;
    grandTotalWithExpenses: number;
    externalOwnersCount: number;
  };

  // Raw extracted tables
  carsCountRows: CarCountRow[];
  carsCountTotals: {
    counts: Record<string, number>;
    grandTotal: number;
  };

  calculationRows: WeeklyCalculationRow[];
  calculationTotals: {
    totalCars: number;
    totalAmount: number;
  };

  finalDailyRows: FinalDailySettlementRow[];
  finalDailyTotals: {
    dailyAmounts: Record<string, number>;
    grandTotal: number;
  };

  expenseRows: ExpenseRow[];
  expenseTotals: {
    dailyAmounts: Record<string, number>;
    grandTotal: number;
  };

  lineCountRows: LineCarCountRow[];
  lineCountTotals: {
    counts: Record<string, number>;
    grandTotal: number;
  };

  dailyBreakdowns: DailyBreakdown[];
  carRates: CarRateItem[];
}

export interface DynamicCar {
  id: string;
  name: string;
  driverName?: string;
  ratePerDay?: number; // optional custom rate for this car; otherwise inherits owner rate
  activeDays: string[]; // e.g. ['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri']
  dayNotes?: Record<string, string>; // e.g. { 'sat': 'هشام' } for driver replacement note
  notes?: string;
}

export interface DynamicExternalOwner {
  id: string;
  ownerName: string;
  ratePerDay: number;
  cars: DynamicCar[];
  notes?: string;
  isMarsilia?: boolean;
}

export interface DynamicExpenseEntry {
  id: string;
  dayName: string;
  date?: string;
  description: string;
  amount: number;
}

export interface DynamicMeetingEntry {
  id: string;
  dayName: string;
  date?: string;
  description: string;
  amount: number;
}

export interface DynamicExpenseItem {
  id: string;
  description: string; // e.g. 'مقابلة حورس', 'كارتة', 'ميكروباص إضافي'
  dailyAmounts: Record<string, number>;
  totalAmount: number;
  isMeeting?: boolean; // distinguishes regular expenses from meetings (styled red)
  notes?: string;
}

export interface SavedWeekArchiveItem {
  id: string;
  title: string;
  period: string;
  startDate?: string;
  /** Last day of the week, so the saved list can be labelled «من ... إلى ...». */
  endDate?: string;
  savedAt: string;
  totalOwners: number;
  totalCars: number;
  totalDays: number;
  grandTotal: number;
  data: DynamicExternalWeeklyData;
}

export interface DynamicExternalWeeklyData {
  id?: string;
  title: string;
  period: string;
  startDate?: string;
  days: DayDefinition[];
  owners: DynamicExternalOwner[];
  marsiliaOwners?: DynamicExternalOwner[];
  expenses?: DynamicExpenseItem[];
  expensesList?: DynamicExpenseEntry[];
  meetingsList?: DynamicMeetingEntry[];
  updated_at?: string;
}

export interface ConsolidatedContractorSummary {
  ownerName: string;
  ratePerDay: number;
  totalCars: number;
  totalDays: number;
  totalAmount: number;
  vehicles: string[];
  weeklyBreakdown: {
    weekId: string;
    period: string;
    carsCount: number;
    amount: number;
  }[];
}

export interface ConsolidatedExpenseItem {
  id: string;
  description: string;
  totalAmount: number;
  isMeeting: boolean;
  weeklyAmounts: Record<string, number>;
}

export interface ConsolidatedWeeklySummary {
  periodTitle: string;
  weeksCount: number;
  weeksList: { id: string; period: string; startDate?: string }[];
  contractors: ConsolidatedContractorSummary[];
  expenses: ConsolidatedExpenseItem[];
  marsiliaCars: {
    name: string;
    driverName?: string;
    totalRuns: number;
    ratePerDay: number;
    totalAmount: number;
  }[];
  stats: {
    totalExternalAmount: number;
    totalMarsiliaAmount: number;
    totalCarsAmount: number;
    totalExternalCars: number;
    totalMarsiliaCars: number;
    totalExpenses: number;
    totalExpensesOnly: number;
    totalMeetingsOnly: number;
    grandTotalWithExpenses: number;
    externalOwnersCount: number;
  };
}



