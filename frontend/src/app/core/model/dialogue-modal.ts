/**
 * Ouverture et fermeture d'un <dialog> natif.
 *
 * Pourquoi un <dialog> plutôt qu'une surcouche positionnée : le cadre de
 * route de l'application porte `isolation: isolate` et `overflow-x: clip`.
 * Les deux enferment tout `position: fixed` de la page routée — un panneau
 * modal passait donc SOUS le bandeau et le bouton de menu, quel que soit son
 * z-index. La « top layer » du navigateur échappe aux deux par construction,
 * et apporte en prime le fond ::backdrop, le piège de focus et Échap.
 *
 * jsdom (28) n'implémente ni `showModal()` ni `close()`. Le repli sur la
 * propriété `open` garde les tests de rendu utiles sans rien changer au
 * comportement en navigateur.
 */
export function synchroniserDialogueModal(
  dialogue: HTMLDialogElement | undefined | null,
  doitEtreOuvert: boolean,
): void {
  if (!dialogue || dialogue.open === doitEtreOuvert) return;

  if (doitEtreOuvert) {
    if (typeof dialogue.showModal === 'function') dialogue.showModal();
    else dialogue.open = true;
    return;
  }

  if (typeof dialogue.close === 'function') dialogue.close();
  else dialogue.open = false;
}
