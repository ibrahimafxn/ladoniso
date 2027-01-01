import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Facility,
  FacilityDocument,
  EtatLocal,
  TypeLocal,
  NiveauUrgenceInfrastructure,
  UsageLocal,
} from './facility.schema';
import { CreateFacilityDto } from './dto/create-facility.dto';
import { School, SchoolDocument } from '../schools/school.schema';

@Injectable()
export class FacilityService {
  constructor(
    @InjectModel(Facility.name)
    private readonly facilityModel: Model<FacilityDocument>,
    @InjectModel(School.name)
    private readonly schoolModel: Model<SchoolDocument>,
  ) {}

  // Un niveau explicite prime sur la case historique, y compris à la résolution.
  private urgence(dto: Partial<CreateFacilityDto>) {
    const niveauUrgence =
      dto.niveauUrgence ??
      (dto.besoinUrgent
        ? NiveauUrgenceInfrastructure.URGENT
        : NiveauUrgenceInfrastructure.NORMAL);
    return {
      niveauUrgence,
      besoinUrgent: ['urgent', 'critique'].includes(niveauUrgence),
    };
  }

  async create(
    ecoleId: string,
    dto: CreateFacilityDto,
  ): Promise<FacilityDocument> {
    const equipementsDetails =
      dto.equipementsDetails ??
      this.detailsFromLegacyEquipment(dto.equipements);
    return this.facilityModel.create({
      ...dto,
      ecoleId: new Types.ObjectId(ecoleId),
      etat: dto.etat ?? EtatLocal.BON,
      usage: dto.usage ?? this.inferUsage(dto.type),
      equipements: equipementsDetails.map((item) => item.nom),
      equipementsDetails,
      ...this.urgence(dto),
      photosJustificatives: dto.photosJustificatives ?? [],
    });
  }

  async findAll(ecoleId: string): Promise<FacilityDocument[]> {
    return this.facilityModel
      .find({ ecoleId: new Types.ObjectId(ecoleId), actif: true })
      .lean()
      .exec() as unknown as FacilityDocument[];
  }

  async update(
    ecoleId: string,
    id: string,
    dto: Partial<CreateFacilityDto>,
  ): Promise<FacilityDocument> {
    const equipementsDetails =
      dto.equipementsDetails ??
      (dto.equipements
        ? this.detailsFromLegacyEquipment(dto.equipements)
        : undefined);
    const patch = {
      ...dto,
      ...(dto.site?.trim() &&
      dto.capacite &&
      dto.superficie &&
      dto.etat &&
      dto.sousType
        ? { aCompleter: false }
        : {}),
      ...(dto.niveauUrgence !== undefined || dto.besoinUrgent !== undefined
        ? this.urgence(dto)
        : {}),
      ...(equipementsDetails
        ? {
            equipementsDetails,
            equipements: equipementsDetails.map((item) => item.nom),
          }
        : {}),
    };

    const doc = await this.facilityModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
        ...(dto.type && dto.type !== TypeLocal.SALLE_CLASSE
          ? { classeCle: null }
          : {}),
      },
      { $set: patch },
      { returnDocument: 'after', runValidators: true },
    );
    if (!doc) throw new NotFoundException('Local introuvable');
    return doc;
  }

  async remove(ecoleId: string, id: string): Promise<void> {
    const res = await this.facilityModel.updateOne(
      {
        _id: new Types.ObjectId(id),
        ecoleId: new Types.ObjectId(ecoleId),
        actif: true,
      },
      { $set: { actif: false } },
    );
    if (res.matchedCount === 0)
      throw new NotFoundException('Local introuvable');
  }

  async findAllRaw(ecoleId: string): Promise<FacilityDocument[]> {
    return this.facilityModel
      .find({ ecoleId: new Types.ObjectId(ecoleId), actif: true })
      .lean()
      .exec() as unknown as FacilityDocument[];
  }

  async getNationalSummary(regionDrena?: string) {
    const schoolFilter: Record<string, unknown> = {};
    if (regionDrena) schoolFilter.regionDrena = regionDrena;
    const schools = await this.schoolModel
      .find(schoolFilter)
      .select('_id nom ville regionDrena codeIepp')
      .lean()
      .exec();
    const schoolIds = schools.map((s) => s._id);
    if (schoolIds.length === 0) {
      return {
        totalEcoles: 0,
        totalLocaux: 0,
        parEtat: {},
        urgences: [],
        ecoles: [],
      };
    }

    const facilities = await this.facilityModel
      .find({ ecoleId: { $in: schoolIds }, actif: true })
      .lean()
      .exec();
    const bySchool = new Map<string, typeof facilities>();
    for (const item of facilities) {
      const key = item.ecoleId.toString();
      bySchool.set(key, [...(bySchool.get(key) ?? []), item]);
    }

    const parEtat = facilities.reduce<Record<string, number>>((acc, item) => {
      const etat = item.aCompleter ? 'non_renseigne' : item.etat;
      acc[etat] = (acc[etat] ?? 0) + 1;
      return acc;
    }, {});
    const urgences = facilities
      .filter(
        (item) =>
          item.besoinUrgent ||
          ['urgent', 'critique'].includes(item.niveauUrgence),
      )
      .map((item) => ({
        facilityId: item._id.toString(),
        ecoleId: item.ecoleId.toString(),
        nom: item.nom,
        type: item.type,
        etat: item.etat,
        niveauUrgence: item.niveauUrgence,
      }));

    return {
      totalEcoles: schools.length,
      totalLocaux: facilities.length,
      parEtat,
      urgences,
      ecoles: schools
        .map((school) => {
          const items = bySchool.get(school._id.toString()) ?? [];
          return {
            ecoleId: school._id.toString(),
            nom: school.nom,
            ville: school.ville,
            regionDrena: school.regionDrena ?? null,
            codeIepp: school.codeIepp ?? null,
            totalLocaux: items.length,
            classes: items.filter(
              (item) => item.type === TypeLocal.SALLE_CLASSE,
            ).length,
            capacite: items.reduce(
              (sum, item) => sum + (item.capacite ?? 0),
              0,
            ),
            degrade: items.filter((item) => item.etat === 'degrade').length,
            urgents: items.filter(
              (item) =>
                item.besoinUrgent ||
                ['urgent', 'critique'].includes(item.niveauUrgence),
            ).length,
          };
        })
        .sort((a, b) => b.urgents - a.urgents || b.degrade - a.degrade),
    };
  }

  private inferUsage(type: TypeLocal): UsageLocal {
    if (
      type === TypeLocal.SALLE_CLASSE ||
      type === TypeLocal.BIBLIOTHEQUE ||
      type === TypeLocal.SALLE_SPORT
    ) {
      return UsageLocal.PEDAGOGIQUE;
    }
    if (type === TypeLocal.BUREAU) {
      return UsageLocal.ADMINISTRATIF;
    }
    if (type === TypeLocal.BLOC_SANITAIRE) {
      return UsageLocal.SANITAIRE;
    }
    return UsageLocal.AUTRE;
  }

  private detailsFromLegacyEquipment(equipements?: string[]) {
    return (equipements ?? [])
      .filter((nom) => nom.trim().length > 0)
      .map((nom) => ({ nom: nom.trim(), quantite: 1, etat: EtatLocal.BON }));
  }
}
