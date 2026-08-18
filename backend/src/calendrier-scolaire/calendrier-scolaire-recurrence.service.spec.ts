import { CalendrierScolaireRecurrenceService } from './calendrier-scolaire-recurrence.service';
import { CalendrierScolaireService } from './calendrier-scolaire.service';

describe('CalendrierScolaireRecurrenceService', () => {
  it('délègue la projection au service métier', async () => {
    const calendrierScolaire = {
      projeterRecurrences: jest.fn().mockResolvedValue({ projetees: 2 }),
    } as unknown as CalendrierScolaireService;
    const service = new CalendrierScolaireRecurrenceService(calendrierScolaire);

    await service.handleProjectionRecurrences();

    expect(calendrierScolaire.projeterRecurrences).toHaveBeenCalled();
  });

  it("ne plante pas si aucune période n'est projetée", async () => {
    const calendrierScolaire = {
      projeterRecurrences: jest.fn().mockResolvedValue({ projetees: 0 }),
    } as unknown as CalendrierScolaireService;
    const service = new CalendrierScolaireRecurrenceService(calendrierScolaire);

    await expect(
      service.handleProjectionRecurrences(),
    ).resolves.toBeUndefined();
  });
});
