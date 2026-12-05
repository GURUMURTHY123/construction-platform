import {
  createProjectSchema,
  updateProjectSchema,
  type CreateProjectInput,
  type ProjectDto,
  type ProjectRole,
  type UpdateProjectInput,
} from '@site/shared';
import { toDateInput } from './dates';
import { parseMoney, validateWith, type ValidationResult } from './forms';

/** What the create and edit forms hold: everything as text, exactly as typed. */
export interface ProjectFormValues {
  name: string;
  description: string;
  address: string;
  city: string;
  budget: string;
  startDate: string;
  expectedEndDate: string;
}

export interface TeamEntry {
  userId: string;
  projectRole: ProjectRole;
}

export const EMPTY_PROJECT_FORM: ProjectFormValues = {
  name: '',
  description: '',
  address: '',
  city: '',
  budget: '',
  startDate: '',
  expectedEndDate: '',
};

export function formValuesFromProject(project: ProjectDto): ProjectFormValues {
  return {
    name: project.name,
    description: project.description,
    address: project.location.address,
    city: project.location.city,
    budget: project.budget === undefined ? '' : String(project.budget),
    startDate: toDateInput(project.startDate),
    expectedEndDate: toDateInput(project.expectedEndDate),
  };
}

const END_BEFORE_START = 'End date must be on or after the start date';

/** Both dates typed and out of order (ISO "YYYY-MM-DD" strings compare correctly as text). */
function endsBeforeStart(values: ProjectFormValues): boolean {
  return (
    Boolean(values.startDate && values.expectedEndDate) && values.expectedEndDate < values.startDate
  );
}

export function validateCreate(
  values: ProjectFormValues,
  team: TeamEntry[],
): ValidationResult<CreateProjectInput> {
  const result = validateWith(createProjectSchema, {
    name: values.name,
    description: values.description,
    location: { address: values.address, city: values.city },
    budget: parseMoney(values.budget),
    startDate: values.startDate,
    expectedEndDate: values.expectedEndDate,
    team,
  });
  // zod skips the cross-field date rule while any other field has an error. Report the date
  // problem in the same pass so people do not fix one thing only to be shown another.
  if (!result.success && endsBeforeStart(values)) {
    return { success: false, errors: { ...result.errors, expectedEndDate: END_BEFORE_START } };
  }
  return result;
}

/**
 * Validates an edit with the shared update schema. `includeBudget` is false for people who cannot
 * see budgets: the API never sent them the number, so they must not send one back.
 */
export function validateEdit(
  values: ProjectFormValues,
  version: number,
  includeBudget: boolean,
): ValidationResult<UpdateProjectInput> {
  const result = validateWith(updateProjectSchema, {
    version,
    name: values.name,
    description: values.description,
    location: { address: values.address, city: values.city },
    ...(includeBudget ? { budget: parseMoney(values.budget) } : {}),
    startDate: values.startDate,
    expectedEndDate: values.expectedEndDate,
  });
  // updateProjectSchema has no cross-field rule, so the date order is checked here.
  if (endsBeforeStart(values)) {
    const errors = result.success ? {} : result.errors;
    return { success: false, errors: { ...errors, expectedEndDate: END_BEFORE_START } };
  }
  return result;
}
