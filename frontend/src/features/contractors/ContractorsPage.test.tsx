import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { makeUser, renderWithProviders } from '@/test/utils';
import ContractorsPage from './ContractorsPage';
import { mockApi, oid } from '@/test/contractor-fixtures';

describe('ContractorsPage', () => {
  it('sends a contractor user straight to their own page, never the company-wide list', async () => {
    const api = mockApi({});
    renderWithProviders(
      <Routes>
        <Route path="/contractors" element={<ContractorsPage />} />
        <Route path="/contractors/:id" element={<p>own detail page</p>} />
      </Routes>,
      { route: '/contractors', user: makeUser('CONTRACTOR', { contractorId: oid(101) }) },
    );

    expect(await screen.findByText('own detail page')).toBeInTheDocument();
    expect(api.to('GET', '/api/v1/contractors')).toHaveLength(0);
  });
});
