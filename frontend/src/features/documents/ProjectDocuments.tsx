import { useEffect, useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { DOCUMENT_CATEGORIES, type DocumentCategory } from '@site/shared';
import { Button, Field, Select } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { DocumentList } from './components/DocumentList';
import { UploadDialog } from './components/UploadDialog';
import { CATEGORY_LABELS } from './labels';
import { useDocumentEvents, useDocuments } from './queries';
import { PAGE_SIZE } from './use-document-list-params';

/**
 * The Documents tab of a project: the same list as the Documents page, already narrowed to this
 * project. Its page and filter are local state (not the URL), because the project page owns the URL.
 */
export function ProjectDocuments({ projectId }: { projectId: string }) {
  const { can } = useAuth();
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState<DocumentCategory | ''>('');
  const [uploading, setUploading] = useState(false);
  const canUpload = can('documents', 'EDIT');

  const query = useDocuments({
    page,
    limit: PAGE_SIZE,
    sort: 'createdAt:desc',
    q: '',
    projectId,
    taskId: '',
    category,
    visibility: '',
  });
  useDocumentEvents();

  // If the last document on the final page was removed, step back instead of showing an empty page.
  const totalPages = query.data?.totalPages ?? 0;
  useEffect(() => {
    if (totalPages > 0 && page > totalPages) setPage(totalPages);
  }, [totalPages, page]);

  return (
    <section aria-label="Project documents" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field label="Category" className="w-full sm:w-52">
          <Select
            value={category}
            onChange={(event) => {
              setCategory(event.target.value as DocumentCategory | '');
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {DOCUMENT_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {CATEGORY_LABELS[item]}
              </option>
            ))}
          </Select>
        </Field>
        {canUpload && (
          <Button leadingIcon={<Upload className="size-4" />} onClick={() => setUploading(true)}>
            Upload
          </Button>
        )}
      </div>

      <DocumentList
        query={query}
        filtered={category !== ''}
        onClearFilters={() => {
          setCategory('');
          setPage(1);
        }}
        onPageChange={setPage}
        emptyAction={
          canUpload && (
            <Button leadingIcon={<Plus className="size-4" />} onClick={() => setUploading(true)}>
              Upload a document
            </Button>
          )
        }
      />

      {canUpload && uploading && (
        <UploadDialog projectId={projectId} onClose={() => setUploading(false)} />
      )}
    </section>
  );
}
