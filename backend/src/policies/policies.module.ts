import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PoliciesController } from './policies.controller';
import { PoliciesService } from './policies.service';
import { PolicyDocument, PolicyDocumentSchema } from './policy-document.schema';
import {
  PolicyAcceptance,
  PolicyAcceptanceSchema,
} from './policy-acceptance.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PolicyDocument.name, schema: PolicyDocumentSchema },
      { name: PolicyAcceptance.name, schema: PolicyAcceptanceSchema },
    ]),
  ],
  controllers: [PoliciesController],
  providers: [PoliciesService],
  exports: [PoliciesService],
})
export class PoliciesModule {}
