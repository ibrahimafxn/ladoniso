import { ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of, throwError } from 'rxjs';
import { MetricsInterceptor } from './metrics.interceptor';
import { MetricsService } from './metrics.service';

function makeMetrics() {
  return {
    incRequests: jest.fn(),
    observeDuration: jest.fn(),
  } as unknown as MetricsService;
}

function makeContext(statusCode = 200): ExecutionContext {
  return {
    getType: () => 'http',
    getClass: () => class TestController {},
    getHandler: () => ({ name: 'findAll' }),
    switchToHttp: () => ({
      getRequest: () => ({ method: 'GET' }),
      getResponse: () => ({ statusCode }),
    }),
  } as unknown as ExecutionContext;
}

describe('MetricsInterceptor', () => {
  it('alimente les compteurs HTTP après une réponse réussie', async () => {
    const metrics = makeMetrics();
    const interceptor = new MetricsInterceptor(metrics);

    await lastValueFrom(
      interceptor.intercept(makeContext(201), {
        handle: () => of({ ok: true }),
      }),
    );

    expect(metrics.incRequests).toHaveBeenCalledWith(
      'GET',
      'TestController.findAll',
      201,
    );
    expect(metrics.observeDuration).toHaveBeenCalledWith(
      'GET',
      'TestController.findAll',
      expect.any(Number),
    );
  });

  it('alimente les compteurs HTTP après une erreur', async () => {
    const metrics = makeMetrics();
    const interceptor = new MetricsInterceptor(metrics);

    await expect(
      lastValueFrom(
        interceptor.intercept(makeContext(), {
          handle: () => throwError(() => ({ status: 403 })),
        }),
      ),
    ).rejects.toEqual({ status: 403 });

    expect(metrics.incRequests).toHaveBeenCalledWith(
      'GET',
      'TestController.findAll',
      403,
    );
  });
});
