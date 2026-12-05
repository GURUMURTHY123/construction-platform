import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';

export interface AuditLogDoc {
  organizationId: string;
  actorId: string | null;
  actorName: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  projectId: string | null;
  summary: string;
  meta: Array<{ field: string; oldValue: unknown; newValue: unknown }>;
  createdAt: Date;
}

const auditSchema = new Schema<AuditLogDoc>(
  {
    organizationId: { type: String, required: true },
    actorId: { type: String, default: null },
    actorName: { type: String, default: 'System' },
    action: { type: String, required: true },
    resourceType: { type: String, required: true },
    resourceId: { type: String, default: null },
    projectId: { type: String, default: null },
    summary: { type: String, required: true },
    meta: {
      type: [
        {
          _id: false,
          field: String,
          oldValue: Schema.Types.Mixed,
          newValue: Schema.Types.Mixed,
        },
      ],
      default: [],
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditSchema.index({ organizationId: 1, createdAt: -1 });
auditSchema.index({ organizationId: 1, resourceType: 1, resourceId: 1, createdAt: -1 });
auditSchema.index({ organizationId: 1, actorId: 1, createdAt: -1 });
auditSchema.index({ organizationId: 1, projectId: 1, createdAt: -1 });

/** The audit trail is append-only: any attempt to change or remove an entry through Mongoose fails. */
const FORBIDDEN = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
] as const;
auditSchema.pre([...FORBIDDEN], function () {
  throw new Error('The audit log is append-only');
});

export const AuditLogModel: Model<AuditLogDoc> =
  (mongoose.models.AuditLog as Model<AuditLogDoc> | undefined) ??
  mongoose.model<AuditLogDoc>('AuditLog', auditSchema);
