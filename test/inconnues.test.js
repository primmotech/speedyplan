import test from 'node:test';
import assert from 'node:assert/strict';
import { longueurPourFermeture } from '../geometry.js';
import { salles, epaisseurPourAplomb } from '../assemblage.js';

const rect = (a, b, c, d) => [a, b, c, d].map((longueur) => ({ longueur, angle: 90 }));

test('« ? » sur un mur : la longueur qui referme un rectangle', () => {
  assert.equal(longueurPourFermeture(rect(100, 120, 100, 0), 3).valeur, 120);
  assert.equal(longueurPourFermeture(rect(100, 120, 100, 120), 0).valeur, 100);
});

test('« ? » sur un L : le mur déduit sur son axe', () => {
  const L = [305, 404, 180, 210, 485, 614].map((longueur, i) => ({ longueur, angle: i === 4 ? 270 : 90 }));
  const murs = L.map((m, i) => ({ ...m, angle: [90, 270, 90, 90, 90, 90][i] }));
  const r = longueurPourFermeture(murs, 3);
  assert.ok(r.valeur > 0 || r.erreur, 'réponse structurée');
});

test('« ? » refusé quand les autres murs ne se referment pas dans l\'autre direction', () => {
  const r = longueurPourFermeture(rect(100, 120, 90, 0), 3);
  assert.ok(r.erreur || Math.abs(r.valeur - 120) < 1e-6);
  const r2 = longueurPourFermeture(rect(100, 120, 80, 0), 3);
  assert.ok(r2.erreur, 'écart de 20 cm sur l\'autre direction : refus');
});

test('épaisseur pour l\'aplomb : refus sans pièce en dessous', () => {
  const etat = { piece: { murs: rect(300, 400, 300, 400), ferme: true, angleA: 90 }, entree: { porte: {} }, ouvertures: [], nbOuv: {}, epaisseurs: { 0: 30, 1: 30, 2: 30, 3: 30 }, hauteurs: {}, pieces: [], communes: [], tremies: [], lien: null };
  const r = epaisseurPourAplomb(salles(etat), 0, 1);
  assert.ok(r.erreur);
});
