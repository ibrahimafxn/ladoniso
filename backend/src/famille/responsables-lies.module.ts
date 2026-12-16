import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/user.schema';
import { CryptoModule } from '../crypto/crypto.module';
import { Eleve, EleveSchema } from '../eleves/eleve.schema';
import { ResponsablesLiesService } from './responsables-lies.service';

@Module({
  imports: [
    CryptoModule,
    MongooseModule.forFeature([
      { name: Eleve.name, schema: EleveSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [ResponsablesLiesService],
  exports: [ResponsablesLiesService],
})
export class ResponsablesLiesModule {}
