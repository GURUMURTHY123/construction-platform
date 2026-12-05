import { ShieldCheck } from 'lucide-react';
import { Tabs } from '@/components/ui';
import { DEMO_ORGANIZATIONS, SUPER_ADMIN_ACCOUNT, type DemoAccount } from './demo-accounts';

interface DemoAccountsProps {
  onSelect: (email: string) => void;
}

function AccountButton({
  account,
  onSelect,
}: {
  account: DemoAccount;
  onSelect: (email: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(account.email)}
      className="flex min-h-10 w-full flex-col items-start rounded-control border bg-surface-raised px-3 py-1.5 text-left transition-colors hover:border-brand hover:bg-brand-soft/40"
    >
      <span className="text-sm font-medium text-ink">{account.roleLabel}</span>
      <span className="text-xs text-ink-muted">{account.email}</span>
    </button>
  );
}

/** Click an account to fill the sign-in form. Grouped by organization to stay compact. */
export function DemoAccounts({ onSelect }: DemoAccountsProps) {
  return (
    <section
      aria-labelledby="demo-accounts-title"
      className="rounded-card border bg-surface-sunken p-4"
    >
      <div className="flex items-center gap-2">
        <ShieldCheck aria-hidden="true" className="size-4 text-brand-strong" />
        <h2 id="demo-accounts-title" className="text-sm font-semibold text-ink">
          Demo accounts
        </h2>
      </div>
      <p className="mt-1 text-xs text-ink-muted">
        Click one to fill the form. Same password for all.
      </p>

      <div className="mt-3">
        <AccountButton account={SUPER_ADMIN_ACCOUNT} onSelect={onSelect} />
      </div>

      <Tabs
        className="mt-3"
        label="Demo organizations"
        items={DEMO_ORGANIZATIONS.map((organization) => ({
          id: organization.slug,
          label: organization.name,
          content: (
            <ul className="grid gap-2 sm:grid-cols-2">
              {organization.accounts.map((account) => (
                <li key={account.email}>
                  <AccountButton account={account} onSelect={onSelect} />
                </li>
              ))}
            </ul>
          ),
        }))}
      />
    </section>
  );
}
