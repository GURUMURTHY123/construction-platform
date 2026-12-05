import mongoose from 'mongoose';
import { ROLE_LABELS } from '@site/shared';
import type { RoleKey } from '@site/shared';
import type { Env } from '../config/env';
import type { SeededOrganization } from './seed-context';
import { SUPER_ADMIN_EMAIL } from './seed-organizations';

export interface DemoLogin {
  role: string;
  email: string;
  password: string;
  organization: string;
}

export interface SeedSummary {
  logins: DemoLogin[];
  /** Number of documents in each collection after seeding. */
  counts: Record<string, number>;
  elapsedMs: number;
}

/** Every login the demo data offers: the Super Admin and, per organization, one user for each seat. */
export function listDemoLogins(env: Env, organizations: SeededOrganization[]): DemoLogin[] {
  const password = env.SEED_PASSWORD;
  const logins: DemoLogin[] = [
    {
      role: ROLE_LABELS.SUPER_ADMIN,
      email: SUPER_ADMIN_EMAIL,
      password,
      organization: '(platform)',
    },
  ];
  for (const { seed } of organizations) {
    const seats: Array<[RoleKey, string]> = [
      ['ORG_ADMIN', 'orgadmin'],
      ['PROJECT_MANAGER', 'pm'],
      ['PROJECT_MANAGER', 'pm2'],
      ['SITE_ENGINEER', 'engineer'],
      ['SITE_ENGINEER', 'engineer2'],
      ['CONTRACTOR', 'contractor'],
      ['CONTRACTOR', 'contractor2'],
    ];
    for (const [roleKey, localPart] of seats) {
      logins.push({
        role: ROLE_LABELS[roleKey],
        email: `${localPart}@${seed.slug}.test`,
        password,
        organization: seed.name,
      });
    }
  }
  return logins;
}

export async function countDocuments(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const model of Object.values(mongoose.models)) {
    counts[model.collection.collectionName] = await model.countDocuments();
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}
