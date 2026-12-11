import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { compare, hash } from 'bcryptjs';
import { User, UserDocument } from './user.schema';
import { Role } from '../common/enums/roles.enum';
import { TokenBlocklistService } from './token-blocklist.service';

/** Opt-in de l'opérateur : synchronise uniquement un compte plateforme. */
@Injectable()
export class SupervisionAccountService implements OnApplicationBootstrap {
  constructor(
    private readonly config: ConfigService,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    private readonly blocklist: TokenBlocklistService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.get('SUPERVISION_ENV_ACCOUNT_ENABLED') !== 'true') return;
    const email = this.config
      .get<string>('SUPERVISION_EMAIL')
      ?.trim()
      .toLowerCase();
    const password = this.config.get<string>('SUPERVISION_PASSWORD');
    if (
      !email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !password ||
      password.length < 16 ||
      Buffer.byteLength(password) > 72
    ) {
      throw new Error(
        'Identifiants supervision invalides : email et mot de passe de 16 caractères minimum requis (72 octets maximum).',
      );
    }
    const user = await this.users.findOne({ email, ecoleId: null }).exec();
    if (!user) {
      await this.users.create({
        email,
        passwordHash: await hash(password, 12),
        roles: [Role.SUPER_ADMIN],
        ecoleId: null,
        nom: 'Supervision',
        prenom: 'DONISO',
        mustChangePassword: false,
      });
      return;
    }
    // Ne jamais promouvoir implicitement un compte métier existant.
    if (
      user.ecoleId ||
      user.roles.length !== 1 ||
      user.roles[0] !== Role.SUPER_ADMIN
    )
      throw new Error(
        'SUPERVISION_EMAIL appartient à un compte non exclusivement SUPER_ADMIN plateforme.',
      );
    if (await compare(password, user.passwordHash)) return;
    // En cas d'échec de révocation, conserver l'ancien mot de passe.
    await this.blocklist.revokeAllForUser(user._id.toString());
    user.passwordHash = await hash(password, 12);
    user.mustChangePassword = false;
    await user.save();
  }
}
