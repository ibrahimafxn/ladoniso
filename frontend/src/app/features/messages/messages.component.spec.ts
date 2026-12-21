import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { of, throwError, Subject } from 'rxjs';
import { MessagesComponent } from './messages.component';
import { MessagesApiService, Message } from '../../core/services/messages-api.service';
import { FamilleApiService } from '../../core/services/famille-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { UnreadMessagesService } from '../../core/services/unread-messages.service';
import { ChatSocketService } from '../../core/services/chat-socket.service';
import { TranslationService } from '../../core/services/translation.service';
import { translationStub } from '../../../testing/translation-stub';

const INBOX: Message[] = [
  {
    _id: 'm1',
    sujet: 'Bonjour',
    corps: 'Hello',
    expediteurId: 'u2',
    expediteurEmail: 'prof@test.fr',
    expediteurRole: 'ENSEIGNANT',
    destinataireId: 'u1',
    lu: false,
    createdAt: '2025-11-10T09:00:00Z',
  },
  {
    _id: 'm2',
    sujet: 'Rappel',
    corps: "N'oubliez pas",
    expediteurId: 'u3',
    expediteurEmail: 'dir@test.fr',
    expediteurRole: 'DIRECTEUR',
    destinataireId: 'u1',
    lu: true,
    createdAt: '2025-11-09T08:00:00Z',
  },
];

describe('MessagesComponent', () => {
  let messagesApi: {
    getInbox: jest.Mock;
    getSent: jest.Mock;
    send: jest.Mock;
    markRead: jest.Mock;
    remove: jest.Mock;
  };
  let authService: Partial<AuthService>;

  beforeEach(async () => {
    messagesApi = {
      getInbox: jest.fn().mockReturnValue(of({ items: [], total: 0 })),
      getSent: jest.fn().mockReturnValue(of({ items: [], total: 0 })),
      send: jest.fn().mockReturnValue(of({})),
      markRead: jest.fn().mockReturnValue(of({})),
      remove: jest.fn().mockReturnValue(of({})),
    };
    authService = {
      currentUser: jest
        .fn()
        .mockReturnValue({ ecoleId: 'e1', userId: 'u1', roles: ['ENSEIGNANT'] }),
      hasRole: jest.fn().mockReturnValue(false),
    };

    await TestBed.configureTestingModule({
      imports: [MessagesComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: { get: jest.fn().mockReturnValue(null) } } },
        },
        { provide: MessagesApiService, useValue: messagesApi },
        { provide: FamilleApiService, useValue: { listUsers: jest.fn().mockReturnValue(of([])) } },
        { provide: AuthService, useValue: authService },
        { provide: ConfirmService, useValue: { confirm: jest.fn().mockResolvedValue(true) } },
        {
          provide: UnreadMessagesService,
          useValue: {
            count: signal(0),
            voiceCount: signal(0),
            refresh: jest.fn(),
            increment: jest.fn(),
            decrement: jest.fn(),
          },
        },
        {
          provide: ChatSocketService,
          useValue: { newMessage$: new Subject(), messageRead$: new Subject() },
        },
        { provide: TranslationService, useValue: translationStub() },
      ],
    }).compileComponents();
  });

  it('crée le composant', () => {
    const fixture = TestBed.createComponent(MessagesComponent);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('charge la boîte de réception au démarrage', () => {
    messagesApi.getInbox.mockReturnValue(of({ items: INBOX, total: INBOX.length }));
    const fixture = TestBed.createComponent(MessagesComponent);
    fixture.detectChanges();

    expect(messagesApi.getInbox).toHaveBeenCalledWith('e1', 1, 10);
    expect(fixture.componentInstance.inbox()).toEqual(INBOX);
  });

  it('filteredInbox filtre par texte de recherche', () => {
    messagesApi.getInbox.mockReturnValue(of({ items: INBOX, total: INBOX.length }));
    const fixture = TestBed.createComponent(MessagesComponent);
    fixture.detectChanges();

    fixture.componentInstance.searchInbox.set('Rappel');
    const result = fixture.componentInstance.filteredInbox();
    expect(result).toHaveLength(1);
    expect(result[0].sujet).toBe('Rappel');
  });

  it('affiche une erreur si le chargement inbox échoue', () => {
    messagesApi.getInbox.mockReturnValue(throwError(() => new Error('500')));
    const fixture = TestBed.createComponent(MessagesComponent);
    fixture.detectChanges();

    expect(fixture.componentInstance.error()).toBe('Impossible de charger la boîte de réception.');
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  it("charge les messages envoyés lors du changement d'onglet", () => {
    const fixture = TestBed.createComponent(MessagesComponent);
    fixture.detectChanges();

    fixture.componentInstance.switchTab('sent');
    expect(messagesApi.getSent).toHaveBeenCalledWith('e1', 1, 10);
  });

  it('recharge la dernière page des envois après suppression', () => {
    const view = TestBed.createComponent(MessagesComponent).componentInstance;
    view.sentPage.set(3);
    messagesApi.getSent
      .mockReturnValueOnce(of({ items: [], total: 11 }))
      .mockReturnValueOnce(of({ items: INBOX.slice(0, 1), total: 11 }));
    view.loadSent();
    expect(messagesApi.getSent.mock.calls).toEqual([['e1', 3, 10], ['e1', 2, 10]]);
    expect(view.sentPage()).toBe(2);
    expect(view.sent()).toHaveLength(1);
    expect(view.inbox()).toHaveLength(0);
  });

  it('ne redemande pas en boucle une page vide encore valide', () => {
    const view = TestBed.createComponent(MessagesComponent).componentInstance;
    view.inboxPage.set(2);
    messagesApi.getInbox.mockReturnValueOnce(of({ items: [], total: 11 }));
    view.loadInbox();
    expect(messagesApi.getInbox).toHaveBeenCalledTimes(1);
    expect(view.loading()).toBe(false);
  });
});
