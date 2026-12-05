import { cn } from '@/lib/cn';
import { useSocket } from '@/features/realtime/SocketProvider';
import type { ConnectionState } from '@/lib/socket';

const STATES: Record<ConnectionState, { label: string; dot: string }> = {
  connected: { label: 'Live updates connected', dot: 'bg-success' },
  connecting: { label: 'Connecting to live updates', dot: 'animate-pulse bg-warning' },
  disconnected: { label: 'Live updates offline', dot: 'bg-danger' },
};

/** A small status dot for the realtime connection. */
export function ConnectionIndicator() {
  const { connectionState } = useSocket();
  const { label, dot } = STATES[connectionState];
  return (
    <span role="status" title={label} className="inline-flex size-6 items-center justify-center">
      <span aria-hidden="true" className={cn('size-2.5 rounded-full', dot)} />
      <span className="sr-only">{label}</span>
    </span>
  );
}
