import type { TaskWorkLogDto, WorkSessionDto } from '@site/shared';
import type { AuthUser } from '../../common/context';
import { conflict, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Clock } from '../../common/ports';
import { scopeOf } from '../../common/tenancy';
import type { ProjectRepository } from '../projects/projects.repository';
import type { TaskService } from './tasks.service';
import type { WorkSession, WorkSessionRepository } from './work-sessions.repository';

export const toWorkSessionDto = (s: WorkSession): WorkSessionDto => ({
  id: s.id,
  taskId: s.taskId,
  taskTitle: s.taskTitle,
  projectId: s.projectId,
  userId: s.userId,
  userName: s.userName,
  startedAt: s.startedAt.toISOString(),
  endedAt: s.endedAt ? s.endedAt.toISOString() : null,
  minutes: s.minutes,
  note: s.note,
  forced: s.forced,
});

/**
 * Clock-in / clock-out on tasks: who worked on a task, from when to when. A person is on at most one
 * task at a time (a database rule), clocking in on a To do task starts it, and a manager can clock
 * out someone who forgot. Task visibility comes from the task service, so a contractor can only
 * clock in on their own tasks and nobody can reach another organization's.
 */
export class WorkSessionService {
  constructor(
    private readonly sessions: WorkSessionRepository,
    private readonly tasks: TaskService,
    private readonly projects: ProjectRepository,
    private readonly bus: EventBus,
    private readonly clock: Clock,
  ) {}

  async clockIn(user: AuthUser, taskId: string): Promise<WorkSession> {
    const scope = scopeOf(user);
    const task = await this.tasks.get(user, taskId);
    if (task.status === 'DONE') {
      throw unprocessable('TASK_DONE', 'This task is done; reopen it before logging more work');
    }
    const project = await this.projects.getOrThrow(scope, task.projectId, 'Project');
    if (project.status === 'COMPLETED' || project.status === 'CANCELLED') {
      throw unprocessable('PROJECT_CLOSED', 'Work cannot be logged on a closed project');
    }

    let session: WorkSession;
    try {
      session = await this.sessions.insert(scope, {
        projectId: task.projectId,
        taskId: task.id,
        taskTitle: task.title,
        userId: user.id,
        userName: user.name,
        contractorId: task.contractorId,
        open: true,
        startedAt: this.clock.now(),
        endedAt: null,
        minutes: null,
        note: '',
        forced: false,
        endedBy: null,
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const current = await this.sessions.findOne(scope, { userId: user.id, open: true });
      throw conflict(
        'ALREADY_CLOCKED_IN',
        current?.taskId === task.id
          ? 'You are already clocked in on this task'
          : `You are clocked in on "${current?.taskTitle ?? 'another task'}". Clock out there first.`,
        { current: current ? toWorkSessionDto(current) : null },
      );
    }

    // Starting work on a To do task moves it to In progress (with the board's usual rules).
    if (task.status === 'TODO') {
      await this.tasks
        .move(user, task.id, { version: task.version, status: 'IN_PROGRESS' })
        .catch(() => undefined); // someone moved it meanwhile; the session still counts
    }
    await this.announce('task.clockedIn', user.id, session);
    return session;
  }

  async clockOut(user: AuthUser, taskId: string, note: string): Promise<WorkSession> {
    const session = await this.sessions.close(
      scopeOf(user),
      { taskId, userId: user.id },
      this.clock.now(),
      { note, forced: false, endedBy: user.id },
    );
    if (!session) throw conflict('NOT_CLOCKED_IN', 'You are not clocked in on this task');
    await this.announce('task.clockedOut', user.id, session);
    return session;
  }

  /** A manager clocks someone out (they forgot, or left the site). */
  async forceClockOut(user: AuthUser, sessionId: string, note: string): Promise<WorkSession> {
    const scope = scopeOf(user);
    const open = await this.sessions.getOrThrow(scope, sessionId, 'Work session');
    await this.tasks.get(user, open.taskId); // the manager must be able to see the task
    const session = await this.sessions.close(scope, { _id: sessionId }, this.clock.now(), {
      note: note || `Clocked out by ${user.name}`,
      forced: true,
      endedBy: user.id,
    });
    if (!session) throw conflict('NOT_CLOCKED_IN', 'This person already clocked out');
    await this.announce('task.clockedOut', user.id, session);
    return session;
  }

  /** Every session on a task, newest first, and the total of the finished ones. */
  async workLog(user: AuthUser, taskId: string): Promise<TaskWorkLogDto> {
    await this.tasks.get(user, taskId);
    const sessions = await this.sessions.findMany(scopeOf(user), { taskId }, { startedAt: -1 });
    return {
      sessions: sessions.map(toWorkSessionDto),
      totalMinutes: sessions.reduce((total, s) => total + (s.minutes ?? 0), 0),
    };
  }

  /** The caller's running session, if any (for "You are clocked in on …"). */
  async myOpenSession(user: AuthUser): Promise<WorkSession | null> {
    return this.sessions.findOne(scopeOf(user), { userId: user.id, open: true });
  }

  private announce(type: 'task.clockedIn' | 'task.clockedOut', actorId: string, s: WorkSession) {
    return this.bus.publish({
      type,
      organizationId: s.organizationId,
      actorId,
      projectId: s.projectId,
      payload: {
        taskId: s.taskId,
        taskTitle: s.taskTitle,
        contractorId: s.contractorId,
        session: toWorkSessionDto(s),
      },
    });
  }
}
