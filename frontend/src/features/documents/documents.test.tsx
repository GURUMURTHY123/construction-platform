import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MAX_DOCUMENT_BYTES, type DocumentDto, type ProjectDto } from '@site/shared';
import { tokenStore } from '@/lib/api';
import {
  errorResponse,
  jsonResponse,
  makeUser,
  mockFetch,
  renderWithProviders,
} from '@/test/utils';
import { UploadDialog } from './components/UploadDialog';
import DocumentsPage from './DocumentsPage';

const PROJECT_ID = '64b0000000000000000000c1';
const ME = '64b000000000000000000001';

const PROJECT = { id: PROJECT_ID, code: 'PRJ-001', name: 'Riverside Tower' } as ProjectDto;

function makeDocument(overrides: Partial<DocumentDto> = {}): DocumentDto {
  return {
    id: 'doc-1',
    projectId: PROJECT_ID,
    taskId: null,
    category: 'BLUEPRINT',
    visibility: 'INTERNAL',
    name: 'Floor plan.pdf',
    mimeType: 'application/pdf',
    size: 2048,
    uploadedBy: { id: ME, name: 'Asha Rao' },
    createdAt: '2026-11-01T09:00:00.000Z',
    ...overrides,
  };
}

function pageOf<T>(data: T[]) {
  return { data, page: 1, limit: 10, total: data.length, totalPages: 1 };
}

/** Answers the two GETs the page makes; everything else is up to the test. */
function mockDocumentsApi(
  documents: DocumentDto[],
  extra?: (url: URL, init: RequestInit) => Response | null,
) {
  return mockFetch((rawUrl, init) => {
    const url = new URL(rawUrl, 'http://localhost');
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.pathname.endsWith('/projects')) return jsonResponse(pageOf([PROJECT]));
    if (url.pathname.endsWith('/documents')) return jsonResponse(pageOf(documents));
    return jsonResponse({ error: { code: 'NOT_MOCKED', message: url.pathname } }, 500);
  });
}

function bigFile(name: string): File {
  const file = new File(['x'], name, { type: 'application/pdf' });
  // Creating a real 10 MB buffer is wasteful; only the reported size matters to the check.
  Object.defineProperty(file, 'size', { value: MAX_DOCUMENT_BYTES + 1 });
  return file;
}

// userEvent would silently drop files that do not match <input accept>, which hides what we test.
const setup = () => userEvent.setup({ applyAccept: false });

const staff = makeUser('PROJECT_MANAGER');

describe('UploadDialog', () => {
  it('refuses a wrong extension or an oversized file without calling the API', async () => {
    const fetchMock = mockDocumentsApi([]);
    const user = setup();
    renderWithProviders(<UploadDialog projectId={PROJECT_ID} onClose={vi.fn()} />, { user: staff });

    // Default category is Other; Invoice only accepts PDF.
    await user.selectOptions(screen.getByLabelText(/category/i), 'INVOICE');
    await user.upload(screen.getByLabelText('File'), new File(['x'], 'notes.txt'));
    expect(await screen.findByText(/invoice files must be pdf/i)).toBeInTheDocument();

    await user.upload(screen.getByLabelText('File'), bigFile('huge.pdf'));
    expect(await screen.findByText(/files can be at most 10 MB/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Upload' }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends a multipart request with the file and the chosen fields', async () => {
    tokenStore.set('access-token', 'refresh-token');
    const onClose = vi.fn();
    const fetchMock = mockDocumentsApi([], (url, init) =>
      init.method === 'POST' ? jsonResponse(makeDocument(), 201) : null,
    );
    const user = setup();
    renderWithProviders(<UploadDialog projectId={PROJECT_ID} taskId="task-9" onClose={onClose} />, {
      user: staff,
    });

    await user.selectOptions(screen.getByLabelText(/category/i), 'BLUEPRINT');
    await user.selectOptions(screen.getByLabelText(/visibility/i), 'CONTRACTOR');
    await user.upload(screen.getByLabelText('File'), new File(['pdf-bytes'], 'plan.pdf'));
    await user.click(screen.getByRole('button', { name: 'Upload' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('/api/v1/documents');
    expect(init?.method).toBe('POST');
    const form = init?.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get('projectId')).toBe(PROJECT_ID);
    expect(form.get('category')).toBe('BLUEPRINT');
    expect(form.get('visibility')).toBe('CONTRACTOR');
    expect(form.get('taskId')).toBe('task-9');
    expect((form.get('file') as File).name).toBe('plan.pdf');
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer access-token');
    // The browser must set the multipart boundary itself.
    expect(headers['Content-Type']).toBeUndefined();
  });

  it('shows a readable message for a server error code', async () => {
    mockDocumentsApi([], (_url, init) =>
      init.method === 'POST'
        ? errorResponse(422, 'FILE_CONTENT_MISMATCH', 'raw server text')
        : null,
    );
    const onClose = vi.fn();
    const user = setup();
    renderWithProviders(<UploadDialog projectId={PROJECT_ID} onClose={onClose} />, { user: staff });

    await user.upload(screen.getByLabelText('File'), new File(['x'], 'fake.pdf'));
    await user.click(screen.getByRole('button', { name: 'Upload' }));

    expect(await screen.findByText(/contents do not match its extension/i)).toBeInTheDocument();
    expect(screen.queryByText('raw server text')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('offers a contractor only the Photo category and no visibility choice', () => {
    const contractor = makeUser('CONTRACTOR', { contractorId: '64b0000000000000000000f1' });
    renderWithProviders(<UploadDialog projectId={PROJECT_ID} onClose={vi.fn()} />, {
      user: contractor,
    });

    const category = screen.getByLabelText(/category/i);
    const options = within(category).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Photo']);
    expect(screen.queryByLabelText(/visibility/i)).not.toBeInTheDocument();
  });
});

describe('DocumentsPage', () => {
  it('hides Delete on someone else’s file when the user lacks full access', async () => {
    const mine = makeDocument({ id: 'a', name: 'Mine.pdf' });
    const theirs = makeDocument({
      id: 'b',
      name: 'Theirs.pdf',
      uploadedBy: { id: 'someone-else', name: 'Ravi Kumar' },
    });
    mockDocumentsApi([mine, theirs]);
    // A site engineer has documents EDIT, not FULL.
    renderWithProviders(<DocumentsPage />, {
      route: '/documents',
      user: makeUser('SITE_ENGINEER'),
    });

    expect(await screen.findByText('Theirs.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download Theirs.pdf' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Theirs.pdf' })).not.toBeInTheDocument();
    // The user's own upload can still be deleted (makeUser's id is ME).
    expect(screen.getByRole('button', { name: 'Delete Mine.pdf' })).toBeInTheDocument();
  });

  it('puts the chosen filters in the request URL', async () => {
    const fetchMock = mockDocumentsApi([makeDocument()]);
    const user = setup();
    renderWithProviders(<DocumentsPage />, { route: '/documents', user: staff });

    await screen.findByText('Floor plan.pdf');
    await screen.findByRole('option', { name: /PRJ-001/ });
    await user.selectOptions(screen.getByLabelText('Category'), 'INVOICE');
    await user.selectOptions(screen.getByLabelText('Project'), PROJECT_ID);
    await user.selectOptions(screen.getByLabelText('Sort by'), 'name');

    await waitFor(() => {
      const urls = fetchMock.mock.calls
        .map(([input]) => new URL(String(input), 'http://localhost'))
        .filter((url) => url.pathname.endsWith('/documents'));
      const last = urls[urls.length - 1]!;
      expect(last.searchParams.get('category')).toBe('INVOICE');
      expect(last.searchParams.get('projectId')).toBe(PROJECT_ID);
      expect(last.searchParams.get('sort')).toBe('name:desc');
    });
  });
});
