import { useState, useEffect } from 'react';
import { NavSection } from './Sidebar';
import { getPendingDriverExpensesCount, getOilDueCount } from '../services/database';
import { useAccess } from '../context/AccessContext';
import { Card, EmptyState, PageHeader } from './ui/primitives';
import HomeQuickLinks from './HomeQuickLinks';
import { homeQuickLinksForAccess } from '../utils/homeQuickLinks';

interface HomeQuickViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenExternalWeekly?: () => void;
}

/**
 * The employee home screen: the same quick links as the admin home, with
 * their names, but only the ones this email's account was granted. Closed
 * sections are simply not drawn, and the grid re-flows around what is left.
 */
export default function HomeQuickView({ onNavigate }: HomeQuickViewProps) {
  const { can } = useAccess();
  const [pendingExpensesCount, setPendingExpensesCount] = useState<number>(0);
  const canSeeDriverExpenses = can('driver_expenses');
  const canSeeMaintenance = can('maintenance');

  useEffect(() => {
    if (!canSeeDriverExpenses && !canSeeMaintenance) {
      setPendingExpensesCount(0);
      return;
    }
    let isMounted = true;
    const loadSummary = async () => {
      try {
        const [pending, oilDue] = await Promise.all([
          canSeeDriverExpenses ? getPendingDriverExpensesCount() : Promise.resolve(0),
          canSeeMaintenance ? getOilDueCount().catch(() => 0) : Promise.resolve(0),
        ]);
        if (isMounted) {
          setPendingExpensesCount(pending + oilDue);
        }
      } catch (err) {
        console.error('Error loading pending expenses:', err);
      }
    };

    loadSummary();

    const handleUpdate = () => loadSummary();
    window.addEventListener('marsilia-expenses-changed', handleUpdate);
    window.addEventListener('marsilia_data_changed', handleUpdate);

    return () => {
      isMounted = false;
      window.removeEventListener('marsilia-expenses-changed', handleUpdate);
      window.removeEventListener('marsilia_data_changed', handleUpdate);
    };
  }, [canSeeDriverExpenses, canSeeMaintenance]);

  const hasQuickLinks = homeQuickLinksForAccess(can).length > 0;

  return (
    <div dir="rtl" className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="الصفحة الرئيسية"
        className="mb-2 shrink-0"
      />
      {!hasQuickLinks ? (
        <Card>
          <EmptyState
            title="لا توجد شاشات مفتوحة لهذا الحساب"
          />
        </Card>
      ) : (
        <HomeQuickLinks
          can={can}
          onNavigate={onNavigate}
          pendingExpensesCount={pendingExpensesCount}
        />
      )}
    </div>
  );
}
