import { ForbiddenException } from '@nestjs/common';
import { ParentService } from './parent.service';

const ELEVE_ID = '64a000000000000000000001';
const PARENT_ID = '64a000000000000000000002';
const ECOLE_ID = '64a000000000000000000003';

function makeService(overrides: Partial<Record<string, unknown>> = {}) {
  const elevesService = {
    findOne: jest.fn().mockResolvedValue({
      _id: ELEVE_ID,
      prenom: 'Awa',
      nom: 'Diallo',
      sectionId: 'section-1',
      vulnerabilite: null,
    }),
  };
  const acquisService = {
    findByEleve: jest.fn().mockResolvedValue([
      { niveau: 'acquis', domaine: 'Langage' },
      { niveau: 'en_cours', domaine: 'Mathématiques' },
    ]),
  };
  const familleService = {
    getFamille: jest
      .fn()
      .mockResolvedValue([{ prenom: 'Mariam', nom: 'Diallo' }]),
  };
  const presencesService = {
    findByEleveMonth: jest.fn().mockResolvedValue([
      { date: new Date(), statut: 'present', session: 'matin' },
      { date: new Date('2026-05-02'), statut: 'absent', session: 'matin' },
    ]),
    findByEleveRange: jest.fn().mockResolvedValue([
      { date: new Date('2026-06-29'), statut: 'present', session: 'matin' },
      { date: new Date('2026-07-01'), statut: 'cantine', session: 'matin' },
      { date: new Date('2026-07-02'), statut: 'absent', session: 'matin' },
    ]),
  };
  const agendaService = {
    findByEcole: jest.fn().mockResolvedValue([
      {
        _id: 'event-1',
        titre: 'Atelier lecture',
        type: 'ACTIVITE',
        sectionId: 'section-1',
        dateDebut: new Date(),
      },
      {
        _id: 'event-2',
        titre: 'Autre section',
        type: 'ACTIVITE',
        sectionId: 'section-2',
        dateDebut: new Date(),
      },
    ]),
  };
  const galerieService = {
    countForChild: jest.fn().mockResolvedValue(3),
    getChildPreview: jest.fn().mockResolvedValue({
      ids: ['photo-1', 'photo-2', 'photo-3', 'photo-4', 'photo-5'],
      photos: [
        { _id: 'photo-1', url: 'https://minio/photo-1.jpg' },
        { _id: 'photo-2', url: 'https://minio/photo-2.jpg' },
        { _id: 'photo-3', url: 'https://minio/photo-3.jpg' },
        { _id: 'photo-4', url: 'https://minio/photo-4.jpg' },
      ],
    }),
  };
  const messagesService = {
    findInbox: jest
      .fn()
      .mockResolvedValue({ items: [{ _id: 'message-1', sujet: 'Bonjour' }] }),
    countUnread: jest.fn().mockResolvedValue({ nonLus: 1 }),
  };
  const notificationsService = {
    countUnreadForResource: jest.fn().mockResolvedValue({ nonLues: 2 }),
    countUnreadForResources: jest.fn().mockResolvedValue({ nonLues: 2 }),
  };
  const vieQuotidienneService = {
    getByEleve: jest.fn().mockResolvedValue([
      {
        date: '2026-05-22',
        repas: 'bien',
        menuCantine: ['Attieke', 'Poulet grille', 'Orange', 'Eau filtree'],
        platPrincipal: 'Attieke',
        accompagnement: 'Poulet grille',
        dessert: 'Orange',
        boisson: 'Eau filtree',
        commentaire: 'Repas bien pris.',
      },
    ]),
  };

  const deps = {
    elevesService,
    acquisService,
    familleService,
    presencesService,
    agendaService,
    galerieService,
    messagesService,
    notificationsService,
    vieQuotidienneService,
    ...overrides,
  };

  const service = new ParentService(
    deps.elevesService as never,
    deps.acquisService as never,
    deps.familleService as never,
    deps.presencesService as never,
    deps.agendaService as never,
    deps.galerieService as never,
    deps.messagesService as never,
    deps.notificationsService as never,
    deps.vieQuotidienneService as never,
  );

  return { service, deps };
}

describe('ParentService', () => {
  it('agrège le résumé parent en limitant les données critiques à l enfant demandé', async () => {
    const { service, deps } = makeService();

    const result = await service.getChildSummary(
      ELEVE_ID,
      PARENT_ID,
      ECOLE_ID,
      2026,
      5,
    );

    expect(deps.elevesService.findOne).toHaveBeenCalledWith(
      ELEVE_ID,
      { userId: PARENT_ID, roles: ['PARENT'] },
      ECOLE_ID,
    );
    expect(deps.presencesService.findByEleveMonth).toHaveBeenCalledWith(
      ELEVE_ID,
      2026,
      5,
      PARENT_ID,
      ECOLE_ID,
    );
    expect(deps.galerieService.getChildPreview).toHaveBeenCalledWith(
      ECOLE_ID,
      ELEVE_ID,
      PARENT_ID,
    );
    expect(result.todayPresence.status).toBe('present');
    expect(result.latestPhotos).toHaveLength(4);
    expect(result.latestMessages).toHaveLength(1);
    expect(result.nextEvent?.titre).toBe('Atelier lecture');
    expect(result.todayActivities).toHaveLength(1);
    expect(result.notificationCount).toBe(2);
    expect(
      deps.notificationsService.countUnreadForResources,
    ).toHaveBeenCalledWith(ECOLE_ID, PARENT_ID, [
      'photo-1',
      'photo-2',
      'photo-3',
      'photo-4',
      'photo-5',
    ]);
    expect(result.acquisSummary.acquis).toBe(1);
    expect(deps.vieQuotidienneService.getByEleve).toHaveBeenCalledWith(
      ELEVE_ID,
      ECOLE_ID,
      { userId: PARENT_ID, roles: ['PARENT'] },
      18,
    );
    expect(result.cantineHistory).toEqual([
      {
        date: '2026-05-22',
        repas: 'bien',
        menuCantine: ['Attieke', 'Poulet grille', 'Orange', 'Eau filtree'],
        platPrincipal: 'Attieke',
        accompagnement: 'Poulet grille',
        dessert: 'Orange',
        boisson: 'Eau filtree',
        commentaire: 'Repas bien pris.',
      },
    ]);
  });

  // Non-régression : `!sectionId` (enfant sans classe assignée) rendait la
  // condition de filtrage vraie pour TOUT événement au lieu de ne garder que
  // les événements globaux — un enfant nouvellement inscrit, pas encore
  // affecté à une section, voyait les événements de toutes les classes.
  it("ne montre qu'aux enfants sans section les événements globaux, pas ceux des autres classes", async () => {
    const { service } = makeService({
      elevesService: {
        findOne: jest.fn().mockResolvedValue({
          _id: ELEVE_ID,
          prenom: 'Awa',
          nom: 'Diallo',
          sectionId: null,
          vulnerabilite: null,
        }),
      },
      agendaService: {
        // Événement de section EN PREMIER : avec la logique inversée,
        // `childEvents[0]` (donc `nextEvent`) aurait été cet événement de
        // classe au lieu de l'événement global — cet ordre est ce qui rend
        // le test capable de distinguer l'ancien comportement du corrigé.
        findByEcole: jest.fn().mockResolvedValue([
          {
            _id: 'event-section-1',
            titre: 'Atelier lecture',
            type: 'ACTIVITE',
            sectionId: 'section-1',
            dateDebut: new Date(),
          },
          {
            _id: 'event-global',
            titre: 'Réunion parents',
            type: 'REUNION',
            sectionId: null,
            dateDebut: new Date(),
          },
        ]),
      },
    });

    const result = await service.getChildSummary(
      ELEVE_ID,
      PARENT_ID,
      ECOLE_ID,
      2026,
      5,
    );

    expect(result.nextEvent?.titre).toBe('Réunion parents');
  });

  it('propage le refus si le parent demande un enfant non rattaché', async () => {
    const { service } = makeService({
      elevesService: {
        findOne: jest
          .fn()
          .mockRejectedValue(new ForbiddenException('Accès refusé')),
      },
    });

    await expect(
      service.getChildSummary(ELEVE_ID, PARENT_ID, ECOLE_ID, 2026, 5),
    ).rejects.toThrow(ForbiddenException);
  });

  it('renvoie un résumé partiel si un service secondaire est indisponible', async () => {
    const { service } = makeService({
      galerieService: {
        getChildPreview: jest
          .fn()
          .mockRejectedValue(new Error('MinIO indisponible')),
      },
      notificationsService: {
        countUnreadForResources: jest
          .fn()
          .mockRejectedValue(new Error('Notifications indisponibles')),
      },
    });

    const result = await service.getChildSummary(
      ELEVE_ID,
      PARENT_ID,
      ECOLE_ID,
      2026,
      5,
    );

    expect(result.latestPhotos).toEqual([]);
    expect(result.notificationCount).toBe(0);
    expect(result.latestMessages).toHaveLength(1);
  });

  it('calcule les statistiques de présence parent avec cantine comme présence effective', async () => {
    const { service } = makeService({
      presencesService: {
        findByEleveMonth: jest.fn().mockResolvedValue([
          { date: new Date(), statut: 'present', session: 'matin' },
          { date: new Date('2026-05-02'), statut: 'cantine', session: 'matin' },
          { date: new Date('2026-05-03'), statut: 'absent', session: 'matin' },
          {
            date: new Date('2026-05-04'),
            statut: 'justifie',
            session: 'matin',
          },
        ]),
      },
    });

    const result = await service.getChildSummary(
      ELEVE_ID,
      PARENT_ID,
      ECOLE_ID,
      2026,
      5,
    );

    expect(result.presenceStats).toMatchObject({
      present: 1,
      cantine: 1,
      absent: 1,
      justifie: 1,
      total: 4,
      tauxPresent: 50,
    });
  });

  it('calcule le bilan semaine sur une plage exacte même à cheval sur deux mois', async () => {
    const { service, deps } = makeService({
      presencesService: {
        findByEleveMonth: jest.fn(),
        findByEleveRange: jest.fn().mockResolvedValue([
          { date: new Date('2026-06-29'), statut: 'present', session: 'matin' },
          { date: new Date('2026-07-01'), statut: 'cantine', session: 'matin' },
          { date: new Date('2026-07-02'), statut: 'absent', session: 'matin' },
        ]),
      },
    });

    deps.agendaService.findByEcole.mockResolvedValue([
      { titre: 'Autre classe', sectionId: 'section-2' },
      { titre: 'Sortie', sectionId: 'section-1' },
    ]);
    const result = await service.getBilanSemaine(
      ELEVE_ID,
      PARENT_ID,
      ECOLE_ID,
      '2026-06-29',
      '2026-07-03',
    );

    expect(result.nextEvent?.titre).toBe('Sortie');
    expect(result.photosCount).toBe(3);
    expect(deps.galerieService.getChildPreview).not.toHaveBeenCalled();
    expect(deps.presencesService.findByEleveRange).toHaveBeenCalledWith(
      ELEVE_ID,
      new Date('2026-06-29'),
      new Date('2026-07-03T23:59:59.999Z'),
      PARENT_ID,
      ECOLE_ID,
    );
    expect(deps.presencesService.findByEleveMonth).not.toHaveBeenCalled();
    expect(result.presences).toEqual({ present: 2, absent: 1, total: 3 });
  });
});

it('signale une lecture de présences indisponible dans le résumé', async () => {
  const { service, deps } = makeService();
  deps.presencesService.findByEleveMonth.mockRejectedValueOnce(
    new Error('indisponible'),
  );
  const result = await service.getChildSummary(
    ELEVE_ID,
    PARENT_ID,
    ECOLE_ID,
    2026,
    5,
  );
  expect(result.indisponibles).toContain('présences');
});

it('interrompt le résumé et le bilan si les droits sont retirés pendant la lecture', async () => {
  const { service, deps } = makeService();
  deps.presencesService.findByEleveMonth.mockRejectedValueOnce(new ForbiddenException());
  deps.presencesService.findByEleveRange.mockRejectedValueOnce(new ForbiddenException());
  await expect(service.getChildSummary(ELEVE_ID, PARENT_ID, ECOLE_ID, 2026, 5))
    .rejects.toThrow(ForbiddenException);
  await expect(service.getBilanSemaine(ELEVE_ID, PARENT_ID, ECOLE_ID, '2026-05-04', '2026-05-10'))
    .rejects.toThrow(ForbiddenException);
});
