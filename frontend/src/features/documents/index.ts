/**
 * What other features may use from the documents feature (task attachments reuse these):
 * - `useDocuments(filters)` and `useDocumentEvents()`: the list query and its live refresh;
 * - `DocumentIcon`, `DocumentActions`, `UploadDialog`: the same pieces the documents page uses.
 */
export { DocumentActions } from './components/DocumentActions';
export { DocumentIcon } from './components/DocumentIcon';
export { UploadDialog } from './components/UploadDialog';
export { useDocumentEvents, useDocuments } from './queries';
