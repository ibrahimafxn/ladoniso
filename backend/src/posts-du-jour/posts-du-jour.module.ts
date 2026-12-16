import { NotificationsModule } from '../notifications/notifications.module';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PostDuJour, PostDuJourSchema } from './post-du-jour.schema';
import { PostsDuJourService } from './posts-du-jour.service';
import { PostsDuJourController } from './posts-du-jour.controller';
import { UploadModule } from '../upload/upload.module';
import { SectionsModule } from '../sections/sections.module';

@Module({
  imports: [
    NotificationsModule,
    MongooseModule.forFeature([
      { name: PostDuJour.name, schema: PostDuJourSchema },
    ]),
    UploadModule,
    SectionsModule,
  ],
  controllers: [PostsDuJourController],
  providers: [PostsDuJourService],
  exports: [PostsDuJourService],
})
export class PostsDuJourModule {}
