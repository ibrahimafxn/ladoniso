import {
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { CryptoService } from '../crypto/crypto.service';
import { User, UserDocument } from './user.schema';

const PREFIX = 'mfa:v1:';

@Injectable()
export class MfaSecurityService implements OnModuleInit {
  constructor(
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    private readonly crypto: CryptoService,
  ) {}

  protect(userId: string, secret: string): string {
    return PREFIX + this.crypto.encrypt(JSON.stringify({ userId, secret }));
  }

  reveal(userId: string, stored: string): string {
    // Compatibilité pendant la migration conditionnelle des anciens comptes.
    if (!stored.startsWith(PREFIX)) return stored;
    const value: unknown = JSON.parse(
      this.crypto.decrypt(stored.slice(PREFIX.length)),
    );
    if (
      !value ||
      typeof value !== 'object' ||
      !('userId' in value) ||
      !('secret' in value) ||
      value.userId !== userId ||
      typeof value.secret !== 'string'
    )
      throw new UnauthorizedException('Clé MFA non valide pour ce compte');
    return value.secret;
  }

  async onModuleInit(): Promise<void> {
    const cursor = this.users
      .find({
        $or: [
          { mfaSecret: { $type: 'string', $not: /^mfa:v1:/ } },
          { pendingMfaSecret: { $type: 'string', $not: /^mfa:v1:/ } },
        ],
      })
      .select('_id mfaSecret pendingMfaSecret')
      .lean()
      .cursor();
    for await (const user of cursor) {
      for (const field of ['mfaSecret', 'pendingMfaSecret'] as const) {
        const value = user[field];
        if (value && !value.startsWith(PREFIX)) {
          await this.users.updateOne(
            { _id: user._id, [field]: value },
            { $set: { [field]: this.protect(String(user._id), value) } },
          );
        }
      }
    }
  }

  recoveryHash(userId: string, code: string): string {
    return createHash('sha256')
      .update(`${userId}:${code.replace(/-/g, '').toUpperCase()}`)
      .digest('hex');
  }

  newRecoveryCodes(userId: string): { codes: string[]; hashes: string[] } {
    const codes = Array.from({ length: 10 }, () =>
      randomBytes(10).toString('hex').toUpperCase().match(/.{5}/g)!.join('-'),
    );
    return {
      codes,
      hashes: codes.map((code) => this.recoveryHash(userId, code)),
    };
  }

  async consumeRecoveryCode(userId: string, code: string): Promise<void> {
    if (!/^[A-Fa-f0-9]{5}(?:-[A-Fa-f0-9]{5}){3}$/.test(code))
      throw new UnauthorizedException(
        'Code de récupération invalide ou déjà utilisé',
      );
    const hash = this.recoveryHash(userId, code);
    const result = await this.users.updateOne(
      { _id: userId, mfaRecoveryHashes: hash, mfaSecret: { $ne: null } },
      { $pull: { mfaRecoveryHashes: hash } },
    );
    if (result.modifiedCount !== 1)
      throw new UnauthorizedException(
        'Code de récupération invalide ou déjà utilisé',
      );
  }
}
