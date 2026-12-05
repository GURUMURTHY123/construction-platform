import { useState } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  Avatar,
  Button,
  ConfirmDialog,
  Field,
  Input,
  Modal,
  Pagination,
  ProgressBar,
  Tabs,
  ToastProvider,
  Tooltip,
  useToast,
} from './index';
import { colorIndexFor } from './Avatar';

describe('Button', () => {
  it('is disabled and busy while loading, and ignores clicks', async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Save' });

    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('defaults to type="button" so it never submits a form by accident', () => {
    render(<Button>Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' })).toHaveAttribute('type', 'button');
  });
});

describe('Field', () => {
  it('connects the label, hint and error to the control', () => {
    render(
      <Field label="Email" hint="Work address" error="Enter a valid email">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Email');

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter a valid email');
  });

  it('shows the hint when there is no error', () => {
    render(
      <Field label="Name" hint="As on the contract">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText('Name');

    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).toHaveAccessibleDescription('As on the contract');
  });
});

function ModalHarness({ onClose = () => undefined }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open modal</button>
      <button>Outside button</button>
      <Modal
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        title="Edit project"
        description="Change the details"
        footer={<Button>Save</Button>}
      >
        <Input aria-label="Project name" />
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('renders an accessible modal dialog and moves focus inside', async () => {
    render(<ModalHarness />);
    await userEvent.click(screen.getByRole('button', { name: 'Open modal' }));

    const dialog = screen.getByRole('dialog', { name: 'Edit project' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('Change the details');
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('traps Tab focus inside the dialog in both directions', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    await user.click(screen.getByRole('button', { name: 'Open modal' }));
    const dialog = screen.getByRole('dialog');
    const close = within(dialog).getByRole('button', { name: 'Close dialog' });
    const save = within(dialog).getByRole('button', { name: 'Save' });

    expect(close).toHaveFocus();
    await user.tab();
    expect(within(dialog).getByLabelText('Project name')).toHaveFocus();
    await user.tab();
    expect(save).toHaveFocus();
    await user.tab(); // wraps to the first element instead of leaving the dialog
    expect(close).toHaveFocus();
    await user.tab({ shift: true }); // and backwards to the last
    expect(save).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Outside button' })).not.toHaveFocus();
  });

  it('closes on Escape and returns focus to the opener', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<ModalHarness onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Open modal' });
    await user.click(opener);

    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('closes when the backdrop is clicked but not when the panel is', async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    await user.click(screen.getByRole('button', { name: 'Open modal' }));

    await user.click(screen.getByRole('heading', { name: 'Edit project' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('dialog').parentElement as HTMLElement);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('ConfirmDialog', () => {
  it('focuses Cancel first and calls the right handlers', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        tone="danger"
        title="Delete project?"
        description="This cannot be undone."
        confirmLabel="Delete"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('Tabs', () => {
  const items = [
    { id: 'one', label: 'One', content: <p>First panel</p> },
    { id: 'two', label: 'Two', content: <p>Second panel</p> },
    { id: 'three', label: 'Three', content: <p>Third panel</p> },
  ];

  it('moves selection with the arrow keys, wrapping at both ends', async () => {
    const user = userEvent.setup();
    render(<Tabs label="Sections" items={items} />);
    const tabs = screen.getAllByRole('tab');
    tabs[0]!.focus();

    await user.keyboard('{ArrowRight}');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Second panel');

    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true'); // wrapped around

    await user.keyboard('{ArrowLeft}');
    expect(tabs[2]).toHaveAttribute('aria-selected', 'true');
  });

  it('supports Home and End and a roving tabindex', async () => {
    const user = userEvent.setup();
    render(<Tabs label="Sections" items={items} />);
    const tabs = screen.getAllByRole('tab');
    tabs[0]!.focus();

    await user.keyboard('{End}');
    expect(tabs[2]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[2]).toHaveAttribute('tabindex', '0');
    expect(tabs[0]).toHaveAttribute('tabindex', '-1');

    await user.keyboard('{Home}');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
  });

  it('links each tab to its panel and selects on click', async () => {
    render(<Tabs label="Sections" items={items} />);

    await userEvent.click(screen.getByRole('tab', { name: 'Three' }));

    expect(screen.getByRole('tabpanel', { name: 'Three' })).toHaveTextContent('Third panel');
  });
});

function ToastHarness() {
  const toast = useToast();
  return (
    <>
      <button onClick={() => toast.success('Saved', 'Project updated')}>ok</button>
      <button onClick={() => toast.error('Failed')}>fail</button>
    </>
  );
}

describe('Toast', () => {
  it('announces toasts in a live region and dismisses them automatically', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );
    const region = screen.getByRole('region', { name: 'Notifications' });
    expect(region).toHaveAttribute('aria-live', 'polite');

    act(() => screen.getByText('ok').click());
    expect(within(region).getByRole('status')).toHaveTextContent('Saved');
    expect(within(region).getByRole('status')).toHaveTextContent('Project updated');

    act(() => {
      vi.advanceTimersByTime(4100);
    });
    expect(within(region).queryByRole('status')).not.toBeInTheDocument();
  });

  it('uses role="alert" for errors, which can be dismissed by hand', async () => {
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );

    await userEvent.click(screen.getByText('fail'));
    expect(screen.getByRole('alert')).toHaveTextContent('Failed');

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('throws a helpful error when used outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<ToastHarness />)).toThrow(/ToastProvider/);
    spy.mockRestore();
  });
});

describe('Pagination', () => {
  it('shows page info and disables Previous on the first page', async () => {
    const onPageChange = vi.fn();
    render(
      <Pagination
        page={1}
        totalPages={3}
        total={52}
        onPageChange={onPageChange}
        itemLabel="projects"
      />,
    );

    expect(screen.getByText(/Page 1 of 3/)).toHaveTextContent('52 projects');
    expect(screen.getByRole('button', { name: /Previous/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('disables Next on the last page', () => {
    render(<Pagination page={3} totalPages={3} total={52} onPageChange={() => undefined} />);
    expect(screen.getByRole('button', { name: /Next/ })).toBeDisabled();
  });
});

describe('Tooltip', () => {
  it('describes the trigger, shows on focus and hides on Escape', async () => {
    const user = userEvent.setup();
    render(
      <Tooltip content="Export as CSV">
        <button>Export</button>
      </Tooltip>,
    );
    const button = screen.getByRole('button', { name: 'Export' });
    const tooltip = screen.getByRole('tooltip', { hidden: true });

    expect(button).toHaveAccessibleDescription('Export as CSV');
    expect(tooltip).toHaveAttribute('data-open', 'false');

    await user.tab();
    expect(tooltip).toHaveAttribute('data-open', 'true');
    await user.keyboard('{Escape}');
    expect(tooltip).toHaveAttribute('data-open', 'false');
  });
});

describe('ProgressBar and Avatar', () => {
  it('exposes clamped progress values to assistive technology', () => {
    render(<ProgressBar label="Budget used" value={150} max={100} />);
    const bar = screen.getByRole('progressbar', { name: 'Budget used' });

    expect(bar).toHaveAttribute('aria-valuenow', '100');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
  });

  it('gives the same name the same colour every time', () => {
    expect(colorIndexFor('Asha Rao')).toBe(colorIndexFor('Asha Rao'));
    render(<Avatar name="Asha Rao" />);
    expect(screen.getByRole('img', { name: 'Asha Rao' })).toHaveTextContent('AR');
  });
});
