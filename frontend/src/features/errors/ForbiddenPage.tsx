import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui';
import { buttonVariants } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { usePageTitle } from '@/components/layout/page-title';

/** Friendly "no access" screen, used by <RequirePermission> and the /forbidden route. */
export function ForbiddenPage() {
  usePageTitle('No access');
  return (
    <Card className="mx-auto mt-8 max-w-xl">
      <EmptyState
        icon={<Lock className="size-6" />}
        title="You do not have access to this page"
        description="Your role does not include permission for this area. If you think that is a mistake, ask an administrator of your organization."
        action={
          <Link
            to="/"
            className={cn(
              buttonVariants.secondary,
              'inline-flex min-h-10 items-center rounded-control px-4 text-sm font-semibold',
            )}
          >
            Back to dashboard
          </Link>
        }
      />
    </Card>
  );
}

export default ForbiddenPage;
