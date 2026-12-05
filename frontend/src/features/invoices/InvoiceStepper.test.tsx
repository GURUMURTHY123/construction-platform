import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { InvoiceStepper, stepsFor } from './components/InvoiceStepper';

describe('stepsFor', () => {
  it('follows draft, submitted, approved, paid for a healthy invoice', () => {
    expect(stepsFor('APPROVED')).toEqual(['DRAFT', 'SUBMITTED', 'APPROVED', 'PAID']);
  });

  it('ends at rejected for a rejected invoice', () => {
    expect(stepsFor('REJECTED')).toEqual(['DRAFT', 'SUBMITTED', 'REJECTED']);
  });
});

describe('InvoiceStepper', () => {
  it('marks the current step and names the status for screen readers', () => {
    render(<InvoiceStepper status="SUBMITTED" />);

    const list = screen.getByRole('list', { name: 'Invoice progress: Submitted' });
    const current = within(list).getByText('Submitted').closest('li');
    expect(current).toHaveAttribute('aria-current', 'step');
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
  });

  it('shows a rejected invoice with Rejected instead of Approved and Paid', () => {
    render(<InvoiceStepper status="REJECTED" />);

    expect(screen.getByText('Rejected')).toBeInTheDocument();
    expect(screen.queryByText('Approved')).not.toBeInTheDocument();
    expect(screen.queryByText('Paid')).not.toBeInTheDocument();
  });
});
