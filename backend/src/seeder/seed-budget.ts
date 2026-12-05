import { EQUIPMENT_EXPENSES, LABOUR_EXPENSES, OTHER_EXPENSES } from './data/text-pools';
import { addDays, roundTo } from './seed-dates';
import type { SeedContext, SeededOrganization, SeededProject } from './seed-context';
import type { BudgetProfile } from './seed-types';

type ManualCategory = 'LABOUR' | 'EQUIPMENT' | 'OTHER';

/** How the manual entries split the amount still to be spent: category and share. */
const MANUAL_SPLIT: Array<{ category: ManualCategory; share: number }> = [
  { category: 'LABOUR', share: 0.35 },
  { category: 'EQUIPMENT', share: 0.22 },
  { category: 'LABOUR', share: 0.25 },
  { category: 'OTHER', share: 0.18 },
];

const DESCRIPTIONS: Record<ManualCategory, string[]> = {
  LABOUR: LABOUR_EXPENSES,
  EQUIPMENT: EQUIPMENT_EXPENSES,
  OTHER: OTHER_EXPENSES,
};

/**
 * Material and invoice costs are already booked by their services. Labour, equipment and other costs are
 * entered by hand in real life, so the seeder adds them through the budget service until each project
 * reaches the share of its budget its profile asks for: over budget, near the limit, or comfortable.
 */
export async function seedManualExpenses(
  context: SeedContext,
  organization: SeededOrganization,
): Promise<void> {
  for (const project of organization.projects) {
    const utilization = targetUtilization(context, project.seed.budgetProfile);
    if (utilization === null) continue;
    await topUpExpenses(context, project, utilization);
  }
}

function targetUtilization(context: SeedContext, profile: BudgetProfile): number | null {
  switch (profile) {
    case 'OVER':
      return context.random.int(105, 114) / 100;
    case 'NEAR':
      return context.random.int(90, 96) / 100;
    case 'COMFORTABLE':
      return context.random.int(45, 75) / 100;
    case 'NONE':
      return null;
  }
}

async function topUpExpenses(
  context: SeedContext,
  project: SeededProject,
  utilization: number,
): Promise<void> {
  const { budget } = context.container.services;
  const manager = project.managers[0]!;
  const row = await budget.forProject(manager, project.id);
  const remainingToSpend = row.budget * utilization - row.actual;
  if (remainingToSpend <= 0) return;

  // Spread the entries over the time the project has been running.
  const totalDays = project.seed.phaseDays.reduce((sum, days) => sum + days, 0);
  const runningDays =
    project.seed.status === 'COMPLETED' ? totalDays : Math.max(1, -project.seed.startOffsetDays);

  let spent = 0;
  for (const [index, entry] of MANUAL_SPLIT.entries()) {
    const isLast = index === MANUAL_SPLIT.length - 1;
    // The last entry takes whatever is left, so the total lands exactly on the target.
    const amount = isLast
      ? remainingToSpend - spent
      : roundTo(remainingToSpend * entry.share, 1_000);
    spent += amount;
    const day =
      project.seed.startOffsetDays +
      Math.round((runningDays * (index + 1)) / (MANUAL_SPLIT.length + 1));
    await budget.createExpense(manager, {
      projectId: project.id,
      category: entry.category,
      amount,
      description: context.random.pick(DESCRIPTIONS[entry.category]),
      incurredAt: addDays(context.today, day),
    });
  }
}
