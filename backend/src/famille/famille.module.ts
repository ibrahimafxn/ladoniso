import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FamilleService } from './famille.service';
import { EnseignantsImportService } from './enseignants-import.service';
import {
  FamilleController,
  AllParentsController,
  UsersListController,
} from './famille.controller';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { User, UserSchema } from '../auth/user.schema';
import { CryptoModule } from '../crypto/crypto.module';
import { LogsModule } from '../logs/logs.module';
import { UploadModule } from '../upload/upload.module';
import { ElevesModule } from '../eleves/eleves.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: User.name, schema: UserSchema },
    ]),
    CryptoModule,
    LogsModule,
    UploadModule,
    ElevesModule,
    forwardRef(() => AuthModule),
  ],
  providers: [FamilleService, EnseignantsImportService],
  exports: [FamilleService],
  controllers: [FamilleController, AllParentsController, UsersListController],
})
export class FamilleModule {}
