import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import {
  OfflineOperation,
  OfflineOperationSchema,
} from './offline-operation.schema';
import { OfflineOperationsService } from './offline-operations.service';
import {
  OfflineMultipartOperationsInterceptor,
  OfflineOperationsInterceptor,
} from './offline-operations.interceptor';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: OfflineOperation.name, schema: OfflineOperationSchema },
    ]),
  ],
  exports: [OfflineOperationsService, OfflineMultipartOperationsInterceptor],
  providers: [
    OfflineOperationsService,
    OfflineMultipartOperationsInterceptor,
    { provide: APP_INTERCEPTOR, useClass: OfflineOperationsInterceptor },
  ],
})
export class OfflineOperationsModule {}
