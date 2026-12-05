/**
 * Public surface of the tasks feature.
 *
 * - `ProjectBoard({ projectId })`: the Kanban board of a project (embedded in the project's Board tab).
 * - `TaskDrawer({ taskId, projectId?, onClose, joinRoom? })`: side panel for one task. Pass
 *   `taskId={null}` to keep it closed. `projectId` is optional (read from the task when absent);
 *   `joinRoom` joins the project's realtime room for screens that have no board.
 * - `useProjectTasks(projectId, search?)`: every task of a project as `TaskDto[]`, in board order.
 */
export { ProjectBoard } from './ProjectBoard';
export { TaskDrawer } from './TaskDrawer';
export { useProjectTasks } from './hooks';
