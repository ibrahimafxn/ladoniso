import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongoSchema } from 'mongoose';

@Schema({ collection: 'offline_operations', timestamps: true })
export class OfflineOperation {
  @Prop({ required: true }) scope: string;
  @Prop({ required: true }) operationId: string;
  @Prop({ required: true }) fingerprint: string;
  @Prop({ required: true }) state: 'running' | 'completed' | 'uncertain';
  @Prop({ type: MongoSchema.Types.Mixed }) response?: unknown;
  @Prop({ type: Number }) status?: number;
}
export const OfflineOperationSchema =
  SchemaFactory.createForClass(OfflineOperation);
OfflineOperationSchema.index({ scope: 1, operationId: 1 }, { unique: true });
