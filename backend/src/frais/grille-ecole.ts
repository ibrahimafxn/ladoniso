import { BadRequestException } from '@nestjs/common';
import type { GrilleEcoleDto } from './dto/grille-ecole.dto';
import {
  categorieDepuisNiveau,
  construireGrilleLadonisoMajJuin2026,
  GrilleTarifaireLike,
} from './tarification-ladoniso';
import { NIVEAUX_TARIFAIRES } from './tarification.types';

export function modeleTarifaire(annee: string) {
  try {
    return construireGrilleLadonisoMajJuin2026(annee);
  } catch {
    throw new BadRequestException(
      'Indiquez deux années consécutives, par exemple 2027-2028.',
    );
  }
}

// Le secondaire partage le calendrier scolaire, jamais les montants du primaire.
function calendrier(niveau: GrilleEcoleDto['niveaux'][number]['niveau']) {
  const categorie = categorieDepuisNiveau(niveau);
  return categorie === 'COLLEGE' || categorie === 'LYCEE' ? 'ELEMENTAIRE' : categorie;
}

// Les grilles historiques ont des tarifs par cycle. L’éditeur les décline par
// niveau sans modifier le document auquel les engagements sont rattachés.
export function tarifsParNiveau(
  grille: GrilleTarifaireLike,
): GrilleEcoleDto['niveaux'] {
  return NIVEAUX_TARIFAIRES.flatMap((niveau) => {
    // Un tarif historique par catégorie ne crée pas de niveaux maliens fictifs.
    if (niveau.startsWith('ML_') && !grille.droitsEntree.some(d => d.niveauCode === niveau))
      return [];
    const categorie = categorieDepuisNiveau(niveau);
    const droits = grille.droitsEntree.filter(
      (d) =>
        d.categorie === categorie && (!d.niveauCode || d.niveauCode === niveau),
    );
    if (!droits.length) return [];
    const montant = (type: 'INSCRIPTION' | 'REINSCRIPTION') => {
      const droit =
        droits.find((d) => d.niveauCode === niveau && d.typeDemande === type) ??
        droits.find((d) => !d.niveauCode && d.typeDemande === type);
      if (!droit)
        throw new BadRequestException(`Droits incomplets pour ${niveau}.`);
      return droit.montant;
    };
    return [
      {
        niveau,
        inscription: montant('INSCRIPTION'),
        reinscription: montant('REINSCRIPTION'),
        formules: grille.scolarites
          .filter(
            (s) =>
              s.categorie === categorie &&
              (!s.niveauCode || s.niveauCode === niveau),
          )
          .map((s) => ({
            formule: s.formule,
            juinInscription: s.juinInscription !== false,
            echeances: s.modes.flatMap((m) =>
              m.echeances.map(({ code, montant, dateLimite }) => ({
                code,
                montant,
                dateLimite,
              })),
            ),
          })),
      },
    ];
  });
}

// Le client ne choisit ni la catégorie, ni les périodes couvertes, ni les
// codes comptables. Ils proviennent du même calendrier que le moteur de calcul.
export function construireGrilleEcole(dto: GrilleEcoleDto) {
  const modele = modeleTarifaire(dto.anneeScol);
  const debut = Number(dto.anneeScol.slice(0, 4));
  if (new Set(dto.niveaux.map((n) => n.niveau)).size !== dto.niveaux.length)
    throw new BadRequestException('Chaque niveau doit être unique.');
  const droitsEntree = dto.niveaux.flatMap((n) => {
    const categorie = categorieDepuisNiveau(n.niveau);
    return modele.droitsEntree
      .filter(
        (d) =>
          d.categorie === calendrier(n.niveau) &&
          (!d.niveauCode || d.niveauCode === n.niveau),
      )
      .map((d) => ({
        ...d,
        categorie,
        niveauCode: n.niveau,
        montant:
          d.typeDemande === 'INSCRIPTION' ? n.inscription : n.reinscription,
      }));
  });
  const scolarites = dto.niveaux.flatMap((n) =>
    modele.scolarites
      .filter((s) => s.categorie === calendrier(n.niveau))
      .map((s) => {
        const f = n.formules.find((v) => v.formule === s.formule);
        if (
          !f ||
          f.echeances.length !==
            s.modes.reduce((count, m) => count + m.echeances.length, 0)
        )
          throw new BadRequestException(
            `Formule ou échéances incomplètes pour ${n.niveau}.`,
          );
        const modes = s.modes.map((m) => {
          let derniere = '';
          const echeances = m.echeances.map((e) => {
            const saisie = f.echeances.find((v) => v.code === e.code);
            if (!saisie)
              throw new BadRequestException(
                `Échéance ${e.code} absente pour ${n.niveau}.`,
              );
            const { montant, dateLimite } = saisie;
            const date = new Date(dateLimite + 'T00:00:00Z');
            if (
              !Number.isFinite(date.getTime()) ||
              date.toISOString().slice(0, 10) !== dateLimite ||
              dateLimite < `${debut}-01-01` ||
              dateLimite > `${debut + 1}-12-31`
            )
              throw new BadRequestException(
                `Date invalide pour ${n.niveau} · ${e.code}.`,
              );
            if (e.code !== 'MOIS_JUIN') {
              if (dateLimite < derniere)
                throw new BadRequestException(
                  `Dates à remettre dans l’ordre pour ${n.niveau} · ${e.code}.`,
                );
              derniere = dateLimite;
            }
            const libelle =
              e.code === 'MOIS_JUIN' && !f.juinInscription
                ? 'Mensualité juin'
                : e.libelle;
            return { ...e, libelle, montant, dateLimite };
          });
          return { ...m, echeances };
        });
        return {
          ...s,
          categorie: categorieDepuisNiveau(n.niveau),
          niveauCode: n.niveau,
          juinInscription: f.juinInscription,
          modes,
        };
      }),
  );
  return {
    ...modele,
    droitsEntree,
    scolarites,
    regles: {
      ...modele.regles,
      remiseFratrie: dto.remiseFratrie,
      penaliteRetard: dto.penaliteRetard,
    },
    sourceDocument: {
      nom: 'Grille de l’établissement',
      version: `École ${dto.anneeScol} v${dto.versionBase + 1}`,
      dateMaj: new Date(),
    },
  };
}
