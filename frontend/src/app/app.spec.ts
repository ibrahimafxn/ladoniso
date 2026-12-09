import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { App } from './app';
import { OfflineSyncService } from './core/services/offline-sync.service';
import { PushNotificationsService } from './core/services/push-notifications.service';

// jsdom n'a pas fetch — on le mocke globalement pour FooterComponent
global.fetch = jest
  .fn()
  .mockResolvedValue({ blob: () => Promise.resolve(new Blob()) }) as jest.Mock;

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        {
          provide: OfflineSyncService,
          useValue: {
            pendingCount: signal(0),
            isSyncing: signal(false),
            syncError: signal(null),
            failedRequest: signal(null),
            sync: jest.fn(),
          },
        },
        {
          provide: PushNotificationsService,
          useValue: { init: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });
});
