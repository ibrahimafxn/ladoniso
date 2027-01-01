import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Facility,
  FacilityDocument,
  TypeLocal,
} from '../../facility/facility.schema';

export interface EquipementLocalStatmen {
  nom: string;
  quantite: number;
  etat: string;
}

export interface LigneLocal {
  idLocal: string;
  nom: string;
  type: string;
  sousType: string;
  usage: string;
  superficie: number | null;
  capacite: number | null;
  etat: string;
  equipements: string[];
  equipementsDetails: EquipementLocalStatmen[];
  site: string | null;
  commentaires: string | null;
}

export interface InventaireLocaux {
  lignes: LigneLocal[];
  sallesClasse: number;
  autresLocaux: number;
  totalLocaux: number;
  alertesDegradees: string[];
}

@Injectable()
export class InventaireLocauxBuilder {
  constructor(
    @InjectModel(Facility.name) private facilityModel: Model<FacilityDocument>,
  ) {}

  async build(ecoleId: string): Promise<InventaireLocaux> {
    const facilities = await this.facilityModel
      .find({ ecoleId: new Types.ObjectId(ecoleId), actif: true })
      .lean()
      .exec();

    const lignes: LigneLocal[] = facilities.map((f, index) => ({
      idLocal: String(index + 1).padStart(3, '0'),
      nom: f.nom,
      type: f.type,
      sousType: f.aCompleter ? 'non_renseigne' : f.sousType ?? 'dur',
      usage: f.usage ?? this.usageFromType(f.type),
      superficie: f.superficie,
      capacite: f.capacite,
      etat: f.aCompleter ? 'non_renseigne' : f.etat,
      equipements: f.equipements ?? [],
      equipementsDetails: this.equipementsDetails(f),
      site: f.site ?? null,
      commentaires: f.commentaires ?? null,
    }));

    // Tri : salles de classe en premier
    lignes.sort((a, b) => {
      if (
        a.type === TypeLocal.SALLE_CLASSE &&
        b.type !== TypeLocal.SALLE_CLASSE
      )
        return -1;
      if (
        a.type !== TypeLocal.SALLE_CLASSE &&
        b.type === TypeLocal.SALLE_CLASSE
      )
        return 1;
      return a.nom.localeCompare(b.nom);
    });

    return {
      lignes,
      sallesClasse: facilities.filter((f) => f.type === TypeLocal.SALLE_CLASSE)
        .length,
      autresLocaux: facilities.filter((f) => f.type !== TypeLocal.SALLE_CLASSE)
        .length,
      totalLocaux: facilities.length,
      alertesDegradees: facilities
        .filter((f) => f.etat === 'degrade')
        .map((f) => f.nom),
    };
  }

  private usageFromType(type: string): string {
    if (
      type === TypeLocal.SALLE_CLASSE ||
      type === TypeLocal.BIBLIOTHEQUE ||
      type === TypeLocal.SALLE_SPORT
    ) {
      return 'pedagogique';
    }
    if (type === TypeLocal.BUREAU) return 'administratif';
    if (type === TypeLocal.BLOC_SANITAIRE) return 'sanitaire';
    return 'autre';
  }

  private equipementsDetails(f: FacilityDocument): EquipementLocalStatmen[] {
    const details = (f.equipementsDetails ??
      []) as unknown as EquipementLocalStatmen[];
    if (details.length > 0) {
      return details.map((item) => ({
        nom: item.nom,
        quantite: item.quantite ?? 1,
        etat: item.etat ?? f.etat,
      }));
    }

    return (f.equipements ?? []).map((nom) => ({
      nom,
      quantite: 1,
      etat: f.etat,
    }));
  }
}
