import { MaterialRequestsPanel, REQUEST_FILTER_KEYS } from './components/MaterialRequestsPanel';
import { useLocalListState } from '@/lib/url-state';

/**
 * Material requests for one project, for embedding in the project page (Materials tab).
 * Filters live in component state rather than the URL because the project page already owns the
 * query string (its own tab and pagination).
 */
export function ProjectMaterialRequests({ projectId }: { projectId: string }) {
  const state = useLocalListState(REQUEST_FILTER_KEYS);
  return <MaterialRequestsPanel state={state} fixedProjectId={projectId} compact />;
}
