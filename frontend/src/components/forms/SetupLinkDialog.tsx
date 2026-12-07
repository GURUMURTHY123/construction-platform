import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button, Input, Modal } from '@/components/ui';

interface SetupLinkDialogProps {
  /** The one-time token from the API; the dialog is closed while it is null. */
  token: string | null;
  /** Who the link is for, shown in the title. */
  name: string;
  onClose: () => void;
}

/** The link a new user opens to choose their own password. */
export function setupLinkFor(token: string): string {
  return `${window.location.origin}/setup-password?token=${encodeURIComponent(token)}`;
}

/**
 * Shows a new setup link once, with a copy button. Email delivery is out of scope here, so the admin
 * shares the link (chat, SMS, email). It is only shown now: the server keeps just a hash of it.
 */
export function SetupLinkDialog({ token, name, onClose }: SetupLinkDialogProps) {
  const [copied, setCopied] = useState(false);
  if (!token) return null;
  const link = setupLinkFor(token);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Clipboard access can be blocked; the link is selectable in the box, so this is not fatal.
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Share this link with ${name}`}
      description="They open it, choose a password, then sign in. It works once and expires in 7 days."
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="flex gap-2">
        <Input
          readOnly
          aria-label="Setup link"
          value={link}
          onFocus={(event) => event.target.select()}
        />
        <Button
          variant="secondary"
          onClick={() => void copy()}
          leadingIcon={
            copied ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <Copy className="size-4" aria-hidden="true" />
            )
          }
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <p className="mt-3 text-xs text-ink-muted">
        This link is shown only now. If it is lost, create a new one from the Users tab.
      </p>
    </Modal>
  );
}
