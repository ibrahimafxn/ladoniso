import { RegistreIaService } from './registre-ia.service';

/**
 * Le registre IA est déclaratif et pur : on vérifie l'intégrité des fiches
 * et les garanties de conformité (humain dans la boucle, pas de décision
 * automatisée, opt-out documenté) — US-SEC-05.
 */
describe('RegistreIaService', () => {
  const service = new RegistreIaService();

  it('expose au moins les traitements IA actifs (Aide maison + EWS)', () => {
    const ids = RegistreIaService.FICHES.map((f) => f.id);
    expect(ids).toEqual(
      expect.arrayContaining(['AIDE_MAISON_RECOMMANDATION', 'EWS_DECROCHAGE']),
    );
  });

  it('chaque fiche est complète et conforme', () => {
    for (const f of RegistreIaService.FICHES) {
      expect(f.finalite).toBeTruthy();
      expect(f.baseLegale).toBeTruthy();
      expect(f.donneesUtilisees.length).toBeGreaterThan(0);
      expect(f.explicabilite).toBeTruthy();
      // Garanties anti-boîte noire : humain dans la boucle, pas d'automatisation.
      expect(f.humainDansLaBoucle).toBe(true);
      expect(f.decisionAutomatisee).toBe(false);
      expect(f.optOut.modalite).toBeTruthy();
      expect(f.version).toMatch(/\d+\.\d+/);
    }
  });

  it('retourne une fiche par id et null si inconnu', () => {
    expect(service.getFiche('EWS_DECROCHAGE')?.nom).toContain('décrochage');
    expect(service.getFiche('INEXISTANT')).toBeNull();
  });

  it('le registre porte le cadre ARTCI et le principe de non-automatisation', () => {
    const r = service.getRegistre();
    expect(r.meta.nbTraitements).toBe(RegistreIaService.FICHES.length);
    expect(r.meta.cadre).toMatch(/ARTCI/);
    expect(r.meta.principe).toMatch(/automatis/i);
  });
});
