import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  CreateReinscriptionPayload,
  ReinscriptionNiveau,
  ReinscriptionParcours,
  ReinscriptionsApiService,
} from '../../core/services/reinscriptions-api.service';
import {
  MATERNELLE_ELEMENTAIRE_ANNEES_NAISSANCE,
  crecheNiveauxAutorises,
  niveauMaternelleElementaireValide as isNiveauMaternelleElementaireValide,
} from './reinscription-ladoniso.rules';

type FormModel = CreateReinscriptionPayload;

@Component({
  selector: 'app-reinscription-ladoniso',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './reinscription-ladoniso.component.html',
  styleUrl: './reinscription-ladoniso.component.scss',
})
export class ReinscriptionLadonisoComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ReinscriptionsApiService);

  readonly slug = this.route.snapshot.paramMap.get('slug') ?? 'ladoniso-bamako';
  readonly parcours = signal<ReinscriptionParcours>(
    this.route.snapshot.paramMap.get('parcours') === 'creche' ? 'creche' : 'maternelle-elementaire',
  );
  readonly loading = signal(false);
  readonly submitted = signal(false);
  readonly error = signal<string | null>(null);
  readonly confirmation = signal<string | null>(null);
  readonly isCreche = computed(() => this.parcours() === 'creche');
  readonly title = computed(() =>
    this.isCreche() ? 'Réinscription Crèche' : 'Réinscription Maternelle et Élémentaire',
  );
  readonly crecheNiveauxAutorises = computed<ReinscriptionNiveau[]>(() => {
    if (!this.isCreche()) return [];
    return crecheNiveauxAutorises(
      this.form().enfant.dateNaissance,
      this.form().redoublant === true,
    );
  });
  readonly niveauMaternelleElementaireValide = computed(() => {
    if (this.isCreche()) return true;
    return isNiveauMaternelleElementaireValide(
      this.form().enfant.dateNaissance,
      this.form().niveauDemande,
    );
  });
  readonly anneeNaissanceAttendue = computed(
    () => MATERNELLE_ELEMENTAIRE_ANNEES_NAISSANCE[this.form().niveauDemande] ?? null,
  );
  readonly niveaux = computed<Array<{ value: ReinscriptionNiveau; label: string }>>(() =>
    this.isCreche()
      ? this.crecheNiveauxAutorises().map((value) => ({
          value,
          label:
            value === 'NIDO'
              ? 'NIDO (02-18 mois)'
              : value === 'NIDO_PLUS'
                ? 'NIDO+ (18-24 mois)'
                : 'TPS (née en 2024)',
        }))
      : [
          { value: 'PS', label: 'Petite Section (2023)' },
          { value: 'MS', label: 'Moyenne Section (2022)' },
          { value: 'GS', label: 'Grande Section (2021)' },
          { value: 'CP', label: 'CP (2020)' },
          { value: 'CE1', label: 'CE1 (2019)' },
          { value: 'CE2', label: 'CE2 (2018)' },
          { value: 'CM1', label: 'CM1 (2017)' },
          { value: 'CM2', label: 'CM2 (2016)' },
        ],
  );

  readonly form = signal<FormModel>(this.emptyForm());
  readonly champsObligatoiresManquants = computed(() =>
    this.getChampsObligatoiresManquants(this.form()),
  );
  readonly formValide = computed(() => this.isValid(this.form()));

  update(path: string, value: unknown): void {
    const next = this.cloneForm(this.form()) as unknown as Record<string, unknown>;
    const keys = path.split('.');
    let cursor = next;
    for (const key of keys.slice(0, -1)) {
      cursor = cursor[key] as Record<string, unknown>;
    }
    cursor[keys[keys.length - 1]] = value;
    this.form.set(next as unknown as FormModel);

    if (this.isCreche() && path === 'enfant.dateNaissance') {
      const allowed = this.crecheNiveauxAutorises();
      if (
        allowed.length > 0 &&
        !allowed.includes(this.form().niveauDemande as ReinscriptionNiveau)
      ) {
        this.form.update((current) => ({
          ...current,
          niveauDemande: allowed[0] as ReinscriptionNiveau,
        }));
      }
    }
  }

  submit(): void {
    const payload = this.form();
    if (!this.formValide()) {
      this.error.set('Merci de remplir les champs obligatoires et d’accepter les engagements.');
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    this.api.submit(this.slug, payload).subscribe({
      next: (res) => {
        this.confirmation.set(res.message);
        this.submitted.set(true);
        this.loading.set(false);
      },
      error: () => {
        this.error.set("Le dossier n'a pas pu être envoyé. Vérifiez les champs puis réessayez.");
        this.loading.set(false);
      },
    });
  }

  private emptyForm(): FormModel {
    const parcours = this.parcours();
    return {
      parcours,
      niveauDemande: parcours === 'creche' ? 'NIDO' : 'PS',
      redoublant: false,
      formuleHoraire: 'journee_complete_cantine',
      enfant: {
        nomComplet: '',
        dateNaissance: '',
        genre: 'Fille',
        lieuNaissance: '',
        nationalite: 'Malienne',
        ageEntree: '',
        nombreFreresSoeurs: 0,
      },
      parents: {
        pere: { nomComplet: '', telephone: '', email: '' },
        mere: { nomComplet: '', telephone: '', email: '' },
      },
      urgences: [
        { nomComplet: '', telephone: '', email: '' },
        { nomComplet: '', telephone: '', email: '' },
      ],
      personnesAutorisees: [
        { nomComplet: '', lien: '', telephone: '' },
        { nomComplet: '', lien: '', telephone: '' },
      ],
      attentesObjectifs: '',
      medical: {
        poids: '',
        taille: '',
        numeroAssuranceMaladie: '',
        medecinTraitant: { nomComplet: '', telephone: '', email: '' },
        adresseMedecin: '',
        allergies: '',
        asthme: false,
        eczema: false,
        autresProblemes: '',
        antecedentsMedicaux: '',
        traitementsEnCours: '',
        vaccinationsAJour: false,
        autorisationUrgenceDoliprane: false,
      },
      autorisations: {
        initiationIslamique: false,
        activitesSorties: false,
        droitImage: false,
        retraitParPersonnesAutorisees: false,
        reglementInterieurAccepte: false,
      },
      financier: {
        responsableNom: '',
        modePaiement: 'mensuel',
        engagementAccepte: false,
      },
      creche:
        parcours === 'creche'
          ? {
              nombreBiberons: '',
              quantiteEauMl: '',
              temperatureBiberon: '',
              textureRepas: 'non_concerne',
              mangeDeTout: false,
              alimentsNonIntroduits: '',
              regimesParticuliers: '',
              couches: 'non',
              cremeFesses: '',
              toilettes: 'accompagne',
            }
          : undefined,
    };
  }

  private isValid(payload: FormModel): boolean {
    return this.getChampsObligatoiresManquants(payload).length === 0;
  }

  niveauCrecheVide(): boolean {
    return this.isCreche() && this.crecheNiveauxAutorises().length === 0;
  }

  private getChampsObligatoiresManquants(payload: FormModel): string[] {
    const missing: string[] = [];
    const hasText = (value: unknown) => typeof value === 'string' && value.trim().length > 0;

    if (!hasText(payload.enfant.nomComplet)) missing.push("nom et prénom de l'enfant");
    if (!hasText(payload.enfant.dateNaissance)) {
      missing.push('date de naissance');
    } else if (this.isCreche() && !this.crecheNiveauxAutorises().includes(payload.niveauDemande)) {
      missing.push('niveau crèche compatible avec la date de naissance');
    } else if (!this.isCreche() && !this.niveauMaternelleElementaireValide()) {
      missing.push('niveau demandé compatible avec l’année de naissance');
    }
    if (!hasText(payload.enfant.lieuNaissance)) missing.push('lieu de naissance');
    if (!hasText(payload.enfant.nationalite)) missing.push('nationalité');
    if (!hasText(payload.parents.mere.nomComplet)) missing.push('nom de la mère');
    if (!hasText(payload.parents.mere.telephone)) missing.push('téléphone de la mère');
    if (!hasText(payload.financier.responsableNom)) missing.push('responsable financier');
    if (!payload.medical.vaccinationsAJour) missing.push('vaccinations obligatoires à jour');
    if (!payload.medical.autorisationUrgenceDoliprane) {
      missing.push('autorisation soins d’urgence / Doliprane');
    }
    if (!payload.autorisations.reglementInterieurAccepte) {
      missing.push('acceptation du règlement intérieur');
    }
    if (!payload.financier.engagementAccepte) missing.push('engagement de paiement');

    return missing;
  }

  private cloneForm<T>(value: T): T {
    if (typeof structuredClone === 'function') {
      return structuredClone(value);
    }
    return JSON.parse(JSON.stringify(value)) as T;
  }
}
