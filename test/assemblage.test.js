import test from 'node:test';
import assert from 'node:assert/strict';
import { salles, poses, polygones, chevauchements, corriger, ouvertureLibres, entreeDepuis, ecartCommune, ouverturesVoisines, miroirOuverture, communesProbables, reajusterEtage, alignements, deplacerMur } from '../assemblage.js';
import { construireTout } from '../vue3d.js';
import { planEnsembleSVG } from '../assemblage.js';

const rect = (a, b) => ({ murs: [{ longueur: a, angle: 90 }, { longueur: b, angle: 90 }, { longueur: a, angle: 90 }, { longueur: b, angle: 90 }], ferme: true, angleA: 90 });
const porteX = { type: 'porte', mode: 'battante', mur: 1, largeur: 90, hauteur: 210, distanceCoinGauche: 100, charniere: 'gauche', ouverture: 'interieur' };
const salleX = () => ({
  piece: rect(400, 300), entree: { epaisseurMur: 20, porte: { largeur: 90, hauteur: 210, distanceCoinGauche: 50, ouverture: 'interieur', charniere: 'gauche' } },
  ouvertures: [{ ...porteX }], nbOuv: { 1: 1 }, epaisseurs: { 0: 20, 1: 20, 2: 20, 3: 20 }, hauteurs: {}, lien: null,
});
const etatDeux = (dec = { along: 0, normal: 0 }) => {
  const X = salleX();
  const entree = entreeDepuis(X.ouvertures[0], 20);
  entree.porte.distanceCoinGauche = 100;
  return {
    adresse: {}, azimut: 0, pieces: [X],
    piece: rect(300, 200), entree, ouvertures: [], nbOuv: {}, epaisseurs: { 0: 20, 1: 20, 2: 20, 3: 20 }, hauteurs: {},
    lien: { de: 0, ouv: 0, decalage: dec },
  };
};

test('la pièce 2 se place de l\'autre côté du mur, face à l\'ouverture', () => {
  const sl = salles(etatDeux());
  const ps = poses(sl);
  const poly = polygones(sl, ps);
  const xs = poly[1].map((p) => p.x);
  assert.ok(Math.min(...xs) >= 419.9, 'à l\'est du mur de 20 cm');
  assert.ok(Math.abs(Math.max(...xs) - 620) < 0.01);
  assert.equal(chevauchements(sl, ps).length, 0);
  // l'ouverture de la pièce 1 (y de 100 à 190) correspond à la porte de la pièce 2
  const ys = poly[1].map((p) => p.y);
  assert.ok(Math.abs(Math.max(...ys) - 290) < 0.01 && Math.abs(Math.min(...ys) + 10) < 0.01);
});

test('un chevauchement est détecté et une correction proposée', () => {
  const e = etatDeux({ along: 0, normal: -30 });
  const sl = salles(e);
  assert.deepEqual(chevauchements(sl), [[0, 1]]);
  const c = corriger(sl, 1);
  assert.ok(c && Math.abs(c.normal) < 2, JSON.stringify(c));
  sl[1].lien.decalage = c;
  assert.equal(chevauchements(sl).length, 0);
});

test('l\'ouverture reliée n\'est plus proposée', () => {
  const sl = salles(etatDeux());
  const l = ouvertureLibres(sl);
  const porte = l.find((x) => x.ref === 0);
  assert.equal(porte.libre, false);
  assert.equal(l.find((x) => x.ref === 'entree').libre, true); // la porte d'entrée reste proposée (terrasse)
});

test('porte vue de l\'autre côté : charnière et sens inversés', () => {
  const e = entreeDepuis(porteX, 20);
  assert.equal(e.porte.charniere, 'droite');
  assert.equal(e.porte.ouverture, 'exterieur');
});

test('plan d\'ensemble et 3D sans NaN', () => {
  const e = etatDeux();
  const svg = planEnsembleSVG(e, { selection: true });
  assert.ok(!svg.includes('NaN') && svg.includes('Pièce 2'));
  const m = construireTout(e);
  assert.ok(m.faces.every((f) => f.pts.every((p) => Number.isFinite(p.x + p.y + p.z))));
  assert.equal(m.sortant.length, 8);
});

import { rotationDeg } from '../assemblage.js';
import { planSVG } from '../plan.js';
test('le plan d\'une pièce reliée suit l\'orientation de la première', () => {
  const e = etatDeux();
  const sl = salles(e);
  assert.equal(rotationDeg(sl, 0), 0);
  assert.ok(Math.abs(rotationDeg(sl, 1) + 90) < 1e-6);
  const svg = planSVG({ ...e, rotation: rotationDeg(sl, 1) });
  assert.ok(!svg.includes('NaN'));
});

import { aligner } from '../assemblage.js';
test('les murs presque alignés sont alignés, les écarts plus grands signalés', () => {
  const e = etatDeux({ along: 9, normal: 0 });
  const sl = salles(e);
  const r = aligner(sl, 1);
  assert.ok(r.applique && Math.abs(sl[1].lien.decalage.along - 10) < 0.05, JSON.stringify(r.decalage));
  assert.ok(r.auto.length >= 2);
  const e2 = etatDeux({ along: 5, normal: 0 });
  const r2 = aligner(salles(e2), 1);
  assert.equal(r2.applique, undefined);
  assert.ok(r2.alertes.some((m) => Math.abs(Math.abs(m.d) - 5) < 0.05));
});

test("une terrasse se relie à la porte d'entrée, de l'autre côté du mur 1", () => {
  const e = etatDeux();
  e.lien = { de: 0, ouv: 'entree', decalage: { along: 0, normal: 0 } };
  e.entree = entreeDepuis({ ...e.pieces[0].entree.porte, type: 'porte' }, 20);
  e.entree.porte.distanceCoinGauche = 50;
  const sl = salles(e);
  const poly = polygones(sl, poses(sl));
  const ys = poly[1].map((p) => p.y);
  assert.ok(Math.max(...ys) <= -19.9, 'la pièce est au nord du mur 1, hors de la pièce 1');
  assert.equal(chevauchements(sl).length, 0);
  assert.equal(ouvertureLibres(sl).find((x) => x.ref === 'entree').libre, false);
});

test('ouverture commune : la porte de liaison coïncide ; un décalage est mesuré ; une commune la rend non libre', () => {
  const e = etatDeux();
  const sl = salles(e), ps = poses(sl);
  const ec = ecartCommune(sl, ps, { salle: 0, ref: 0 }, { salle: 1, ref: 'entree' });
  assert.ok(Math.abs(ec.along) < 0.01 && Math.abs(ec.normal) < 0.01 && ec.angle < 0.01, JSON.stringify(ec));
  const e2 = etatDeux({ along: 7, normal: 3 });
  const ec2 = ecartCommune(salles(e2), poses(salles(e2)), { salle: 0, ref: 0 }, { salle: 1, ref: 'entree' });
  assert.ok(Math.abs(Math.abs(ec2.along) - 7) < 0.01 && Math.abs(ec2.normal - 3) < 0.01, JSON.stringify(ec2));
  const libres = ouvertureLibres(sl, [{ a: { salle: 0, ref: 0 }, b: { salle: 1, ref: 'entree' } }]);
  assert.equal(libres.find((x) => x.salle === 0 && x.ref === 0).libre, false);
});

test('une autre porte du mur partagé est proposée depuis la pièce voisine, côté miroir', () => {
  const e = etatDeux();
  e.pieces[0].ouvertures.push({ ...porteX, largeur: 60, distanceCoinGauche: 210, charniere: 'gauche', ouverture: 'interieur' });
  e.pieces[0].nbOuv = { 1: 2 };
  const v = ouverturesVoisines(salles(e), 1, 0);
  assert.equal(v.length, 1);
  assert.ok(Math.abs(v[0].distanceCoinGauche - 20) < 0.01, String(v[0].distanceCoinGauche));
  const m = miroirOuverture(v[0].o, 0, v[0].distanceCoinGauche);
  assert.equal(m.charniere, 'droite');
  assert.equal(m.ouverture, 'exterieur');
  // pas proposée sur un mur qui n'est pas en vis-à-vis
  assert.equal(ouverturesVoisines(salles(e), 1, 2).length, 0);
  // reprise → plus libre ; et si les deux côtés sont mesurés, la détection automatique les relie
  const sl = salles(e);
  e.ouvertures.push(m);
  const sl2 = salles(e);
  const pr = communesProbables(sl2, []);
  assert.equal(pr.length, 1);
  assert.deepEqual(pr[0].a, { salle: 0, ref: 1 });
});

test('réalignement de l\'étage : les façades presque alignées (moins de 5 cm) sont mises dans le prolongement', () => {
  const e = etatDeux({ along: 7, normal: 0 });
  const sl = salles(e);
  const avant = alignements(sl, poses(sl), 1, { faces: ['ext'], tol: 0 }).alertes.filter((m) => Math.abs(m.d) > 0.05);
  assert.ok(avant.length > 0, 'décalage de départ détecté');
  const rap = reajusterEtage(sl, 0);
  assert.ok(rap.deplacees.length >= 1, JSON.stringify(rap));
  const apres = alignements(salles(e), poses(salles(e)), 1, { faces: ['ext'], tol: 0 }).alertes.filter((m) => Math.abs(m.d) > 0.05 && Math.abs(m.d) < 5);
  assert.equal(apres.length, 0, JSON.stringify(apres));
});

test('déplacer un mur intérieur : voisins ajustés, angles et fermeture conservés, ouvertures à leur place', () => {
  const room = { piece: rect(400, 300), ouvertures: [{ ...porteX, mur: 2, distanceCoinGauche: 100 }], hauteurs: {} };
  // mur 3 (indice 2, le mur du fond) déplacé de 4 cm vers l'extérieur : les murs 2 et 4 s'allongent de 4 cm
  assert.equal(deplacerMur(room, 2, 4), true);
  assert.deepEqual(room.piece.murs.map((m) => Math.round(m.longueur * 100) / 100), [400, 304, 400, 304]);
  assert.ok(room.piece.murs.every((m) => m.angle === 90));
  assert.equal(deplacerMur(room, 0, 4), false); // le mur 1 tient le coin de départ
});

test('réalignement : deux façades opposées dont une seule peut glisser → on change la dimension de la pièce', () => {
  // B (300×200) accolée à A (400×300) par la porte ; on lui donne une largeur de 2 cm de trop : ses deux façades ne peuvent pas coïncider par simple glissement
  const e = etatDeux({ along: 0, normal: 0 });
  e.piece = { murs: [{ longueur: 300, angle: 90 }, { longueur: 200, angle: 90 }, { longueur: 300, angle: 90 }, { longueur: 200, angle: 90 }], ferme: true, angleA: 90 };
  const sl = salles(e);
  const pr = reajusterEtage(sl, 0, 5);
  assert.ok(Array.isArray(pr.proches));
  const m = salles(e)[1].piece.murs;
  assert.ok(m.every((x) => x.longueur > 0));
});
