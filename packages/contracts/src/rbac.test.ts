import { describe, expect, it } from 'vitest';
import { roundMoney } from './common';
import { MODULES, ROLE_KEYS, SYSTEM_ROLE_PERMISSIONS, levelAtLeast } from './rbac';

describe('system role matrix', () => {
  it('defines every module for every role', () => {
    for (const role of ROLE_KEYS) {
      for (const module of MODULES) {
        expect(SYSTEM_ROLE_PERMISSIONS[role][module]).toBeDefined();
      }
    }
  });

  it('lets only SUPER_ADMIN touch organizations', () => {
    for (const role of ROLE_KEYS) {
      const allowed = levelAtLeast(SYSTEM_ROLE_PERMISSIONS[role].organizations, 'VIEW');
      expect(allowed).toBe(role === 'SUPER_ADMIN');
    }
  });

  it('gives SUPER_ADMIN no access to business modules', () => {
    for (const module of MODULES.filter((m) => m !== 'organizations')) {
      expect(SYSTEM_ROLE_PERMISSIONS.SUPER_ADMIN[module]).toBe('NONE');
    }
  });

  it('keeps contractors away from inventory, budget, audit, roles and users', () => {
    for (const module of ['inventory', 'budget', 'audit', 'roles', 'users', 'approvals'] as const) {
      expect(SYSTEM_ROLE_PERMISSIONS.CONTRACTOR[module]).toBe('NONE');
    }
  });

  it('gives site engineers no budget or invoice access', () => {
    expect(SYSTEM_ROLE_PERMISSIONS.SITE_ENGINEER.budget).toBe('NONE');
    expect(SYSTEM_ROLE_PERMISSIONS.SITE_ENGINEER.invoices).toBe('NONE');
  });

  it('orders levels NONE < VIEW < EDIT < FULL', () => {
    expect(levelAtLeast('EDIT', 'VIEW')).toBe(true);
    expect(levelAtLeast('VIEW', 'EDIT')).toBe(false);
    expect(levelAtLeast('NONE', 'NONE')).toBe(true);
    expect(levelAtLeast(undefined, 'VIEW')).toBe(false);
    expect(levelAtLeast('FULL', 'FULL')).toBe(true);
  });
});

describe('roundMoney', () => {
  it('rounds to two decimals without float artefacts', () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(10)).toBe(10);
  });
});
