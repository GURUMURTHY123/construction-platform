import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Info, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  APPROVAL_TYPES,
  setWorkflowSchema,
  type ApprovalStage,
  type WorkflowDto,
} from '@site/shared';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  ErrorState,
  Field,
  IconButton,
  Input,
  Skeleton,
  useToast,
} from '@/components/ui';
import { FormBanner } from '@/features/inventory/components/FormBanner';
import { describeError, detailsOf } from '@/features/inventory/form-utils';
import { ApiError, api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { APPROVAL_TYPE_LABELS } from '../labels';
import { useRoleLabeler, useRolesQuery, useWorkflowsQuery, workflowsKey } from '../queries';

const MAX_STAGES = 4;

interface RoleOption {
  key: string;
  name: string;
}

interface DraftStage {
  /** Client-only id so React keeps the right inputs when stages are reordered. */
  uid: string;
  label: string;
  approverRoles: string[];
}

/** Read-only view of a workflow's stages. */
function StageList({ stages }: { stages: ApprovalStage[] }) {
  const roleLabel = useRoleLabeler();
  return (
    <ol aria-label="Stages" className="space-y-3">
      {stages.map((stage, index) => (
        <li key={`${index}-${stage.label}`} className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-xs font-semibold text-ink-muted ring-1 ring-border-strong"
          >
            {index + 1}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink">{stage.label}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {stage.approverRoles.map((role) => (
                <Badge key={role}>{roleLabel(role)}</Badge>
              ))}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

interface WorkflowEditorProps {
  workflow: WorkflowDto;
  roleOptions: RoleOption[];
  onClose: () => void;
}

function WorkflowEditor({ workflow, roleOptions, onClose }: WorkflowEditorProps) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const roleLabel = useRoleLabeler();
  const counter = useRef(0);
  const nextUid = () => `stage-${(counter.current += 1)}`;

  const [draft, setDraft] = useState<DraftStage[]>(() =>
    workflow.stages.map((stage) => ({ ...stage, uid: nextUid() })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  // Keep any role already on a stage selectable (and removable) even if the roles list is unavailable.
  const options = [...roleOptions];
  for (const stage of draft) {
    for (const key of stage.approverRoles) {
      if (!options.some((option) => option.key === key))
        options.push({ key, name: roleLabel(key) });
    }
  }
  const nameOf = (key: string) => options.find((option) => option.key === key)?.name ?? key;

  const change = (index: number, patch: Partial<DraftStage>) =>
    setDraft((current) =>
      current.map((stage, i) => (i === index ? { ...stage, ...patch } : stage)),
    );

  const move = (index: number, offset: -1 | 1) =>
    setDraft((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });

  const toggleRole = (index: number, key: string, checked: boolean) => {
    const stage = draft[index];
    if (!stage) return;
    change(index, {
      approverRoles: checked
        ? [...stage.approverRoles, key]
        : stage.approverRoles.filter((role) => role !== key),
    });
  };

  const save = useMutation({
    mutationFn: (stages: ApprovalStage[]) =>
      api.put<WorkflowDto>(`/approval-workflows/${workflow.type}`, { stages }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: workflowsKey });
      toast.success('Workflow saved', 'New approvals of this type will follow these stages.');
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'INVALID_APPROVER_ROLE') {
        const invalid = detailsOf(error).invalid;
        const names = Array.isArray(invalid)
          ? invalid.map((key) => nameOf(String(key))).join(', ')
          : '';
        setFormError(
          `These roles do not exist or cannot approve${names ? `: ${names}` : ''}. Remove them and save again.`,
        );
        return;
      }
      setFormError(describeError(error, 'The workflow could not be saved. Please try again.'));
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending) return;
    setFormError(null);

    const stages = draft.map(({ label, approverRoles }) => ({ label, approverRoles }));
    const parsed = setWorkflowSchema.safeParse({ stages });
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const [, index, field] = issue.path;
        if (typeof index === 'number' && typeof field === 'string') {
          found[`${index}.${field}`] ??=
            field === 'label'
              ? 'Give the stage a name of 2 to 80 characters'
              : 'Pick at least one approver role';
        }
      }
      setErrors(found);
      return;
    }
    setErrors({});
    save.mutate(parsed.data.stages);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && <FormBanner>{formError}</FormBanner>}

      <ol className="space-y-4">
        {draft.map((stage, index) => (
          <li key={stage.uid} className="rounded-card border bg-surface p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-ink">Stage {index + 1}</h4>
              <div className="flex items-center">
                <IconButton
                  aria-label={`Move stage ${index + 1} up`}
                  icon={<ArrowUp className="size-4" />}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                />
                <IconButton
                  aria-label={`Move stage ${index + 1} down`}
                  icon={<ArrowDown className="size-4" />}
                  disabled={index === draft.length - 1}
                  onClick={() => move(index, 1)}
                />
                <IconButton
                  aria-label={`Remove stage ${index + 1}`}
                  icon={<Trash2 className="size-4" />}
                  disabled={draft.length === 1}
                  onClick={() => setDraft((current) => current.filter((_, i) => i !== index))}
                />
              </div>
            </div>
            <div className="grid gap-4">
              <Field label={`Stage ${index + 1} name`} required error={errors[`${index}.label`]}>
                <Input
                  value={stage.label}
                  maxLength={80}
                  placeholder="Project Manager review"
                  onChange={(event) => change(index, { label: event.target.value })}
                />
              </Field>
              <fieldset>
                <legend className="mb-1 text-sm font-medium text-ink">
                  Approver roles for stage {index + 1}
                </legend>
                <div className="flex flex-wrap gap-x-5 gap-y-0.5">
                  {options.map((option) => (
                    <Checkbox
                      key={option.key}
                      label={option.name}
                      checked={stage.approverRoles.includes(option.key)}
                      onChange={(event) => toggleRole(index, option.key, event.target.checked)}
                    />
                  ))}
                </div>
                {errors[`${index}.approverRoles`] && (
                  <p role="alert" className="mt-1 text-sm text-danger-ink">
                    {errors[`${index}.approverRoles`]}
                  </p>
                )}
              </fieldset>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="secondary"
          leadingIcon={<Plus className="size-4" />}
          disabled={draft.length >= MAX_STAGES}
          onClick={() =>
            setDraft((current) => [...current, { uid: nextUid(), label: '', approverRoles: [] }])
          }
        >
          Add stage
        </Button>
        {draft.length >= MAX_STAGES && (
          <p className="text-sm text-ink-muted">A workflow can have at most {MAX_STAGES} stages.</p>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            Save workflow
          </Button>
        </div>
      </div>
    </form>
  );
}

function WorkflowCard({
  workflow,
  roleOptions,
}: {
  workflow: WorkflowDto;
  roleOptions: RoleOption[];
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const type = APPROVAL_TYPE_LABELS[workflow.type];

  const reset = useMutation({
    mutationFn: () => api.delete<WorkflowDto>(`/approval-workflows/${workflow.type}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: workflowsKey });
      toast.success('Workflow reset', `${type.label} approvals use the default stages again.`);
      setConfirmReset(false);
      setEditing(false);
    },
    onError: (error) => {
      toast.error('Could not reset the workflow', describeError(error));
      setConfirmReset(false);
    },
  });

  return (
    <Card>
      <CardHeader
        title={type.label}
        description={
          workflow.isDefault ? 'Using the built-in stages.' : 'Customised for your organization.'
        }
        actions={
          <>
            {workflow.isDefault && <Badge tone="neutral">Default</Badge>}
            {!editing && (
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Edit ${type.label} workflow`}
                leadingIcon={<Pencil className="size-4" />}
                onClick={() => setEditing(true)}
              >
                Edit
              </Button>
            )}
            {!workflow.isDefault && (
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Reset ${type.label} workflow to default`}
                leadingIcon={<RotateCcw className="size-4" />}
                onClick={() => setConfirmReset(true)}
              >
                Reset to default
              </Button>
            )}
          </>
        }
      />
      <CardBody className={cn(editing && 'bg-surface-sunken/40')}>
        {editing ? (
          <WorkflowEditor
            workflow={workflow}
            roleOptions={roleOptions}
            onClose={() => setEditing(false)}
          />
        ) : (
          <StageList stages={workflow.stages} />
        )}
      </CardBody>
      <ConfirmDialog
        open={confirmReset}
        title={`Reset ${type.label} workflow?`}
        description="New approvals of this type will go back to the built-in stages. Approvals already in progress keep the stages they started with."
        confirmLabel="Reset to default"
        tone="danger"
        loading={reset.isPending}
        onConfirm={() => reset.mutate()}
        onCancel={() => setConfirmReset(false)}
      />
    </Card>
  );
}

/** Admin screen for who approves what, in which order. Needs approvals FULL (the API enforces it). */
export function WorkflowsPanel() {
  const workflows = useWorkflowsQuery();
  const roles = useRolesQuery(true);

  // Contractors can never approve, so they are never offered (the API refuses them as well).
  const roleOptions = (roles.data?.data ?? [])
    .filter((role) => role.key !== 'CONTRACTOR' && role.key !== 'SUPER_ADMIN')
    .map((role) => ({ key: role.key, name: role.name }));

  const ordered = APPROVAL_TYPES.map((type) =>
    workflows.data?.find((workflow) => workflow.type === type),
  ).filter((workflow): workflow is WorkflowDto => workflow !== undefined);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-card border bg-info-soft px-4 py-3 text-sm text-info-ink">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          Stages run in order and none can be skipped. Organization admins can always decide
          whichever stage is current, even when their role is not listed, but they cannot jump
          ahead. Changes apply to new approvals; ones already in progress keep their stages.
        </p>
      </div>

      {roles.isError && (
        <FormBanner tone="warning">
          The list of roles could not be loaded, so only the roles already on each stage can be kept
          or removed.
        </FormBanner>
      )}

      {workflows.isPending ? (
        <div className="space-y-4" role="status" aria-label="Loading workflows">
          {[0, 1, 2].map((key) => (
            <Card key={key}>
              <CardBody className="space-y-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </CardBody>
            </Card>
          ))}
        </div>
      ) : workflows.isError ? (
        <div className="rounded-card border bg-surface-raised">
          <ErrorState
            message="The approval workflows could not be loaded."
            onRetry={() => void workflows.refetch()}
          />
        </div>
      ) : (
        ordered.map((workflow) => (
          <WorkflowCard key={workflow.type} workflow={workflow} roleOptions={roleOptions} />
        ))
      )}
    </div>
  );
}
