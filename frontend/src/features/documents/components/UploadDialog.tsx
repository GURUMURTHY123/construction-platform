import { useId, useState, type FormEvent } from 'react';
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_VISIBILITIES,
  MAX_DOCUMENT_BYTES,
  type DocumentCategory,
  type DocumentVisibility,
  type ProjectDto,
} from '@site/shared';
import { Button, Field, Modal, Select, Spinner, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { acceptAttribute, describeUploadError, validateFile } from '../file-utils';
import { CATEGORY_LABELS, VISIBILITY_LABELS } from '../labels';
import { useUploadDocument } from '../queries';
import { FileDropZone } from './FileDropZone';
import { formatBytes } from '@/lib/format';

interface UploadDialogProps {
  onClose: () => void;
  /**
   * Fixes the project (project tab, task drawer): no project select is shown.
   * Without it, `projects` must be given and the user picks one.
   */
  projectId?: string;
  projects?: Pick<ProjectDto, 'id' | 'code' | 'name'>[];
  /** Preselected project when the user has to choose, e.g. the one filtered on the page. */
  defaultProjectId?: string;
  /** Attaches the file to a task (task drawer). */
  taskId?: string;
  /** Category preselected for staff. Contractors can only ever upload photos. */
  defaultCategory?: DocumentCategory;
}

const VISIBILITY_HINTS: Record<DocumentVisibility, string> = {
  INTERNAL: 'Only your organization’s staff can see this file.',
  CONTRACTOR: 'Contractors assigned to the project can also see this file.',
};

/**
 * Upload form in a modal. It is mounted only while open, so every opening starts with a clean form.
 * The file is checked in the browser first (size and extension for the chosen category) and the
 * server's own error codes are translated into plain messages if it still refuses.
 */
export function UploadDialog({
  onClose,
  projectId,
  projects = [],
  defaultProjectId = '',
  taskId,
  defaultCategory = 'OTHER',
}: UploadDialogProps) {
  const { user } = useAuth();
  const toast = useToast();
  const upload = useUploadDocument();
  const formId = useId();

  // Contractors may only upload photos, and the server decides their visibility.
  const isContractor = Boolean(user?.contractorId);
  const categories: readonly DocumentCategory[] = isContractor ? ['PHOTO'] : DOCUMENT_CATEGORIES;

  const [file, setFile] = useState<File | null>(null);
  const [chosenProject, setChosenProject] = useState(
    defaultProjectId || (projects.length === 1 ? (projects[0]?.id ?? '') : ''),
  );
  const [category, setCategory] = useState<DocumentCategory>(
    isContractor ? 'PHOTO' : defaultCategory,
  );
  const [visibility, setVisibility] = useState<DocumentVisibility>('INTERNAL');
  // Required-field messages only appear after the first attempt to submit.
  const [submitted, setSubmitted] = useState(false);

  const targetProject = projectId ?? chosenProject;
  const fileError = file
    ? validateFile(file, category)
    : submitted
      ? 'Choose a file to upload.'
      : null;
  const projectError = submitted && !targetProject ? 'Choose a project.' : undefined;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    // Nothing is sent until the form is valid.
    if (!file || validateFile(file, category) || !targetProject) return;
    upload.mutate(
      {
        file,
        projectId: targetProject,
        category,
        visibility: isContractor ? undefined : visibility,
        taskId,
      },
      {
        onSuccess: (document) => {
          toast.success('Document uploaded', document.name);
          onClose();
        },
      },
    );
  };

  const uploading = upload.isPending;

  return (
    <Modal
      open
      onClose={uploading ? () => undefined : onClose}
      title="Upload a document"
      description={`One file at a time, up to ${formatBytes(MAX_DOCUMENT_BYTES)}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={uploading}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={uploading}>
            {uploading ? 'Uploading…' : 'Upload'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {!projectId && (
          <Field label="Project" required error={projectError}>
            <Select
              value={chosenProject}
              disabled={uploading}
              onChange={(event) => setChosenProject(event.target.value)}
            >
              <option value="">Select a project</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} · {project.name}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Category"
            required
            hint={isContractor ? 'Contractors can upload photos only.' : undefined}
          >
            <Select
              value={category}
              disabled={uploading || categories.length === 1}
              onChange={(event) => setCategory(event.target.value as DocumentCategory)}
            >
              {categories.map((item) => (
                <option key={item} value={item}>
                  {CATEGORY_LABELS[item]}
                </option>
              ))}
            </Select>
          </Field>

          {!isContractor && (
            <Field label="Visibility" required hint={VISIBILITY_HINTS[visibility]}>
              <Select
                value={visibility}
                disabled={uploading}
                onChange={(event) => setVisibility(event.target.value as DocumentVisibility)}
              >
                {DOCUMENT_VISIBILITIES.map((item) => (
                  <option key={item} value={item}>
                    {VISIBILITY_LABELS[item]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>

        <FileDropZone
          file={file}
          onFileChange={(next) => {
            setFile(next);
            upload.reset(); // A new file clears the previous server error.
          }}
          accept={acceptAttribute(category)}
          error={fileError}
          disabled={uploading}
        />

        {uploading && (
          // fetch cannot report upload progress, so a spinner with the file name has to do.
          <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
            <Spinner size="sm" decorative />
            Uploading {file?.name}…
          </p>
        )}

        {upload.isError && (
          <p
            role="alert"
            className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger-ink"
          >
            {describeUploadError(upload.error)}
          </p>
        )}
      </form>
    </Modal>
  );
}
