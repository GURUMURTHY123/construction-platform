import type { MaterialRequestDto } from '@site/shared';
import type { MaterialRequest } from './material-requests.repository';

export const toMaterialRequestDto = (r: MaterialRequest): MaterialRequestDto => ({
  id: r.id,
  projectId: r.projectId,
  materialId: r.materialId,
  taskId: r.taskId ?? null,
  materialName: r.materialName,
  materialSku: r.materialSku,
  quantity: r.quantity,
  note: r.note,
  status: r.status,
  requestedBy: r.requestedBy,
  requestedByName: r.requestedByName,
  approvalId: r.approvalId,
  createdAt: r.createdAt.toISOString(),
  decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
  issuedAt: r.issuedAt ? r.issuedAt.toISOString() : null,
});
