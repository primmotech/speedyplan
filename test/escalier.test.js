import test from 'node:test';
import assert from 'node:assert/strict';
import { nouvelEscalier, ajusterJonctions, geometrieEscalier, hauteurAFranchir } from '../escalier.js';
import { nouvelleTremie } from '../tremie.js';

const salle = () => ({ piece: { murs: [{ longueur: 600, angle: 90 }, { longueur: 400, angle: 90 }, { longueur: 600, angle: 90 }, { longueur: 400, angle: 90 }], ferme: true, angleA: 90 }, hauteurs: {} });
const tremie = () => {
  const t = nouvelleTremie('plafond');
  Object.assign(t, { coin: 0, d1: 100, d2: 100, plancher: 25 });
  t.contour = { murs: [{ longueur: 250, angle: 90 }, { longueur: 90, angle: 90 }, { longueur: 250, angle: 90 }, { longueur: 90, angle: 90 }], ferme: true, angleA: 90 };
  return t;
};
const fini = (g) => g.marches.every((m) => m.poly.every((p) => Number.isFinite(p.x + p.y)) && Number.isFinite(m.z));

test('escalier droit : marches, contremarche et hauteur', () => {
  const R = salle(), t = tremie();
  const e = nouvelEscalier(); e.present = true; e.largeur = 90; e.cote = 1; e.volees[0] = { marches: 12, longueur: 300 };
  const H = hauteurAFranchir(R, t);
  assert.equal(H, 275);
  const g = geometrieEscalier(R, t, e, H);
  assert.equal(g.nbMarches, 12);
  assert.ok(Math.abs(g.contremarche - 275 / 13) < 0.01);
  assert.equal(g.marches.length, 12);
  assert.ok(Math.abs(g.marches[11].z - 12 * 275 / 13) < 0.01);
  assert.ok(fini(g));
});

test('quart tournant avec palier, double quart avec marches balancées, demi-tour', () => {
  const R = salle(), t = tremie();
  for (const [jonc, attendu] of [
    [[{ type: 'palier', angle: 90, sens: 'gauche', profondeur: 90 }], 8 + 1 + 8],
    [[{ type: 'balance', angle: 90, sens: 'droite' }, { type: 'balance', angle: 90, sens: 'droite' }], 8 * 3 + 6],
    [[{ type: 'palier', angle: 180, sens: 'gauche', profondeur: 90 }], 17],
    [[{ type: 'palier', angle: 0, sens: 'gauche', profondeur: 100 }], 17],
  ]) {
    const e = nouvelEscalier(); e.present = true; e.largeur = 90; e.cote = 0;
    ajusterJonctions(e, jonc.length);
    jonc.forEach((j, i) => { e.jonctions[i] = j; });
    const g = geometrieEscalier(R, t, e, 275);
    assert.equal(g.nbMarches, attendu, JSON.stringify(jonc));
    assert.ok(fini(g));
    // la dernière marche est la plus haute, juste sous le niveau de l'étage
    assert.ok(g.marches[g.marches.length - 1].z < 275);
  }
});

import { construireTout } from '../vue3d.js';
test('3D : les marches de l\'escalier sont dessinées', () => {
  const s = salle();
  s.entree = { epaisseurMur: 20, porte: null }; s.ouvertures = []; s.nbOuv = {}; s.epaisseurs = { 0: 20, 1: 20, 2: 20, 3: 20 }; s.lien = null; s.pieces = [];
  s.hauteurs = [0, 1, 2, 3].reduce((o, i) => ({ ...o, [i]: { constante: true, valeur: 250, points: [] } }), {});
  const t = tremie();
  t.escalier = nouvelEscalier(); t.escalier.present = true; t.escalier.cote = 2;
  t.escalier.volees[0] = { marches: 12, longueur: 300 };
  s.tremies = [t];
  const m = construireTout({ ...s, pieces: [], tremies: s.tremies });
  assert.ok(m);
  assert.equal(m.faces.filter((f) => f.kind === 'stair').length, 12);
  assert.ok(m.faces.every((f) => f.pts.every((p) => Number.isFinite(p.x + p.y + p.z))));
});
