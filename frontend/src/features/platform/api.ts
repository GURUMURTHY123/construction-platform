import { useQuery } from '@tanstack/react-query';
import type { PlatformOverviewDto } from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

export function usePlatformOverview() {
  return useQuery({
    queryKey: qk.platform.overview,
    queryFn: ({ signal }) => api.get<PlatformOverviewDto>('/platform/overview', { signal }),
  });
}
