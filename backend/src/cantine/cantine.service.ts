import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ActionHistoriqueCantine,
  CantineMenu,
  CantineMenuDocument,
  CantineMenuHistorique,
  StatutCantineMenu,
} from './cantine.schema';
import { CreateCantineMenuDto } from './dto/create-cantine-menu.dto';
import { UpdateCantineMenuDto } from './dto/update-cantine-menu.dto';

export interface JwtUserLike {
  userId: string;
  email?: string;
  roles?: string[];
}

export interface CantineHistoriqueItem {
  _id?: string;
  menuId: string;
  dateMenu: string;
  titre: string;
  action: ActionHistoriqueCantine;
  at: Date;
  auteurId: string | null;
  auteurEmail: string | null;
  resume: string | null;
  snapshot: Record<string, unknown> | null;
  statut: StatutCantineMenu;
}

@Injectable()
export class CantineService {
  constructor(
    @InjectModel(CantineMenu.name)
    private readonly model: Model<CantineMenuDocument>,
  ) {}

  async list(
    ecoleId: string,
    opts?: {
      dateDebut?: string;
      dateFin?: string;
      statut?: StatutCantineMenu;
      q?: string;
    },
  ) {
    const query: Record<string, unknown> = {
      ecoleId: new Types.ObjectId(ecoleId),
      actif: true,
    };

    if (opts?.dateDebut || opts?.dateFin) {
      query.date = {
        ...(opts.dateDebut ? { $gte: opts.dateDebut } : {}),
        ...(opts.dateFin ? { $lte: opts.dateFin } : {}),
      };
    }

    if (opts?.statut) {
      query.statut = opts.statut;
    }

    if (opts?.q?.trim()) {
      const regex = new RegExp(this.escapeRegex(opts.q.trim()), 'i');
      query.$or = [
        { titre: regex },
        { platPrincipal: regex },
        { accompagnement: regex },
        { dessert: regex },
        { boisson: regex },
        { notes: regex },
        { menuCantine: regex },
      ];
    }

    return this.model
      .find(query)
      .sort({ date: -1, updatedAt: -1 })
      .lean()
      .exec();
  }

  async getById(ecoleId: string, id: string) {
    this.assertObjectId(id, 'Menu cantine introuvable');
    const doc = await this.model
      .findOne({
        _id: new Types.ObjectId(id),
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
      })
      .lean()
      .exec();

    if (!doc) throw new NotFoundException('Menu cantine introuvable');
    return doc;
  }

  async historique(
    ecoleId: string,
    opts?: { dateDebut?: string; dateFin?: string; limit?: number },
  ) {
    const docs = await this.model
      .find({ ecoleId: new Types.ObjectId(ecoleId) })
      .sort({ date: -1, updatedAt: -1 })
      .lean()
      .exec();

    let items = docs.flatMap((doc) =>
      (doc.historique ?? []).map((event: CantineMenuHistorique) => ({
        menuId: String(doc._id),
        dateMenu: String(doc.date),
        titre: String(doc.titre),
        action: event.action,
        at: new Date(event.at),
        auteurId: event.auteurId ?? null,
        auteurEmail: event.auteurEmail ?? null,
        resume: event.resume ?? null,
        snapshot: event.snapshot ?? null,
        statut: doc.statut,
      })),
    );

    if (opts?.dateDebut) {
      items = items.filter((item) => item.dateMenu >= opts.dateDebut!);
    }
    if (opts?.dateFin) {
      items = items.filter((item) => item.dateMenu <= opts.dateFin!);
    }

    items.sort((a, b) => b.at.getTime() - a.at.getTime());
    return opts?.limit ? items.slice(0, opts.limit) : items;
  }

  async create(ecoleId: string, user: JwtUserLike, dto: CreateCantineMenuDto) {
    const date = this.normalizeDate(dto.date);
    const existing = await this.model
      .findOne({ ecoleId: new Types.ObjectId(ecoleId), date })
      .lean()
      .exec();
    if (existing) {
      throw new BadRequestException('Un menu existe déjà pour cette date.');
    }

    const payload = this.normalizePayload(dto);
    const historique = this.makeHistoryEntry(
      ActionHistoriqueCantine.CREATE,
      user,
      payload,
      `Création du menu du ${date}`,
    );

    return this.model.create({
      ecoleId: new Types.ObjectId(ecoleId),
      ...payload,
      actif: true,
      historique: [historique],
    });
  }

  async update(
    ecoleId: string,
    id: string,
    user: JwtUserLike,
    dto: UpdateCantineMenuDto,
  ) {
    this.assertObjectId(id, 'Menu cantine introuvable');
    const current = await this.model
      .findOne({
        _id: new Types.ObjectId(id),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .exec();
    if (!current) throw new NotFoundException('Menu cantine introuvable');
    if (!current.actif) throw new NotFoundException('Menu cantine archivé');

    const before = this.snapshot(current);
    const patch = this.normalizePatch(dto);
    if (patch.date && patch.date !== current.date) {
      const duplicate = await this.model
        .findOne({
          ecoleId: new Types.ObjectId(ecoleId),
          date: patch.date,
          _id: { $ne: new Types.ObjectId(id) },
        })
        .lean()
        .exec();
      if (duplicate) {
        throw new BadRequestException('Un menu existe déjà pour cette date.');
      }
    }

    Object.assign(current, patch);
    current.historique.push(
      this.makeHistoryEntry(
        ActionHistoriqueCantine.UPDATE,
        user,
        this.snapshot(current),
        `Modification du menu ${current.titre} (${current.date})`,
        before,
      ),
    );

    await current.save();
    return current;
  }

  async remove(ecoleId: string, id: string, user: JwtUserLike) {
    this.assertObjectId(id, 'Menu cantine introuvable');
    const current = await this.model
      .findOne({
        _id: new Types.ObjectId(id),
        ecoleId: new Types.ObjectId(ecoleId),
      })
      .exec();
    if (!current) throw new NotFoundException('Menu cantine introuvable');
    if (!current.actif) return current;

    current.actif = false;
    current.statut = StatutCantineMenu.ARCHIVE;
    current.historique.push(
      this.makeHistoryEntry(
        ActionHistoriqueCantine.DELETE,
        user,
        this.snapshot(current),
        `Archivage du menu ${current.titre} (${current.date})`,
      ),
    );
    await current.save();
    return current;
  }

  private normalizePayload(dto: CreateCantineMenuDto) {
    return {
      date: this.normalizeDate(dto.date),
      titre: dto.titre.trim(),
      statut: dto.statut ?? StatutCantineMenu.BROUILLON,
      menuCantine: this.normalizeStrings(dto.menuCantine ?? []),
      platPrincipal: dto.platPrincipal?.trim() || null,
      accompagnement: dto.accompagnement?.trim() || null,
      dessert: dto.dessert?.trim() || null,
      boisson: dto.boisson?.trim() || null,
      allergenes: this.normalizeStrings(dto.allergenes ?? []),
      nutritionScore: dto.nutritionScore ?? 0,
      portions: dto.portions ?? null,
      notes: dto.notes?.trim() || null,
    };
  }

  private normalizePatch(dto: UpdateCantineMenuDto) {
    const patch: Record<string, unknown> = {};
    if (dto.date !== undefined) patch.date = this.normalizeDate(dto.date);
    if (dto.titre !== undefined) patch.titre = dto.titre.trim();
    if (dto.statut !== undefined) patch.statut = dto.statut;
    if (dto.menuCantine !== undefined)
      patch.menuCantine = this.normalizeStrings(dto.menuCantine);
    if (dto.platPrincipal !== undefined)
      patch.platPrincipal = dto.platPrincipal?.trim() || null;
    if (dto.accompagnement !== undefined)
      patch.accompagnement = dto.accompagnement?.trim() || null;
    if (dto.dessert !== undefined) patch.dessert = dto.dessert?.trim() || null;
    if (dto.boisson !== undefined) patch.boisson = dto.boisson?.trim() || null;
    if (dto.allergenes !== undefined)
      patch.allergenes = this.normalizeStrings(dto.allergenes);
    if (dto.nutritionScore !== undefined)
      patch.nutritionScore = dto.nutritionScore;
    if (dto.portions !== undefined) patch.portions = dto.portions;
    if (dto.notes !== undefined) patch.notes = dto.notes?.trim() || null;
    return patch;
  }

  private normalizeStrings(values: string[]): string[] {
    return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
  }

  private normalizeDate(value: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      throw new BadRequestException('La date doit être au format YYYY-MM-DD.');
    }
    return value;
  }

  private makeHistoryEntry(
    action: ActionHistoriqueCantine,
    user: JwtUserLike,
    snapshot: Record<string, unknown>,
    resume: string,
    before?: Record<string, unknown>,
  ) {
    return {
      action,
      at: new Date(),
      auteurId: user.userId ?? null,
      auteurEmail: user.email ?? null,
      resume,
      snapshot: {
        snapshot,
        before: before ?? null,
      },
    };
  }

  private snapshot(doc: CantineMenuDocument) {
    return {
      date: doc.date,
      titre: doc.titre,
      statut: doc.statut,
      menuCantine: doc.menuCantine,
      platPrincipal: doc.platPrincipal,
      accompagnement: doc.accompagnement,
      dessert: doc.dessert,
      boisson: doc.boisson,
      allergenes: doc.allergenes,
      nutritionScore: doc.nutritionScore,
      portions: doc.portions,
      notes: doc.notes,
      actif: doc.actif,
    };
  }

  private escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private assertObjectId(id: string, message: string): void {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException(message);
  }
}
