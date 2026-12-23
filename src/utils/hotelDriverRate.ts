/** Per-driver hotel pay: each driver has his own monthly amount; the day
 * rate is that month divided by 30. There is no hotel-wide rate. */
export const dailyRateFromMonthly = (monthly: number): number =>
  monthly > 0 ? Math.round((monthly / 30) * 100) / 100 : 0;

export const monthlyFromDaily = (daily: number): number =>
  daily > 0 ? Math.round(daily * 30) : 0;

/** The driver's own month: stored monthly, else derived from his day rate. */
export const monthlyForRecord = (rec: { monthly_salary?: number; daily_rate?: number }): number =>
  Number(rec.monthly_salary) || monthlyFromDaily(Number(rec.daily_rate) || 0);

/** The driver's own day rate: from his month when set, else stored daily. */
export const dailyForRecord = (rec: { monthly_salary?: number; daily_rate?: number }): number =>
  Number(rec.monthly_salary) > 0
    ? dailyRateFromMonthly(Number(rec.monthly_salary))
    : Number(rec.daily_rate) || 0;
