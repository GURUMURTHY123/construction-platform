import { useId, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { DialogShell } from './DialogShell';
import { IconButton } from './IconButton';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  footer?: ReactNode;
  children?: ReactNode;
}

/** A panel that slides in from the right edge. Same accessibility behaviour as Modal. */
export function Drawer({ open, onClose, title, description, footer, children }: DrawerProps) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <DialogShell
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      describedBy={description ? descriptionId : undefined}
      placement="right"
      panelClassName="w-full max-w-md border-y-0 border-r-0"
    >
      <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-semibold text-ink">
            {title}
          </h2>
          {description && (
            <p id={descriptionId} className="mt-0.5 text-sm text-ink-muted">
              {description}
            </p>
          )}
        </div>
        <IconButton aria-label="Close panel" icon={<X className="size-5" />} onClick={onClose} />
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      {footer && (
        <div className="flex flex-wrap justify-end gap-2 border-t bg-surface-sunken px-5 py-3">
          {footer}
        </div>
      )}
    </DialogShell>
  );
}
