import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { salles, poses, polygones, communesProbables, ouverturesVoisines } from '../assemblage.js';
import { decalCoin } from '../plan.js';

const fiche = JSON.parse(fs.readFileSync(new URL('./fixture-cuisine.json', import.meta.url), 'utf8')).fiche;

test('coin rentrant (270°) : la mesure coin → ouverture inclut l\'épaisseur du mur précédent', () => {
  assert.equal(Math.round(decalCoin(fiche, 0) * 100) / 100, 32);
  assert.equal(decalCoin({ ...fiche, piece: { ...fiche.piece, ferme: false } }, 0), 0);
  assert.equal(decalCoin(fiche, 1), 0); // coin à 90° : rien
});

test('la cuisine se pose contre la terrasse 2 sans décalage de l\'épaisseur du mur', () => {
  const sl = salles(fiche), ps = poses(sl), pg = polygones(sl, ps);
  // mur 6 de la cuisine (face intérieure) et mur 1 de la terrasse 2 : séparés par un mur de 32 cm (à l'ajustement manuel près)
  const yCuisine = pg[2][0].y; // coin de départ de la cuisine = bas du mur 6
  const yTerrasse = pg[1][0].y;
  assert.ok(yTerrasse - yCuisine > 28 && yTerrasse - yCuisine < 40, `écart ${yTerrasse - yCuisine}`);
});

test('les fenêtres communes à deux pièces sont reconnues, comme les ouvertures libres', () => {
  const sl = salles(fiche);
  const c = communesProbables(sl, []);
  assert.equal(c.length, 2);
});

test('à l\'encodage d\'un mur, l\'ouverture déjà mesurée depuis la pièce voisine est proposée (fenêtre comprise)', () => {
  const f = JSON.parse(JSON.stringify(fiche));
  f.ouvertures = f.ouvertures.filter((o) => o.mur !== 5 && o.mur !== 4);
  f.nbOuv[5] = 0; f.nbOuv[4] = 0;
  const sl = salles(f);
  const v5 = ouverturesVoisines(sl, 2, 5, []);
  assert.equal(v5.length, 1);
  assert.equal(v5[0].o.type, 'fenetre');
  const v4 = ouverturesVoisines(sl, 2, 4, []);
  assert.equal(v4.length, 1);
});

test('ouverture vue de l\'autre côté d\'une marche : allège et hauteur comptées depuis son propre sol', async () => {
  const { ajusterSol } = await import('../assemblage.js');
  // fenêtre à 15 cm du sol côté terrasse ; le sol de la chambre est 15 cm plus haut (dz = −15 vu de la chambre)
  assert.deepEqual(ajusterSol({ type: 'fenetre', allege: 15, hauteur: 210 }, -15), { allege: 0, hauteur: 210 });
  assert.deepEqual(ajusterSol({ type: 'fenetre', allege: 10, hauteur: 210 }, -15), { allege: 0, hauteur: 205 });
  assert.deepEqual(ajusterSol({ type: 'porte', allege: null, hauteur: 205 }, -15), { allege: null, hauteur: 190 });
  assert.deepEqual(ajusterSol({ type: 'fenetre', allege: 90, hauteur: 100 }, 20), { allege: 110, hauteur: 100 });
});
