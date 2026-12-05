import { EmptyState } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { qk } from '@/lib/query-keys';
import { useInvalidateOnEvents } from '@/features/contractors/lib/realtime';
import { ProjectBudgetDetail } from './components/ProjectBudgetDetail';

/**
 * One project's budget as an inline panel (no drawer chrome). The Projects page embeds it in a tab.
 * Shows a short notice instead of numbers when the user has no access to the budget module.
 */
export function ProjectBudgetPanel({ projectId }: { projectId: string }) {
  const { can } = useAuth();
  // Paid invoices, material issues and manual expenses all change a project's spending.
  useInvalidateOnEvents(
    ['invoice.updated', 'project.updated', 'materialRequest.updated'],
    [qk.budgets.all],
  );

  if (!can('budget', 'VIEW')) {
    return (
      <EmptyState
        title="Budget is not available"
        description="You do not have access to budget figures. Ask an administrator if you need them."
      />
    );
  }
  return <ProjectBudgetDetail projectId={projectId} layout="panel" />;
}
