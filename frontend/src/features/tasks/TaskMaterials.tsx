import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Plus } from 'lucide-react';
import type { MaterialOptionDto, MaterialRequestDto, TaskDto } from '@site/shared';
import {
  Alert,
  Badge,
  Button,
  Field,
  Input,
  Modal,
  SearchInput,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { REQUEST_STATUS_LABELS } from '@/features/inventory';
import { api } from '@/lib/api';
import { apiErrorMessage, detailNumber } from '@/lib/api-errors';
import { formatDate, formatNumber } from '@/lib/format';
import { newIdempotencyKey } from '@/lib/idempotency';
import { qk } from '@/lib/query-keys';
import { isContractorUser } from './task-utils';

const requestsKey = (taskId: string) => [...qk.tasks.detail(taskId), 'material-requests'] as const;

/**
 * Materials section of the task drawer: what was requested for this task and its approval status, and
 * a "Request material" button. Engineers and managers can request (as from Inventory); a contractor can
 * too, for their own task only — the API checks it and they never see costs or the inventory module.
 */
export function TaskMaterials({ task }: { task: TaskDto }) {
  const { user, can } = useAuth();
  const [requesting, setRequesting] = useState(false);
  const contractor = isContractorUser(user);
  const canRequest =
    task.status !== 'DONE' && (contractor ? can('tasks', 'EDIT') : can('inventory', 'EDIT'));

  const query = useQuery({
    queryKey: requestsKey(task.id),
    queryFn: ({ signal }) =>
      api.get<MaterialRequestDto[]>(`/tasks/${task.id}/material-requests`, { signal }),
  });
  const requests = query.data ?? [];

  return (
    <div className="space-y-3">
      {query.isPending ? (
        <Skeleton className="h-12 w-full" />
      ) : requests.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Package className="size-4" aria-hidden="true" /> No material requested for this task.
        </p>
      ) : (
        <ul className="divide-y rounded-control border">
          {requests.map((request) => {
            const status = REQUEST_STATUS_LABELS[request.status];
            return (
              <li key={request.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {formatNumber(request.quantity)} × {request.materialName}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {request.requestedByName} · {formatDate(request.createdAt)}
                  </p>
                </div>
                <Badge tone={status.tone}>{status.label}</Badge>
              </li>
            );
          })}
        </ul>
      )}
      {canRequest && (
        <Button
          variant="secondary"
          size="sm"
          leadingIcon={<Plus className="size-4" aria-hidden="true" />}
          onClick={() => setRequesting(true)}
        >
          Request material
        </Button>
      )}
      {requesting && <RequestForTaskModal task={task} onClose={() => setRequesting(false)} />}
    </div>
  );
}

/** Where to go when the material someone needs is not in the catalog (only managers can add one). */
function missingMaterialHint(contractor: boolean, canAddMaterials: boolean): string {
  if (contractor)
    return 'Not in the list? Comment on this task and a project manager will add it to inventory.';
  if (canAddMaterials)
    return 'Not in the list? Add it under Inventory first, then request it here.';
  return 'Not in the list? Ask a project manager to add it to inventory.';
}

function RequestForTaskModal({ task, onClose }: { task: TaskDto; onClose: () => void }) {
  const { user, can } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  // One key per attempt: a retry after a network failure reuses it, so the server creates one request.
  const [idempotencyKey] = useState(newIdempotencyKey);

  const options = useQuery({
    queryKey: [...qk.tasks.detail(task.id), 'material-options', search],
    queryFn: ({ signal }) =>
      api.get<MaterialOptionDto[]>(`/tasks/${task.id}/material-options`, {
        query: { q: search || undefined },
        signal,
      }),
  });
  const chosen = useMemo(
    () => options.data?.find((option) => option.id === materialId),
    [options.data, materialId],
  );

  const send = useMutation({
    mutationFn: () =>
      api.post<MaterialRequestDto>(
        `/tasks/${task.id}/material-requests`,
        { materialId, quantity: Number(quantity), note },
        { headers: { 'Idempotency-Key': idempotencyKey } },
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: requestsKey(task.id) });
      void queryClient.invalidateQueries({ queryKey: qk.materials.all });
      toast.success('Material requested', 'A manager will approve or reject it.');
      onClose();
    },
    onError: (failure) =>
      setError(
        apiErrorMessage(failure, {
          INSUFFICIENT_STOCK: (e) => `Only ${detailNumber(e, 'available') ?? 0} available.`,
          PROJECT_CLOSED: 'This project is closed, so materials cannot be requested.',
        }),
      ),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const amount = Number(quantity);
    if (!materialId) return setError('Choose a material.');
    if (!Number.isInteger(amount) || amount < 1)
      return setError('Enter a whole quantity of 1 or more.');
    send.mutate();
  };

  return (
    <Modal
      open
      onClose={send.isPending ? () => undefined : onClose}
      title="Request material"
      description={`For “${task.title}”. A manager approves it before the stock is issued.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={send.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="task-material-form" loading={send.isPending}>
            Send request
          </Button>
        </>
      }
    >
      <form id="task-material-form" onSubmit={submit} noValidate className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Find a material">
          <SearchInput value={search} onCommit={setSearch} placeholder="Name or SKU" />
        </Field>
        <Field
          label="Material"
          required
          hint={missingMaterialHint(isContractorUser(user), can('inventory', 'FULL'))}
        >
          <Select value={materialId} onChange={(event) => setMaterialId(event.target.value)}>
            <option value="">{options.isPending ? 'Loading…' : 'Choose a material'}</option>
            {(options.data ?? []).map((option) => (
              <option key={option.id} value={option.id} disabled={option.available <= 0}>
                {option.sku} · {option.name} ({formatNumber(option.available)}{' '}
                {option.unit.toLowerCase()} available)
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Quantity"
            required
            hint={chosen ? `${formatNumber(chosen.available)} available` : undefined}
          >
            <Input
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </Field>
          <Field label="Note">
            <Input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
              placeholder="Optional"
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
