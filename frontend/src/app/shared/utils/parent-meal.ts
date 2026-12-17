import type { CantineHistoryItem } from '../../core/services/parent-api.service';
import type { TranslationService } from '../../core/services/translation.service';

type Meal = Partial<CantineHistoryItem>;

export function mealMenu(item: Meal): string {
  const menu = item.menuCantine;
  const parts = typeof menu === 'string' ? menu.split(/[·|,]|\s+-\s+/) : menu;
  return (
    parts
      ?.map((part) => part.trim())
      .filter(Boolean)
      .join(' · ') ||
    [item.platPrincipal, item.accompagnement, item.dessert, item.boisson]
      .filter(Boolean)
      .join(' · ')
  );
}

export function mealLabel(ts: TranslationService, value: Meal['repas']): string {
  if (value === 'mange' || value === 'non_mange' || value === 'absent' || value === 'partiel')
    return ts.t('cantineRepas.etats.' + value);
  const labels = { rien: 'Rien', peu: 'Peu', bien: 'Bien', tout: 'Tout' };
  return ts.t('parentDashboard.repas' + ((value && labels[value]) || 'NonRenseigne'));
}
