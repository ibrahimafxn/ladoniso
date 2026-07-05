import { MetricsService } from './metrics.service';

function makeMetric() {
  return {
    inc: jest.fn(),
    observe: jest.fn(),
  } as any;
}

describe('MetricsService', () => {
  it('incrémente le compteur des requêtes HTTP', () => {
    const service = new MetricsService(
      makeMetric(),
      makeMetric(),
      makeMetric(),
      makeMetric(),
      makeMetric(),
    );

    service.incRequests('GET', '/api/test', 200);
    expect(service['requestsTotal'].inc).toHaveBeenCalledWith({
      method: 'GET',
      route: '/api/test',
      status: '200',
    });
  });

  it('observe la durée de la requête', () => {
    const service = new MetricsService(
      makeMetric(),
      makeMetric(),
      makeMetric(),
      makeMetric(),
      makeMetric(),
    );

    service.observeDuration('POST', '/api/items', 0.42);
    expect(service['requestDuration'].observe).toHaveBeenCalledWith(
      { method: 'POST', route: '/api/items' },
      0.42,
    );
  });

  it('incrémente le compteur de connexion réussie ou échouée', () => {
    const service = new MetricsService(
      makeMetric(),
      makeMetric(),
      makeMetric(),
      makeMetric(),
      makeMetric(),
    );

    service.incLogin(true);
    expect(service['loginTotal'].inc).toHaveBeenCalledWith({ success: 'true' });

    service.incLogin(false);
    expect(service['loginTotal'].inc).toHaveBeenCalledWith({
      success: 'false',
    });
  });

  it('incrémente les compteurs RGPD', () => {
    const service = new MetricsService(
      makeMetric(),
      makeMetric(),
      makeMetric(),
      makeMetric(),
      makeMetric(),
    );

    service.incRgpdExport();
    expect(service['rgpdExportTotal'].inc).toHaveBeenCalled();

    service.incRgpdEffacement();
    expect(service['rgpdEffacementTotal'].inc).toHaveBeenCalled();
  });
});
