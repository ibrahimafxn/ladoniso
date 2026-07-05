import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { CryptoService } from '../crypto/crypto.service';
import { UpdateSanteDto } from './dto/update-sante.dto';
import { SectionAccessService } from '../sections/section-access.service';

@Injectable()
export class SanteService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private crypto: CryptoService,
    private sectionAccess: SectionAccessService,
  ) {}

  async getSante(
    eleveId: string,
    ecoleId: string,
    user: { userId: string; roles: string[] },
  ) {
    const eleve = await this.eleveModel.findById(eleveId).lean().exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (eleve.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    // ENSEIGNANT/ATSEM : la fiche santé n'est lisible que pour les élèves
    // de leurs propres sections.
    const sectionIds = await this.sectionAccess.getSectionIdsForUser(
      user.userId,
      user.roles,
      ecoleId,
    );
    if (sectionIds !== null) {
      const sid = eleve.sectionId?.toString();
      if (!sid || !sectionIds.includes(sid)) {
        throw new ForbiddenException(
          'Accès refusé : élève hors de votre périmètre de section',
        );
      }
    }

    if (!eleve.sante) return null;

    return {
      allergies: this.normalizeSensitiveValue(
        this.crypto.decryptIfPresent(eleve.sante.allergies),
      ),
      pathologies: this.normalizeSensitiveValue(
        this.crypto.decryptIfPresent(eleve.sante.pathologies),
      ),
      traitements: this.normalizeSensitiveValue(
        this.crypto.decryptIfPresent(eleve.sante.traitements),
      ),
      medecinContact: this.normalizeSensitiveValue(
        this.crypto.decryptIfPresent(eleve.sante.medecinContact),
      ),
      updatedAt: eleve.sante.updatedAt,
    };
  }

  async updateSante(eleveId: string, dto: UpdateSanteDto, ecoleId?: string) {
    const eleve = await this.eleveModel.findById(eleveId).exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    if (ecoleId && eleve.ecoleId.toString() !== ecoleId) {
      throw new ForbiddenException('Accès refusé : école non autorisée');
    }

    const allergies = this.normalizeSensitiveValue(dto.allergies);
    const pathologies = this.normalizeSensitiveValue(dto.pathologies);
    const traitements = this.normalizeSensitiveValue(dto.traitements);
    const medecinContact = this.normalizeSensitiveValue(dto.medecinContact);

    eleve.sante = {
      allergies: this.crypto.encryptIfPresent(allergies),
      pathologies: this.crypto.encryptIfPresent(pathologies),
      traitements: this.crypto.encryptIfPresent(traitements),
      medecinContact: this.crypto.encryptIfPresent(medecinContact),
      updatedAt: new Date(),
    };

    await eleve.save();

    return {
      allergies,
      pathologies,
      traitements,
      medecinContact,
      updatedAt: eleve.sante.updatedAt,
    };
  }

  private normalizeSensitiveValue(value?: string | null): string | null {
    const normalized = value?.trim();
    return normalized ? normalized : null;
  }
}
