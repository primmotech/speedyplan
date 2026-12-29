import test from 'node:test';
import assert from 'node:assert/strict';
import { nouvelleTremie, origineTremie, polygoneTremie, geomEtage, polygoneTremieEtage } from '../tremie.js';
import { planTremieSVG } from '../plantremie.js';

const salle = (a, b) => ({ piece: { murs: [{ longueur: a, angle: 90 }, { longueur: b, angle: 90 }, { longueur: a, angle: 90 }, { longueur: b, angle: 90 }], ferme: true, angleA: 90 } });
const tremie = () => {
  const t = nouvelleTremie('plafond');
  Object.assign(t, { coin: 0, d1: 100, d2: 50 });
  t.contour = { murs: [{ longueur: 200, angle: 90 }, { longueur: 80, angle: 90 }, { longueur: 200, angle: 90 }, { longueur: 80, angle: 90 }], ferme: true, angleA: 90 };
  return t;
};

test('trémie : coin 1, 100 cm du mur 1 et 50 cm du dernier mur', () => {
  const S = salle(400, 300), t = tremie();
  const o = origineTremie(S, t);
  // coin 1 = (0,0) ; distance au mur 1 (y = 0) = 100 → y = 100 ; distance au dernier mur (x = 0) = 50 → x = 50
  assert.ok(Math.abs(o.T0.x - 50) < 1e-6 && Math.abs(o.T0.y - 100) < 1e-6, JSON.stringify(o.T0));
  const poly = polygoneTremie(S, t);
  assert.equal(poly.length, 4);
  assert.ok(poly.every((p) => p.x >= 49.9 && p.x <= 250.1 && p.y >= 99.9 && p.y <= 180.1));
});

test('à l\'étage : on retrouve la même trémie avec les mêmes distances', () => {
  const haut = salle(500, 400);
  const lien = { d1: 100, d2: 50, angle: 0 };
  const g = geomEtage(haut, lien);
  assert.ok(Math.abs(g.v.x - 50) < 1e-6 && Math.abs(g.v.y - 100) < 1e-6);
  const poly = polygoneTremieEtage(haut, lien, tremie());
  assert.equal(poly.length, 4);
});

test('dessins de trémie sans NaN', () => {
  const S = salle(400, 300), t = tremie();
  for (const m of ['coin', 'distances', 'contour']) {
    const svg = planTremieSVG(S, t, m, { mesure: { longueur: 100, angle: 90, focus: 'longueur' } });
    assert.ok(!svg.includes('NaN'), m);
  }
  const incomplet = { ...nouvelleTremie('sol'), coin: 1 };
  assert.ok(!planTremieSVG(S, incomplet, 'distances').includes('NaN'));
});

import { construireTout } from '../vue3d.js';
import { etagesSalles, salles } from '../assemblage.js';

test('3D : l\'étage est empilé et son plancher est percé par la trémie', () => {
  const R = (a, b) => salle(a, b).piece;
  const bas = { piece: R(400, 300), entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: { 0: 20, 1: 20, 2: 20, 3: 20 }, hauteurs: { plafond: { horizontal: true, valeur: 250 } }, lien: null, tremies: [tremie()] };
  bas.tremies[0].plancher = 25;
  const e = {
    adresse: {}, azimut: 0, pieces: [bas],
    piece: R(400, 300), entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: { 0: 20, 1: 20, 2: 20, 3: 20 }, hauteurs: { plafond: { horizontal: true, valeur: 250 } },
    lien: { de: 0, ouv: 't0', d1: 100, d2: 50, angle: 0, decalage: { along: 0, normal: 0 } }, tremies: [],
  };
  assert.deepEqual(etagesSalles(salles(e)), [0, 1]);
  const m = construireTout(e);
  const planchers = m.faces.filter((f) => f.kind === 'floor');
  assert.equal(planchers.length, 2);
  const haut = planchers.find((f) => f.z > 0);
  assert.ok(Math.abs(haut.z - 275) < 1e-6, String(haut.z));
  assert.equal(haut.trous.length, 1);
  assert.ok(m.faces.every((f) => f.pts.every((p) => Number.isFinite(p.x + p.y + p.z))));
});

test('3D : cave sous une trémie de sol — niveau négatif et plancher du dessus percé', () => {
  const R = (a, b) => salle(a, b).piece;
  const t = tremie(); t.sens = 'sol'; t.plancher = 25;
  const hau = { plafond: { horizontal: true, valeur: 250 } };
  const ep = { 0: 20, 1: 20, 2: 20, 3: 20 };
  const haut = { piece: R(400, 300), entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: ep, hauteurs: hau, lien: null, tremies: [t] };
  const e = {
    adresse: {}, azimut: 0, pieces: [haut],
    piece: R(400, 300), entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: ep, hauteurs: { 0: { constante: true, valeur: 220 }, 1: { constante: true, valeur: 220 }, 2: { constante: true, valeur: 220 }, 3: { constante: true, valeur: 220 } },
    lien: { de: 0, ouv: 't0', d1: 100, d2: 50, angle: 0, decalage: { along: 0, normal: 0 } }, tremies: [],
  };
  assert.deepEqual(etagesSalles(salles(e)), [0, -1]);
  const m = construireTout(e);
  const pl = m.faces.filter((f) => f.kind === 'floor');
  const cave = pl.find((f) => f.z < 0), rez = pl.find((f) => f.z === 0);
  assert.ok(Math.abs(cave.z + 245) < 1e-6, String(cave.z)); // −25 − 220
  assert.equal(rez.trous.length, 1);
  assert.equal(cave.trous.length, 0);
});

test('3D : un cran de hauteur (deux points de même abscisse) donne un trait vertical', () => {
  const R = salle(500, 300).piece;
  const e = {
    adresse: {}, azimut: 0, pieces: [], piece: R, entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: { 0: 20, 1: 20, 2: 20, 3: 20 },
    hauteurs: { 0: { constante: false, points: [{ x: 0, h: 250 }, { x: 250, h: 250 }, { x: 250, h: 400 }, { x: 500, h: 400 }] } },
    lien: null, tremies: [],
  };
  const m = construireTout(e);
  const hauts = m.faces.filter((f) => f.mur === 0 && f.kind === 'inner').map((f) => f.pts.map((p) => p.z));
  // chaque face intérieure du mur 1 est à hauteur constante (rectangles) : jamais de pente
  assert.ok(hauts.length >= 2);
  for (const z of hauts) assert.ok(Math.abs(Math.max(...z) - Math.min(...z.filter((v) => v > 0))) < 1e-6 || z.every((v) => v === 0 || v === Math.max(...z)), JSON.stringify(z));
  assert.ok(hauts.some((z) => Math.max(...z) === 400) && hauts.some((z) => Math.max(...z) === 250));
});
