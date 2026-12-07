import { useState, type FormEvent } from 'react';
import { passwordSchema, type ContractorDto } from '@site/shared';
import { Alert, Button, Modal, useToast } from '@/components/ui';
import { LoginChoice, type LoginMode } from '@/components/forms/LoginChoice';
import { SetupLinkDialog } from '@/components/forms/SetupLinkDialog';
import { apiErrorMessage } from '@/lib/api-errors';
import { useGiveContractorLogin } from '../api';

interface GiveLoginModalProps {
  contractor: ContractorDto;
  onClose: () => void;
}

/**
 * Gives an existing contractor a login, so they can sign in and see their own assignments, progress
 * and invoices. Their email becomes the username; the password is set now or through a setup link.
 */
export function GiveLoginModal({ contractor, onClose }: GiveLoginModalProps) {
  const toast = useToast();
  const give = useGiveContractorLogin(contractor.id);
  const [mode, setMode] = useState<LoginMode>('link');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string>();
  const [serverError, setServerError] = useState<string | null>(null);
  const [setupToken, setSetupToken] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);
    if (mode === 'password') {
      const checked = passwordSchema.safeParse(password);
      if (!checked.success) {
        setPasswordError(checked.error.issues[0]?.message);
        return;
      }
    }
    setPasswordError(undefined);
    give.mutate(mode === 'password' ? password : undefined, {
      onSuccess: (result) => {
        if (result.setupToken) {
          setSetupToken(result.setupToken);
          return;
        }
        toast.success(
          'Login created',
          `${contractor.name} can now sign in with ${contractor.email}.`,
        );
        onClose();
      },
      onError: (error) =>
        setServerError(
          apiErrorMessage(error, {
            LOGIN_EXISTS: 'This contractor already has a login.',
            CONTRACTOR_INACTIVE: 'Reactivate the contractor first, then give them a login.',
            EMAIL_TAKEN: `Another user already signs in with ${contractor.email}. Change the contractor's email first.`,
          }),
        ),
    });
  };

  if (setupToken) {
    return <SetupLinkDialog token={setupToken} name={contractor.name} onClose={onClose} />;
  }

  return (
    <Modal
      open
      onClose={give.isPending ? () => undefined : onClose}
      title="Give login access"
      description={`${contractor.name} will sign in with ${contractor.email} and see only their own work.`}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={give.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="give-login-form" loading={give.isPending}>
            Create login
          </Button>
        </>
      }
    >
      <form id="give-login-form" onSubmit={submit} noValidate className="space-y-4">
        {serverError && <Alert>{serverError}</Alert>}
        <LoginChoice
          mode={mode}
          onModeChange={setMode}
          password={password}
          onPasswordChange={setPassword}
          passwordError={passwordError}
        />
      </form>
    </Modal>
  );
}
