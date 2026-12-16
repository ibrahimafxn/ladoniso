import { AdminModule } from '../admin/admin.module';
import { Module, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { InvitationsService } from './invitations.service';
import { InvitationsController } from './invitations.controller';
import {
  ParentInvitation,
  ParentInvitationSchema,
} from './parent-invitation.schema';
import { User, UserSchema } from '../auth/user.schema';
import { School, SchoolSchema } from '../schools/school.schema';
import {
  CampagneInscription,
  CampagneInscriptionSchema,
} from '../inscriptions/campagne-inscription.schema';
import { AuthModule } from '../auth/auth.module';
import { MailModule } from '../mail/mail.module';
import { UploadModule } from '../upload/upload.module';
import { CryptoModule } from '../crypto/crypto.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ParentInvitation.name, schema: ParentInvitationSchema },
      { name: User.name, schema: UserSchema },
      { name: School.name, schema: SchoolSchema },
      { name: CampagneInscription.name, schema: CampagneInscriptionSchema },
    ]),
    forwardRef(() => AuthModule),
    MailModule,
    AdminModule,
    CryptoModule,
    UploadModule,
  ],
  providers: [InvitationsService],
  controllers: [InvitationsController],
  exports: [InvitationsService],
})
export class InvitationsModule {}
