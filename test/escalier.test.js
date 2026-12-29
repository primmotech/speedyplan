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

import { salles, poses, polygones, alignerSurDessous } from '../assemblage.js';
test('aligner l\'étage sur le dessous : glisse l\'étage et remonte les murs du dessous', () => {
  const rect = (a, b) => ({ murs: [{ longueur: a, angle: 90 }, { longueur: b, angle: 90 }, { longueur: a, angle: 90 }, { longueur: b, angle: 90 }], ferme: true, angleA: 90 });
  const ep = { 0: 20, 1: 20, 2: 20, 3: 20 };
  const bas = { piece: rect(400, 300), entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: ep, lien: null,
    hauteurs: { 0: { constante: true, valeur: 250, points: [] }, 1: { constante: true, valeur: 220, points: [] }, 2: { constante: true, valeur: 250, points: [] }, 3: { constante: true, valeur: 250, points: [] } },
    tremies: [{ sens: 'plafond', coin: 0, d1: 100, d2: 100, angle: 0, plancher: 25, contour: { murs: [{ longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }], ferme: true, angleA: 90 } }] };
  const etat = { adresse: {}, azimut: 0, pieces: [bas], piece: rect(400, 300), entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: ep, hauteurs: {}, tremies: [],
    lien: { de: 0, ouv: 't0', d1: 100, d2: 100, angle: 0 } };
  const sl0 = salles(etat);
  const p0 = polygones(sl0, poses(sl0));
  const dx = (sl) => { const p = polygones(sl, poses(sl)); return [Math.min(...p[1].map((q) => q.x)) - Math.min(...p[0].map((q) => q.x)), Math.min(...p[1].map((q) => q.y)) - Math.min(...p[0].map((q) => q.y))]; };
  const avant = dx(sl0);
  etat.lien.d1 = 103; // décalé de 3 cm
  const sl = salles(etat);
  const decale = dx(sl);
  assert.ok(Math.hypot(decale[0] - avant[0], decale[1] - avant[1]) > 2.9);
  const rap = alignerSurDessous(sl, 1);
  const fin = dx(sl);
  assert.ok(Math.hypot(fin[0] - avant[0], fin[1] - avant[1]) < 0.2, JSON.stringify([avant, decale, fin, rap]));
  assert.ok(rap.deplacees.length === 1);
  assert.equal(sl[0].hauteurs[1].valeur, 275); // 250 (hauteur max) + 25 (plancher), pas la hauteur max de la pièce
});

import { planEnsembleSVG } from '../assemblage.js';
test('plan d\'un étage avec le niveau du dessous en pointillés', () => {
  const rect = (a, b) => ({ murs: [{ longueur: a, angle: 90 }, { longueur: b, angle: 90 }, { longueur: a, angle: 90 }, { longueur: b, angle: 90 }], ferme: true, angleA: 90 });
  const ep = { 0: 20, 1: 20, 2: 20, 3: 20 };
  const bas = { piece: rect(400, 300), entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: ep, lien: null, hauteurs: {},
    tremies: [{ sens: 'plafond', coin: 0, d1: 100, d2: 100, angle: 0, plancher: 25, escalier: { present: true, largeur: 80, cote: 2, decalage: 0, jonctions: [], volees: [{ marches: 8, longueur: 80 }] }, contour: { murs: [{ longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }], ferme: true, angleA: 90 } }] };
  const etat = { adresse: {}, azimut: 0, pieces: [bas], piece: rect(400, 300), entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: ep, hauteurs: {}, tremies: [], lien: { de: 0, ouv: 't0', d1: 100, d2: 100, angle: 0 } };
  assert.ok(planEnsembleSVG(etat, { niveau: 1 }).includes('stroke-dasharray'));
  assert.ok(!planEnsembleSVG(etat, { niveau: 1 }).includes('9bd16b'), 'pas d\'escalier au-dessus de la trémie');
  assert.ok(planEnsembleSVG(etat, { niveau: 0 }).includes('9bd16b'));
});

import { ficheMezzanine } from './fixture-mezzanine.js';
test('mezzanine : un mur du dessus prolonge, côté intérieur, un mur du dessous : on pose la question', () => {
  const st = ficheMezzanine(); st.lien.d1 = 3;
  let sl = salles(st);
  const rap = alignerSurDessous(sl, 1, 5, {});
  assert.equal(rap.questions.length, 1);
  assert.ok(rap.questions[0].anti);
  const q = rap.questions[0];
  const st2 = ficheMezzanine(); st2.lien.d1 = 3;
  sl = salles(st2);
  const r2 = alignerSurDessous(sl, 1, 5, { choix: { [q.cle]: 'int' } });
  assert.equal(r2.questions.length, 0);
  assert.ok(r2.murs.some((m) => m.mur === 2 && Math.abs(m.delta + 3.03) < 0.1));
  const st3 = ficheMezzanine(); st3.lien.d1 = 3;
  const r3 = alignerSurDessous(salles(st3), 1, 5, { choix: { [q.cle]: 'non' } });
  assert.equal(r3.questions.length, 0);
});

import { entreeDepuis } from '../assemblage.js';
test('étage à deux pièces : façades puis murs intérieurs, sans erreur, et décalage corrigé', () => {
  const rect = (a, b) => ({ murs: [{ longueur: a, angle: 90 }, { longueur: b, angle: 90 }, { longueur: a, angle: 90 }, { longueur: b, angle: 90 }], ferme: true, angleA: 90 });
  const ep = { 0: 20, 1: 20, 2: 20, 3: 20 };
  const porte = { type: 'porte', mode: 'battante', mur: 1, largeur: 90, hauteur: 210, distanceCoinGauche: 100, charniere: 'gauche', ouverture: 'interieur' };
  const h = [0, 1, 2, 3].reduce((o, i) => ({ ...o, [i]: { constante: true, valeur: 250, points: [] } }), {});
  const X = { piece: rect(400, 300), entree: { epaisseurMur: 20, porte: { largeur: 90, hauteur: 210, distanceCoinGauche: 50, ouverture: 'interieur', charniere: 'gauche' } }, ouvertures: [{ ...porte }], nbOuv: { 1: 1 }, epaisseurs: ep, hauteurs: h, lien: null, nom: 'X',
    tremies: [{ sens: 'plafond', coin: 0, d1: 100, d2: 100, angle: 0, plancher: 25, contour: { murs: [{ longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }], ferme: true, angleA: 90 } }] };
  const mk = (nom, lien, ouvs) => { const e = entreeDepuis(porte, 20); e.porte.distanceCoinGauche = 100; return { piece: rect(300, 200), entree: e, ouvertures: ouvs || [], nbOuv: {}, epaisseurs: ep, hauteurs: h, lien, nom, tremies: [] }; };
  const Y = mk('Y', { de: 0, ouv: 0, decalage: { along: 0, normal: 0 } });
  const U1 = { piece: rect(400, 300), entree: { epaisseurMur: 20, porte: { largeur: 90, hauteur: 210, distanceCoinGauche: 50, ouverture: 'interieur', charniere: 'gauche' } }, ouvertures: [{ ...porte }], nbOuv: { 1: 1 }, epaisseurs: ep, hauteurs: h, nom: 'U1', tremies: [], lien: { de: 0, ouv: 't0', d1: 100, d2: 100, angle: 0 } };
  const etat = { adresse: {}, azimut: 0, pieces: [X, Y, U1], ...mk('U2', { de: 2, ouv: 0, decalage: { along: 3, normal: 0 } }) };
  const sl = salles(etat);
  const a = alignerSurDessous(sl, 1, 5, {});
  const b = alignerSurDessous(salles(etat), 1, 5, { interieurs: true });
  assert.ok(Array.isArray(a.murs) && Array.isArray(b.murs));
  const p = polygones(sl, poses(sl));
  const minY = (j) => Math.min(...p[j].map((q) => q.y));
  assert.ok(Math.abs((minY(3) - minY(1))) < 0.2, 'les deux étages sont alignés');
});

test('cave : alignée sur le rez comme un étage, et ses murs montent jusqu\'au sol du rez', () => {
  const rect = (a, b) => ({ murs: [{ longueur: a, angle: 90 }, { longueur: b, angle: 90 }, { longueur: a, angle: 90 }, { longueur: b, angle: 90 }], ferme: true, angleA: 90 });
  const ep = { 0: 20, 1: 20, 2: 20, 3: 20 };
  const hh = (v) => [0, 1, 2, 3].reduce((o, i) => ({ ...o, [i]: { constante: true, valeur: v[i], points: [] } }), {});
  const rez = { piece: rect(400, 300), entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: ep, lien: null, hauteurs: hh([250, 250, 250, 250]),
    tremies: [{ sens: 'sol', coin: 0, d1: 100, d2: 100, angle: 0, plancher: 25, contour: { murs: [{ longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }, { longueur: 100, angle: 90 }], ferme: true, angleA: 90 } }] };
  const etat = { adresse: {}, azimut: 0, pieces: [rez], piece: rect(400, 300), entree: { epaisseurMur: 20, porte: null }, ouvertures: [], nbOuv: {}, epaisseurs: ep, hauteurs: hh([230, 200, 230, 230]), tremies: [], lien: { de: 0, ouv: 't0', d1: 100, d2: 103, angle: 0 } };
  const sl = salles(etat);
  const p = polygones(sl, poses(sl));
  const avant = Math.abs(Math.min(...p[1].map((q) => q.x)) - Math.min(...p[0].map((q) => q.x)));
  assert.ok(avant > 2.9);
  const rap = alignerSurDessous(sl, -1, 5, {});
  const p2 = polygones(sl, poses(sl));
  assert.ok(Math.abs(Math.min(...p2[1].map((q) => q.x)) - Math.min(...p2[0].map((q) => q.x))) < 0.2);
  assert.ok(rap.cave);
  assert.equal(sl[1].hauteurs[1].valeur, 230); // monte à la hauteur max de la cave, pas à celle du rez
});

import { raccorderHauteurs } from '../assemblage.js';
test('raccorder les hauteurs : les pentes se prolongent d\'un mur à l\'autre, les grands ressauts sont gardés', () => {
  const st = ficheMezzanine();
  st.hauteurs[2] = { constante: false, valeur: 248, points: [{ x: 0, h: 207 }, { x: 168, h: 157 }] };
  st.hauteurs[0].points[2].h = 209; // fin du mur 1 : 209, alors que le mur 2 (constant) vaut 207 et que le mur 3 commence à 207
  const sl = salles(st);
  const rap = raccorderHauteurs(sl, 1);
  const m = sl[2];
  const fin0 = m.hauteurs[0].points[2].h, h1 = m.hauteurs[1];
  assert.equal(fin0, 209); // la pente mesurée est gardée
  assert.equal(h1.constante, false); // le mur du milieu devient une pente 209 → 207
  assert.deepEqual(h1.points.map((p) => p.h), [209, 207]);
  assert.ok(rap.changes.length >= 1);
  // un écart de 40 cm reste un ressaut
  const st2 = ficheMezzanine();
  st2.hauteurs[1].valeur = 247;
  const r2 = raccorderHauteurs(salles(st2), 1);
  assert.ok(r2.ressauts.some((x) => x.murB === 1 || x.murA === 1));
  assert.equal(st2.hauteurs[1].valeur, 247);
});

import { murFace } from '../dessins.js';
test('ouverture à hauteur variable (dessus en pente) : dessin et 3D', () => {
  const st = ficheMezzanine();
  st.ouvertures = [{ mur: 5, type: 'fenetre', mode: 'fixe', epaisseur: 32, largeur: 200, hauteur: 150, allege: 50, distanceCoinGauche: 100, hauteurConstante: false, points: [{ x: 0, h: 100 }, { x: 100, h: 150 }, { x: 200, h: 120 }] }, { mur: 4, type: 'ouverture', largeur: 100, hauteur: 200, allege: 30, distanceCoinGauche: 50, epaisseur: 32 }];
  st.nbOuv = { 5: 1, 4: 1 };
  const m = construireTout(st);
  assert.ok(m);
  const glass = m.faces.filter((f) => f.kind === 'glass');
  assert.ok(glass.length >= 2, 'une bande de vitre par tronçon');
  assert.ok(m.faces.every((f) => f.pts.every((p) => Number.isFinite(p.x + p.y + p.z))));
  const o = st.ouvertures[0];
  const svg = murFace({ longueur: 611, ouvs: [], courant: o, mesure: 'hauteur', hauteur: 250, titre: 'Mur 6' });
  assert.ok(svg.includes('<polygon'), 'contour polygonal');
});

test('un tournant ajouté n\'a pas de sens choisi d\'avance (dessiné à gauche en attendant)', async () => {
  const { nouvelEscalier, ajusterJonctions } = await import('../escalier.js');
  const e = nouvelEscalier();
  ajusterJonctions(e, 2);
  assert.equal(e.jonctions[0].sens, null);
  assert.equal(e.jonctions[1].sens, null);
});

test('emprise : un escalier à deux tournants plus long que la trémie dépasse, et se cale contre un bord', async () => {
  const { emprise } = await import('../escalier.js');
  const room = {
    piece: { murs: [{ longueur: 612, angle: 90 }, { longueur: 293, angle: 90 }, { longueur: 612, angle: 90 }, { longueur: 293, angle: 90 }], ferme: true },
    hauteurs: { plafond: { horizontal: true, valeur: 263 } }, epaisseurs: {},
  };
  const tr = { sens: 'plafond', coin: 3, d1: 0, d2: 0, angle: 0, plancher: 3, contour: { murs: [{ longueur: 293, angle: 90 }, { longueur: 80, angle: 90 }, { longueur: 293, angle: 90 }, { longueur: 80, angle: 90 }], ferme: true, angleA: 90 },
    escalier: { present: true, largeur: 79, cote: 2, decalage: -144, jonctions: [{ type: 'balance', angle: 90, sens: 'droite', profondeur: null }, { type: 'balance', angle: 90, sens: 'droite', profondeur: null }], volees: [{ marches: 1, longueur: null }, { marches: 7, longueur: null }, { marches: 0, longueur: null }] } };
  const em = emprise(room, tr, tr.escalier);
  assert.ok(em && !em.entre);
  assert.ok(Math.abs(em.debord.debut + em.debord.fin - 40) < 1, JSON.stringify(em.debord)); // 79 + 175 + 79 = 333 pour 293
  tr.escalier.volees[1].longueur = 140;
  const e1 = emprise(room, tr, tr.escalier);
  tr.escalier.decalage += e1.tr.u[0] - e1.u[0]; // « contre le début du côté »
  const em2 = emprise(room, tr, tr.escalier);
  assert.ok(em2.debord.debut < 1 && em2.debord.fin < 6, JSON.stringify(em2.debord)); // 79 + 140 + 79 = 298 pour 293 : 5 cm de trop seulement
});

test('l\'escalier seul : dessiné dans le sens de la montée, première volée vers le haut', async () => {
  const { geometrieSeule } = await import('../escalier.js');
  const esc = { present: true, largeur: 79, cote: 0, decalage: 0, jonctions: [{ type: 'balance', angle: 90, sens: 'droite', profondeur: null }, { type: 'balance', angle: 90, sens: 'droite', profondeur: null }], volees: [{ marches: 1, longueur: 20 }, { marches: 7, longueur: 140 }, { marches: 0, longueur: null }] };
  const g = geometrieSeule(esc, 266);
  assert.ok(g && g.pieces.length === 5);
  const p0 = g.pieces[0];
  assert.ok(Math.abs(p0.d.x) < 1e-6 && Math.abs(p0.d.y + 1) < 1e-6, JSON.stringify(p0.d)); // la première volée monte
  for (const p of g.pieces) for (const q of p.poly) assert.ok(Number.isFinite(q.x + q.y));
});
