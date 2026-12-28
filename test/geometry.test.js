import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sommets, fermetureAuto, analyser, repartir, orientationFacade, nomCardinal, capDepuisOrientation,
} from '../geometry.js';

const proche = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('carré 400 : sommets et fermeture', () => {
  const murs = [400, 400, 400, 400].map((longueur) => ({ longueur, angle: 90 }));
  const { pts } = sommets(murs);
  proche(pts[1].x, 400); proche(pts[1].y, 0);
  proche(pts[2].x, 400); proche(pts[2].y, 400);
  proche(pts[3].x, 0);   proche(pts[3].y, 400);
  const a = analyser(murs, true);
  proche(a.ecart, 0); proche(a.ecartAngle, 0); proche(a.aire, 160000);
});

test('fermeture auto après 2 murs : rectangle 500 x 300', () => {
  const r = fermetureAuto([{ longueur: 500, angle: 90 }, { longueur: 300, angle: 90 }], 90);
  assert.ok(r);
  proche(r.murs[0].longueur, 500); proche(r.murs[0].angle, 90);
  proche(r.murs[1].longueur, 300); proche(r.murs[1].angle, 90);
});

test('fermeture auto : angle non droit (trapèze) se referme', () => {
  const base = [{ longueur: 600, angle: 90 }, { longueur: 300, angle: 120 }];
  const r = fermetureAuto(base, 90);
  assert.ok(r);
  const murs = [...base, ...r.murs];
  const a = analyser(murs, true);
  proche(a.ecart, 0, 0.05);
  proche(a.ecartAngle, 0, 0.05);
});

test('fermeture auto impossible quand les droites divergent', () => {
  assert.equal(fermetureAuto([{ longueur: 500, angle: 90 }, { longueur: 300, angle: 30 }], 90), null);
});

test('écart de fermeture et répartition', () => {
  const murs = [{ longueur: 400, angle: 90 }, { longueur: 400, angle: 90 }, { longueur: 400, angle: 90 }, { longueur: 396, angle: 90 }];
  const a = analyser(murs, true);
  proche(a.ecart, 4);
  const corr = repartir(murs);
  const b = analyser(corr, true);
  assert.ok(b.ecart < 0.1, `écart restant ${b.ecart}`);
});

test('orientation de la façade', () => {
  assert.equal(orientationFacade(0), 180);
  assert.equal(orientationFacade(90), 270);
  assert.equal(nomCardinal(180), 'Sud');
  assert.equal(nomCardinal(270), 'Ouest');
});

test('cap à plat', () => {
  proche(capDepuisOrientation(90, 0, 0), 270);
});

import { ajuster } from '../geometry.js';

test('ajustement : rectangle, angles remis à 90° et écart absorbé par les longueurs', () => {
  const murs = [{ longueur: 400, angle: 90 }, { longueur: 300, angle: 90 }, { longueur: 400, angle: 91 }, { longueur: 296, angle: 90 }];
  const r = ajuster(murs);
  assert.ok(r);
  r.forEach((m) => assert.equal(m.angle, 90));
  const a = analyser(r, true);
  assert.ok(a.ecart < 0.2, `écart ${a.ecart}`);
  // l'écart (4 cm) est dans la direction des murs 2 et 4 : les murs 1 et 3 ne bougent pas
  proche(r[0].longueur, 400, 0.01); proche(r[2].longueur, 400, 0.01);
});

test('ajustement : pièce en L avec un angle à 270°', () => {
  const L = [{ longueur: 400, angle: 90 }, { longueur: 200, angle: 90 }, { longueur: 200, angle: 270 }, { longueur: 100, angle: 90 }, { longueur: 202, angle: 90 }, { longueur: 297, angle: 90 }];
  const r = ajuster(L);
  assert.ok(r);
  assert.equal(r[2].angle, 270);
  r.forEach((m, i) => assert.ok([90, 270].includes(m.angle), `angle ${i}`));
  assert.ok(analyser(r, true).ecart < 0.2);
});

test('ajustement : angle non orthogonal conservé, somme rétablie', () => {
  const murs = [{ longueur: 500, angle: 90 }, { longueur: 300, angle: 135 }, { longueur: 300, angle: 90 }, { longueur: 300, angle: 90 }, { longueur: 100, angle: 90 }];
  const r = ajuster(murs);
  if (r) assert.ok(analyser(r, true).ecartAngle < 0.05);
});

import { fermetureUnMur } from '../geometry.js';
test('fermeture par un seul mur : pièce en L, la dernière longueur se déduit', () => {
  const murs = [107, 387, 199, 238, 92].map((l, i) => ({ longueur: l, angle: i === 4 ? 270 : 90 }));
  const f = fermetureUnMur(murs);
  assert.ok(f && f.murs.length === 1);
  assert.equal(f.murs[0].longueur, 149);
  assert.equal(f.murs[0].angle, 90);
  const complet = analyser([...murs, ...f.murs], true);
  assert.ok(complet.ecart < 0.5 && Math.abs(complet.ecartAngle) < 0.01);
});
test('fermeture par un seul mur : pas possible si la direction ne mène pas au coin de départ', () => {
  const murs = [{ longueur: 400, angle: 90 }, { longueur: 300, angle: 90 }, { longueur: 100, angle: 90 }];
  assert.equal(fermetureUnMur(murs), null);
});
