import { Card, CardBody, Skeleton } from '@/components/ui';

/** Four grey chart cards while the first response is on its way. */
export function ChartsSkeleton() {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {[0, 1, 2, 3].map((key) => (
        <Card key={key}>
          <div className="space-y-2 border-b px-5 py-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56 max-w-full" />
          </div>
          <CardBody>
            <Skeleton className="h-60 w-full" />
          </CardBody>
        </Card>
      ))}
    </div>
  );
}
