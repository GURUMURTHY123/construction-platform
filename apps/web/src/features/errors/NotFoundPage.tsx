import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Card, EmptyState } from '@/components/ui';
import { buttonVariants } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { usePageTitle } from '@/components/layout/page-title';

export function NotFoundPage() {
  usePageTitle('Page not found');
  return (
    <Card className="mx-auto mt-8 max-w-xl">
      <EmptyState
        icon={<Compass className="size-6" />}
        title="Page not found"
        description="The page you are looking for does not exist or has moved."
        action={
          <Link
            to="/"
            className={cn(
              buttonVariants.primary,
              'inline-flex min-h-10 items-center rounded-control px-4 text-sm font-semibold',
            )}
          >
            Go to dashboard
          </Link>
        }
      />
    </Card>
  );
}

export default NotFoundPage;
