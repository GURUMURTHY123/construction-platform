import type { ReactNode } from 'react';
import { FileX, Search } from 'lucide-react';
import type { UseQueryResult } from '@tanstack/react-query';
import type { DocumentDto, Page } from '@site/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Pagination,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { useMediaQuery } from '@/lib/hooks';
import { formatDate } from '@/lib/format';
import { formatBytes } from '../file-utils';
import { CATEGORY_LABELS, CATEGORY_TONES, VISIBILITY_LABELS, VISIBILITY_TONES } from '../labels';
import { DocumentActions } from './DocumentActions';
import { DocumentIcon } from './DocumentIcon';

interface DocumentListProps {
  query: UseQueryResult<Page<DocumentDto>>;
  onPageChange: (page: number) => void;
  /** Project id -> code. When given, a Project column is shown (the project tab leaves it out). */
  projectCodes?: ReadonlyMap<string, string>;
  /** True when filters are applied, so an empty result reads "no matches" instead of "no files yet". */
  filtered: boolean;
  onClearFilters: () => void;
  /** Shown in the empty state when nothing has been uploaded yet, e.g. an Upload button. */
  emptyAction?: ReactNode;
}

/**
 * Loading, error and empty states plus the documents themselves: a table on wide screens and
 * cards on narrow ones. Shared by the Documents page and a project's Documents tab.
 */
export function DocumentList({
  query,
  onPageChange,
  projectCodes,
  filtered,
  onClearFilters,
  emptyAction,
}: DocumentListProps) {
  const wide = useMediaQuery('(min-width: 768px)');

  if (query.isPending) {
    return (
      <div role="status" aria-label="Loading documents" className="flex flex-col gap-3">
        {Array.from({ length: wide ? 6 : 3 }, (_, index) => (
          <Skeleton key={index} className={wide ? 'h-14 w-full' : 'h-28 w-full'} />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <Card>
        <ErrorState
          message="We could not load the documents. Check your connection and try again."
          onRetry={() => void query.refetch()}
        />
      </Card>
    );
  }

  const { data: documents, page, totalPages, total } = query.data;

  if (documents.length === 0) {
    return (
      <Card>
        {filtered ? (
          <EmptyState
            icon={<Search className="size-6" />}
            title="No documents match these filters"
            description="Try a different search, or clear the filters to see everything."
            action={
              <Button variant="secondary" onClick={onClearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<FileX className="size-6" />}
            title="No documents yet"
            description="Blueprints, invoices and site photos you upload will be listed here."
            action={emptyAction}
          />
        )}
      </Card>
    );
  }

  // Dim the rows while the next page loads (the previous page is kept on screen meanwhile).
  const dim = query.isPlaceholderData ? 'opacity-60 transition-opacity' : 'transition-opacity';
  return (
    <div className="flex flex-col gap-4">
      <div className={dim}>
        {wide ? (
          <DocumentTable documents={documents} projectCodes={projectCodes} />
        ) : (
          <ul className="flex flex-col gap-3">
            {documents.map((document) => (
              <li key={document.id}>
                <DocumentCard document={document} projectCodes={projectCodes} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <Pagination
        page={page}
        totalPages={totalPages}
        total={total}
        itemLabel="documents"
        disabled={query.isPlaceholderData}
        onPageChange={onPageChange}
      />
    </div>
  );
}

interface RowsProps {
  documents: DocumentDto[];
  projectCodes?: ReadonlyMap<string, string>;
}

function DocumentTable({ documents, projectCodes }: RowsProps) {
  return (
    <Table label="Documents">
      <TableHead>
        <tr>
          <TableHeaderCell>Name</TableHeaderCell>
          <TableHeaderCell>Category</TableHeaderCell>
          <TableHeaderCell>Visibility</TableHeaderCell>
          <TableHeaderCell>Size</TableHeaderCell>
          <TableHeaderCell>Uploaded by</TableHeaderCell>
          <TableHeaderCell>Date</TableHeaderCell>
          {projectCodes && <TableHeaderCell>Project</TableHeaderCell>}
          <TableHeaderCell>
            <span className="sr-only">Actions</span>
          </TableHeaderCell>
        </tr>
      </TableHead>
      <TableBody>
        {documents.map((document) => (
          <TableRow key={document.id}>
            <TableCell>
              <div className="flex items-center gap-3">
                <DocumentIcon document={document} />
                <span className="max-w-72 truncate font-medium" title={document.name}>
                  {document.name}
                </span>
              </div>
            </TableCell>
            <TableCell>
              <Badge tone={CATEGORY_TONES[document.category]}>
                {CATEGORY_LABELS[document.category]}
              </Badge>
            </TableCell>
            <TableCell>
              <Badge tone={VISIBILITY_TONES[document.visibility]}>
                {VISIBILITY_LABELS[document.visibility]}
              </Badge>
            </TableCell>
            <TableCell className="whitespace-nowrap text-ink-muted">
              {formatBytes(document.size)}
            </TableCell>
            <TableCell className="whitespace-nowrap">{document.uploadedBy.name}</TableCell>
            <TableCell className="whitespace-nowrap text-ink-muted">
              {formatDate(document.createdAt)}
            </TableCell>
            {projectCodes && (
              <TableCell className="whitespace-nowrap text-ink-muted">
                {projectCodes.get(document.projectId) ?? '—'}
              </TableCell>
            )}
            <TableCell>
              <DocumentActions document={document} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function DocumentCard({
  document,
  projectCodes,
}: {
  document: DocumentDto;
  projectCodes?: ReadonlyMap<string, string>;
}) {
  const projectCode = projectCodes?.get(document.projectId);
  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <DocumentIcon document={document} />
        <div className="min-w-0 flex-1">
          <p className="font-medium break-words text-ink">{document.name}</p>
          <p className="mt-0.5 text-sm text-ink-muted">
            {formatBytes(document.size)} &middot; {document.uploadedBy.name} &middot;{' '}
            {formatDate(document.createdAt)}
            {projectCode && <> &middot; {projectCode}</>}
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Badge tone={CATEGORY_TONES[document.category]}>
            {CATEGORY_LABELS[document.category]}
          </Badge>
          <Badge tone={VISIBILITY_TONES[document.visibility]}>
            {VISIBILITY_LABELS[document.visibility]}
          </Badge>
        </div>
        <DocumentActions document={document} />
      </div>
    </Card>
  );
}
