import { PageHeader, Tabs } from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { RolesTab } from './components/RolesTab';
import { UsersTab } from './components/UsersTab';
import { useUrlParams } from './use-url-params';

export default function UsersPage() {
  usePageTitle('Users & Roles');
  const { can } = useAuth();
  const url = useUrlParams();
  const canSeeRoles = can('roles', 'VIEW');

  const items = [
    { id: 'users', label: 'Users', content: <UsersTab /> },
    ...(canSeeRoles ? [{ id: 'roles', label: 'Roles', content: <RolesTab /> }] : []),
  ];
  // A bookmarked ?tab=roles falls back to Users for someone without access to roles.
  const requested = url.get('tab');
  const tab = items.some((item) => item.id === requested) ? requested : 'users';

  return (
    <>
      <PageHeader
        title="Users & roles"
        description="Manage who can sign in to your organization and what each role can do."
      />
      <Tabs
        label="Users and roles"
        items={items}
        value={tab}
        // Switching tabs drops the other tab's filters, so the URL stays tidy.
        onChange={(next) => url.reset({ tab: next === 'users' ? undefined : next })}
      />
    </>
  );
}
