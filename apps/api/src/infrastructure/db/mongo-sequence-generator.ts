import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import type { SequenceGenerator } from '../../core/ports';

interface CounterDoc {
  organizationId: string;
  key: string;
  seq: number;
}

const counterSchema = new Schema<CounterDoc>({
  organizationId: { type: String, required: true },
  key: { type: String, required: true },
  seq: { type: Number, default: 0 },
});
counterSchema.index({ organizationId: 1, key: 1 }, { unique: true });

const CounterModel: Model<CounterDoc> =
  (mongoose.models.Counter as Model<CounterDoc> | undefined) ??
  mongoose.model<CounterDoc>('Counter', counterSchema);

/**
 * One atomic increment-and-return, so two simultaneous callers can never receive the same number.
 * The upsert is retried once because two first-time callers can race on creating the counter.
 */
export class MongoSequenceGenerator implements SequenceGenerator {
  async next(organizationId: string, key: string): Promise<number> {
    for (let attempt = 0; ; attempt++) {
      try {
        const doc = await CounterModel.findOneAndUpdate(
          { organizationId, key },
          { $inc: { seq: 1 } },
          { upsert: true, new: true },
        ).lean();
        return doc!.seq;
      } catch (error) {
        if ((error as { code?: number }).code === 11000 && attempt < 3) continue;
        throw error;
      }
    }
  }
}
