import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  Boxes,
  Building2,
  CheckSquare,
  ClipboardCheck,
  FileText,
  FolderKanban,
  Handshake,
  LayoutDashboard,
  Receipt,
  ScrollText,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type { AccessLevel, ModuleName } from '@site/shared';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  /** Module and minimum level needed to see this item. Omit both for items everyone may see. */
  module?: ModuleName;
  level?: AccessLevel;
  /** Match the path exactly (used for the dashboard at "/"). */
  end?: boolean;
  /** Shown only to platform users (the Super Admin), who belong to no organization. */
  platformOnly?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/**
 * The single source of truth for the sidebar. To add a page to the navigation, add an entry here;
 * the Sidebar hides it automatically for users whose role does not reach `module` at `level`.
 */
export const NAVIGATION: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      {
        label: 'Dashboard',
        to: '/',
        icon: LayoutDashboard,
        end: true,
        module: 'dashboard',
        level: 'VIEW',
      },
      {
        label: 'Platform overview',
        to: '/platform',
        icon: Activity,
        platformOnly: true,
        module: 'organizations',
        level: 'VIEW',
      },
    ],
  },
  {
    label: 'Operations',
    items: [
      { label: 'Projects', to: '/projects', icon: FolderKanban, module: 'projects', level: 'VIEW' },
      { label: 'Tasks', to: '/tasks', icon: CheckSquare, module: 'tasks', level: 'VIEW' },
      { label: 'Inventory', to: '/inventory', icon: Boxes, module: 'inventory', level: 'VIEW' },
      {
        label: 'Approvals',
        to: '/approvals',
        icon: ClipboardCheck,
        module: 'approvals',
        level: 'VIEW',
      },
      { label: 'Documents', to: '/documents', icon: FileText, module: 'documents', level: 'VIEW' },
    ],
  },
  {
    label: 'Commercial',
    items: [
      {
        label: 'Contractors',
        to: '/contractors',
        icon: Handshake,
        module: 'contractors',
        level: 'VIEW',
      },
      { label: 'Invoices', to: '/invoices', icon: Receipt, module: 'invoices', level: 'VIEW' },
      { label: 'Budget', to: '/budget', icon: Wallet, module: 'budget', level: 'VIEW' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Users & Roles', to: '/users', icon: ShieldCheck, module: 'users', level: 'VIEW' },
      {
        label: 'Organizations',
        to: '/organizations',
        icon: Building2,
        module: 'organizations',
        level: 'VIEW',
      },
      { label: 'Audit log', to: '/audit', icon: ScrollText, module: 'audit', level: 'VIEW' },
    ],
  },
];

/** Keeps only the items the user can access, and drops groups left empty. */
export function visibleNavigation(
  groups: NavGroup[],
  can: (module: ModuleName, level: AccessLevel) => boolean,
  platformUser = false,
): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.platformOnly) return platformUser;
        return !item.module || can(item.module, item.level ?? 'VIEW');
      }),
    }))
    .filter((group) => group.items.length > 0);
}
