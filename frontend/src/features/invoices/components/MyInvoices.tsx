import { useState } from 'react';
import { FileText, Plus } from 'lucide-react';
import { INVOICE_STATUSES, type InvoiceDto } from '@site/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { projectLabel, useProjectLookup } from '@/features/contractors/api';
import { apiErrorMessage } from '@/features/contractors/lib/errors';
import { useInvalidateOnEvents } from '@/features/contractors/lib/realtime';
import { readPage, useUrlState } from '@/features/contractors/lib/url-state';
import { qk } from '@/lib/query-keys';
import { useDeleteInvoice, useInvoiceList, useSubmitInvoice, useWithdrawInvoice } from '../api';
import { InvoiceCard } from './InvoiceCard';
import { InvoiceFormModal } from './InvoiceFormModal';
import { StatusChips } from './StatusChips';

const PAGE_SIZE = 10;
const DEFAULT_SORT = 'createdAt:desc';
const SORT_OPTIONS = [
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'amount:desc', label: 'Amount, high to low' },
  { value: 'amount:asc', label: 'Amount, low to high' },
  { value: 'number:desc', label: 'Number, newest first' },
];

type Dialog =
  | { kind: 'form'; invoice?: InvoiceDto }
  | { kind: 'delete'; invoice: InvoiceDto }
  | { kind: 'withdraw'; invoice: InvoiceDto }
  | null;

/** The contractor's side of invoicing: raise, edit, submit, withdraw, revise and delete. */
export function MyInvoices() {
  const toast = useToast();
  const { params, update } = useUrlState();
  const { byId } = useProjectLookup();
  const [dialog, setDialog] = useState<Dialog>(null);

  const statusParam = params.get('status');
  const status = INVOICE_STATUSES.find((value) => value === statusParam);
  const sort = params.get('sort') ?? DEFAULT_SORT;
  const page = readPage(params);

  const list = useInvoiceList({ status, sort, page, limit: PAGE_SIZE });
  useInvalidateOnEvents(['invoice.updated'], [qk.invoices.all, qk.contractors.all]);

  const submit = useSubmitInvoice();
  const withdraw = useWithdrawInvoice();
  const remove = useDeleteInvoice();

  const onSubmit = (invoice: InvoiceDto) =>
    submit.mutate(invoice.id, {
      onSuccess: () =>
        toast.success(`${invoice.number} submitted`, 'It is now waiting for approval.'),
      onError: (error) =>
        toast.error(
          'Could not submit the invoice',
          apiErrorMessage(error, {
            INVOICE_NOT_DRAFT: 'Only draft invoices can be submitted. The list has been refreshed.',
          }),
        ),
    });

  const confirmWithdraw = () => {
    if (dialog?.kind !== 'withdraw') return;
    const { invoice } = dialog;
    withdraw.mutate(invoice.id, {
      onSuccess: () => toast.success(`${invoice.number} withdrawn`, 'It is a draft again.'),
      onError: (error) =>
        toast.error(
          'Could not withdraw the invoice',
          apiErrorMessage(error, {
            INVOICE_NOT_SUBMITTED:
              'Only a submitted invoice can be withdrawn. It may already have been decided.',
          }),
        ),
      onSettled: () => setDialog(null),
    });
  };

  const confirmDelete = () => {
    if (dialog?.kind !== 'delete') return;
    const { invoice } = dialog;
    remove.mutate(invoice.id, {
      onSuccess: () => toast.success(`${invoice.number} deleted`),
      onError: (error) =>
        toast.error(
          'Could not delete the invoice',
          apiErrorMessage(error, { INVOICE_LOCKED: 'Only draft invoices can be deleted.' }),
        ),
      onSettled: () => setDialog(null),
    });
  };

  const invoices = list.data?.data ?? [];
  const busyId = submit.isPending
    ? submit.variables
    : withdraw.isPending
      ? withdraw.variables
      : undefined;

  return (
    <>
      <PageHeader
        title="My invoices"
        description="Draft an invoice against an assignment, submit it for approval, and follow it through to payment."
        actions={
          <Button
            leadingIcon={<Plus className="size-4" />}
            onClick={() => setDialog({ kind: 'form' })}
          >
            New invoice
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <StatusChips value={status} onChange={(next) => update({ status: next })} />
        <div className="w-52">
          <Select
            aria-label="Sort invoices"
            value={sort}
            onChange={(event) => update({ sort: event.target.value })}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {list.isLoading ? (
        <div className="space-y-4" aria-busy="true">
          <p role="status" className="sr-only">
            Loading invoices
          </p>
          {[0, 1, 2].map((i) => (
            <Card key={i} className="space-y-3 p-5">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-5 w-72" />
            </Card>
          ))}
        </div>
      ) : list.isError && !list.data ? (
        <Card>
          <ErrorState
            title="Could not load your invoices"
            message="Check your connection and try again."
            onRetry={() => void list.refetch()}
          />
        </Card>
      ) : invoices.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileText className="size-6" />}
            title={status ? 'No invoices with this status' : 'You have not raised any invoices'}
            description={
              status
                ? 'Choose a different status, or show all invoices.'
                : 'Create your first invoice against one of your active assignments.'
            }
            action={
              status ? (
                <Button variant="secondary" onClick={() => update({ status: undefined })}>
                  Show all invoices
                </Button>
              ) : (
                <Button
                  leadingIcon={<Plus className="size-4" />}
                  onClick={() => setDialog({ kind: 'form' })}
                >
                  New invoice
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <ul className="space-y-4">
            {invoices.map((invoice) => (
              <li key={invoice.id}>
                <InvoiceCard
                  invoice={invoice}
                  projectName={projectLabel(byId.get(invoice.projectId))}
                  busy={busyId === invoice.id}
                  onEdit={(target) => setDialog({ kind: 'form', invoice: target })}
                  onSubmit={onSubmit}
                  onWithdraw={(target) => setDialog({ kind: 'withdraw', invoice: target })}
                  onDelete={(target) => setDialog({ kind: 'delete', invoice: target })}
                />
              </li>
            ))}
          </ul>
          {list.data && (
            <Pagination
              page={list.data.page}
              totalPages={list.data.totalPages}
              total={list.data.total}
              itemLabel="invoices"
              onPageChange={(next) => update({ page: String(next) })}
              disabled={list.isFetching}
            />
          )}
        </div>
      )}

      {dialog?.kind === 'form' && (
        <InvoiceFormModal invoice={dialog.invoice} onClose={() => setDialog(null)} />
      )}
      <ConfirmDialog
        open={dialog?.kind === 'withdraw'}
        title="Withdraw this invoice?"
        description="The approval request is cancelled and the invoice goes back to a draft. You can edit it and submit it again."
        confirmLabel="Withdraw"
        loading={withdraw.isPending}
        onConfirm={confirmWithdraw}
        onCancel={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title="Delete this draft?"
        description="The draft is removed and its amount is given back to the assignment's remaining cost. This cannot be undone."
        confirmLabel="Delete draft"
        tone="danger"
        loading={remove.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setDialog(null)}
      />
    </>
  );
}
