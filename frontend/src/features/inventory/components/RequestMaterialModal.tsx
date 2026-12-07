import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createMaterialRequestSchema, type MaterialRequestDto } from '@site/shared';
import { Alert, Button, Field, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { newIdempotencyKey } from '@/lib/idempotency';
import { issuesToErrors } from '../form-utils';
import { UNIT_LABELS } from '../labels';
import { useProjectLookup } from '@/lib/project-lookups';
import { useMaterialOptions } from '../queries';
import { apiErrorMessage, detailsOf, type FieldErrors } from '@/lib/api-errors';
import { numberOrUndefined, useFocusFirstInvalid } from '@/lib/forms';

const FALLBACKS: Record<string, string> = {
  projectId: 'Choose the project this material is for',
  materialId: 'Choose a material',
  quantity: 'Enter a whole number of at least 1. Use a smaller unit for fractions.',
  note: 'Note can be at most 500 characters',
};

interface RequestMaterialModalProps {
  onClose: () => void;
  /** When set the project cannot be changed (the dialog was opened from a project page). */
  fixedProjectId?: string;
}

export function RequestMaterialModal({ onClose, fixedProjectId }: RequestMaterialModalProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const queryClient = useQueryClient();
  const projectsQuery = useProjectLookup();
  const materialsQuery = useMaterialOptions();

  const [projectId, setProjectId] = useState(fixedProjectId ?? '');
  const [materialId, setMaterialId] = useState('');
  const [search, setSearch] = useState('');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  /**
   * The Idempotency-Key for the current attempt. A retry of the SAME request (for example after the
   * connection dropped mid-submit) must reuse it, so the server returns the first result instead of
   * reserving stock twice. Changing any field makes it a different request, so a new key is made.
   */
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  useFocusFirstInvalid(formRef, errors);

  const projects = projectsQuery.projects.filter(
    (project) => project.status !== 'COMPLETED' && project.status !== 'CANCELLED',
  );
  const fixedProject = fixedProjectId ? projectsQuery.byId.get(fixedProjectId) : undefined;

  const allMaterials = materialsQuery.data?.data ?? [];
  const needle = search.trim().toLowerCase();
  const visibleMaterials = needle
    ? allMaterials.filter(
        (material) =>
          material.name.toLowerCase().includes(needle) ||
          material.sku.toLowerCase().includes(needle),
      )
    : allMaterials;
  const selected = allMaterials.find((material) => material.id === materialId);

  const requested = numberOrUndefined(quantity);
  const exceeds =
    selected !== undefined &&
    requested !== undefined &&
    Number.isInteger(requested) &&
    requested > selected.available;

  const create = useMutation({
    mutationFn: ({ body, key }: { body: unknown; key: string }) =>
      api.post<MaterialRequestDto>('/material-requests', body, {
        headers: { 'Idempotency-Key': key },
      }),
    // Any 2xx counts: the server answers 200 (not 201) when it recognises a replayed key, and that
    // is still "your request exists".
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.materialRequests.all });
      void queryClient.invalidateQueries({ queryKey: qk.materials.all });
      void queryClient.invalidateQueries({ queryKey: qk.approvals.all });
      toast.success('Request submitted', 'Stock is reserved for you while it waits for approval.');
      onClose();
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) {
        setFormError(apiErrorMessage(error));
        return;
      }
      switch (error.code) {
        case 'INSUFFICIENT_STOCK': {
          // Refresh the stock figures so the "available" number beside the input is correct again.
          void queryClient.invalidateQueries({ queryKey: qk.materials.all });
          const available = Number(detailsOf(error).available ?? 0);
          setErrors({
            quantity: `Only ${formatNumber(available)} available. Lower the quantity and try again.`,
          });
          return;
        }
        case 'PROJECT_CLOSED':
          setErrors({
            projectId: 'This project is closed, so materials can no longer be requested for it.',
          });
          return;
        case 'IDEMPOTENCY_KEY_REUSED':
          attempt.current = null;
          setFormError(
            'This submission clashed with an earlier one that had different details. Nothing was changed. Check the form and submit again.',
          );
          return;
        case 'NETWORK_ERROR':
          setFormError(
            'We could not reach the server. Nothing was lost: press Submit again and the request is retried safely, without being created twice.',
          );
          return;
        default:
          if (error.status === 404) {
            setFormError(
              'That project or material is not available to you any more. Close this dialog and reload the list.',
            );
          } else {
            setFormError(
              apiErrorMessage(error, {}, 'The request could not be submitted. Please try again.'),
            );
          }
      }
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (create.isPending) return;
    setFormError(null);

    const parsed = createMaterialRequestSchema.safeParse({
      projectId,
      materialId,
      quantity: requested,
      note,
    });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues, FALLBACKS));
      return;
    }
    setErrors({});

    const signature = JSON.stringify(parsed.data);
    const current =
      attempt.current?.signature === signature
        ? attempt.current
        : { signature, key: newIdempotencyKey() };
    attempt.current = current;
    create.mutate({ body: parsed.data, key: current.key });
  };

  return (
    <Modal
      open
      onClose={create.isPending ? () => undefined : onClose}
      title="Request material"
      description="Stock is reserved for you straight away, then an approver reviews the request."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={create.isPending}>
            Submit request
          </Button>
        </>
      }
    >
      <form id={formId} ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
        {formError && <Alert>{formError}</Alert>}

        {fixedProjectId ? (
          <Field label="Project">
            <Input
              readOnly
              value={fixedProject ? `${fixedProject.code} · ${fixedProject.name}` : 'This project'}
            />
          </Field>
        ) : (
          <Field label="Project" required error={errors.projectId}>
            <Select
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              disabled={projectsQuery.isPending}
            >
              <option value="">
                {projectsQuery.isPending ? 'Loading projects…' : 'Choose a project'}
              </option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} · {project.name}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-sm font-medium text-ink">
            Material
            <span aria-hidden="true" className="ml-0.5 text-danger-ink">
              *
            </span>
          </legend>
          <Input
            type="search"
            aria-label="Search materials"
            placeholder="Search by name or SKU"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="mt-2 max-h-52 overflow-y-auto rounded-control border">
            {materialsQuery.isPending ? (
              <p role="status" className="px-3 py-4 text-sm text-ink-muted">
                Loading materials…
              </p>
            ) : materialsQuery.isError ? (
              <div className="flex items-center justify-between gap-3 px-3 py-3 text-sm">
                <span className="text-danger-ink">Materials could not be loaded.</span>
                <Button size="sm" variant="secondary" onClick={() => void materialsQuery.refetch()}>
                  Try again
                </Button>
              </div>
            ) : visibleMaterials.length === 0 ? (
              <p className="px-3 py-4 text-sm text-ink-muted">No materials match your search.</p>
            ) : (
              // Native radio buttons give arrow-key navigation and screen reader support for free.
              <div role="radiogroup" aria-label="Materials" className="divide-y divide-border">
                {visibleMaterials.map((material) => (
                  <label
                    key={material.id}
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-surface-sunken',
                      material.id === materialId && 'bg-brand-soft hover:bg-brand-soft',
                    )}
                  >
                    <input
                      type="radio"
                      name={`${formId}-material`}
                      value={material.id}
                      checked={material.id === materialId}
                      onChange={() => setMaterialId(material.id)}
                      className="size-4 shrink-0 accent-brand"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{material.name}</span>
                      <span className="block font-mono text-xs text-ink-muted">{material.sku}</span>
                    </span>
                    <span
                      className={cn(
                        'shrink-0 text-xs tabular-nums',
                        material.available === 0 ? 'text-danger-ink' : 'text-ink-muted',
                      )}
                    >
                      {formatNumber(material.available)} available
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
          {materialsQuery.data && materialsQuery.data.total > allMaterials.length && (
            <p className="mt-1.5 text-xs text-ink-muted">
              Showing the first {allMaterials.length} of {formatNumber(materialsQuery.data.total)}{' '}
              materials.
            </p>
          )}
          {errors.materialId && (
            <p role="alert" className="mt-1.5 text-sm text-danger-ink">
              {errors.materialId}
            </p>
          )}
        </fieldset>

        <Field label="Quantity" required error={errors.quantity}>
          <div className="flex items-center gap-3">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              className="flex-1"
            />
            <p className="shrink-0 text-sm text-ink-muted" aria-live="polite">
              {selected ? (
                <>
                  Available now:{' '}
                  <strong className="font-semibold text-ink tabular-nums">
                    {formatNumber(selected.available)}
                  </strong>{' '}
                  {UNIT_LABELS[selected.unit].toLowerCase()}
                </>
              ) : (
                'Pick a material to see stock'
              )}
            </p>
          </div>
        </Field>

        {exceeds && selected && requested !== undefined && (
          <Alert tone="warning">
            You asked for {formatNumber(requested)} but only {formatNumber(selected.available)} are
            available right now. You can still submit; the server makes the final decision.
          </Alert>
        )}

        <Field label="Note" error={errors.note} hint="Optional. Where it is needed or when.">
          <Textarea
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
          />
        </Field>
      </form>
    </Modal>
  );
}
