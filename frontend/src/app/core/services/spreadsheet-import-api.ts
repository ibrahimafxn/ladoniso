import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';

export interface SpreadsheetResult<Row> {
  total: number;
  valides: number;
  enErreur: number;
  lignes: Row[];
  committed: boolean;
  importes: number;
}

export abstract class SpreadsheetImportApi<Result> {
  private readonly http = inject(HttpClient);
  protected abstract readonly endpoint: string;
  protected abstract readonly filename: string;

  analyser(fichier: File, commit: boolean) {
    const form = new FormData();
    form.append('fichier', fichier);
    return this.http.post<Result>(`${this.endpoint}?commit=${commit}`, form);
  }

  templateUrl(): string {
    return `${this.endpoint}/template`;
  }

  async telechargerTemplate(token: string): Promise<void> {
    const res = await fetch(this.templateUrl(), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`Téléchargement refusé : ${res.status}`);
    const link = document.createElement('a');
    const url = URL.createObjectURL(await res.blob());
    try {
      link.href = url;
      link.download = this.filename;
      document.body.appendChild(link);
      link.click();
    } finally {
      link.remove();
      URL.revokeObjectURL(url);
    }
  }
}
