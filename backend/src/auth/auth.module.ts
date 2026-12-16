import { ResponsablesLiesModule } from '../famille/responsables-lies.module';
import { TenantAccountIndexService } from './tenant-account-index.service';
import { CryptoModule } from '../crypto/crypto.module';
import { MfaSecurityService } from './mfa-security.service';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { SupervisionAccountService } from './supervision-account.service';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { RolesGuard } from './guards/roles.guard';
import { MfaGuard } from './guards/mfa.guard';
import { TenantGuard } from './guards/tenant.guard';
import { TokenBlocklistService } from './token-blocklist.service';
import { User, UserSchema } from './user.schema';
import { AdminModule } from '../admin/admin.module';
import { LogsModule } from '../logs/logs.module';
import { School, SchoolSchema } from '../schools/school.schema';

@Module({
  imports: [
    ResponsablesLiesModule,
    PassportModule,
    CryptoModule,
    AdminModule,
    LogsModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: School.name, schema: SchoolSchema },
    ]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '8h' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    TenantAccountIndexService,
    SupervisionAccountService,
    AuthService,
    MfaSecurityService,
    JwtStrategy,
    RolesGuard,
    MfaGuard,
    TenantGuard,
    TokenBlocklistService,
  ],
  exports: [
    JwtStrategy,
    AuthService,
    JwtModule,
    RolesGuard,
    MfaGuard,
    TenantGuard,
    TokenBlocklistService,
  ],
})
export class AuthModule {}
