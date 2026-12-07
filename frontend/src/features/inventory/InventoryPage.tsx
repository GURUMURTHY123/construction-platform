import { Tabs, PageHeader } from '@/components/ui';
import { usePageTitle } from '@/components/layout/page-title';
import { useSearchParams } from 'react-router-dom';
import { MaterialRequestsPanel, REQUEST_FILTER_KEYS } from './components/MaterialRequestsPanel';
import { MaterialsTab } from './components/MaterialsTab';
import { useUrlListState } from '@/lib/url-state';

const TABS = ['materials', 'requests'] as const;
type TabId = (typeof TABS)[number];

function RequestsTab() {
  const state = useUrlListState(REQUEST_FILTER_KEYS);
  return <MaterialRequestsPanel state={state} />;
}

export default function InventoryPage() {
  usePageTitle('Inventory');
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab: TabId = TABS.find((id) => id === requested) ?? 'materials';

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Track stock across your sites and follow every material request from ask to delivery."
      />
      <Tabs
        label="Inventory sections"
        value={tab}
        // Switching tabs starts the other list from a clean slate, so filters never leak across.
        onChange={(id) => setParams(id === 'materials' ? {} : { tab: id })}
        items={[
          { id: 'materials', label: 'Materials', content: <MaterialsTab /> },
          { id: 'requests', label: 'Requests', content: <RequestsTab /> },
        ]}
      />
    </>
  );
}
