import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { finalize, Subscription } from 'rxjs';
import { PaginationComponent } from '../../shared/pagination/pagination.component';
import { smartFilter, paginate } from '../../shared/utils/smart-filter';
import {
  MessageRecipient,
  MessagesApiService,
  Message,
} from '../../core/services/messages-api.service';
import { FamilleApiService } from '../../core/services/famille-api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/services/confirm.service';
import { UnreadMessagesService } from '../../core/services/unread-messages.service';
import { ChatSocketService, SocketNewMessage } from '../../core/services/chat-socket.service';
import { PreferencesService } from '../../core/services/preferences.service';
import { TranslationService } from '../../core/services/translation.service';
import { ActionButtonDirective } from '../../shared/action-button/action-button.directive';

type DestMode = 'PARENT' | 'ENSEIGNANT' | 'tous';

type RecipientOption = {
  _id: string;
  email: string;
  nom: string | null;
  prenom: string | null;
  roles: string[];
  reason?: string;
  channel?: string;
};

type ParentRecipientGroup = {
  key: string;
  emoji: string;
  items: RecipientOption[];
};

type VoiceCategory = {
  key: string;
  icon: string;
};

@Component({
  selector: 'app-messages',
  standalone: true,
  imports: [CommonModule, PaginationComponent, ActionButtonDirective],
  templateUrl: './messages.component.html',
  styleUrls: ['./messages.component.scss'],
})
export class MessagesComponent implements OnInit, OnDestroy {
  private messagesApi = inject(MessagesApiService);
  private familleApi = inject(FamilleApiService);
  readonly auth = inject(AuthService);
  private confirmSvc = inject(ConfirmService);
  private unreadMessages = inject(UnreadMessagesService);
  private chatSocket = inject(ChatSocketService);
  private route = inject(ActivatedRoute);
  readonly ts = inject(TranslationService);
  private location = inject(Location);
  private preferences = inject(PreferencesService);
  /** Mise en page Aurore (topbar/nav déjà affichés par la coque, cf. app.ts) */
  readonly auroreActive = computed(
    () => this.preferences.preferences().palette === 'aurore' && this.auth.hasRole('PARENT'),
  );

  /** Retour navigation (appbar mobile-first). */
  goBack(): void {
    this.location.back();
  }

  private socketSubs: Subscription[] = [];

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';
  readonly currentRoles = computed(() => this.auth.currentUser()?.roles ?? []);
  readonly isParentOnly = computed(() => {
    const roles = this.currentRoles();
    return (
      roles.includes('PARENT') &&
      !roles.some((role) => ['ENSEIGNANT', 'DIRECTEUR', 'ADMIN', 'ATSEM'].includes(role))
    );
  });

  activeTab = signal<'inbox' | 'sent'>('inbox');
  inbox = signal<Message[]>([]);
  sent = signal<Message[]>([]);
  readonly unreadCount = this.unreadMessages.count;
  showCompose = signal(false);

  newSujet = signal('');
  newCorps = signal('');
  newDestinataire = signal(''); // userId sélectionné
  newDestinataires = signal<string[]>([]);
  voiceBlob = signal<Blob | null>(null);
  voicePreviewUrl = signal<string | null>(null);
  voiceDurationSeconds = signal<number | null>(null);
  voiceRecording = signal(false);
  voiceError = signal<string | null>(null);
  private mediaRecorder: MediaRecorder | null = null;
  private mediaStream: MediaStream | null = null;
  private voiceChunks: Blob[] = [];
  private voiceStartedAt = 0;
  voiceCategoryLabel(key: string): string {
    return this.ts.t(`messages.voiceCategories.${key}.label`);
  }

  voiceCategorySubject(key: string): string {
    return this.ts.t(`messages.voiceCategories.${key}.subject`);
  }

  groupTitle(key: string): string {
    return this.ts.t(`messages.groupes.${key}.title`);
  }

  groupDescription(key: string): string {
    return this.ts.t(`messages.groupes.${key}.description`);
  }

  readonly voiceCategories: VoiceCategory[] = [
    {
      key: 'absence',
      icon: '!',
    },
    {
      key: 'devoir',
      icon: 'D',
    },
    {
      key: 'reunion',
      icon: 'R',
    },
    {
      key: 'cantine',
      icon: 'C',
    },
    {
      key: 'urgence',
      icon: 'U',
    },
  ];

  // Sélecteur de destinataire
  destMode = signal<DestMode>('PARENT');
  destSearch = signal('');
  usersList = signal<RecipientOption[]>([]);
  usersLoading = signal(false);

  readonly destModeOptions: { value: DestMode }[] = [
    { value: 'PARENT' },
    { value: 'ENSEIGNANT' },
    { value: 'tous' },
  ];

  destModeLabel(v: DestMode): string {
    return this.ts.t(`messages.destModes.${v}`);
  }

  filteredUsers = computed(() => {
    const q = this.destSearch().toLowerCase();
    const myId = this.auth.currentUser()?.userId;
    return this.usersList().filter(
      (u) =>
        u._id !== myId &&
        (!q ||
          u.email.toLowerCase().includes(q) ||
          (u.nom ?? '').toLowerCase().includes(q) ||
          (u.prenom ?? '').toLowerCase().includes(q)),
    );
  });
  parentRecipientGroups = computed<ParentRecipientGroup[]>(() => {
    if (!this.isParentOnly()) return [];
    const groups: Array<Omit<ParentRecipientGroup, 'items'>> = [
      {
        key: 'enseignant',
        emoji: '🧑‍🏫',
      },
      {
        key: 'direction',
        emoji: '🏫',
      },
      {
        key: 'vie_scolaire',
        emoji: '📋',
      },
    ];

    return groups
      .map((group) => ({
        ...group,
        items: this.filteredUsers().filter((user) => (user.channel ?? 'general') === group.key),
      }))
      .filter((group) => group.items.length > 0);
  });

  selectedUser = computed(
    () => this.usersList().find((u) => u._id === this.newDestinataire()) ?? null,
  );
  selectedUsers = computed(() => {
    const ids = new Set(this.newDestinataires());
    return this.usersList().filter((u) => ids.has(u._id));
  });
  allFilteredSelected = computed(() => {
    const visibleIds = this.filteredUsers().map((user) => user._id);
    if (visibleIds.length === 0) return false;
    const selected = new Set(this.newDestinataires());
    return visibleIds.every((id) => selected.has(id));
  });

  canUseRecorder(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices) &&
      'MediaRecorder' in window
    );
  }

  composeTitle(): string {
    return this.isParentOnly()
      ? this.ts.t('messages.contacterEcole')
      : this.ts.t('messages.composerTitre');
  }

  loading = signal(false);
  error = signal<string | null>(null);
  success = signal<string | null>(null);

  searchInbox = signal('');
  searchSent = signal('');
  inboxPage = signal(1);
  sentPage = signal(1);
  readonly PAGE_SIZE = 10;
  openedMessageId = signal<string | null>(null);
  private expandedIds = signal<ReadonlySet<string>>(new Set());

  isExpanded(id: string): boolean {
    return this.expandedIds().has(id);
  }

  toggleExpand(id: string): void {
    const current = new Set(this.expandedIds());
    if (current.has(id)) {
      current.delete(id);
    } else {
      current.add(id);
      this.markRead(id);
    }
    this.expandedIds.set(current);
  }

  /**
   * inbox()/sent() ne contiennent que la page serveur courante (PAGE_SIZE) hors recherche,
   * ou un lot élargi (SEARCH_FETCH_LIMIT) pendant une recherche — voir loadInbox()/loadSent().
   */
  private readonly SEARCH_FETCH_LIMIT = 500;
  inboxTotal = signal(0);
  sentTotal = signal(0);

  filteredInbox = computed(() =>
    smartFilter(this.inbox(), this.searchInbox(), ['sujet', 'expediteurEmail', 'expediteurId']),
  );
  filteredSent = computed(() =>
    smartFilter(this.sent(), this.searchSent(), ['sujet', 'destinataireEmail', 'destinataireId']),
  );
  pagedInbox = computed(() =>
    this.searchInbox().trim()
      ? paginate(this.filteredInbox(), this.inboxPage(), this.PAGE_SIZE)
      : this.inbox(),
  );
  pagedSent = computed(() =>
    this.searchSent().trim()
      ? paginate(this.filteredSent(), this.sentPage(), this.PAGE_SIZE)
      : this.sent(),
  );
  inboxPageTotal = computed(() =>
    this.searchInbox().trim() ? this.filteredInbox().length : this.inboxTotal(),
  );
  sentPageTotal = computed(() =>
    this.searchSent().trim() ? this.filteredSent().length : this.sentTotal(),
  );
  readonly unreadVoiceCount = this.unreadMessages.voiceCount;

  onSearchInbox(q: string): void {
    const wasSearching = Boolean(this.searchInbox().trim());
    this.searchInbox.set(q);
    this.inboxPage.set(1);
    if (Boolean(q.trim()) !== wasSearching) this.loadInbox();
  }
  onSearchSent(q: string): void {
    const wasSearching = Boolean(this.searchSent().trim());
    this.searchSent.set(q);
    this.sentPage.set(1);
    if (Boolean(q.trim()) !== wasSearching) this.loadSent();
  }

  onInboxPageChange(page: number): void {
    this.inboxPage.set(page);
    if (!this.searchInbox().trim()) this.loadInbox();
  }
  onSentPageChange(page: number): void {
    this.sentPage.set(page);
    if (!this.searchSent().trim()) this.loadSent();
  }

  ngOnInit(): void {
    this.handleQueryParams();
    if (this.openedMessageId()) {
      this.locateAndLoadOpenedMessage();
    } else {
      this.loadInbox();
    }
    this.loadUnread();
    this.subscribeToSocket();
  }

  private handleQueryParams(): void {
    const queryParamMap = this.route.snapshot.queryParamMap;
    const rawToValues =
      typeof queryParamMap.getAll === 'function'
        ? queryParamMap.getAll('to')
        : [queryParamMap.get('to')].filter((value): value is string => Boolean(value));
    const toIds = rawToValues
      .flatMap((value) => value.split(','))
      .map((value) => value.trim())
      .filter(Boolean);
    const sujet = queryParamMap.get('sujet')?.trim();
    const corps = queryParamMap.get('corps')?.trim();
    if (sujet) this.newSujet.set(sujet);
    if (corps) this.newCorps.set(corps);
    const openId = queryParamMap.get('open')?.trim();
    if (openId) {
      this.activeTab.set('inbox');
      this.openedMessageId.set(openId);
    }
    if (toIds.length === 0) return;
    this.showCompose.set(true);
    if (this.isParentOnly()) {
      this.loadUsers(this.destMode(), toIds);
      return;
    }
    this.destMode.set('tous');
    this.loadUsers('tous', toIds);
  }

  private loadStaffUsers(mode: DestMode, selectUserIds: string[] = []): void {
    const role = mode === 'tous' ? undefined : mode;
    this.familleApi.listUsers(role).subscribe({
      next: (users) => {
        this.usersList.set(users);
        this.usersLoading.set(false);
        const selected = users.filter((u) => selectUserIds.includes(u._id)).map((u) => u._id);
        if (selected.length > 0) {
          this.newDestinataire.set(selected[selected.length - 1]);
          this.newDestinataires.set(selected);
        }
      },
      error: () => this.usersLoading.set(false),
    });
  }

  ngOnDestroy(): void {
    this.socketSubs.forEach((s) => s.unsubscribe());
    this.stopMediaStream();
    this.clearVoice();
  }

  private subscribeToSocket(): void {
    const newMsgSub = this.chatSocket.newMessage$.subscribe((msg: SocketNewMessage) => {
      const myId = this.auth.currentUser()?.userId;
      if (msg.destinataireId !== myId) return;
      // Ajout en tête de boîte de réception sans recharger
      const asMessage: Message = {
        _id: msg._id,
        sujet: msg.sujet,
        corps: msg.corps,
        expediteurId: msg.expediteurId,
        expediteurEmail: msg.expediteurEmail,
        expediteurRole: msg.expediteurRole,
        destinataireId: msg.destinataireId,
        lu: false,
        type: msg.type,
        audioUrl: msg.audioUrl,
        audioMimeType: msg.audioMimeType,
        audioDurationSeconds: msg.audioDurationSeconds,
        audioSizeBytes: msg.audioSizeBytes,
        createdAt: msg.createdAt,
      };
      this.inbox.update((msgs) => [asMessage, ...msgs]);
      this.unreadMessages.increment(this.isVoiceMessage(asMessage));
    });

    const readSub = this.chatSocket.messageRead$.subscribe(({ messageId }) => {
      this.sent.update((msgs) => msgs.map((m) => (m._id === messageId ? { ...m, lu: true } : m)));
    });

    this.socketSubs.push(newMsgSub, readSub);
  }

  openCompose(): void {
    this.showCompose.set(!this.showCompose());
    if (this.showCompose()) {
      this.loadUsers(this.isParentOnly() ? 'tous' : this.destMode());
    } else {
      this.newDestinataire.set('');
      this.newDestinataires.set([]);
      this.newSujet.set('');
      this.newCorps.set('');
      this.destSearch.set('');
      this.clearVoice();
    }
  }

  setDestMode(mode: DestMode): void {
    if (this.isParentOnly()) {
      return;
    }
    this.destMode.set(mode);
    this.newDestinataire.set('');
    this.newDestinataires.set([]);
    this.destSearch.set('');
    this.loadUsers(mode);
  }

  toggleDestinataire(id: string): void {
    this.newDestinataires.update((ids) =>
      ids.includes(id) ? ids.filter((current) => current !== id) : [...ids, id],
    );
    this.newDestinataire.set(id);
  }

  selectFilteredUsers(): void {
    const ids = this.filteredUsers().map((user) => user._id);
    if (ids.length === 0) return;
    this.newDestinataires.update((current) => [...new Set([...current, ...ids])]);
    this.newDestinataire.set(ids[ids.length - 1]);
  }

  clearSelectedUsers(): void {
    this.newDestinataire.set('');
    this.newDestinataires.set([]);
  }

  /** Nom affichable d'un destinataire : replie sur l'email si prénom/nom absents. */
  destinataireLabel(u: { prenom: string | null; nom: string | null; email: string }): string {
    const nomComplet = `${u.prenom ?? ''} ${u.nom ?? ''}`.trim();
    return nomComplet || u.email;
  }

  applyVoiceCategory(category: VoiceCategory): void {
    this.newSujet.set(this.ts.t(`messages.voiceCategories.${category.key}.subject`));
    if (!this.newCorps().trim() || this.newCorps() === 'Message vocal Doniso') {
      this.newCorps.set(this.ts.t(`messages.voiceCategories.${category.key}.fallback`));
    }
  }

  isVoiceMessage(message: Message): boolean {
    return message.type === 'vocal' && Boolean(message.audioUrl);
  }

  voiceIcon(message: Message): string {
    const subject = message.sujet.toLowerCase();
    return (
      this.voiceCategories.find((category) =>
        subject.includes(this.voiceCategorySubject(category.key).toLowerCase()),
      )?.icon ?? '▶'
    );
  }

  voiceStatusLabel(message: Message): string {
    if (!this.isParentOnly())
      return message.lu ? this.ts.t('messages.vocalEcoute') : this.ts.t('messages.messageVocal');
    return message.lu ? this.ts.t('messages.vocalEcoute') : this.ts.t('messages.aEcouter');
  }

  loadUsers(mode: DestMode, selectUserIds: string[] | string = []): void {
    this.usersLoading.set(true);
    const ids = Array.isArray(selectUserIds) ? selectUserIds : selectUserIds ? [selectUserIds] : [];
    if (!this.isParentOnly()) {
      this.loadStaffUsers(mode, ids);
      return;
    }

    this.messagesApi.getAllowedRecipients().subscribe({
      next: (data) => {
        this.usersList.set(data);
        this.usersLoading.set(false);
        const selected = data.filter((u) => ids.includes(u._id)).map((u) => u._id);
        if (selected.length > 0) {
          this.newDestinataire.set(selected[selected.length - 1]);
          this.newDestinataires.set(selected);
        } else if (ids.length > 0) {
          this.error.set("Ce destinataire n'est pas autorisé pour votre compte parent.");
        }
      },
      error: () => this.usersLoading.set(false),
    });
  }

  loadInbox(): void {
    this.loading.set(true);
    this.error.set(null);
    const isSearching = Boolean(this.searchInbox().trim());
    const page = isSearching ? 1 : this.inboxPage();
    const limit = isSearching ? this.SEARCH_FETCH_LIMIT : this.PAGE_SIZE;

    this.messagesApi
      .getInbox(this.ecoleId, page, limit)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ items, total }) => {
          // Page devenue hors bornes (ex: suppression du dernier message de la dernière
          // page) : se recaler sur la dernière page réellement disponible.
          if (!isSearching && items.length === 0 && total > 0 && page > 1) {
            this.inboxPage.set(Math.max(1, Math.ceil(total / this.PAGE_SIZE)));
            this.loadInbox();
            return;
          }
          this.inbox.set(items);
          if (!isSearching) {
            this.inboxTotal.set(total);
          } else {
            // Idem en mode recherche : le total filtré peut avoir diminué (suppression).
            const maxPage = Math.max(1, Math.ceil(this.filteredInbox().length / this.PAGE_SIZE));
            if (this.inboxPage() > maxPage) this.inboxPage.set(maxPage);
          }
          this.scrollToPendingMessage();
        },
        error: () => this.error.set(this.ts.t('messages.errBoite')),
      });
  }

  /**
   * Localise le message ciblé par le deep-link `?open=<id>` du tableau de bord parmi
   * un lot élargi de messages récents, positionne la vraie page serveur qui le contient,
   * puis charge cette page normalement (voir loadInbox()).
   */
  private pendingScrollId: string | null = null;

  private locateAndLoadOpenedMessage(): void {
    const id = this.openedMessageId();
    if (!id) {
      this.loadInbox();
      return;
    }
    this.loading.set(true);
    this.messagesApi.getInbox(this.ecoleId, 1, this.SEARCH_FETCH_LIMIT).subscribe({
      next: ({ items }) => {
        const index = items.findIndex((m) => m._id === id);
        if (index !== -1) {
          this.inboxPage.set(Math.floor(index / this.PAGE_SIZE) + 1);
          this.expandedIds.set(new Set(this.expandedIds()).add(id));
          this.pendingScrollId = id;
        }
        this.loadInbox();
      },
      error: () => this.loadInbox(),
    });
  }

  private scrollToPendingMessage(): void {
    const id = this.pendingScrollId;
    if (!id) return;
    this.pendingScrollId = null;
    this.markRead(id);
    setTimeout(() => {
      document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 0);
    setTimeout(() => this.openedMessageId.set(null), 2000);
  }

  loadSent(): void {
    this.loading.set(true);
    this.error.set(null);
    const isSearching = Boolean(this.searchSent().trim());
    const page = isSearching ? 1 : this.sentPage();
    const limit = isSearching ? this.SEARCH_FETCH_LIMIT : this.PAGE_SIZE;

    this.messagesApi
      .getSent(this.ecoleId, page, limit)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ items, total }) => {
          if (!isSearching && items.length === 0 && total > 0 && page > 1) {
            this.sentPage.set(Math.max(1, Math.ceil(total / this.PAGE_SIZE)));
            this.loadSent();
            return;
          }
          this.sent.set(items);
          if (!isSearching) {
            this.sentTotal.set(total);
          } else {
            const maxPage = Math.max(1, Math.ceil(this.filteredSent().length / this.PAGE_SIZE));
            if (this.sentPage() > maxPage) this.sentPage.set(maxPage);
          }
        },
        error: () => this.error.set(this.ts.t('messages.errEnvoyes')),
      });
  }

  loadUnread(): void {
    this.unreadMessages.refresh(this.ecoleId);
  }

  switchTab(tab: 'inbox' | 'sent'): void {
    this.activeTab.set(tab);
    if (tab === 'inbox') {
      this.loadInbox();
    } else {
      this.loadSent();
    }
  }

  async sendMessage(): Promise<void> {
    const destinataireIds = this.newDestinataires().length
      ? this.newDestinataires()
      : this.newDestinataire()
        ? [this.newDestinataire()]
        : [];
    const hasVoice = Boolean(this.voiceBlob());
    if (destinataireIds.length === 0 || !this.newSujet() || (!this.newCorps() && !hasVoice)) {
      return;
    }
    const ok = await this.confirmSvc.confirm({
      title: hasVoice ? this.ts.t('messages.envoyerVocal') : this.ts.t('messages.envoyerMessage'),
      message: `Envoyer "${this.newSujet()}" à ${destinataireIds.length} destinataire(s) ?`,
    });
    if (!ok) return;

    this.loading.set(true);
    this.error.set(null);
    this.success.set(null);

    const payload = {
      ecoleId: this.ecoleId,
      destinataireIds,
      sujet: this.newSujet(),
      corps: this.newCorps() || 'Message vocal Doniso',
      audioDurationSeconds: this.voiceDurationSeconds() ?? undefined,
    };
    const request = hasVoice
      ? this.messagesApi.sendVoice(payload, this.voiceBlob()!)
      : this.messagesApi.send(payload);

    request.pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => {
        this.success.set(
          hasVoice ? this.ts.t('messages.succesVocal') : this.ts.t('messages.succesEnvoye'),
        );
        this.showCompose.set(false);
        this.newSujet.set('');
        this.newCorps.set('');
        this.newDestinataire.set('');
        this.newDestinataires.set([]);
        this.clearVoice();
        this.loadUnread();
      },
      error: (err: unknown) => this.error.set(this.messageError(err)),
    });
  }

  private messageError(err: unknown): string {
    const apiError = err as { error?: { message?: string | string[] } };
    const message = apiError?.error?.message;
    if (Array.isArray(message)) return message.join(' • ');
    return message || "Impossible d'envoyer le message.";
  }

  async startVoiceRecording(): Promise<void> {
    this.voiceError.set(null);
    if (!this.canUseRecorder()) {
      this.voiceError.set("L'enregistrement vocal n'est pas disponible sur ce navigateur.");
      return;
    }
    try {
      this.clearVoice();
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.voiceChunks = [];
      this.mediaRecorder = new MediaRecorder(this.mediaStream, this.bestRecorderOptions());
      this.voiceStartedAt = Date.now();
      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) this.voiceChunks.push(event.data);
      };
      this.mediaRecorder.onstop = () => this.finalizeVoiceRecording();
      this.mediaRecorder.start();
      this.voiceRecording.set(true);
    } catch {
      this.voiceError.set("Impossible d'accéder au micro.");
      this.stopMediaStream();
    }
  }

  stopVoiceRecording(): void {
    if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') return;
    this.mediaRecorder.stop();
    this.voiceRecording.set(false);
    this.stopMediaStream();
  }

  clearVoice(): void {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.onstop = null;
      this.mediaRecorder.stop();
      this.voiceRecording.set(false);
    }
    this.stopMediaStream();
    this.voiceBlob.set(null);
    this.voiceDurationSeconds.set(null);
    const url = this.voicePreviewUrl();
    if (url) URL.revokeObjectURL(url);
    this.voicePreviewUrl.set(null);
    this.voiceChunks = [];
  }

  private finalizeVoiceRecording(): void {
    const type = this.mediaRecorder?.mimeType || 'audio/webm';
    const blob = new Blob(this.voiceChunks, { type });
    if (blob.size === 0) {
      this.voiceError.set(this.ts.t('messages.errAucunSon'));
      return;
    }
    this.voiceBlob.set(blob);
    this.voiceDurationSeconds.set(
      Math.max(1, Math.round((Date.now() - this.voiceStartedAt) / 1000)),
    );
    this.voicePreviewUrl.set(URL.createObjectURL(blob));
  }

  private bestRecorderOptions(): MediaRecorderOptions | undefined {
    const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    const mimeType = preferred.find((type) => MediaRecorder.isTypeSupported(type));
    return mimeType ? { mimeType } : undefined;
  }

  private stopMediaStream(): void {
    this.mediaStream?.getTracks().forEach((track) => track.stop());
    this.mediaStream = null;
  }

  markRead(id: string): void {
    const msg = this.inbox().find((m) => m._id === id);
    if (!msg || msg.lu) return; // déjà lu, rien à faire

    const isVoice = this.isVoiceMessage(msg);
    this.inbox.update((msgs) => msgs.map((m) => (m._id === id ? { ...m, lu: true } : m)));
    this.unreadMessages.decrement(isVoice); // mise à jour immédiate du badge nav

    this.messagesApi.markAsRead(id).subscribe({
      next: () => {},
      error: () => {
        this.inbox.update((msgs) => msgs.map((m) => (m._id === id ? { ...m, lu: false } : m)));
        this.unreadMessages.refresh(this.ecoleId);
        this.error.set(this.ts.t('messages.errMarquerLu'));
      },
    });
  }

  async deleteMsg(id: string): Promise<void> {
    const ok = await this.confirmSvc.confirm({
      title: this.ts.t('messages.supprimerMessage'),
      message: this.ts.t('messages.confirmSupprimer'),
      confirmLabel: 'Supprimer',
      type: 'danger',
    });
    if (!ok) return;
    const inboxMsg = this.inbox().find((m) => m._id === id);
    const wasInSent = this.sent().some((m) => m._id === id);
    this.messagesApi.deleteMessage(id).subscribe({
      next: () => {
        // Recharge la page courante depuis le serveur : total et remplissage de page
        // restent exacts (le message suivant remonte automatiquement combler le vide).
        if (inboxMsg) {
          if (!inboxMsg.lu) this.unreadMessages.decrement(this.isVoiceMessage(inboxMsg));
          this.loadInbox();
        }
        if (wasInSent) this.loadSent();
      },
      error: () => this.error.set('Impossible de supprimer le message.'),
    });
  }
}
