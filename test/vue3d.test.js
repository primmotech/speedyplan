import test from 'node:test';
import assert from 'node:assert/strict';
import { construire, projeter } from '../vue3d.js';

const etat = (extra = {}) => ({
  entree: { epaisseurMur: 30, porte: { largeur: 90, hauteur: 215, distanceCoinGauche: 60, ouverture: 'interieur', charniere: 'gauche' } },
  piece: { murs: [{ longueur: 500, angle: 90 }, { longueur: 300, angle: 90 }, { longueur: 500, angle: 90 }, { longueur: 300, angle: 90 }], ferme: true },
  ouvertures: [{ mur: 1, type: 'fenetre', mode: 'fixe', largeur: 120, hauteur: 110, allege: 90, distanceCoinGauche: 90 }],
  epaisseurs: { 0: 30, 1: 30, 2: 25, 3: 25 },
  hauteurs: { 1: { constante: false, points: [{ x: 0, h: 250 }, { x: 150, h: 300 }, { x: 300, h: 260 }] } },
  ...extra,
});

test('construction 3D : faces finies, ouvertures découpées', () => {
  const m = construire(etat());
  assert.ok(m && m.faces.length > 30);
  for (const f of m.faces) for (const p of f.pts) assert.ok(Number.isFinite(p.x + p.y + p.z));
  assert.ok(m.hmax >= 300);
  assert.ok(m.faces.some((f) => f.kind === 'glass') && m.faces.some((f) => f.kind === 'door'));
});

test('projection : aucune valeur NaN, murs de devant masqués', () => {
  const m = construire(etat());
  const tout = projeter(m, 400, 300, { az: 0.5, el: 0.7, zoom: 1 }, true);
  const coupe = projeter(m, 400, 300, { az: 0.5, el: 0.7, zoom: 1 }, false);
  assert.ok(coupe.length < tout.length);
  for (const f of tout) for (const p of f.P) assert.ok(Number.isFinite(p.X + p.Y));
});

test('pièce non fermée : pas de 3D', () => {
  const e = etat(); e.piece.ferme = false;
  assert.equal(construire(e), null);
});
