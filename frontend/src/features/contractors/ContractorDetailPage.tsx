import { Link, useNavigate, useParams } from 'react-router-dom';
import { useState } from 'react';
import { Building2, Calendar, KeyRound, Mail, Pencil, Phone } from 'lucide-react';
import {
  Avatar,
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  ErrorState,
  Skeleton,
  Tabs,
  type TabItem,
} from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { ContractorInvoicesPanel } from '@/features/invoices';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { useContractor } from './api';
import { AssignmentsTab } from './components/AssignmentsTab';
import { ContractorEditModal } from './components/ContractorEditModal';
import { ProgressTab } from './components/ProgressTab';
import { ContractorStatusBadge, LoginBadge } from './components/StatusBadges';
import { useInvalidateOnEvents } from '@/features/realtime/hooks';
import { useUrlState } from '@/lib/url-state';
import { GiveLoginModal } from './components/GiveLoginModal';

const TAB_IDS = ['assignments', 'progress', 'invoices'] as const;

/** One contractor: profile on top, then assignments, progress reports and invoices in tabs. */
export default function ContractorDetailPage() {
  const { contractorId = '' } = useParams();
  const { user, can } = useAuth();
  const navigate = useNavigate();
  const { params, update } = useUrlState();
  const [editing, setEditing] = useState(false);
  const [givingLogin, setGivingLogin] = useState(false);

  const query = useContractor(contractorId);
  const contractor = query.data;
  usePageTitle(contractor ? contractor.name : 'Contractor');
  // New work, progress reports and invoice changes all move numbers shown on this page.
  useInvalidateOnEvents(
    ['contractor.assigned', 'progress.submitted', 'invoice.updated'],
    [qk.contractors.all, qk.invoices.all],
  );

  const isSelf = Boolean(user?.contractorId) && user?.contractorId === contractorId;
  const isContractorUser = Boolean(user?.contractorId);
  const canManage = !isContractorUser && can('contractors', 'EDIT');
  const showInvoices = can('invoices', 'VIEW');

  if (query.isLoading) return <DetailSkeleton />;

  if (query.isError || !contractor) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <Card>
        <ErrorState
          title={missing ? 'Contractor not found' : 'Could not load this contractor'}
          message={
            missing
              ? 'It may have been removed, or you may not have access to it.'
              : 'Check your connection and try again.'
          }
          onRetry={missing ? () => navigate('/contractors') : () => void query.refetch()}
        />
      </Card>
    );
  }

  const tabParam = params.get('tab');
  const tab = TAB_IDS.find((id) => id === tabParam) ?? 'assignments';
  const items: TabItem[] = [
    {
      id: 'assignments',
      label: 'Assignments',
      content: <AssignmentsTab contractor={contractor} canManage={canManage} />,
    },
    {
      id: 'progress',
      label: 'Progress',
      content: <ProgressTab contractorId={contractor.id} canReport={isSelf} />,
    },
  ];
  if (showInvoices) {
    items.push({
      id: 'invoices',
      label: 'Invoices',
      content: <ContractorInvoicesPanel contractorId={contractor.id} isSelf={isSelf} />,
    });
  }

  return (
    <>
      <div className="mb-6">
        {!isContractorUser && (
          <div className="mb-3">
            <Breadcrumbs
              items={[{ label: 'Contractors', to: '/contractors' }, { label: contractor.name }]}
            />
          </div>
        )}
        <Card>
          <CardBody className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <Avatar name={contractor.name} size="lg" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-semibold tracking-tight text-ink">
                    {contractor.name}
                  </h1>
                  <ContractorStatusBadge status={contractor.status} />
                  <LoginBadge hasLogin={contractor.hasLogin} />
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 text-ink-muted">
                  <Building2 className="size-4" aria-hidden="true" />
                  <span>{contractor.company || 'In-house'}</span>
                  <Badge tone="brand">{contractor.trade}</Badge>
                </p>
                <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-muted">
                  <div className="flex items-center gap-2">
                    <Mail className="size-4" aria-hidden="true" />
                    <dt className="sr-only">Email</dt>
                    <dd>
                      <a
                        href={`mailto:${contractor.email}`}
                        className="hover:text-ink hover:underline"
                      >
                        {contractor.email}
                      </a>
                    </dd>
                  </div>
                  {contractor.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="size-4" aria-hidden="true" />
                      <dt className="sr-only">Phone</dt>
                      <dd>{contractor.phone}</dd>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <Calendar className="size-4" aria-hidden="true" />
                    <dt className="sr-only">Added</dt>
                    <dd>Added {formatDate(contractor.createdAt)}</dd>
                  </div>
                </dl>
              </div>
            </div>
            {canManage && (
              <div className="flex shrink-0 flex-wrap gap-2">
                {!contractor.hasLogin && contractor.status === 'ACTIVE' && (
                  <Button
                    variant="secondary"
                    leadingIcon={<KeyRound className="size-4" />}
                    onClick={() => setGivingLogin(true)}
                  >
                    Give login access
                  </Button>
                )}
                <Button
                  variant="secondary"
                  leadingIcon={<Pencil className="size-4" />}
                  onClick={() => setEditing(true)}
                >
                  Edit
                </Button>
              </div>
            )}
            {givingLogin && (
              <GiveLoginModal contractor={contractor} onClose={() => setGivingLogin(false)} />
            )}
          </CardBody>
        </Card>
        {isSelf && (
          <p className="mt-3 text-sm text-ink-muted">
            This is your profile. To change your details, ask your project manager.{' '}
            <Link to="/invoices" className="font-semibold text-brand-strong hover:underline">
              Go to my invoices
            </Link>
          </p>
        )}
      </div>

      <Tabs
        label="Contractor sections"
        items={items}
        value={tab}
        onChange={(id) => update({ tab: id === 'assignments' ? undefined : id })}
      />

      {editing && <ContractorEditModal contractor={contractor} onClose={() => setEditing(false)} />}
    </>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        Loading contractor
      </p>
      <Card className="mb-6 p-5">
        <div className="flex items-center gap-4">
          <Skeleton className="size-12 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
        </div>
      </Card>
      <Skeleton className="mb-4 h-10 w-full max-w-md" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
