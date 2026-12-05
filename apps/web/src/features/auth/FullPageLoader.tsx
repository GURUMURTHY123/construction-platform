import { Spinner } from '@/components/ui';

export function FullPageLoader({ label = 'Restoring your session' }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-surface text-ink-muted">
      <Spinner size="lg" label={label} className="text-brand-strong" />
      <p aria-hidden="true" className="text-sm">
        {label}&hellip;
      </p>
    </div>
  );
}
