import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OfflineBannerComponent } from './offline-banner.component';
import { OfflineSyncService } from '../../core/services/offline-sync.service';
import { ConfirmService } from '../../core/services/confirm.service';

describe('OfflineBannerComponent — abandon volontaire', () => {
  const failure = { id: 1, scope: 'auteur-A', label: 'Pointage' };
  let component: OfflineBannerComponent;
  let discard: jest.Mock;
  let confirm: jest.Mock;

  beforeEach(() => {
    discard = jest.fn().mockResolvedValue(undefined);
    confirm = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: OfflineSyncService,
          useValue: {
            isSyncing: signal(false),
            pendingCount: signal(1),
            syncError: signal('Échec'),
            failedRequest: signal(failure),
            discardFailedRequest: discard,
          },
        },
        { provide: ConfirmService, useValue: { confirm } },
      ],
    });
    component = TestBed.runInInjectionContext(() => new OfflineBannerComponent());
  });

  it('conserve la saisie lorsque la confirmation est annulée', async () => {
    confirm.mockResolvedValue(false);
    await component.abandonner();
    expect(discard).not.toHaveBeenCalled();
  });

  it('abandonne seulement la saisie présentée dans la confirmation', async () => {
    confirm.mockResolvedValue(true);
    await component.abandonner();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ type: 'danger' }));
    expect(discard).toHaveBeenCalledWith(failure);
  });
});
