import { usePageTitle } from '@/components/layout/page-title';
import { useAuth } from '@/features/auth/auth-context';
import { MyInvoices } from './components/MyInvoices';
import { StaffInvoices } from './components/StaffInvoices';

/**
 * One route, two screens. A contractor (user.contractorId is set) manages their own invoices; anyone
 * else with access to the module sees the organisation-wide table. The API enforces the same split.
 */
export default function InvoicesPage() {
  usePageTitle('Invoices');
  const { user } = useAuth();
  return user?.contractorId ? <MyInvoices /> : <StaffInvoices />;
}
