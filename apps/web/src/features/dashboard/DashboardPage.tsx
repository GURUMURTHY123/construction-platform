import { ClipboardCheck, FolderKanban, ListChecks, Wallet } from 'lucide-react';
import { ROLE_LABELS, type RoleKey } from '@site/contracts';
import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  KpiCard,
  PageHeader,
} from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { formatDate } from '@/lib/format';

const PLACEHOLDER_KPIS = [
  { label: 'Active projects', icon: <FolderKanban className="size-5" /> },
  { label: 'Open tasks', icon: <ListChecks className="size-5" /> },
  { label: 'Pending approvals', icon: <ClipboardCheck className="size-5" /> },
  { label: 'Budget used', icon: <Wallet className="size-5" /> },
];

export default function DashboardPage() {
  usePageTitle('Dashboard');
  const { user } = useAuth();
  const firstName = user?.name.split(' ')[0] ?? '';
  const roleLabel = user ? (ROLE_LABELS[user.roleKey as RoleKey] ?? user.roleKey) : '';

  return (
    <>
      <PageHeader
        title={`Welcome back, ${firstName}`}
        description={`${formatDate(new Date())} · Here is what is happening across your sites.`}
        actions={roleLabel ? <Badge tone="brand">{roleLabel}</Badge> : null}
      />

      <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {PLACEHOLDER_KPIS.map((kpi) => (
          <KpiCard
            key={kpi.label}
            label={kpi.label}
            icon={kpi.icon}
            value={'—'}
            hint="Appears once data is connected"
          />
        ))}
      </section>

      <Card className="mt-6">
        <CardHeader
          title="Recent activity"
          description="Updates from your projects will show up here."
        />
        <CardBody>
          <EmptyState
            icon={<ListChecks className="size-6" />}
            title="Nothing to show yet"
            description="As your team creates projects, moves tasks and approves requests, the latest activity will appear in this feed."
          />
        </CardBody>
      </Card>
    </>
  );
}
