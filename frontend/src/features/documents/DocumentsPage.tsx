import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Upload, X } from 'lucide-react';
import { DOCUMENT_CATEGORIES, DOCUMENT_VISIBILITIES } from '@site/shared';
import { Button, Card, CardBody, Field, IconButton, PageHeader, Select } from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { DebouncedSearch } from './components/DebouncedSearch';
import { DocumentList } from './components/DocumentList';
import { UploadDialog } from './components/UploadDialog';
import { CATEGORY_LABELS, SORT_FIELDS, VISIBILITY_LABELS } from './labels';
import { useDocumentEvents, useDocuments, useProjectOptions } from './queries';
import {
  PAGE_SIZE,
  sortParam,
  useDocumentListParams,
  type SortField,
} from './use-document-list-params';

export default function DocumentsPage() {
  usePageTitle('Documents');
  const { user, can } = useAuth();
  const { params, update } = useDocumentListParams();
  const [uploading, setUploading] = useState(false);
  const projects = useProjectOptions();

  const canUpload = can('documents', 'EDIT');
  // Contractors only ever see contractor-visible files, so a visibility filter would be pointless.
  const isStaff = !user?.contractorId;

  const query = useDocuments({
    page: params.page,
    limit: PAGE_SIZE,
    sort: sortParam(params),
    q: params.q,
    projectId: params.projectId,
    taskId: '',
    category: params.category,
    visibility: isStaff ? params.visibility : '',
  });
  useDocumentEvents();

  // Project ids -> codes for the table's Project column.
  const projectCodes = useMemo(
    () => new Map((projects.data ?? []).map((project) => [project.id, project.code])),
    [projects.data],
  );

  // If the last document on the final page was removed, step back instead of showing an empty page.
  const totalPages = query.data?.totalPages ?? 0;
  useEffect(() => {
    if (totalPages > 0 && params.page > totalPages) update({ page: totalPages }, { replace: true });
  }, [totalPages, params.page, update]);

  const hasFilters = Boolean(params.q || params.projectId || params.category || params.visibility);
  const clearFilters = () => update({ q: '', projectId: '', category: '', visibility: '' });
  const ascending = params.sortDirection === 'asc';

  const uploadButton = canUpload && (
    <Button leadingIcon={<Upload className="size-4" />} onClick={() => setUploading(true)}>
      Upload
    </Button>
  );

  return (
    <>
      <PageHeader
        title="Documents"
        description="Blueprints, invoices and site photos across your projects."
        actions={uploadButton}
      />

      <Card className="mb-4">
        <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Search">
            <DebouncedSearch
              placeholder="File name"
              value={params.q}
              onCommit={(q) => update({ q }, { replace: true })}
            />
          </Field>
          <Field label="Project">
            <Select
              value={params.projectId}
              onChange={(event) => update({ projectId: event.target.value })}
            >
              <option value="">All projects</option>
              {(projects.data ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.code} · {project.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Category">
            <Select
              value={params.category}
              onChange={(event) =>
                update({ category: event.target.value as typeof params.category })
              }
            >
              <option value="">All categories</option>
              {DOCUMENT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {CATEGORY_LABELS[category]}
                </option>
              ))}
            </Select>
          </Field>
          {isStaff && (
            <Field label="Visibility">
              <Select
                value={params.visibility}
                onChange={(event) =>
                  update({ visibility: event.target.value as typeof params.visibility })
                }
              >
                <option value="">All visibilities</option>
                {DOCUMENT_VISIBILITIES.map((visibility) => (
                  <option key={visibility} value={visibility}>
                    {VISIBILITY_LABELS[visibility]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="flex items-end gap-2">
            <Field label="Sort by" className="min-w-0 flex-1">
              <Select
                value={params.sortField}
                onChange={(event) => update({ sortField: event.target.value as SortField })}
              >
                {SORT_FIELDS.map((field) => (
                  <option key={field.value} value={field.value}>
                    {field.label}
                  </option>
                ))}
              </Select>
            </Field>
            <IconButton
              variant="secondary"
              className="mb-px size-10"
              aria-label={`Sorted ${ascending ? 'ascending' : 'descending'}. Switch to ${ascending ? 'descending' : 'ascending'}`}
              icon={ascending ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
              onClick={() => update({ sortDirection: ascending ? 'desc' : 'asc' })}
            />
          </div>
          {hasFilters && (
            <div className="sm:col-span-2 lg:col-span-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                leadingIcon={<X className="size-4" />}
              >
                Clear filters
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      <DocumentList
        query={query}
        projectCodes={projectCodes}
        filtered={hasFilters}
        onClearFilters={clearFilters}
        onPageChange={(page) => update({ page })}
        emptyAction={
          canUpload && (
            <Button leadingIcon={<Plus className="size-4" />} onClick={() => setUploading(true)}>
              Upload a document
            </Button>
          )
        }
      />

      {canUpload && uploading && (
        <UploadDialog
          projects={projects.data}
          defaultProjectId={params.projectId}
          onClose={() => setUploading(false)}
        />
      )}
    </>
  );
}
