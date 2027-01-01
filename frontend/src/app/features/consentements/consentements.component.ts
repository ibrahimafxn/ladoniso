import { ModuleBarComponent } from '../../shared/module-bar/module-bar.component';
import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';
import { TranslationService } from '../../core/services/translation.service';
import { ElevesApiService, Eleve } from '../../core/services/eleves-api.service';
import {
  ConsentsApiService,
  Consentement,
  ConsentementDetaille,
  TypeConsentement,
} from '../../core/services/consentements-api.service';
import { RgpdApiService } from '../../core/services/rgpd-api.service';

interface EnfantConsent {
  enfant: Eleve;
  consent: Consentement | null;
  indisponible?: boolean;
}

/**
 * Ce que chaque état veut dire, en clair. Les codes internes ne parlent à
 * personne, et « non renseigné » doit se lire différemment d'un refus.
 */
const ETATS: Record<string, { texte: string; ton: string; icone: string }> = {
  ACCORDE: { texte: 'Accordé', ton: 'oui', icone: '✓' },
  REFUSE: { texte: 'Refusé', ton: 'non', icone: '✕' },
  RETIRE: { texte: 'Retiré', ton: 'retire', icone: '⏸' },
  NON_RENSEIGNE: { texte: 'Non renseigné', ton: 'vide', icone: '○' },
};

@Component({
  selector: 'app-consentements',
  standalone: true,
  imports: [ModuleBarComponent, CommonModule],
  templateUrl: './consentements.component.html',
  styleUrl: './consentements.component.scss',
})
export class ConsentsComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly ts = inject(TranslationService);
  private elevesApi = inject(ElevesApiService);
  private consentsApi = inject(ConsentsApiService);
  private rgpdApi = inject(RgpdApiService);

  readonly ecoleId = this.auth.currentUser()?.ecoleId ?? '';

  rows = signal<EnfantConsent[]>([]);
  loading = signal(true);

  /**
   * Les sept consentements ne sont chargés QUE pour l'enfant déplié : cet
   * écran liste déjà tous les élèves de l'école pour la direction, y
   * ajouter sept lignes par enfant multiplierait les requêtes sans que
   * personne ne les lise.
   */
  private detailRequest = 0;
  readonly detailOuvert = signal<string | null>(null);
  readonly detail = signal<ConsentementDetaille[]>([]);
  readonly detailChargement = signal(false);
  readonly actionEnCours = signal<string | null>(null);
  readonly messageDetail = signal<string | null>(null);
  exportingPdf = signal<string | null>(null);
  exportMsg = signal<string | null>(null);

  ngOnInit(): void {
    this.elevesApi.getEleves(this.ecoleId).subscribe({
      next: (enfants) => {
        let remaining = enfants.length;
        if (remaining === 0) {
          this.loading.set(false);
          return;
        }
        const result: EnfantConsent[] = [];
        enfants.forEach((enfant) => {
          this.consentsApi.getByEleve(enfant._id).subscribe({
            next: (consent) => {
              result.push({ enfant, consent });
              if (--remaining === 0) {
                this.rows.set(result);
                this.loading.set(false);
              }
            },
            error: () => {
              result.push({ enfant, consent: null, indisponible: true });
              if (--remaining === 0) {
                this.rows.set(result);
                this.loading.set(false);
              }
            },
          });
        });
      },
      error: () => this.loading.set(false),
    });
  }

  exportRGPDPdf(eleveId: string, prenom: string): void {
    this.exportingPdf.set(eleveId);
    this.exportMsg.set(null);
    this.rgpdApi.exportPortabilitePdf(eleveId).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob as Blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `export-rgpd-${prenom.toLowerCase()}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        this.exportingPdf.set(null);
        this.exportMsg.set(`PDF de ${prenom} exporté.`);
      },
      error: () => {
        this.exportingPdf.set(null);
        this.exportMsg.set("Erreur lors de l'export PDF.");
      },
    });
  }

  /**
   * Seule la direction décide ; le parent consulte (cf. pied de section).
   *
   * `computed` et non un accesseur : un accesseur serait réévalué à chaque
   * cycle de détection de changements, et le template le lit dans une
   * condition — Angular signalait alors une expression changeant après
   * vérification.
   */
  readonly peutAgir = computed(() => {
    const roles = this.auth.currentUser()?.roles ?? [];
    return roles.includes('DIRECTEUR') || roles.includes('ADMIN');
  });

  etat(statut: string) {
    return ETATS[statut] ?? { texte: statut, ton: 'vide', icone: '○' };
  }

  basculerDetail(eleveId: string): void {
    if (this.actionEnCours()) return;
    this.detailRequest++;
    this.detail.set([]);
    if (this.detailOuvert() === eleveId) {
      this.detailOuvert.set(null);
      this.detailChargement.set(false);
      return;
    }
    this.detailOuvert.set(eleveId);
    this.messageDetail.set(null);
    this.chargerDetail(eleveId);
  }

  private chargerDetail(eleveId: string): void {
    const request = ++this.detailRequest;
    this.detailChargement.set(true);
    this.consentsApi.registreParEleve(eleveId).subscribe({
      next: (liste) => {
        if (request !== this.detailRequest) return;
        this.detail.set(liste);
        this.detailChargement.set(false);
        const image = liste.find(item => item.type === 'DROIT_IMAGE');
        if (!image) return;
        const consent = image.statut === 'NON_RENSEIGNE' ? null : {
          accord: image.actif,
          dateSignature: image.dateSignature,
          dateRetrait: image.dateRetrait,
        };
        this.rows.update(rows => rows.map(row =>
          row.enfant._id === eleveId ? { ...row, consent, indisponible: false } : row,
        ));
      },
      error: () => {
        if (request !== this.detailRequest) return;
        this.detail.set([]);
        this.detailChargement.set(false);
        this.rows.update(rows => rows.map(row =>
          row.enfant._id === eleveId ? { ...row, indisponible: true } : row,
        ));
        this.messageDetail.set([this.messageDetail(), 'Les consentements n’ont pas pu être chargés.'].filter(Boolean).join(' '));
      },
    });
  }

  accorder(eleveId: string, type: TypeConsentement, accord: boolean): void {
    if (!this.peutAgir() || this.actionEnCours() || this.detailChargement() || this.detailOuvert() !== eleveId) return;
    this.messageDetail.set(null);
    this.actionEnCours.set(type);
    this.consentsApi.enregistrer({ eleveId, type, accord }).subscribe({
      next: (res) => {
        this.messageDetail.set(res.message ?? null);
        this.actionEnCours.set(null);
        this.chargerDetail(eleveId);
      },
      error: (e: { error?: { message?: string } }) => {
        this.actionEnCours.set(null);
        this.messageDetail.set(e?.error?.message ?? 'Cette décision n’a pas pu être enregistrée.');
      },
    });
  }

  retirer(eleveId: string, type: TypeConsentement): void {
    if (!this.peutAgir() || this.actionEnCours() || this.detailChargement() || this.detailOuvert() !== eleveId) return;
    this.messageDetail.set(null);
    this.actionEnCours.set(type);
    this.consentsApi.retirer(eleveId, type).subscribe({
      next: (res) => {
        this.actionEnCours.set(null);
        this.messageDetail.set(res.message);
        this.chargerDetail(eleveId);
      },
      error: (e: { error?: { message?: string } }) => {
        this.actionEnCours.set(null);
        this.messageDetail.set(e?.error?.message ?? 'Ce retrait n’a pas pu être enregistré.');
      },
    });
  }

  formatDate(d: string | null | undefined): string {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }
}
