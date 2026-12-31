import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Eleve, EleveDocument } from '../eleves/eleve.schema';
import { STUDENT_SCOPE_FIELDS } from '../eleves/student-scope';
import { EleveAccessService } from '../eleves/eleve-access.service';

interface RequestUser {
  userId: string;
  roles: string[];
}

@Injectable()
export class ConsentsService {
  constructor(
    @InjectModel(Eleve.name) private eleveModel: Model<EleveDocument>,
    private eleveAccess: EleveAccessService,
  ) {}

  async getConsentement(eleveId: string, ecoleId: string, user: RequestUser) {
    const eleve = await this.eleveModel
      .findById(eleveId)
      .select(STUDENT_SCOPE_FIELDS + ' consentementImage')
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.eleveAccess.assertScopedAccess(eleve, user, ecoleId);
    return eleve.consentementImage ?? null;
  }

  /**
   * Contrôle d'accès par élève, réutilisé par les routes de consentement.
   *
   * Le cloisonnement par école ne suffit pas ici : un parent ne doit voir
   * que SON enfant, un enseignant que les élèves de ses sections. C'est
   * `EleveAccessService` qui porte cette règle — la réécrire localement
   * l'aurait fait diverger.
   */
  async assertAcces(eleveId: string, ecoleId: string, user: RequestUser) {
    const eleve = await this.eleveModel
      .findById(eleveId)
      .select(STUDENT_SCOPE_FIELDS)
      .lean()
      .exec();
    if (!eleve) throw new NotFoundException('Élève introuvable');
    await this.eleveAccess.assertScopedAccess(eleve, user, ecoleId);
  }
}
