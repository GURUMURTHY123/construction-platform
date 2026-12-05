import type { AuthUser } from '../common/context';
import type { Env } from '../config/env';
import type { Container } from '../container';
import type { MaterialSeed } from './data/materials';
import type { ActorDirectory } from './actor-directory';
import type { SeededRandom } from './seed-random';
import type {
  ContractorSeed,
  MilestoneOutcome,
  OrganizationSeed,
  PhaseTemplate,
  ProjectSeed,
} from './seed-types';

export type { SeededRandom };

/** Everything every seeding step needs, passed explicitly instead of through globals. */
export interface SeedContext {
  env: Env;
  container: Container;
  random: SeededRandom;
  actors: ActorDirectory;
  /** Midnight (UTC) of today; every plan date is an offset from it. */
  today: Date;
}

export interface SeededContractor {
  id: string;
  seed: ContractorSeed;
  email: string;
  version: number;
}

export type StockProfile = 'WELL' | 'LOW' | 'RESERVED';

export interface SeededMaterial {
  id: string;
  seed: MaterialSeed;
  stock: StockProfile;
  /** Opening stock the material was created with. */
  onHand: number;
}

export type PhaseState = 'DONE' | 'ACTIVE' | 'UPCOMING';

export interface SeededMilestone {
  id: string;
  name: string;
  /** Days from today (negative = already due). */
  dueDay: number;
  outcome: MilestoneOutcome;
  /** Tasks linked to this milestone, in creation order. */
  taskIds: string[];
}

export interface SeededPhase {
  id: string;
  template: PhaseTemplate;
  startDay: number;
  endDay: number;
  state: PhaseState;
  milestones: SeededMilestone[];
}

export interface SeededAssignment {
  id: string;
  contractor: SeededContractor;
  agreedCost: number;
}

export interface SeededTask {
  id: string;
  phaseIndex: number;
  tradeContractorId: string | null;
}

export interface SeededProject {
  seed: ProjectSeed;
  id: string;
  code: string;
  /** Latest version, needed for the next update. */
  version: number;
  phases: SeededPhase[];
  managers: AuthUser[];
  engineers: AuthUser[];
  assignments: SeededAssignment[];
}

export interface SeededOrganization {
  seed: OrganizationSeed;
  id: string;
  admin: AuthUser;
  projectManagers: AuthUser[];
  siteEngineers: AuthUser[];
  contractors: SeededContractor[];
  materials: SeededMaterial[];
  projects: SeededProject[];
}
