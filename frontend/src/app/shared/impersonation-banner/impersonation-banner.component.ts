import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../core/auth/auth.service';

/**
 * Bannière persistante affichée quand un SUPER_ADMIN incarne un établissement
 * (US supervision — pilotage premium). Permet de revenir en un clic à la
 * console super-admin sans se reconnecter.
 */
@Component({
  selector: 'app-impersonation-banner',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (auth.impersonationContext(); as ctx) {
      <div class="impersonation-banner">
        <span class="impersonation-dot"></span>
        <span
          >Vous pilotez <strong>{{ ctx.schoolName }}</strong> en tant qu'administrateur ·
          {{
            auth.currentUser()?.impersonationReadOnly ? 'lecture seule' : 'modifications autorisées'
          }}</span
        >
        <button type="button" class="exit-btn" (click)="auth.exitImpersonation()">
          Revenir à la console super-admin
        </button>
      </div>
    }
  `,
  styles: [
    `
      .impersonation-banner {
        position: sticky;
        top: 0;
        z-index: 10000;
        display: flex;
        align-items: center;
        gap: 0.6rem;
        padding: 0.6rem 1rem;
        background: linear-gradient(90deg, #7c3aed, #4f46e5);
        color: #fff;
        font-size: 0.85rem;
        font-weight: 600;
        box-shadow: 0 4px 14px rgba(79, 70, 229, 0.35);
        flex-wrap: wrap;
      }
      .impersonation-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #fde047;
        flex-shrink: 0;
        animation: pulse 1.4s infinite;
      }
      .exit-btn {
        margin-left: auto;
        padding: 0.32rem 0.85rem;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.4);
        background: rgba(255, 255, 255, 0.14);
        color: #fff;
        font-size: 0.8rem;
        font-weight: 700;
        cursor: pointer;
        min-height: 36px;
        &:hover {
          background: rgba(255, 255, 255, 0.24);
        }
      }
      @keyframes pulse {
        0%,
        100% {
          opacity: 1;
        }
        50% {
          opacity: 0.35;
        }
      }
      @media (max-width: 768px) {
        .impersonation-banner {
          font-size: 0.78rem;
          padding: 0.55rem 0.75rem;
        }
        .exit-btn {
          margin-left: 0;
          width: 100%;
        }
      }
    `,
  ],
})
export class ImpersonationBannerComponent {
  readonly auth = inject(AuthService);
}
