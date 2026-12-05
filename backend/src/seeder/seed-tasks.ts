import type { TaskStatus } from '@site/shared';
import type { AuthUser } from '../common/context';
import { CONTRACTOR_COMMENTS, STAFF_COMMENTS } from './data/text-pools';
import { addDays } from './seed-dates';
import { planPhaseStatuses } from './task-status-plan';
import type {
  SeedContext,
  SeededMilestone,
  SeededOrganization,
  SeededPhase,
  SeededProject,
} from './seed-context';

/** The steps a task passes through on its way to a status (a task never skips straight to REVIEW). */
const PATH_TO_STATUS: Record<TaskStatus, TaskStatus[]> = {
  TODO: [],
  IN_PROGRESS: ['IN_PROGRESS'],
  REVIEW: ['IN_PROGRESS', 'REVIEW'],
  DONE: ['IN_PROGRESS', 'REVIEW', 'DONE'],
};

interface CreatedTask {
  id: string;
  version: number;
  status: TaskStatus;
}

/**
 * Creates every project's tasks through the task service, in dependency order, then moves each one to the
 * status the plan asks for. A task is only moved beyond TODO when all of its prerequisites are DONE, so
 * the data follows the same rule the board enforces; tasks behind unfinished work stay TODO (blocked).
 */
export async function seedTasks(context: SeedContext, organization: SeededOrganization) {
  for (const project of organization.projects) {
    await seedProjectTasks(context, project);
  }
}

async function seedProjectTasks(context: SeedContext, project: SeededProject): Promise<void> {
  const team = [...project.managers, ...project.engineers];
  const contractorForTask = chooseContractors(project);
  const created: CreatedTask[][] = [];

  for (const [phaseIndex, phase] of project.phases.entries()) {
    const milestoneOfTask = linkMilestones(phase);
    const plannedStatuses = planPhaseStatuses(phase, milestoneOfTask);
    const phaseTasks: CreatedTask[] = [];
    const days = phase.endDay - phase.startDay;
    const taskCount = phase.template.tasks.length;

    for (const [index, template] of phase.template.tasks.entries()) {
      const dependsOn = chooseDependencies(index, taskCount, phaseTasks, created[phaseIndex - 1]);
      const contractorId = contractorForTask.get(`${phaseIndex}:${index}`) ?? null;
      const assignee = chooseAssignee(project, phaseIndex, index, contractorId !== null);
      const milestone = milestoneOfTask[index] ?? null;

      const task = await context.container.services.tasks.create(project.managers[0]!, {
        projectId: project.id,
        milestoneId: milestone?.id ?? null,
        title: template.title,
        description: `${template.title} for ${project.seed.name}, part of the ${phase.template.name.toLowerCase()} phase.`,
        priority: template.priority,
        dueDate: addDays(
          context.today,
          phase.startDay + Math.round(((index + 1) / taskCount) * days),
        ),
        assigneeId: assignee?.id ?? null,
        contractorId,
        dependsOn: dependsOn.map((prerequisite) => prerequisite.id),
      });
      milestone?.taskIds.push(task.id);

      const status = resolveStatus(plannedStatuses[index]!, dependsOn, milestone);
      const record: CreatedTask = { id: task.id, version: task.version, status: 'TODO' };
      await moveThroughPath(context, project, record, status, assignee, contractorId);
      await addComments(context, project, team, record, assignee, contractorId);
      phaseTasks.push(record);
    }
    created.push(phaseTasks);
  }
}

/**
 * Which contractor does each task? The one assigned to the project whose trade matches the task. A
 * contractor with a login who would otherwise get nothing receives one general task, so every contractor
 * login has something on the board.
 */
function chooseContractors(project: SeededProject): Map<string, string> {
  const result = new Map<string, string>();
  const contractorByTrade = new Map(
    project.assignments.map((assignment) => [
      assignment.contractor.seed.trade,
      assignment.contractor,
    ]),
  );

  for (const [phaseIndex, phase] of project.phases.entries()) {
    for (const [index, template] of phase.template.tasks.entries()) {
      const contractor = template.trade ? contractorByTrade.get(template.trade) : undefined;
      if (contractor) result.set(`${phaseIndex}:${index}`, contractor.id);
    }
  }

  for (const { contractor } of project.assignments) {
    if (!contractor.seed.hasLogin || [...result.values()].includes(contractor.id)) continue;
    for (const [phaseIndex, phase] of project.phases.entries()) {
      const index = phase.template.tasks.findIndex(
        (template, taskIndex) => !template.trade && !result.has(`${phaseIndex}:${taskIndex}`),
      );
      if (index >= 0) {
        result.set(`${phaseIndex}:${index}`, contractor.id);
        break;
      }
    }
  }
  return result;
}

/** Spreads a phase's milestone-linked tasks evenly over its milestones; general tasks stay unlinked. */
function linkMilestones(phase: SeededPhase): Array<SeededMilestone | null> {
  const tasks = phase.template.tasks;
  const linkedCount = tasks.filter((task) => !task.unlinked).length;
  let linkedSoFar = 0;
  return tasks.map((task) => {
    if (task.unlinked) return null;
    const milestoneIndex = Math.floor((linkedSoFar * phase.milestones.length) / linkedCount);
    linkedSoFar++;
    return phase.milestones[milestoneIndex]!;
  });
}

/**
 * Every third task waits for the one before it; a phase's first task waits for the previous phase's last
 * task; the last task of a long phase also waits for the first. Prerequisites always come earlier, so
 * no cycle is possible.
 */
function chooseDependencies(
  index: number,
  taskCount: number,
  phaseTasks: CreatedTask[],
  previousPhase: CreatedTask[] | undefined,
): CreatedTask[] {
  const dependencies = new Set<CreatedTask>();
  if (index % 3 === 2) dependencies.add(phaseTasks[index - 1]!);
  if (index === 0 && previousPhase && previousPhase.length > 0) {
    dependencies.add(previousPhase[previousPhase.length - 1]!);
  }
  if (index === taskCount - 1 && taskCount >= 4) dependencies.add(phaseTasks[0]!);
  return [...dependencies];
}

/** Contractor tasks are supervised by an engineer half of the time; other tasks rotate through the team. */
function chooseAssignee(
  project: SeededProject,
  phaseIndex: number,
  index: number,
  hasContractor: boolean,
): AuthUser | null {
  if (hasContractor && index % 2 === 0) return null;
  if (index % 3 === 2) return project.managers[(phaseIndex + index) % project.managers.length]!;
  return project.engineers[(phaseIndex + index) % project.engineers.length]!;
}

/** Work cannot be ahead of its prerequisites: unfinished prerequisites keep a task in TODO. */
function resolveStatus(
  planned: TaskStatus,
  prerequisites: CreatedTask[],
  milestone: SeededMilestone | null,
): TaskStatus {
  if (planned === 'TODO' || prerequisites.every((task) => task.status === 'DONE')) return planned;
  if (milestone && milestone.outcome !== 'PENDING') {
    throw new Error('Seeder: a task of a signed-off milestone has an unfinished prerequisite');
  }
  return 'TODO';
}

/**
 * Moves the task one step at a time. A contractor with a login moves their own task up to REVIEW (they
 * cannot mark it DONE); everything else is moved by the assignee or, failing that, a project manager.
 */
async function moveThroughPath(
  context: SeedContext,
  project: SeededProject,
  task: CreatedTask,
  target: TaskStatus,
  assignee: AuthUser | null,
  contractorId: string | null,
): Promise<void> {
  const contractor = project.assignments.find((a) => a.contractor.id === contractorId)?.contractor;
  const contractorUser = contractor?.seed.hasLogin
    ? await context.actors.byEmail(contractor.email)
    : null;

  for (const step of PATH_TO_STATUS[target]) {
    // Some finished tasks skip the review column.
    if (step === 'REVIEW' && target === 'DONE' && context.random.chance(0.4)) continue;
    const mover =
      step !== 'DONE' && contractorUser ? contractorUser : (assignee ?? project.managers[0]!);
    const actor = step === 'DONE' && mover === contractorUser ? project.managers[0]! : mover;
    const moved = await context.container.services.tasks.move(actor, task.id, {
      version: task.version,
      status: step,
    });
    task.version = moved.version;
    task.status = step;
  }
}

/** About half the tasks get a short conversation; contractors answer on their own tasks. */
async function addComments(
  context: SeedContext,
  project: SeededProject,
  team: AuthUser[],
  task: CreatedTask,
  assignee: AuthUser | null,
  contractorId: string | null,
): Promise<void> {
  if (!context.random.chance(0.5)) return;
  const { comments } = context.container.services;
  const author = assignee ?? context.random.pick(team);
  await comments.add(author, task.id, context.random.pick(STAFF_COMMENTS));

  const contractor = project.assignments.find((a) => a.contractor.id === contractorId)?.contractor;
  if (contractor?.seed.hasLogin && context.random.chance(0.7)) {
    const contractorUser = await context.actors.byEmail(contractor.email);
    await comments.add(contractorUser, task.id, context.random.pick(CONTRACTOR_COMMENTS));
  }
}
