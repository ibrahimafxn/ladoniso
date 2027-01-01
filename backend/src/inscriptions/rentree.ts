import { classroomFor } from '../facility/classroom';
import {
  BadRequestException,
  ConflictException,
  HttpException,
} from '@nestjs/common';
import { ClientSession, Model, Types } from 'mongoose';
import type { EleveDocument } from '../eleves/eleve.schema';
import {
  NiveauSection as N,
  NIVEAU_TO_CYCLE,
  SerieLycee,
  SectionDocument,
} from '../sections/section.schema';
import type { DossierScolariteDocument } from './dossier-scolarite.schema';
import {
  ML_NIVEAUX_PAR_CYCLE,
  mlCycleDeNiveau,
} from '../schools/education-profile-ml';
import { cursusCP, NIVEAUX_INSCRIPTION } from '../common/niveaux-scolaires';
import { niveauVersSection } from '../sections/niveau-section';

type Models = {
  eleves: Model<EleveDocument>;
  classes: Model<SectionDocument>;
  dossiers: Model<DossierScolariteDocument>;
};
export type ChoixClasse = (niveau: N) => Promise<string>;

const parcoursML = [
  ...ML_NIVEAUX_PAR_CYCLE.prescolaire,
  ...ML_NIVEAUX_PAR_CYCLE.fondamental_1,
  ...ML_NIVEAUX_PAR_CYCLE.fondamental_2,
  ...ML_NIVEAUX_PAR_CYCLE.secondaire_general,
];

function suivant(source: N, deuxAns: boolean) {
  const positionML = parcoursML.indexOf(source);
  if (positionML >= 0) return parcoursML[positionML + 1];
  const parcours = NIVEAUX_INSCRIPTION.map(niveauVersSection).filter((n) =>
    deuxAns ? n !== N.CP : n !== N.CP1 && n !== N.CP2,
  );
  if (source === N.CP || source === N.CP2) return N.CE1;
  if (source === N.CP1) return N.CP2;
  const i = parcours.indexOf(source);
  return i < 0 ? undefined : parcours[i + 1];
}

function suffixe(index: number): string {
  return (
    (index >= 26 ? suffixe(Math.floor(index / 26) - 1) : '') +
    String.fromCharCode(65 + (index % 26))
  );
}

export async function effectuerRentree(
  models: Models,
  ecoleId: Types.ObjectId,
  anneeScol: string,
  cycles: readonly string[],
  cpDeuxAns: boolean | undefined,
  inscrire: (id: string, choisir: ChoixClasse) => Promise<unknown>,
) {
  const { eleves, classes, dossiers } = models;
  const debut = Number(anneeScol.slice(0, 4));
  const depuis = `${debut - 1}-${debut}`;
  const bilan = {
    depuis,
    anneeScol,
    promus: 0,
    admissions: 0,
    creees: [] as string[],
    aVerifier: 0,
    dossiersBloques: 0,
  };
  const anciennes = await classes.find({ ecoleId, anneeScol: depuis }).lean();
  // Anciennes écoles sans réglage CP explicite : la structure de la rentrée
  // prime sur celle de l'année précédente.
  const cpActuels =
    cpDeuxAns === undefined
      ? await classes.distinct('niveau', {
          ecoleId,
          anneeScol,
          active: true,
          niveau: { $in: [N.CP, N.CP1, N.CP2] },
        })
      : [];
  const deuxAns =
    cpDeuxAns ?? cursusCP(cpActuels, cursusCP(anciennes.map((c) => c.niveau)));
  const ouvert = (niveau: N) =>
    cycles.includes(NIVEAU_TO_CYCLE[niveau]) ||
    cycles.includes(mlCycleDeNiveau(niveau) ?? '');
  const selection = { ecoleId, anneeScol };
  const demandes = await dossiers
    .find({
      ...selection,
      $or: [
        { statut: 'ACCEPTE_SOUS_RESERVE_PAIEMENT' },
        { statut: 'INSCRIT', synchronisationAdmissionRequise: true },
      ],
    })
    .select('_id')
    .sort({ _id: 1 })
    .lean();
  async function repartir(
    niveau: N,
    session: ClientSession,
    nombre: number,
    serie: SerieLycee | null = null,
  ) {
    if (
      !ouvert(niveau) ||
      ([N.PREMIERE, N.TERMINALE].includes(niveau) && !serie)
    )
      throw new BadRequestException('Orientation à préciser par la direction.');
    const options = await classes
      .find({ ...selection, niveau, serie, active: true })
      .sort({ nom: 1 })
      .session(session)
      .lean();
    const effectifs = await eleves
      .aggregate<{
        _id: Types.ObjectId;
        total: number;
      }>([
        {
          $match: {
            ecoleId,
            actif: true,
            sectionId: { $in: options.map((c) => c._id) },
          },
        },
        { $group: { _id: '$sectionId', total: { $sum: 1 } } },
      ])
      .session(session);
    const charges = new Map(effectifs.map((e) => [String(e._id), e.total]));
    const taux = (c: (typeof options)[number]) =>
      (charges.get(String(c._id)) ?? 0) / c.capacite;
    const lots = new Map<
      string,
      { id: Types.ObjectId; nom: string; taille: number }
    >();
    const modele =
      options[0] ??
      anciennes.find((c) => c.niveau === niveau && (c.serie ?? null) === serie);
    let noms: Set<string> | undefined;
    let i = 0;
    for (let restant = nombre; restant > 0; restant--) {
      let libre = options
        .filter((c) => taux(c) < 1)
        .sort((a, b) => taux(a) - taux(b))[0];
      let nom = '';
      if (!libre) {
        noms ??= new Set(
          await classes.distinct('nom', selection).session(session),
        );
        do {
          nom = [niveau, serie, suffixe(i++)].filter(Boolean).join(' ');
        } while (noms.has(nom));
        noms.add(nom);
        const room = await classroomFor(classes.db, session, ecoleId, nom, modele?.capacite);
        const [classe] = await classes.create(
          [
            {
              ...selection,
              localId: room._id,
              niveau,
              serie,
              nom,
              capacite: modele?.capacite ?? 25,
            },
          ],
          { session },
        );
        libre = classe.toObject();
        options.push(libre);
      }
      const cle = String(libre._id);
      charges.set(cle, (charges.get(cle) ?? 0) + 1);
      const lot = lots.get(cle) ?? { id: libre._id, nom, taille: 0 };
      lot.taille++;
      lots.set(cle, lot);
    }
    return [...lots.values()];
  }

  // Les dossiers de l'année ont priorité, y compris les décisions de redoublement.
  for (const d of demandes) {
    try {
      await inscrire(String(d._id), async (niveau) => {
        const [cible] = await classes.db.transaction((session) =>
          repartir(niveau, session, 1),
        );
        if (cible.nom) bilan.creees.push(cible.nom);
        return String(cible.id);
      });
      bilan.admissions++;
    } catch (e) {
      if (!(e instanceof HttpException) || e.getStatus() >= 500) throw e;
      bilan.dossiersBloques++;
    }
  }

  // Une transaction par classe source. Les écritures sur les classes cibles
  // sérialisent la répartition avec les admissions et transferts concurrents.
  for (const source of anciennes) {
    const niveau = suivant(source.niveau, deuxAns);
    const serie = niveau === N.TERMINALE ? (source.serie ?? null) : null;
    const origine = {
      ecoleId,
      $or: [
        { actif: true, sectionId: source._id },
        { actif: false, sectionId: null, sectionAvantCloture: source._id },
      ],
    };
    const resultat = await classes.db.transaction(async (session) => {
      const candidats = await eleves
        .find(origine)
        .select('_id')
        .sort({ _id: 1 })
        .session(session)
        .lean();
      const total = candidats.length;
      if (
        !total ||
        !niveau ||
        !ouvert(niveau) ||
        niveau === N.PREMIERE ||
        (niveau === N.TERMINALE && !serie)
      )
        return { total, lots: [] };
      const ids = candidats.map((c) => c._id);
      const decisions = await dossiers
        .find({
          ...selection,
          $or: [
            { eleveId: { $in: ids } },
            { eleveReinscriptionId: { $in: ids } },
          ],
        })
        .select('eleveId eleveReinscriptionId')
        .session(session)
        .lean();
      const exclus = new Set(
        decisions.flatMap((d) =>
          [d.eleveId, d.eleveReinscriptionId].filter(Boolean).map(String),
        ),
      );
      const admis = ids.filter((id) => !exclus.has(String(id)));
      if (!admis.length) return { total, lots: [] };
      const lots = await repartir(niveau, session, admis.length, serie);
      for (const lot of lots) {
        const verrou = await classes.updateOne(
          { ...selection, _id: lot.id, active: true },
          { $inc: { affectationVersion: 1 } },
          { session },
        );
        if (!verrou.matchedCount)
          throw new ConflictException('Classe modifiée pendant la rentrée.');
        const affectation = await eleves.updateMany(
          { ...origine, _id: { $in: admis.splice(0, lot.taille) } },
          {
            $set: { sectionId: lot.id, actif: true },
            $unset: { sectionAvantCloture: 1 },
          },
          { session },
        );
        if (affectation.matchedCount !== lot.taille)
          throw new ConflictException(
            'Affectation modifiée pendant la rentrée.',
          );
      }
      return { total, lots };
    });
    bilan.aVerifier += resultat.total;
    for (const lot of resultat.lots) {
      bilan.promus += lot.taille;
      bilan.aVerifier -= lot.taille;
      if (lot.nom) bilan.creees.push(lot.nom);
    }
  }
  return bilan;
}
