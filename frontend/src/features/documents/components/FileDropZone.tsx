import { useId, useRef, useState, type DragEvent } from 'react';
import { FileText, UploadCloud, X } from 'lucide-react';
import { Button, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatBytes } from '../file-utils';

interface FileDropZoneProps {
  file: File | null;
  onFileChange: (file: File | null) => void;
  /** Passed to <input accept>: only a hint for the file picker; the caller still validates. */
  accept: string;
  error?: string | null;
  disabled?: boolean;
}

/** A drag-and-drop area with a "Browse" button. Shows the chosen file's name and size. */
export function FileDropZone({ file, onFileChange, accept, error, disabled }: FileDropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [dragging, setDragging] = useState(false);

  const browse = () => inputRef.current?.click();

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    // One file per upload: if several are dropped, take the first.
    const dropped = event.dataTransfer.files[0];
    if (dropped) onFileChange(dropped);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-ink">
        File
        <span aria-hidden="true" className="ml-0.5 text-danger-ink">
          *
        </span>
      </span>
      {/* The real input is visually hidden; the Browse button and the drop area drive it. */}
      <input
        ref={inputRef}
        type="file"
        aria-label="File"
        aria-describedby={error ? errorId : undefined}
        accept={accept}
        tabIndex={-1}
        className="sr-only"
        disabled={disabled}
        onChange={(event) => {
          onFileChange(event.target.files?.[0] ?? null);
          // Lets the same file be chosen again after it was removed.
          event.target.value = '';
        }}
      />
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'rounded-card border-2 border-dashed px-4 py-6 text-center transition-colors',
          dragging ? 'border-brand bg-brand-soft' : 'border-border-strong bg-surface-sunken',
          error && 'border-danger',
        )}
      >
        {file ? (
          <div className="flex items-center gap-3 text-left">
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand-strong"
            >
              <FileText className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink" title={file.name}>
                {file.name}
              </p>
              <p className="text-xs text-ink-muted">{formatBytes(file.size)}</p>
            </div>
            <IconButton
              aria-label="Remove file"
              icon={<X className="size-4" />}
              disabled={disabled}
              onClick={() => onFileChange(null)}
            />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <UploadCloud aria-hidden="true" className="size-8 text-ink-muted" />
            <p className="text-sm text-ink-muted">Drag a file here, or</p>
            <Button variant="secondary" size="sm" onClick={browse} disabled={disabled}>
              Browse files
            </Button>
          </div>
        )}
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-danger-ink">
          {error}
        </p>
      )}
    </div>
  );
}
