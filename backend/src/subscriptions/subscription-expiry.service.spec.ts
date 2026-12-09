import { SubscriptionExpiryService } from './subscription-expiry.service';

const dateAt = (days: number) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(12, 0, 0, 0);
  return date;
};

describe('SubscriptionExpiryService — règles commerciales', () => {
  function fixture() {
    const records: any[] = [];
    const subs = {
      getAbonnementsActifsExpirantAvant: jest.fn(async (date) =>
        records.filter((s) => s.dateFin <= date),
      ),
      getStatut: jest.fn(async () => records[0]),
      getLatestCoverageEnd: jest.fn(async () => records[0]?.dateFin ?? null),
      expireCoverage: jest.fn().mockResolvedValue(true),
      claimWarning: jest.fn().mockResolvedValue(true),
      releaseWarning: jest.fn().mockResolvedValue(undefined),
      marquerWarningEnvoye: jest.fn().mockResolvedValue(undefined),
    };
    const schools = {
      findEndedTrials: jest.fn().mockResolvedValue([]),
      findById: jest
        .fn()
        .mockResolvedValue({ nom: 'Test', adminEmail: 'test@example.invalid' }),
    };
    const mail = {
      sendExpirationAbonnement: jest.fn().mockResolvedValue(undefined),
      sendAbonnementSuspendu: jest.fn().mockResolvedValue(undefined),
    };
    return {
      records,
      subs,
      schools,
      mail,
      service: new SubscriptionExpiryService(
        subs as never,
        schools as never,
        mail as never,
      ),
    };
  }
  it('une échéance demain ne reçoit que J-1, jamais J-7 ni J-3', async () => {
    const f = fixture();
    f.records.push({
      _id: 's1',
      ecoleId: 'e1',
      plan: 'standard',
      dateFin: dateAt(1),
      warningsSent: [],
    });
    await f.service.handleExpiration();
    expect(f.mail.sendExpirationAbonnement).toHaveBeenCalledTimes(1);
    expect(f.mail.sendExpirationAbonnement).toHaveBeenCalledWith(
      expect.objectContaining({ joursRestants: 1 }),
    );
    expect(f.subs.marquerWarningEnvoye).toHaveBeenCalledWith('s1', 1);
  });
  it.each([3, 7])('ne relance qu’au palier exact J-%s', async (days) => {
    const f = fixture();
    f.records.push({
      _id: 's1',
      ecoleId: 'e1',
      plan: 'standard',
      dateFin: dateAt(days),
      warningsSent: [],
    });
    await f.service.handleExpiration();
    expect(f.mail.sendExpirationAbonnement).toHaveBeenCalledTimes(1);
    expect(f.mail.sendExpirationAbonnement).toHaveBeenCalledWith(
      expect.objectContaining({ joursRestants: days }),
    );
  });
  it('ne renvoie pas une relance déjà distribuée', async () => {
    const f = fixture();
    f.records.push({
      _id: 's1',
      ecoleId: 'e1',
      dateFin: dateAt(1),
      warningsSent: [1],
    });
    await f.service.handleExpiration();
    expect(f.mail.sendExpirationAbonnement).not.toHaveBeenCalled();
  });
  it('une autre instance possédant le bail interdit le double envoi', async () => {
    const f = fixture();
    f.records.push({
      _id: 's1',
      ecoleId: 'e1',
      dateFin: dateAt(1),
      warningsSent: [],
    });
    f.subs.claimWarning.mockResolvedValue(false);
    await f.service.handleExpiration();
    expect(f.mail.sendExpirationAbonnement).not.toHaveBeenCalled();
  });
  it('ne signale pas une suspension si le renouvellement protège encore l’école', async () => {
    const f = fixture();
    f.records.push({
      _id: 'old',
      ecoleId: 'e1',
      plan: 'standard',
      dateFin: dateAt(-1),
    });
    f.subs.expireCoverage.mockResolvedValue(false);
    await f.service.handleExpiration();
    expect(f.mail.sendAbonnementSuspendu).not.toHaveBeenCalled();
  });
  it('un échec SMTP libère le bail et ne marque pas le courriel envoyé', async () => {
    const f = fixture();
    f.records.push({
      _id: 's1',
      ecoleId: 'e1',
      plan: 'standard',
      dateFin: dateAt(1),
      warningsSent: [],
    });
    f.mail.sendExpirationAbonnement.mockRejectedValue(
      new Error('SMTP indisponible'),
    );
    await f.service.handleExpiration();
    expect(f.subs.releaseWarning).toHaveBeenCalledWith('s1', 1);
    expect(f.subs.marquerWarningEnvoye).not.toHaveBeenCalled();
  });
});
