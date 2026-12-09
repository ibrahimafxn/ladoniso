import { ProductionRuntimeService } from './production-runtime.service';
describe('Dépendances critiques production', () => {
  function setup(hello: Record<string, unknown>, redisReady = true) {
    const command = jest.fn(async () => hello);
    const redis = {
      assertPersistentStoreReady: jest.fn(async () => {
        if (!redisReady) throw new Error('Redis indisponible');
      }),
    };
    const service = new ProductionRuntimeService(
      { get: () => 'production' } as never,
      { db: { admin: () => ({ command }) } } as never,
      redis as never,
    );
    return { service, redis };
  }
  it('refuse un MongoDB standalone avant mise en service', async () => {
    await expect(
      setup({ isWritablePrimary: true }).service.onModuleInit(),
    ).rejects.toThrow('replica set');
  });
  it('valide le replica set et le magasin de révocation', async () => {
    const { service, redis } = setup({
      setName: 'rs0',
      isWritablePrimary: true,
    });
    expect(await service.readiness()).toEqual({
      critical_dependencies: { status: 'up' },
    });
    expect(redis.assertPersistentStoreReady).toHaveBeenCalled();
  });
  it('retire le service de la disponibilité si Redis tombe', async () => {
    await expect(
      setup(
        { setName: 'rs0', isWritablePrimary: true },
        false,
      ).service.readiness(),
    ).rejects.toThrow('Dépendances');
  });
});
