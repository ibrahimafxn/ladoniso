import { DataResidencyService, estConforme } from './data-residency.service';

/**
 * Registre de résidence déclaratif et pur — US-SEC-06. On vérifie la règle
 * de conformité CEDEAO et le calcul de synthèse (détection hors-zone).
 */
describe('DataResidencyService', () => {
  const service = new DataResidencyService();

  it('considère CI et CEDEAO conformes, HORS_ZONE non conforme', () => {
    expect(estConforme('CI')).toBe(true);
    expect(estConforme('CEDEAO')).toBe(true);
    expect(estConforme('HORS_ZONE')).toBe(false);
  });

  it('tous les composants de production sont dans l’espace CEDEAO', () => {
    const tb = service.getTableauBord();
    expect(tb.synthese.nbHorsZone).toBe(0);
    expect(tb.synthese.conforme).toBe(true);
    expect(tb.composants.every((c) => c.conforme)).toBe(true);
  });

  it('la synthèse compte correctement composants et conformes', () => {
    const tb = service.getTableauBord();
    expect(tb.synthese.nbComposants).toBe(
      DataResidencyService.COMPOSANTS.length,
    );
    expect(tb.synthese.nbConformes).toBe(tb.synthese.nbComposants);
  });

  it('détecterait une non-conformité si un composant passait hors-zone', () => {
    // On prouve que le détecteur fonctionne, sans modifier le registre réel.
    const composants = [
      ...DataResidencyService.COMPOSANTS,
      {
        id: 'TEST_HORS_ZONE',
        nom: 'Composant fictif',
        categorie: 'sous_traitant' as const,
        donnees: 'test',
        hebergeur: 'Cloud étranger',
        pays: 'Hors CEDEAO',
        zone: 'HORS_ZONE' as const,
        chiffrement: 'TLS',
      },
    ];
    const nbHorsZone = composants.filter((c) => !estConforme(c.zone)).length;
    expect(nbHorsZone).toBe(1);
  });

  it('produit une attestation datée et cohérente avec la synthèse', () => {
    const att = service.getAttestation();
    expect(att.conforme).toBe(service.getTableauBord().synthese.conforme);
    expect(att.dateEmission).toBeTruthy();
    expect(att.declaration).toMatch(/CEDEAO/);
  });
});
