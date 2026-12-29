import { ValidationPipe } from '@nestjs/common';
import { GrilleEcoleDto } from './dto/grille-ecole.dto';
import {
  construireGrilleEcole,
  modeleTarifaire,
  tarifsParNiveau,
} from './grille-ecole';
import { calculerEcheancierLadoniso } from './tarification-ladoniso';

const modele = modeleTarifaire('2027-2028');
function config(): GrilleEcoleDto {
  return {
    anneeScol: '2027-2028',
    versionBase: 0,
    publier: false,
    niveaux: tarifsParNiveau(modele),
    remiseFratrie: modele.regles.remiseFratrie,
    penaliteRetard: modele.regles.penaliteRetard,
  };
}
describe('Édition des grilles par niveau', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  const valider = (dto: unknown) =>
    pipe.transform(dto, { type: 'body', metatype: GrilleEcoleDto });
  it('conserve les calendriers et montants lors de la conversion de toutes les anciennes formules', async () => {
    const dto = await valider(config());
    const grille = construireGrilleEcole(dto);
    for (const n of config().niveaux)
      for (const f of n.formules)
        for (const planPaiement of [
          'MENSUEL',
          'TRIMESTRIEL',
          'ANNUEL',
        ] as const) {
          const params = {
            anneeScol: dto.anneeScol,
            typeDemande: 'INSCRIPTION' as const,
            niveauCode: n.niveau,
            formule: f.formule,
            planPaiement,
            nombreEnfantsFoyerInscrits: 2,
          };
          expect(calculerEcheancierLadoniso(grille, params)).toEqual(
            calculerEcheancierLadoniso(modele, params),
          );
        }
  });
  it.each([
    ['ML_PRESC_PS', 'PS', 'MATERNELLE'],
    ['ML_FOND1_3A', 'CM2', 'ELEMENTAIRE'],
    ['ML_FOND2_7A', 'CM2', 'COLLEGE'],
    ['ML_LYCEE_10', 'CM2', 'LYCEE'],
  ] as const)('valide, calcule et relit le tarif %s sans créer de niveaux parasites', async (niveau, source, categorie) => {
    const dto = config();
    expect(dto.niveaux.some(n => n.niveau.startsWith('ML_'))).toBe(false);
    const base = dto.niveaux.find(n => n.niveau === source)!;
    dto.niveaux = [{ ...base, niveau, inscription: 54000 }];
    const grille = construireGrilleEcole(await valider(dto));
    expect(tarifsParNiveau(grille)).toEqual(dto.niveaux);
    expect(calculerEcheancierLadoniso(grille, {
      anneeScol: dto.anneeScol, typeDemande: 'INSCRIPTION', niveauCode: niveau,
      formule: base.formules[0].formule, planPaiement: 'ANNUEL', nombreEnfantsFoyerInscrits: 1,
    }).categorie).toBe(categorie);
  });

  it('sépare le secondaire des anciens tarifs et conserve les montants saisis', async () => {
    const dto = config();
    expect(dto.niveaux.some(n => n.niveau === '6e')).toBe(false);
    const base = dto.niveaux.find(n => n.niveau === 'CM2')!;
    dto.niveaux = [
      { ...base, niveau: '6e', inscription: 54000 },
      { ...base, niveau: 'Tle', inscription: 80000 },
    ];
    const grille = construireGrilleEcole(await valider(dto));
    expect(tarifsParNiveau(grille)).toEqual(dto.niveaux);
    expect(grille.scolarites.map(s => s.categorie)).toEqual(['COLLEGE', 'COLLEGE', 'LYCEE', 'LYCEE']);
    const params = {
      anneeScol: dto.anneeScol, typeDemande: 'INSCRIPTION' as const, niveauCode: 'Tle' as const,
      formule: base.formules[0].formule, planPaiement: 'ANNUEL' as const, nombreEnfantsFoyerInscrits: 1,
    };
    expect(() => calculerEcheancierLadoniso(modele, params)).toThrow();
    expect(calculerEcheancierLadoniso(grille, params)).toMatchObject({ categorie: 'LYCEE' });
  });
  it('refuse les doublons, les dates impossibles et les échéances manquantes', () => {
    const dto = config();
    const formule = dto.niveaux[0].formules[0];
    expect(() =>
      construireGrilleEcole({
        ...dto,
        niveaux: [dto.niveaux[0], dto.niveaux[0]],
      }),
    ).toThrow('unique');
    formule.echeances[0].dateLimite = '2028-02-31';
    expect(() => construireGrilleEcole(dto)).toThrow('Date invalide');
    formule.echeances.pop();
    expect(() => construireGrilleEcole(dto)).toThrow('incomplètes');
  });
  it('refuse un montant négatif, une publication implicite et un identifiant école fourni par le client', async () => {
    const dto = config();
    await expect(valider({ ...dto, ecoleId: 'autre' })).rejects.toThrow();
    await expect(valider({ ...dto, publier: undefined })).rejects.toThrow();
    dto.niveaux[0].formules[0].echeances[0].montant = -1;
    await expect(valider(dto)).rejects.toThrow();
  });
});
