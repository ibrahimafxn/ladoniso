import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Drena, DrenaDocument } from './drena.schema';
import { Iepp, IeppDocument } from './iepp.schema';

export interface CreateDrenaInput {
  code: string;
  nom: string;
  villeSiege?: string | null;
  territoireAdministratif?: string | null;
}

export interface CreateIeppInput {
  code: string;
  nom: string;
  drenaId: string;
}

@Injectable()
export class ReferentielTerritorialService {
  constructor(
    @InjectModel(Drena.name) private drenaModel: Model<DrenaDocument>,
    @InjectModel(Iepp.name) private ieppModel: Model<IeppDocument>,
  ) {}

  // ── DRENA ──────────────────────────────────────────────────────────────────
  listDrena() {
    return this.drenaModel.find({}).sort({ nom: 1 }).lean().exec();
  }

  async createDrena(dto: CreateDrenaInput) {
    const exists = await this.drenaModel.findOne({ code: dto.code });
    if (exists)
      throw new ConflictException('Une DRENA existe déjà avec ce code.');
    return this.drenaModel.create({
      code: dto.code.trim(),
      nom: dto.nom.trim(),
      villeSiege: dto.villeSiege ?? null,
      territoireAdministratif: dto.territoireAdministratif ?? null,
    });
  }

  async updateDrena(
    id: string,
    patch: Partial<CreateDrenaInput> & { actif?: boolean },
  ) {
    const drena = await this.drenaModel.findById(id);
    if (!drena) throw new NotFoundException('DRENA introuvable.');
    const set: Record<string, unknown> = {};
    if (patch.code !== undefined) set.code = patch.code.trim();
    if (patch.nom !== undefined) set.nom = patch.nom.trim();
    if (patch.villeSiege !== undefined) set.villeSiege = patch.villeSiege;
    if (patch.territoireAdministratif !== undefined)
      set.territoireAdministratif = patch.territoireAdministratif;
    if (patch.actif !== undefined) set.actif = patch.actif;
    return this.drenaModel
      .findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after' })
      .lean()
      .exec();
  }

  async deleteDrena(id: string) {
    const nbIepp = await this.ieppModel.countDocuments({
      drenaId: new Types.ObjectId(id),
      actif: true,
    });
    if (nbIepp > 0) {
      throw new BadRequestException(
        `Cette DRENA compte ${nbIepp} IEPP rattaché(s) — désactivez-les d'abord.`,
      );
    }
    const res = await this.drenaModel.findByIdAndUpdate(
      id,
      { $set: { actif: false } },
      { returnDocument: 'after' },
    );
    if (!res) throw new NotFoundException('DRENA introuvable.');
    return { message: 'DRENA supprimée.' };
  }

  // ── IEPP ───────────────────────────────────────────────────────────────────
  /** Liste les IEPP, optionnellement filtrés par DRENA. */
  listIepp(drenaId?: string) {
    const filter = drenaId ? { drenaId: new Types.ObjectId(drenaId) } : {};
    return this.ieppModel.find(filter).sort({ nom: 1 }).lean().exec();
  }

  async createIepp(dto: CreateIeppInput) {
    const drena = await this.drenaModel.findById(dto.drenaId);
    if (!drena || drena.actif === false)
      throw new BadRequestException(
        'DRENA de rattachement introuvable ou inactive.',
      );
    const exists = await this.ieppModel.findOne({ code: dto.code });
    if (exists)
      throw new ConflictException('Un IEPP existe déjà avec ce code.');
    return this.ieppModel.create({
      code: dto.code.trim(),
      nom: dto.nom.trim(),
      drenaId: new Types.ObjectId(dto.drenaId),
    });
  }

  async updateIepp(
    id: string,
    patch: Partial<CreateIeppInput> & { actif?: boolean },
  ) {
    const iepp = await this.ieppModel.findById(id);
    if (!iepp) throw new NotFoundException('IEPP introuvable.');
    const set: Record<string, unknown> = {};
    if (patch.code !== undefined) set.code = patch.code.trim();
    if (patch.nom !== undefined) set.nom = patch.nom.trim();
    if (patch.actif !== undefined) set.actif = patch.actif;
    if (patch.drenaId !== undefined) {
      const drena = await this.drenaModel.findById(patch.drenaId);
      if (!drena)
        throw new BadRequestException('DRENA de rattachement introuvable.');
      set.drenaId = new Types.ObjectId(patch.drenaId);
    }
    return this.ieppModel
      .findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after' })
      .lean()
      .exec();
  }

  async deleteIepp(id: string) {
    const res = await this.ieppModel.findByIdAndUpdate(
      id,
      { $set: { actif: false } },
      { returnDocument: 'after' },
    );
    if (!res) throw new NotFoundException('IEPP introuvable.');
    return { message: 'IEPP supprimé.' };
  }

  /**
   * Résout un IEPP en couple (codeIepp, nomDrena) — utilisé à la création
   * d'une école pour dénormaliser de façon cohérente les deux champs.
   */
  async resoudreRattachement(
    ieppId: string,
  ): Promise<{ codeIepp: string; regionDrena: string; drenaId: string }> {
    const iepp = await this.ieppModel.findById(ieppId).lean();
    if (!iepp || iepp.actif === false)
      throw new BadRequestException('IEPP introuvable ou inactif.');
    const drena = await this.drenaModel
      .findById((iepp as { drenaId: Types.ObjectId }).drenaId)
      .lean();
    if (!drena || drena.actif === false)
      throw new BadRequestException(
        'DRENA de rattachement introuvable ou inactive.',
      );
    return {
      drenaId: drena._id.toString(),
      codeIepp: (iepp as { code: string }).code,
      regionDrena: (drena as { nom: string }).nom,
    };
  }

  async resoudreDrena(
    id: string,
  ): Promise<{ drenaId: string; regionDrena: string }> {
    const drena = await this.drenaModel.findById(id).lean();
    if (!drena || !drena.actif)
      throw new BadRequestException('DRENA introuvable ou inactive');
    return { drenaId: drena._id.toString(), regionDrena: drena.nom };
  }

  /** Arbre complet DRENA → IEPP, pour les dropdowns en cascade. */
  async getArborescence() {
    const [drenas, iepps] = await Promise.all([
      this.drenaModel.find({ actif: true }).sort({ nom: 1 }).lean(),
      this.ieppModel.find({ actif: true }).sort({ nom: 1 }).lean(),
    ]);
    return drenas.map((d) => ({
      ...d,
      iepps: iepps.filter(
        (i) =>
          (i as { drenaId: Types.ObjectId }).drenaId.toString() ===
          (d as { _id: Types.ObjectId })._id.toString(),
      ),
    }));
  }
}
