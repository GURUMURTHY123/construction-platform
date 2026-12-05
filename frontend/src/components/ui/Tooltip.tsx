import { cloneElement, useId, useState, type ReactElement } from 'react';

interface TooltipProps {
  content: string;
  /**
   * One focusable element (button, link, input). Tooltip adds aria-describedby to it, so the
   * text is read out when it receives focus.
   */
  children: ReactElement<{ 'aria-describedby'?: string }>;
}

/** Shows on hover and keyboard focus, hides on blur, mouse leave and Escape. */
export function Tooltip({ content, children }: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false);
      }}
    >
      {cloneElement(children, { 'aria-describedby': id })}
      {/* Always in the DOM so aria-describedby resolves; only the visibility changes. */}
      <span
        id={id}
        role="tooltip"
        data-open={open}
        className="pointer-events-none invisible absolute top-full left-1/2 z-40 mt-2 -translate-x-1/2 rounded-control bg-ink px-2 py-1 text-xs font-medium whitespace-nowrap text-surface opacity-0 shadow-raised transition-opacity data-[open=true]:visible data-[open=true]:opacity-100"
      >
        {content}
      </span>
    </span>
  );
}
