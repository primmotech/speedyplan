import {
  analyser, fermetureAuto, fermetureUnMur, repartir, ajuster, orientationFacade, nomCardinal, capDepuisOrientation, norm360, longueurPourFermeture,
} from './geometry.js';
import { planSVG, seuilSVG, legende, fmt, marchesSVG } from './plan.js';
import { construireTout, dessiner } from './vue3d.js';
import { nouvelleTremie, origineTremie, refTremie, estRefTremie, indexTremie, polygoneTremieEtage } from './tremie.js';
import { nouvelEscalier, ajusterJonctions, texteEscalier, emprise, GIRON_DEFAUT, geometrieSeule, ajusterALaTremie, voleesLibres, valeursEscalier, geometrieEscalier, hauteurAFranchir } from './escalier.js';
import { planTremieSVG, planDepartSVG, planEscalierSeulSVG } from './plantremie.js';
import { epaisseurPourAplomb, salles, poses, etagesSalles, ecartCommune, ouverturesVoisines, miroirOuverture, niveauSol, corrigerAlerte, effetCorrection, decalerPourCommune, toutesAlertes, mitoyens, problemesCommunes, planGlobal, communesProbables, reajusterEtage, alignerSurDessous, raccorderHauteurs, TOLERANCE_REALIGNEMENT, nomSalle, ouvertureDe, rotationDeg, aligner, chevauchements, corriger, ouvertureLibres, entreeDepuis, texteDecalage, planEnsembleSVG } from './assemblage.js';
import { porteFace, murEpaisseur, porteOuverture, boussole, ouvFace, seuilPassage, murFace, ouvertureHaut, murVide, murOuvertures, pictogramme } from './dessins.js';

const CLE = 'speedyplan.v2';

const neuf = () => ({
  etape: 0,
  adresse: { cp: '', ville: '', rue: '', numero: '', boite: '' },
  azimut: null, // direction visée depuis la rue, vers la porte (0–359°)
  seuil: { present: null, hauteur: null },
  entree: {
    epaisseurMur: null,
    porte: {
      largeur: null, hauteur: null, vitreHaut: false, vitreBas: false,
      ouverture: 'interieur', charniere: 'gauche', distanceCoinGauche: null,
    },
  },
  piece: { murs: [], ferme: false, angleA: 90 },
  ouvertures: [], // autres ouvertures que la porte d'entrée
  nbOuv: {}, // nombre d'ouvertures déclarées par mur
  epaisseurs: {}, // épaisseur de chaque mur (cm), par numéro de mur
  hauteurs: {}, // hauteur de chaque mur : {constante, valeur, points:[{x,h}]}
  pieces: [], // pièces déjà mesurées (même contenu que la pièce en cours) ; la pièce en cours est toujours la dernière
  communes: [], // ouvertures communes à deux pièces, en plus du lien de mesure : [{a:{salle,ref}, b:{salle,ref}}]
  tremies: [], // trémies de la pièce en cours (plafond → étage, sol → cave)
  calcules: [], // mesures calculées par l'application (saisie « ? ») : chemins de champs
  marches: [], // marches extérieures (pas des escaliers) : [{mur, nombre, distanceCoinGauche, longueur, profondeur}]
  nom: '', // nom de la pièce en cours (vide : « Pièce n »)
  lien: null, // pièce en cours : { de: pièce d'origine, ouv: indice de l'ouverture partagée, decalage:{along,normal} } ; null pour la première
});

/** Fiche valide à partir de données lues (stockage ou fichier) ; null si elles n'y ressemblent pas. */
const CHAMPS_PIECE = ['piece', 'entree', 'ouvertures', 'nbOuv', 'epaisseurs', 'hauteurs', 'lien', 'nom', 'tremies', 'marches', 'calcules'];
const extraire = (src) => Object.fromEntries(CHAMPS_PIECE.map((k) => [k, src[k]]));
const remplir = (cible, src) => Object.assign(cible, extraire(src), { lien: src.lien || null, nom: src.nom || '', tremies: src.tremies || [], marches: src.marches || [], calcules: src.calcules || [] });

function depuis(s) {
  try {
    if (s && typeof s === 'object' && s.piece && Array.isArray(s.piece.murs) && s.entree && s.entree.porte) {
      const e = fusion(neuf(), s);
      e.ouvertures = Array.isArray(s.ouvertures) ? s.ouvertures : [];
      e.nbOuv = s.nbOuv && typeof s.nbOuv === 'object' ? s.nbOuv : {};
      e.epaisseurs = s.epaisseurs && typeof s.epaisseurs === 'object' ? s.epaisseurs : {};
      e.hauteurs = s.hauteurs && typeof s.hauteurs === 'object' ? s.hauteurs : {};
      e.pieces = Array.isArray(s.pieces) ? s.pieces : [];
      e.nom = typeof s.nom === 'string' ? s.nom : '';
      e.tremies = Array.isArray(s.tremies) ? s.tremies : [];
      e.communes = Array.isArray(s.communes) ? s.communes.filter((c) => c && c.a && c.b) : [];
      for (const p of e.pieces) if (p && !Array.isArray(p.tremies)) p.tremies = [];
      for (const p of e.pieces) if (p && !Array.isArray(p.marches)) p.marches = [];
      if (!Array.isArray(e.marches)) e.marches = [];
      if (!Array.isArray(e.calcules)) e.calcules = [];
      for (const p of e.pieces) if (p && !Array.isArray(p.calcules)) p.calcules = [];
      e.lien = s.lien && typeof s.lien === 'object' ? s.lien : null;
      if (e.pieces.some((p) => !p || !p.piece || !Array.isArray(p.piece.murs) || !p.entree)) return null;
      // Anciennes fiches : l'ouverture partagée d'une pièce liée n'avait pas gardé son type (une « ouverture libre » était dessinée en porte).
      const toutes = [...e.pieces, e];
      toutes.forEach((p) => {
        const L = p.lien;
        if (!L || estRefTremie(L.ouv) || !p.entree.porte || p.entree.porte.type != null || !toutes[L.de]) return;
        const X = toutes[L.de], ov = X.entree && ouvertureDe({ entree: X.entree, ouvertures: X.ouvertures || [] }, L.ouv);
        if (ov && ov.o && ov.o.type) { p.entree.porte.type = ov.o.type; p.entree.porte.mode = ov.o.mode ?? (ov.o.type === 'porte' ? 'battante' : null); }
      });
      return e;
    }
  } catch { /* données illisibles */ }
  return null;
}

function charger() {
  try { return depuis(JSON.parse(localStorage.getItem(CLE))) || neuf(); } catch { return neuf(); }
}
function fusion(base, src) {
  for (const k of Object.keys(base)) {
    if (src[k] === undefined) continue;
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) base[k] = fusion(base[k], src[k]);
    else base[k] = src[k];
  }
  // Champs que le modèle de base ne connaît pas (type et mode de l'ouverture d'entrée, allège, points…) : à conserver, sinon une ouverture sans porte redevient une porte à chaque chargement.
  if (src && typeof src === 'object' && !Array.isArray(src)) for (const k of Object.keys(src)) if (!(k in base) && src[k] !== undefined) base[k] = src[k];
  return base;
}

let etat = charger();
const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch { /* stockage plein */ } };

const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const app = $('#app');

// ---------- Accès par chemin ("entree.porte.largeur") ----------
const lire = (chemin) => chemin.split('.').reduce((o, k) => o[k], etat);
function ecrire(chemin, v) {
  const ks = chemin.split('.');
  const dernier = ks.pop();
  ks.reduce((o, k) => o[k], etat)[dernier] = v;
}
// ---------- Saisie « ? » : l'application calcule la mesure ----------
const estCalcule = (k) => (etat.calcules || []).includes(k);
function marquerCalcule(k, oui) {
  if (!Array.isArray(etat.calcules)) etat.calcules = [];
  const i = etat.calcules.indexOf(k);
  if (oui && i < 0) etat.calcules.push(k);
  if (!oui && i >= 0) etat.calcules.splice(i, 1);
}
/** Note sous un champ : « calculé » ou la raison pour laquelle le calcul est impossible. */
function noteChamp(el, texte, erreur = false) {
  const hote = el.parentElement;
  if (!hote) return;
  let p = hote.querySelector(':scope > .note-calc');
  if (!texte) { if (p) p.remove(); return; }
  if (!p) { p = document.createElement('p'); p.className = 'aide note-calc'; hote.appendChild(p); }
  p.style.color = erreur ? '#ff6b6b' : '';
  p.textContent = texte;
}
/** Valeur d'un champ numérique de la pièce en cours, déduite des autres mesures : { valeur, ... } ou { erreur }. */
function resoudre(k) {
  const sl = salles(etat), cur = sl.length - 1;
  let m;
  if ((m = /^epaisseurs\.(\d+)$/.exec(k))) {
    const r = epaisseurPourAplomb(sl, cur, +m[1]);
    return r.erreur ? r : { ...r, note: 'Calculée pour que la face extérieure soit à l\'aplomb du mur du dessous.' };
  }
  if ((m = /^ouvertures\.(\d+)\.distanceCoinGauche$/.exec(k))) {
    const o = etat.ouvertures[+m[1]];
    if (!o) return { erreur: 'Ouverture inconnue.' };
    if (!etat.piece.ferme) return { erreur: 'La pièce doit être fermée pour calculer la position d\'une ouverture.' };
    const v = ouverturesVoisines(sl, cur, o.mur, etat.communes);
    if (!v.length) return { erreur: 'Aucune ouverture déjà mesurée dans une autre pièce ne tombe sur ce mur.' };
    const cand = o.largeur > 0 ? v.filter((c) => !(c.o.largeur > 0) || Math.abs(c.o.largeur - o.largeur) <= 15) : v;
    if (cand.length !== 1) return { erreur: cand.length ? 'Plusieurs ouvertures de l\'autre côté pourraient convenir : saisissez la mesure.' : 'L\'ouverture de l\'autre pièce n\'a pas la même largeur : vérifiez-les.' };
    const c = cand[0], dec = o.largeur > 0 && c.o.largeur > 0 ? (c.o.largeur - o.largeur) / 2 : 0; // même axe central des deux côtés
    return { valeur: Math.max(0, Math.round((c.distanceCoinGauche + dec) * 100) / 100), note: 'Calculée à partir de l\'ouverture mesurée de l\'autre pièce (même axe).' };
  }
  return { erreur: 'Le « ? » n\'est pas disponible pour cette mesure.' };
}
/** Le texte d'un champ est « ? » : on calcule, on écrit, on marque la valeur « calculée ». */
function saisieInconnue(el, chemin, ecrireValeur, apresCalcul) {
  const r = chemin.startsWith('@') ? null : resoudre(chemin);
  if (!r || r.erreur) { el.classList.remove('calcule'); noteChamp(el, (r && r.erreur) || 'Calcul impossible.', true); return; }
  ecrireValeur(r.valeur);
  marquerCalcule(chemin, true);
  el.value = String(r.valeur);
  el.classList.add('calcule');
  noteChamp(el, `Calculé : ${fmt(r.valeur)} cm. ${r.note || ''} Tapez une mesure pour la remplacer.`);
  sauver();
  apresCalcul && apresCalcul();
}
const nombre = (txt) => {
  const t = String(txt).replace(',', '.').replace(/[−–—]/g, '-').trim();
  if (t === '') return null;
  const v = parseFloat(t);
  return Number.isFinite(v) ? v : null;
};

/** Lie les champs [data-k] au modèle. `apres` est appelé à chaque modification. */
function lier(racine, apres) {
  racine.querySelectorAll('[data-k]').forEach((el) => {
    const v = lire(el.dataset.k);
    if (el.type === 'checkbox') el.checked = !!v;
    else if (el.tagName === 'BUTTON') el.classList.toggle('on', v === (el.dataset.v === 'true' ? true : el.dataset.v === 'false' ? false : el.dataset.v));
    else el.value = v ?? '';
    if (el.dataset.num !== undefined && estCalcule(el.dataset.k) && v != null) { el.classList.add('calcule'); noteChamp(el, 'Valeur calculée par l\'application, pas mesurée. Tapez une mesure pour la remplacer, ou « ? » pour la recalculer.'); }
    const evt = el.tagName === 'BUTTON' ? 'click' : 'input';
    el.addEventListener(evt, () => {
      if (el.type === 'checkbox') ecrire(el.dataset.k, el.checked);
      else if (el.tagName === 'BUTTON') {
        const d = el.dataset.v;
        ecrire(el.dataset.k, d === 'true' ? true : d === 'false' ? false : d);
        racine.querySelectorAll(`button[data-k="${el.dataset.k}"]`).forEach((b) => b.classList.toggle('on', b === el));
      } else if (el.dataset.num !== undefined && el.value.trim() === '?') {
        saisieInconnue(el, el.dataset.k, (v) => ecrire(el.dataset.k, v), () => apres && apres(el));
        return;
      } else if (el.dataset.num !== undefined) { ecrire(el.dataset.k, nombre(el.value)); marquerCalcule(el.dataset.k, false); el.classList.remove('calcule'); noteChamp(el, ''); }
      else ecrire(el.dataset.k, el.value);
      sauver();
      apres && apres(el);
    });
  });
}

const champ = (label, k, opts = '') =>
  `<div class="${opts.includes('plein') ? 'plein' : ''}"><label>${label}</label>` +
  `<input data-k="${k}" ${opts.includes('num') ? 'data-num inputmode="decimal" type="text"' : 'type="text"'} ${opts.includes('cp') ? 'inputmode="numeric"' : ''} autocomplete="off"></div>`;

/**
 * Écran de mesure : un dessin avec une flèche rouge, un champ, rien d'autre.
 * `dessin()` renvoie le SVG ; il est redessiné à chaque saisie.
 */
function ecranMesure({ aide, dessin, corps, apres, sansCadre = false, planMur = null }) {
  app.innerHTML = `
    ${planMur != null ? '<div class="duo"><div class="plan" id="mini"></div><div class="plan" id="dessin"></div></div>' : '<div class="plan" id="dessin"></div>'}
    <p class="aide">${aide}</p>
    <div class="${sansCadre ? 'hors' : 'carte'}">${corps}</div>`;
  const maj = () => {
    if (planMur != null) $('#mini').innerHTML = planSVG(etat, planMur >= 0 ? { murActif: planMur, zoom: true } : {});
    $('#dessin').innerHTML = dessin();
    apres && apres();
  };
  lier(app, maj);
  maj();
  app.querySelectorAll('input[type="text"]').forEach((inp) => inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); aller(etat.etape + 1); }
  }));
  const premier = app.querySelector('input[data-num]');
  if (premier) premier.focus();
}

const porte = () => etat.entree.porte;

/** Mur i et ses ouvertures déjà relevées (sans `exclu`), pour dessiner le mur à l'échelle au fur et à mesure. */
function ctxMur(i, exclu) {
  const m = etat.piece.murs[i];
  const ouvs = [];
  if (i === 0 && exclu !== 'entree') {
    const p = porte();
    if (p.largeur > 0 && p.distanceCoinGauche != null) ouvs.push({ type: 'porte', mode: 'battante', ...p });
  }
  const surMur = etat.ouvertures.filter((x) => x.mur === i);
  for (const o of surMur) {
    if (o !== exclu && o.type && o.largeur > 0 && o.distanceCoinGauche != null) ouvs.push({ ...o, num: surMur.indexOf(o) + 1 });
  }
  return { longueur: m ? m.longueur : undefined, ouvs, hauteur: hauteurPour(i), titre: m ? `Mur ${i + 1} · ${fmt(m.longueur)} cm` : undefined };
}

/** Hauteur du mur i pour le dessin : un nombre (constante) ou une liste de points (variable). */
function hauteurPour(i) {
  const h = etat.hauteurs[i];
  if (!h) return 250;
  if (h.constante === false) return (h.points || []).map((p) => ({ x: p.x, h: p.h }));
  return h.valeur > 0 ? h.valeur : 250;
}

// ---------- Type de l'ouverture d'entrée de la première pièce ----------
const typeEntree = () => (etat.entree.porte && etat.entree.porte.type) || 'porte';
const entreeNom = () => ({ porte: { la: 'la porte', de: 'de la porte' }, fenetre: { la: 'la fenêtre', de: 'de la fenêtre' }, ouverture: { la: 'l\'ouverture', de: 'de l\'ouverture' } }[typeEntree()]);

function etapeTypeEntree() {
  const p = etat.entree.porte, courant = typeEntree();
  app.innerHTML = `
    <div class="plan" id="dessin">${murFace({ longueur: ctxMur(0, 'entree').longueur, ouvs: ctxMur(0, 'entree').ouvs, hauteur: ctxMur(0, 'entree').hauteur, titre: 'Mur 1' })}</div>
    <p class="aide">Par où entrez-vous dans cette première pièce ? Quel type d'ouverture est-ce ?</p>
    <div class="types">
      ${['porte', 'fenetre', 'ouverture'].map((t) => `<button type="button" data-t="${t}" class="${courant === t && p.type ? 'on' : ''}">${pictogramme(t)}<span>${t === 'ouverture' ? 'Ouverture sans porte ni fenêtre' : LIBELLE[t]}</span></button>`).join('')}
    </div>`;
  app.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.t;
    if (p.type !== t) {
      p.type = t;
      p.mode = t === 'porte' ? 'battante' : t === 'fenetre' ? 'fixe' : null;
      if (t === 'porte') p.allege = null;
    }
    sauver();
    aller(etat.etape + 1);
  }));
}

/** Hauteur d'allège de l'ouverture d'entrée (fenêtre ou ouverture sans porte). */
function etapeAllegeEntree() {
  ecranMesure({
    aide: `Mesurez la hauteur d'allège : du sol au bas ${entreeNom().de} (0 si elle descend jusqu'au sol).${porte().type === 'ouverture' ? ' Exceptionnellement, si elle descend sous le sol, indiquez une valeur négative (ex. -20).' : ''}`,
    dessin: () => porteFace('hauteur', porte(), ctxMur(0, 'entree')),
    corps: champ('Hauteur d\'allège (cm)', 'entree.porte.allege', 'num plein'),
  });
}

// ---------- Parcours ----------
const ETAPES_BASE = [
  { t: 'Adresse', f: etapeAdresse },
  { t: 'Orientation', f: etapeBoussole },
  { t: 'Seuil', f: etapeSeuil },
  { t: 'Nom de la pièce', f: etapeNomPiece },
  { t: 'Type de l\'ouverture d\'entrée', f: etapeTypeEntree },
  { t: 'Épaisseur du mur', f: etapeEpaisseur },
  { t: 'Position de l\'ouverture d\'entrée', f: () => etapePorteMesure('distance', `Du coin gauche au bord gauche ${entreeNom().de} (cm)`, 'entree.porte.distanceCoinGauche', `À l'intérieur, face à ${entreeNom().la} : le coin gauche est celui que vous avez à votre main gauche. C\'est aussi le coin où vous finirez la mesure.`) },
  { t: 'Largeur de l\'ouverture d\'entrée', f: () => etapePorteMesure('largeur', `Largeur ${entreeNom().de} (cm)`, 'entree.porte.largeur', `Mesurez la largeur ${entreeNom().de}, cadre compris ou non, comme vous le souhaitez, mais toujours pareil.`) },
  { t: 'Hauteur de l\'ouverture d\'entrée', f: () => etapeHauteurOuv(porte(), 'entree.porte', () => porteFace('hauteur', porte(), ctxMur(0, 'entree')), typeEntree() === 'porte' ? `Mesurez la hauteur ${entreeNom().de}, du sol au haut du cadre.` : `Mesurez la hauteur ${entreeNom().de} : du bas au haut du cadre.`, 0) },
  { t: 'Allège', f: etapeAllegeEntree },
  { t: 'Vitrage', f: etapeVitrage },
  { t: 'Ouverture', f: etapeOuverture },
  { t: 'Murs', f: etapeMurs },
];

/** Marche entre la pièce précédente et celle-ci : montante (le sol monte) ou descendante, 0 = de plain-pied. */
function etapeSeuilPassage() {
  const L = etat.lien;
  if (L.seuil == null || L.sens == null) {
    // Par la porte d'entrée, vers l'extérieur : le sol est plus bas de la hauteur du seuil de la porte.
    const dehors = L.ouv === 'entree' && etat.seuil && etat.seuil.hauteur > 0;
    L.seuil = dehors ? -etat.seuil.hauteur : (L.seuil || 0);
    L.sens = 1; // marqueur : valeur initiale déjà posée
    sauver();
  }
  const parent = nomSalle(salles(etat)[L.de], L.de);
  ecranMesure({
    sansCadre: true,
    aide: `En passant de « ${esc(parent)} » à la nouvelle pièce, y a-t-il une marche ? Valeur positive : le sol de la nouvelle pièce est plus haut (marche montante). Valeur négative : il est plus bas (marche descendante). 0 : de plain-pied.`,
    dessin: () => seuilPassage(L.seuil || 0, esc(parent)),
    corps: `<div class="carte"><div class="plein"><label>Hauteur de la marche (cm) : + montante, − descendante</label><input data-k="lien.seuil" data-num inputmode="text" type="text" autocomplete="off" placeholder="ex. 15 (monte) ou -15 (descend)"></div></div>`,
  });
}

/** Nom de la pièce (facultatif) : des suggestions et un champ libre. */
function etapeNomPiece() {
  const SUGG = ['Salon', 'Cuisine', 'Chambre', 'Salle de bain', 'WC', 'Couloir', 'Hall', 'Bureau', 'Garage', 'Cave', 'Grenier', 'Buanderie'];
  app.innerHTML = `
    <p class="aide">Comment s'appelle cette pièce ? (facultatif : sans nom, elle s'appellera « Pièce ${etat.pieces.length + 1} »)</p>
    <div class="carte">${champ('Nom de la pièce', 'nom', 'plein')}</div>
    <div class="suggs" style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">${SUGG.map((t) => `<button type="button" class="sec" data-n="${t}" style="width:auto;padding:8px 14px">${t}</button>`).join('')}</div>`;
  lier(app, barre);
  app.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => {
    const c = $('[data-k="nom"]');
    c.value = b.dataset.n;
    c.dispatchEvent(new Event('input'));
  }));
  if (etat.lien) {
    app.insertAdjacentHTML('beforeend', '<div class="lignes" style="margin-top:24px"><button id="bAnnulPiece" type="button" class="danger">Annuler cette pièce</button></div>');
    $('#bAnnulPiece').addEventListener('click', () => { confirmer('Annuler cette pièce et revenir à la précédente ?', 'Oui, annuler').then((ok) => { if (ok) annulerPiece(); }); });
  }
  const c = $('[data-k="nom"]');
  c.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aller(etat.etape + 1); } });
  c.focus();
}

/** Pièce suivante : la porte d'entrée est l'ouverture partagée, déjà connue ; il reste sa position. */
const ETAPES_SUITE = () => [
  { t: 'Nom de la pièce', f: etapeNomPiece },
  { t: 'Marche de passage', f: etapeSeuilPassage },
  { t: 'Position de l\'ouverture d\'entrée', f: () => etapePorteMesure('distance', 'Du coin gauche au bord gauche de l\'ouverture (cm)', 'entree.porte.distanceCoinGauche', 'Vous venez de passer l\'ouverture et vous êtes dans la nouvelle pièce, face au mur par lequel vous êtes entré : ce sera le mur 1. Le coin gauche est celui que vous avez à votre main gauche, c\'est aussi le coin où vous finirez la mesure.') },
  ETAPES_BASE.find((e) => e.t === 'Murs'),
];

/** Pièce d'étage (ou de cave) : le coin de départ se situe à partir de la trémie, il n'y a pas de porte d'entrée. */
const ETAPES_ETAGE = () => [
  { t: 'Nom de la pièce', f: etapeNomPiece },
  { t: 'Départ depuis la trémie', f: etapeDepartTremie },
  ETAPES_BASE.find((e) => e.t === 'Murs'),
];

/** Modification d'un seul élément (depuis le plan des pièces ou la 3D) : le guide reste cloisonné aux écrans de cet élément. */
let cloison = null; // { type, i?, o? }
let instantane = null; // copie de la fiche avant une modification ciblée : « Annuler » la restaure
function filtrerCloison(P) {
  if (!cloison) return P;
  const c = cloison, idx = (t) => P.findIndex((e) => e.t === t);
  let R;
  if (c.type === 'mur') R = P.filter((e) => e.t === 'Murs');
  else if (c.type === 'marches') R = P.filter((e) => /^Marches/.test(e.t) && !/ · mur$/.test(e.t)); // le mur est déjà choisi (menu du mur) : pas de second choix
  else if (c.type === 'hauteur') R = P.filter((e) => e.t === `Mur ${c.i + 1} · hauteur`);
  else if (c.type === 'tremies') { const a = idx('Trémies'), b = idx('Plan terminé'); R = a >= 0 ? P.slice(a, b > a ? b : P.length) : []; }
  else if (c.type === 'entree') {
    const T = new Set(['Type de l\'ouverture d\'entrée', 'Épaisseur du mur', 'Position de l\'ouverture d\'entrée', 'Largeur de l\'ouverture d\'entrée', 'Hauteur de l\'ouverture d\'entrée', 'Allège', 'Vitrage', 'Ouverture', 'Marche de passage', 'Départ depuis la trémie']);
    R = P.filter((e) => T.has(e.t));
  } else if (c.type === 'ouv') {
    const liste = etat.ouvertures.filter((x) => x.mur === c.o.mur), j = liste.indexOf(c.o);
    if (j < 0) return P;
    const T = new Set(etapesOuverture(c.o, c.o.mur, j, liste.length).map((e) => e.t));
    R = P.filter((e) => T.has(e.t));
  } else return P;
  return R.length ? R : P;
}

/** Liste des écrans : le parcours de base, puis les ouvertures de chaque mur une fois le contour fermé. */
function parcours() { return filtrerCloison(parcoursComplet()); }
function parcoursComplet() {
  let P = etat.lien ? (estRefTremie(etat.lien.ouv) ? ETAPES_ETAGE() : ETAPES_SUITE()).slice() : ETAPES_BASE.slice();
  if (!etat.lien) { // les écrans qui dépendent du type de l'ouverture d'entrée
    const ty = typeEntree();
    P = P.filter((e) => !(e.t === 'Allège' && ty === 'porte') && !(e.t === 'Vitrage' && ty !== 'porte') && !(e.t === 'Ouverture' && ty !== 'porte'));
  }
  const n = etat.piece.murs.length;
  if (!etat.piece.ferme || n < 3) {
    if (etat.pieces.length) P.push({ t: 'Pièces', f: etapePieces }); // sortie de secours : revoir le plan des pièces déjà mesurées, même au milieu d'une mesure
    return P;
  }
  P.push({ t: 'Ouvertures', f: etapeNbOuvTableau });
  if (etat.ouvertures.length || [...Array(n).keys()].some((i) => voisinesDuMur(i).length)) P.push({ t: 'Mesures des ouvertures', f: etapeListeOuv });
  for (let i = 0; i < n; i++) {
    if ((etat.nbOuv[i] || 0) > 0) {
      const liste = etat.ouvertures.filter((o) => o.mur === i);
      liste.forEach((o, j) => P.push(...etapesOuverture(o, i, j, liste.length)));
    }
  }
  if (hauteurMarches() > 0) { // marches extérieures : seulement s'il y a un sol extérieur plus bas (seuil)
    P.push({ t: 'Marches extérieures', f: etapeListeMarches });
    (etat.marches || []).forEach((m, j) => P.push(...etapesMarches(m, j)));
  }
  P.push({ t: 'Épaisseur des murs', f: etapeEpaisseursMurs });
  for (let i = 0; i < n; i++) {
    if ((etat.epaisseurs.regle && etat.epaisseurs.regle.identique === false) || soloEp === i) P.push({ t: `Mur ${i + 1} · épaisseur`, f: () => etapeEpaisseurMurPlan(i) });
  }
  P.push({ t: 'Plafond', f: etapePlafond });
  if (etat.hauteurs.plafond && etat.hauteurs.plafond.horizontal === false) {
    for (let i = 0; i < n; i++) P.push({ t: `Mur ${i + 1} · hauteur`, f: () => etapeHauteur(i) });
  }
  P.push({ t: 'Trémies', f: etapeTremies });
  etat.tremies.forEach((tr, k) => {
    P.push({ t: titreTremie(k, 'coin'), f: () => etapeTremieCoin(k) });
    P.push({ t: titreTremie(k, 'distances'), f: () => etapeTremieDistances(k) });
    P.push({ t: titreTremie(k, 'contour'), f: () => etapeTremieContour(k) });
    P.push({ t: titreTremie(k, 'plancher'), f: () => etapeTremiePlancher(k) });
    const es = escalierDe(tr);
    P.push({ t: titreTremie(k, 'escalier'), f: () => etapeEscalierQuestion(k) });
    if (es.present) {
      P.push({ t: titreTremie(k, 'escalier · arrivée'), f: () => etapeEscalierArrivee(k) });
      P.push({ t: titreTremie(k, 'escalier · largeur'), f: () => etapeEscalierLargeur(k) });
      es.volees.forEach((_, j) => {
        P.push({ t: titreTremie(k, `escalier · volée ${j + 1}`), f: () => etapeEscalierVolee(k, j) });
        if (j < es.jonctions.length) P.push({ t: titreTremie(k, `escalier · tournant ${j + 1}`), f: () => etapeEscalierJonction(k, j) });
      });
    }
  });
  P.push({ t: 'Plan terminé', f: etapePlanFinal });
  P.push({ t: 'Pièces', f: etapePieces });
  P.push({ t: 'Vue 3D', f: etapeVue3D });
  return P;
}

function barre() {
  const P = parcours();
  const i = Math.min(etat.etape, P.length - 1);
  // Tant que le contour n'est pas fermé, on ne connaît pas encore tous les écrans (ouvertures de chaque mur, épaisseurs, plafond, trémies…) : le total est une estimation.
  const incomplet = !(etat.piece.ferme && etat.piece.murs.length >= 3);
  const total = incomplet ? P.length + 14 : P.length;
  $('#progres').innerHTML = `<i style="width:${Math.round(((i + 1) / total) * 100)}%"></i>`;
  $('#titreEtape').innerHTML = `<b>${etat.pieces.length || etat.nom ? `${esc(nomSalle(salles(etat)[etat.pieces.length], etat.pieces.length))} · ` : ''}${P[i].t}</b> <span>${i + 1} / ${incomplet ? `${P.length}+` : P.length}</span>`;
  const bt = $('#b3d');
  bt.hidden = P[i].t === 'Vue 3D' || !salles(etat).some((s) => s.piece.ferme && s.piece.murs.length >= 3);
  bt.textContent = en3d ? '✕ Fermer' : '3D';
  const b2 = $('#b2d');
  // « Plan 2D » : toujours possible dès qu'il existe un plan à voir (pièce déjà mesurée ou contour fermé), même en pleine mesure ou en modification ciblée
  const planExiste = etat.pieces.length > 0 || (etat.piece.ferme && etat.piece.murs.length >= 3);
  b2.hidden = en3d || !planExiste || !parcoursComplet().some((e) => e.t === 'Pièces') || P[i].t === 'Pièces'; // en 3D, « Plan 2D » est déjà dans la vue : un seul bouton en haut (Fermer)
  const annulable = (cloison || soloEp != null) && instantane;
  $('#prec').disabled = i === 0 && !annulable;
  $('#prec').textContent = annulable ? '✕ Annuler' : '‹ Précédent';
  const fin = i === P.length - 1;
  $('#suiv').disabled = fin && !cloison;
  $('#suiv').hidden = $('#suiv').disabled || (!cloison && !etat.piece.ferme && !!P[i + 1] && P[i + 1].t === 'Pièces' && P[i].t !== 'Pièces'); // contour ouvert : « Pièces » n'est qu'une sortie (bouton Plan 2D), pas l'étape suivante
  $('#suiv').textContent = fin && cloison ? 'Terminer ✓' : 'Suivant ›';
  document.documentElement.style.setProperty('--hh', `${$('header').offsetHeight}px`);
}
/** Sommaire : toucher le titre de l'étape pour sauter à un autre écran. */
function basculerSommaire() {
  const ex = $('#sommaire');
  if (ex) { ex.remove(); return; }
  const P = parcours();
  const div = document.createElement('div');
  div.id = 'sommaire';
  div.innerHTML = P.map((e, i) => `<button type="button" data-i="${i}" class="${i === etat.etape ? 'on' : ''}">${i + 1}. ${esc(e.t)}</button>`).join('');
  $('header').append(div);
  div.addEventListener('click', (ev) => { const b = ev.target.closest('[data-i]'); if (b) { div.remove(); aller(Number(b.dataset.i)); } });
  const cur = div.querySelector('.on');
  if (cur) cur.scrollIntoView({ block: 'center' });
}
$('#titreEtape').addEventListener('click', basculerSommaire);

function aller(i) {
  const som = $('#sommaire');
  if (som) som.remove();
  arreterBoussole();
  let P = parcours();
  const idx = Math.max(0, Math.min(P.length - 1, i));
  etat.etape = idx;
  if (soloEp != null) { // fin de la modification d'une seule épaisseur : on retrouve l'écran visé dans le parcours normal
    const titre = P[idx].t;
    soloEp = null;
    P = parcours();
    const k = P.findIndex((e) => e.t === titre);
    etat.etape = k >= 0 ? k : Math.min(idx, P.length - 1);
  }
  sauver();
  rendre();
  window.scrollTo(0, 0);
}
/** Abandonne la modification ciblée en cours : la fiche retrouve l'état d'avant, et on revient au plan des pièces. */
function annulerModif() {
  let f = null;
  try { f = depuis(JSON.parse(instantane)); } catch { f = null; }
  arreterBoussole();
  cloison = null; soloEp = null; instantane = null;
  if (f) etat = f;
  ajoutPiece = false; ouvChoisie = null; pieceChoisie = null; murChoisi = null; sousMenu = null;
  sauver();
  versEtape('Pièces');
}
$('#prec').addEventListener('click', () => { if ((cloison || soloEp != null) && instantane) annulerModif(); else aller(etat.etape - 1); });
$('#suiv').addEventListener('click', () => { if (cloison && etat.etape >= parcours().length - 1) { cloison = null; instantane = null; versEtape('Pièces'); } else aller(etat.etape + 1); });

let en3d = false; // la vue 3D est ouverte par-dessus l'écran en cours (bouton 3D de l'en-tête)
function ouvrir3d() {
  en3d = true;
  arreterBoussole();
  etapeVue3D();
  barre();
  window.scrollTo(0, 0);
}
$('#b2d').addEventListener('click', () => { en3d = false; versEtape('Pièces'); });
$('#b3d').addEventListener('click', () => { if (en3d) rendre(); else ouvrir3d(); });

function rendre() {
  en3d = false;
  { const sl = salles(etat); etat.rotationPiece = rotationDeg(sl, sl.length - 1); etat.rotation = 0;
    // Trémie par laquelle on est arrivé (étage ou cave), dessinée dans le repère de cette pièce.
    etat.tremieLiee = null;
    if (etat.lien && estRefTremie(etat.lien.ouv)) {
      const tr = sl[etat.lien.de] && sl[etat.lien.de].tremies[indexTremie(etat.lien.ouv)];
      if (tr) etat.tremieLiee = polygoneTremieEtage(etat, etat.lien, tr);
    }
  } // les plans de mesure restent dans la vue de la personne
  try {
    barre();
    const P = parcours();
    etat.etape = Math.min(etat.etape, P.length - 1);
    P[etat.etape].f();
  } catch (err) { ecranSecours(err); return; }
  document.documentElement.style.setProperty('--hh', `${$('header').offsetHeight}px`);
}

/** Écran de secours : si un écran ne peut pas s'afficher, la personne n'est jamais bloquée (retour aux pièces, fichier, remise à zéro). */
function ecranSecours(err) {
  console.error(err);
  cloison = null; soloEp = null; en3d = false;
  const a = $('#sommaire'); if (a) a.remove();
  app.innerHTML = `<div class="carte"><h2>Cet écran ne peut pas s'afficher</h2>
    <p class="aide">Une donnée de la fiche pose problème (${esc(err && err.message ? err.message : err)}). Rien n'est perdu : vous pouvez revenir en arrière, recharger un fichier enregistré ou repartir de zéro.</p></div>
    <div class="lignes" style="margin-bottom:12px">
      <button id="sosDebut" type="button">Revenir au début</button>
      <button id="sosAnnule" type="button" class="sec" ${instantane ? '' : 'hidden'}>Annuler la dernière modification</button>
    </div>
    ${BOUTONS_FICHIER}
    <div class="lignes" style="margin-top:16px"><button id="sosSuppr" type="button" class="danger">Supprimer tout le plan</button></div>`;
  $('#sosDebut').addEventListener('click', () => { etat.etape = 0; sauver(); rendre(); });
  $('#sosAnnule').addEventListener('click', () => { if (instantane) { try { etat = depuis(JSON.parse(instantane)) || etat; } catch { /* copie illisible */ } instantane = null; sauver(); etat.etape = 0; rendre(); } });
  $('#sosSuppr').addEventListener('click', supprimerFiche);
  lierFichier();
}

// ---------- Fenêtres de dialogue (internes à l'application) ----------
function dialogue({ message, oui, non, danger }) {
  return new Promise((resolve) => {
    const fond = document.createElement('div');
    fond.className = 'dialogue-fond';
    fond.innerHTML = `<div class="dialogue" role="dialog" aria-modal="true"><p>${esc(message)}</p><div class="lignes">${non ? `<button type="button" class="sec" data-r="non">${esc(non)}</button>` : ''}<button type="button" class="${danger ? 'danger' : ''}" data-r="oui">${esc(oui)}</button></div></div>`;
    const fin = (v) => { document.removeEventListener('keydown', clavier, true); fond.remove(); resolve(v); };
    const clavier = (e) => { if (e.key === 'Escape') { e.preventDefault(); fin(false); } };
    document.addEventListener('keydown', clavier, true);
    fond.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) fin(b.dataset.r === 'oui'); else if (e.target === fond && non) fin(false); });
    document.body.append(fond);
    fond.querySelector('[data-r="oui"]').focus();
  });
}
const confirmer = (message, oui = 'Oui') => dialogue({ message, oui, non: 'Non, annuler', danger: true });
const prevenir = (message) => dialogue({ message, oui: 'OK' });

// ---------- Adresse ----------
function etapeAdresse() {
  app.innerHTML = `
    <p class="aide">Où se trouve le bien que vous allez mesurer ?</p>
    <div class="carte grille">
      ${champ('Code postal', 'adresse.cp', 'cp')}
      ${champ('Ville', 'adresse.ville')}
      ${champ('Rue', 'adresse.rue', 'plein')}
      ${champ('Numéro', 'adresse.numero')}
      ${champ('Boîte', 'adresse.boite')}
    </div>
    ${BOUTONS_FICHIER}
    <div class="lignes" style="margin-top:24px"><button id="bSuppr" type="button" class="danger">Supprimer tout le plan</button></div>`;
  lier(app);
  lierFichier();
  $('#bSuppr').addEventListener('click', supprimerFiche);
}

/** Efface toute la fiche (adresse, pièces, trémies…) après confirmation. */
function supprimerFiche() {
  confirmer('Supprimer tout le plan : l\'adresse, toutes les pièces, les trémies, les escaliers… ? Cette suppression est définitive.', 'Oui, tout supprimer').then((ok) => {
    if (!ok) return;
    arreterBoussole();
    etat = neuf();
    rapportRealign = ''; avantRealign = null;
    sauver();
    rendre();
  });
}

// ---------- Orientation (boussole) ----------
let capux = null; // écouteurs de la boussole
let capteur = null; // capteur Generic Sensor (Android / Chrome)
let lisse = null;
function arreterBoussole() {
  if (capux) {
    window.removeEventListener('deviceorientationabsolute', capux, true);
    window.removeEventListener('deviceorientation', capux, true);
  }
  if (capteur) { try { capteur.stop(); } catch { /* déjà arrêté */ } }
  capux = null; capteur = null; lisse = null;
}

/** Cap (0–359°, nord = 0) à partir du quaternion [x,y,z,w] d'un AbsoluteOrientationSensor. */
function capDepuisQuaternion([x, y, z, w]) {
  const dos = { e: -2 * (x * z + w * y), n: -2 * (y * z - w * x) };
  const haut = { e: 2 * (x * y - w * z), n: 1 - 2 * (x * x + z * z) };
  const v = Math.hypot(dos.e, dos.n) > 0.5 ? dos : haut; // téléphone droit : le dos ; à plat : le haut
  return norm360(Math.atan2(v.e, v.n) * 180 / Math.PI);
}

function texteFacade() {
  if (etat.azimut == null) return '';
  const f = orientationFacade(etat.azimut);
  return `Visée vers l'entrée : <b>${Math.round(etat.azimut)}°</b> (${nomCardinal(etat.azimut)}) · ` +
    `façade orientée vers le <b>${nomCardinal(f).toLowerCase()}</b> (${Math.round(f)}°)`;
}

function etapeBoussole() {
  app.innerHTML = `
    <div class="plan" id="dessin"></div>
    <p class="aide">Placez-vous dans la rue, face au bien. Visez l'entrée avec le téléphone
      (tenu comme pour une photo, ou à plat avec le haut vers la porte), puis figez la valeur. L'angle à mesurer est l'arc rouge, compté depuis le nord.</p>
    <div class="carte">
      <div class="gros" id="cap">—</div>
      <p class="centre" id="capNom">Boussole éteinte</p>
    </div>
    <div class="lignes" style="margin-bottom:12px">
      <button id="bDem" type="button" class="sec">Activer la boussole</button>
      <button id="bFige" type="button" disabled>Figer la valeur</button>
    </div>
    <div class="carte">
      ${champ('Ou saisir la direction visée à la main (°)', 'azimut', 'num')}
      <p id="facade" class="resume" style="margin:10px 0 0">${texteFacade()}</p>
    </div>`;
  const maj = () => {
    $('#facade').innerHTML = texteFacade();
    $('#dessin').innerHTML = boussole(etat.azimut);
  };
  const champAz = $('[data-k="azimut"]');
  lier(app, () => { if (etat.azimut != null) etat.azimut = norm360(etat.azimut); maj(); });
  maj();
  let courant = null;
  const diag = { absolu: 0, relatif: 0, erreur: '' };
  const afficher = (cap) => {
    // Lissage circulaire pour stabiliser l'affichage.
    const r = cap * Math.PI / 180;
    lisse = lisse ? { x: lisse.x * 0.8 + Math.cos(r) * 0.2, y: lisse.y * 0.8 + Math.sin(r) * 0.2 } : { x: Math.cos(r), y: Math.sin(r) };
    courant = norm360(Math.atan2(lisse.y, lisse.x) * 180 / Math.PI);
    $('#cap').textContent = `${Math.round(courant)}°`;
    $('#capNom').textContent = nomCardinal(courant);
    $('#bFige').disabled = false;
  };
  const explication = () => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    let t = 'La boussole ne répond pas. ';
    if (!window.isSecureContext) t += 'La page doit être ouverte en https. ';
    else if (diag.erreur) t += `(${diag.erreur}) `;
    else if (diag.relatif && !diag.absolu && !ios) t += 'Ce navigateur ne donne que l\'orientation relative : essayez avec Chrome. ';
    else if (ios) t += 'Réglages › Safari › « Mouvement et orientation » doit être activé. ';
    else t += 'Autorisez « Capteurs de mouvement » pour ce site (Chrome : cadenas › Autorisations) ou ouvrez-le dans Chrome. ';
    return t + 'Vous pouvez saisir la valeur à la main ci-dessous.';
  };
  $('#bDem').addEventListener('click', async () => {
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const rep = await DeviceOrientationEvent.requestPermission();
        if (rep !== 'granted') throw new Error('refusé');
      }
    } catch {
      $('#capNom').textContent = 'Accès à la boussole refusé : autorisez « Mouvement et orientation » ou saisissez la valeur à la main.';
      return;
    }
    arreterBoussole();
    courant = null;
    $('#capNom').textContent = 'Recherche du capteur…';
    capux = (e) => {
      let cap = null;
      if (typeof e.webkitCompassHeading === 'number') cap = e.webkitCompassHeading;
      else if (e.alpha != null && (e.absolute || e.type === 'deviceorientationabsolute')) cap = capDepuisOrientation(e.alpha, e.beta ?? 0, e.gamma ?? 0);
      if (e.type === 'deviceorientationabsolute') diag.absolu++; else if (e.alpha != null) diag.relatif++;
      if (cap == null) return;
      afficher(cap);
    };
    window.addEventListener('deviceorientationabsolute', capux, true);
    window.addEventListener('deviceorientation', capux, true);
    // Seconde méthode (Chrome Android) si les événements classiques ne donnent rien.
    setTimeout(() => {
      if (courant != null || !capux || capteur || typeof AbsoluteOrientationSensor === 'undefined') return;
      try {
        capteur = new AbsoluteOrientationSensor({ frequency: 30, referenceFrame: 'device' });
        capteur.addEventListener('reading', () => { if (capteur && capteur.quaternion) afficher(capDepuisQuaternion(capteur.quaternion)); });
        capteur.addEventListener('error', (ev) => { diag.erreur = ev.error && ev.error.name ? ev.error.name : 'capteur'; });
        capteur.start();
      } catch (err) { diag.erreur = err.name || 'capteur'; }
    }, 1200);
    setTimeout(() => {
      if (courant == null && (capux || capteur)) $('#capNom').textContent = explication();
    }, 3500);
  });
  $('#bFige').addEventListener('click', () => {
    if (courant == null) return;
    etat.azimut = Math.round(courant);
    sauver();
    champAz.value = etat.azimut;
    maj();
  });
}

// ---------- Seuil ----------
function etapeSeuil() {
  ecranMesure({
    aide: 'Vous êtes dehors, face à l\'entrée. Mesurez la hauteur du seuil : du sol (route ou trottoir) jusqu\'au bas de l\'ouverture d\'entrée, c\'est la flèche rouge. Si elle est au niveau du sol, mettez 0.',
    dessin: () => seuilSVG(etat.seuil.hauteur),
    corps: champ('Hauteur du seuil (cm)', 'seuil.hauteur', 'num'),
    apres: () => {
      const h = etat.seuil.hauteur;
      etat.seuil.present = h == null ? null : h > 0;
    },
  });
}

// ---------- Porte et mur d'entrée ----------
function etapeEpaisseur() {
  ecranMesure({
    aide: `Vous venez d'entrer. Mesurez l'épaisseur du mur d'entrée, dans l'embrasure ${etat.lien ? 'de la porte' : entreeNom().de} : c'est la flèche rouge.`,
    dessin: () => murEpaisseur(etat.entree.epaisseurMur),
    corps: champ('Épaisseur du mur (cm)', 'entree.epaisseurMur', 'num'),
  });
}

/** Message si une ouverture (distance d, largeur w) dépasse un mur de longueur L. */
const depassement = (d, w, L) => (d != null && w > 0 && L > 0 && d + w > L + 0.5
  ? `Attention : l'ouverture dépasse le mur (${fmt(d)} + ${fmt(w)} = ${fmt(d + w)} cm pour un mur de ${fmt(L)} cm). Vérifiez la distance, la largeur ou la longueur du mur.` : '');
const ALERTE = '<p id="alerte" class="aide" style="color:#ff6b6b;margin:8px 0 0" hidden></p>';
const montrerAlerte = (t) => { const a = $('#alerte'); if (a) { a.textContent = t; a.hidden = !t; } };

/** Longueur du mur 1 de la pièce en cours, si on la connaît déjà (mesurée, ou reprise de l'autre pièce). */
function longueurMur1() {
  if (etat.piece.murs[0]) return etat.piece.murs[0].longueur;
  if (etat.lien) {
    const X = salles(etat)[etat.lien.de];
    const ov = X && ouvertureDe(X, etat.lien.ouv);
    const m = ov && X.piece.murs[ov.mur];
    return m ? m.longueur : null;
  }
  return null;
}

function etapePorteMesure(mesure, label, chemin, aide) {
  const dist = mesure === 'distance';
  const ctrl = dist || mesure === 'largeur';
  ecranMesure({
    aide,
    dessin: () => porteFace(mesure, porte(), ctxMur(0, 'entree')),
    corps: champ(label, chemin, 'num') + (ctrl ? ALERTE : ''),
    apres: ctrl ? () => montrerAlerte(depassement(porte().distanceCoinGauche, porte().largeur, longueurMur1())) : undefined,
  });
  if (etat.lien && mesure === 'distance') {
    app.insertAdjacentHTML('beforeend', '<div class="lignes" style="margin-top:16px"><button id="bAnnulPiece" type="button" class="danger">Annuler cette pièce</button></div>');
    $('#bAnnulPiece').addEventListener('click', () => {
      confirmer('Annuler cette pièce et revenir à la précédente ?', 'Oui, annuler').then((ok) => { if (ok) annulerPiece(); });
    });
  }
}

function etapeVitrage() {
  ecranMesure({
    aide: 'La porte est-elle vitrée ? Touchez ce qui est vitré.',
    dessin: () => porteFace('vitrage', porte(), ctxMur(0, 'entree')),
    corps: `<div class="coches">
      <label class="coche"><input type="checkbox" data-k="entree.porte.vitreHaut"> Vitrée en haut</label>
      <label class="coche"><input type="checkbox" data-k="entree.porte.vitreBas"> Vitrée en bas</label>
    </div>`,
  });
}

function etapeOuverture() {
  ecranMesure({
    sansCadre: true,
    aide: 'Comment s\'ouvre la porte ? Charnières vues de l\'intérieur, en regardant la porte.',
    dessin: () => porteOuverture(porte()),
    corps: `
      <label>Ouverture</label>
      <div class="choix" style="margin-bottom:12px">
        <button type="button" data-k="entree.porte.ouverture" data-v="interieur">Vers l'intérieur</button>
        <button type="button" data-k="entree.porte.ouverture" data-v="exterieur">Vers l'extérieur</button>
      </div>
      <label>Charnières</label>
      <div class="choix">
        <button type="button" data-k="entree.porte.charniere" data-v="gauche">À gauche</button>
        <button type="button" data-k="entree.porte.charniere" data-v="droite">À droite</button>
      </div>`,
  });
}

// ---------- Murs ----------
let focusMesure = 'longueur';
let voirFantome = false;

function etapeMurs() {
  focusMesure = 'longueur';
  voirFantome = false;
  app.innerHTML = `
    <div class="plan" id="plan"></div>
    <div class="carte">
      <p class="aide">Face au mur d'entrée, partez du coin gauche et mesurez le mur d'entrée, puis tournez dans le sens des aiguilles d'une montre. Le dernier mur revient au coin gauche. La valeur à saisir est en rouge sur le dessin.</p>
      <div class="entete-mur"><span></span><span>Longueur (cm)</span><span>Angle avec le suivant (°)</span><span></span></div>
      <div id="lignes"></div>
      <p id="noteMur" class="aide" hidden></p>
      <div id="ajout">
        <h2 id="titreAjout" style="margin-top:10px"></h2>
        <div class="grille">
          <div><label>Longueur (cm)</label><input id="nL" type="text" inputmode="decimal" autocomplete="off"></div>
          <div><label>Angle avec le mur suivant (°)</label><input id="nA" type="text" inputmode="decimal" value="90" autocomplete="off"></div>
        </div>
        <p class="aide" style="margin:8px 0 0">Pour le dernier mur, l'angle est celui avec le mur 1.</p>
      </div>
    </div>
    <div class="lignes" id="boutonsAjout" style="margin-bottom:12px">
      <button id="bSuiv" type="button">Mur suivant</button>
      <button id="bDern" type="button" class="sec">C'est le dernier mur</button>
    </div>
    <div id="sugg" hidden>
      <div class="carte sugg">
        <h2 id="suggTitre">Fermer la pièce automatiquement ?</h2>
        <p id="suggTexte"></p>
        <div class="grille" id="suggAngle">
          <div><label>Angle au coin de départ (°)</label><input data-k="piece.angleA" data-num type="text" inputmode="decimal"></div>
        </div>
      </div>
      <div class="lignes" style="margin-bottom:12px">
        <button id="bFant" type="button" class="sec">Voir sur le dessin</button>
        <button id="bAuto" type="button">Fermer la pièce</button>
      </div>
    </div>
    <div id="statut" hidden></div>
`;

  lier(app, majMurs);
  rendreLignes();
  majMurs();

  const nL = $('#nL'), nA = $('#nA');
  const regard = (f) => () => { focusMesure = f; voirFantome = false; majMurs(); };
  nL.addEventListener('focus', regard('longueur'));
  nA.addEventListener('focus', regard('angle'));
  nL.addEventListener('input', majMurs);
  nA.addEventListener('input', majMurs);
  nL.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nA.focus(); nA.select(); } });
  nA.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ajouter(false); } });
  $('#bSuiv').addEventListener('click', () => ajouter(false));
  $('#bDern').addEventListener('click', () => ajouter(true));
  $('#bFant').addEventListener('click', () => { voirFantome = !voirFantome; majMurs(); });
  $('#bAuto').addEventListener('click', () => {
    const f = proposerFermeture();
    if (!f) return;
    etat.piece.murs.push(...f.murs);
    etat.piece.ferme = true;
    sauver(); rendreLignes(); majMurs();
  });
  if (etat.lien && !etat.piece.murs.length) {
    // Pièce reliée : le mur 1 est le mur partagé, déjà mesuré depuis l'autre pièce.
    const X = salles(etat)[etat.lien.de];
    const ov = X && ouvertureDe(X, etat.lien.ouv);
    const m = ov && X.piece.murs[ov.mur];
    if (m && m.longueur > 0) {
      nL.value = String(m.longueur);
      majMurs();
      $('#nL').insertAdjacentHTML('afterend', '<p id="noteRepris" class="aide" style="margin:4px 0 0">Reprise de la mesure faite depuis l\'autre pièce : corrigez-la si besoin.</p>');
    }
  }
  if (!etat.piece.ferme) nL.focus();
}

function montrerAjout(v) {
  $('#ajout').hidden = !v;
  $('#boutonsAjout').hidden = !v;
}

function ajouter(dernier) {
  const L = nombre($('#nL').value), A = nombre($('#nA').value);
  if (!(L > 0)) { $('#nL').focus(); return; }
  if (!(A > 0 && A < 360)) { $('#nA').focus(); return; }
  etat.piece.murs.push({ longueur: L, angle: A });
  const iMur = etat.piece.murs.length - 1;
  const trop = [];
  if (iMur === 0) trop.push(depassement(etat.entree.porte.distanceCoinGauche, etat.entree.porte.largeur, L));
  for (const o of etat.ouvertures) if (o.mur === iMur) trop.push(depassement(o.distanceCoinGauche, o.largeur, L));
  { const ancien = $('#alerteMur'); if (ancien) ancien.remove(); const msg = trop.filter(Boolean)[0]; if (msg) $('#boutonsAjout').insertAdjacentHTML('beforebegin', `<p id="alerteMur" class="aide" style="color:#ff6b6b">Mur ${iMur + 1} : ${msg}</p>`); }
  const note = $('#noteRepris');
  if (note) note.remove();
  if (dernier) etat.piece.ferme = true;
  sauver();
  $('#nL').value = '';
  $('#nA').value = '90';
  focusMesure = 'longueur';
  rendreLignes();
  majMurs();
  if (!dernier) $('#nL').focus();
}

function rendreLignes() {
  const murs = etat.piece.murs;
  $('#lignes').innerHTML = murs.map((m, i) => `
    <div class="mur" data-i="${i}">
      <b>${i + 1}</b>
      <input data-champ="longueur" type="text" inputmode="decimal" value="${m.longueur}">
      <input data-champ="angle" type="text" inputmode="decimal" value="${m.angle}">
      ${i === murs.length - 1 ? '<button type="button" class="danger" data-sup title="Supprimer ce mur">✕</button>' : '<span></span>'}
    </div>`).join('');
  $('#lignes').querySelectorAll('.mur').forEach((ligne) => {
    const i = +ligne.dataset.i;
    const cle = `piece.murs.${i}.longueur`;
    if (estCalcule(cle)) ligne.querySelector('[data-champ="longueur"]').classList.add('calcule');
    ligne.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => {
      if (inp.dataset.champ === 'longueur' && inp.value.trim() === '?') {
        const r = etat.piece.ferme ? longueurPourFermeture(etat.piece.murs, i) : { erreur: 'Fermez d\'abord la pièce : le « ? » se calcule à partir de la fermeture du contour.' };
        if (r.erreur) { inp.classList.remove('calcule'); $('#noteMur').textContent = `Mur ${i + 1} : ${r.erreur}`; $('#noteMur').hidden = false; return; }
        etat.piece.murs[i].longueur = r.valeur;
        marquerCalcule(cle, true);
        sauver(); rendreLignes(); majMurs();
        $('#noteMur').textContent = `Mur ${i + 1} : ${fmt(r.valeur)} cm, calculé pour refermer le contour (en italique). Tapez une mesure pour la remplacer.`;
        $('#noteMur').hidden = false;
        return;
      }
      const v = nombre(inp.value);
      etat.piece.murs[i][inp.dataset.champ] = v ?? 0;
      if (inp.dataset.champ === 'longueur') { marquerCalcule(cle, false); inp.classList.remove('calcule'); }
      $('#noteMur').hidden = true;
      sauver(); majMurs();
    }));
    const sup = ligne.querySelector('[data-sup]');
    if (sup) sup.addEventListener('click', () => {
      etat.piece.murs.pop();
      etat.piece.ferme = false;
      sauver(); rendreLignes(); majMurs();
    });
  });
  montrerAjout(!etat.piece.ferme);
  $('#titreAjout').textContent = `Mur ${murs.length + 1}`;
}

/** Fermeture proposée : un seul mur à déduire si possible, sinon deux (avec l'angle au coin de départ). */
function proposerFermeture() {
  const { murs, ferme } = etat.piece;
  if (ferme || murs.length < 2) return null;
  return fermetureUnMur(murs) || fermetureAuto(murs, etat.piece.angleA ?? 90);
}

function majMurs() {
  const { murs, ferme } = etat.piece;
  const nL = $('#nL'), nA = $('#nA');
  const sugg0 = proposerFermeture();
  const mesure = !ferme && nL ? { focus: focusMesure, longueur: nombre(nL.value), angle: nombre(nA.value) } : null;
  $('#plan').innerHTML = planSVG(etat, { mesure, fermeture: voirFantome && sugg0 ? sugg0.murs : null });

  // Fermeture automatique proposée dès 2 murs.
  const sugg = $('#sugg');
  sugg.hidden = ferme || murs.length < 2;
  if (!sugg.hidden) {
    $('#bAuto').hidden = !sugg0;
    $('#bFant').hidden = !sugg0;
    $('#bFant').textContent = voirFantome ? 'Masquer' : 'Voir sur le dessin';
    const un = sugg0 && sugg0.murs.length === 1;
    $('#suggTitre').textContent = un ? 'Fermer la pièce avec le dernier mur ?' : 'Fermer la pièce automatiquement ?';
    $('#suggAngle').hidden = un;
    $('#suggTexte').innerHTML = un
      ? `Dernier mur (mur ${murs.length + 1}) : <b>${fmt(sugg0.murs[0].longueur)} cm</b>, déduit des autres mesures.<br>Son angle avec le mur 1 : <b>${fmt(sugg0.murs[0].angle)}°</b>.`
      : sugg0
      ? `Mur ${murs.length + 1} : <b>${fmt(sugg0.murs[0].longueur)} cm</b> (angle ${fmt(sugg0.murs[0].angle)}°)<br>Mur ${murs.length + 2} : <b>${fmt(sugg0.murs[1].longueur)} cm</b> (angle ${fmt(sugg0.murs[1].angle)}° avec le mur 1)`
      : 'Impossible avec ces angles : mesurez un mur de plus.';
    if (sugg0 && !un) $('#suggTexte').innerHTML += '<br><small>Deux murs restent à déduire : pour cela, indiquez l\'angle au coin de départ, entre le dernier mur et le mur 1.</small>';
  }
  montrerAjout(!ferme);
  barre();

  // Statut de la pièce fermée.
  const st = $('#statut');
  st.hidden = !(ferme && murs.length >= 3);
  if (!st.hidden) {
    const a = analyser(murs, true);
    const okPos = a.ecart <= 0.5, okAng = Math.abs(a.ecartAngle) <= 0.2;
    let html = '', boutons = '';
    if (okPos && okAng) html = `<p class="ok">✓ La pièce se ferme.</p>`;
    else {
      html = `<p class="alerte">La pièce ne se ferme pas tout à fait : écart de <b>${fmt(a.ecart)} cm</b>` +
        (okAng ? '' : `, somme des angles décalée de <b>${fmt(a.ecartAngle)}°</b>`) + `.</p>
        <p class="resume">L'ajustement garde les angles à 90° ou 270° et corrige d'abord la longueur des murs.</p>
`;
      boutons += '<button id="bRep" type="button">Ajuster automatiquement</button>';
    }
    html += `<p class="resume">Surface : <b>${fmt(a.aire / 10000)} m²</b> (${murs.length} murs)</p>`;
    const p = porte();
    if (p.largeur > 0 && p.distanceCoinGauche != null && p.distanceCoinGauche + p.largeur > murs[0].longueur) {
      html += `<p class="danger-t">L'ouverture d'entrée dépasse la longueur du mur 1.</p>`;
    }
    boutons += (cloison ? '' : '<button id="bSuite" type="button">Suite : les ouvertures des murs ›</button>') + '<button id="bRouvrir" type="button" class="sec">Ajouter ou corriger des murs</button>';
    st.innerHTML = `<div class="carte">${html}</div><div class="lignes" style="margin-bottom:12px">${boutons}</div>`;
    const rep = $('#bRep');
    if (rep) rep.addEventListener('click', () => {
      etat.piece.murs = ajuster(etat.piece.murs) || repartir(etat.piece.murs);
      sauver(); rendreLignes(); majMurs();
    });
    $('#bRouvrir').addEventListener('click', () => { etat.piece.ferme = false; sauver(); rendreLignes(); majMurs(); });
    if ($('#bSuite')) $('#bSuite').addEventListener('click', () => aller(etat.etape + 1));
  }
}

// ---------- Ouvertures des murs ----------
const LIBELLE = { porte: 'Porte', fenetre: 'Fenêtre', ouverture: 'Ouverture libre' };
const nouvelleOuv = (mur) => ({
  mur, type: null, mode: null, epaisseur: null, largeur: null, hauteur: null, allege: null,
  distanceCoinGauche: null, vitreHaut: false, vitreBas: false, ouverture: 'interieur', charniere: 'gauche', coulisse: 'gauche',
});
const chem = (o, k) => `ouvertures.${etat.ouvertures.indexOf(o)}.${k}`;

/** Garde exactement n ouvertures sur le mur i (ajoute ou retire à la fin). */
/** Une ouverture de la pièce « salle » disparaît (ou change d'indice) : on met à jour les ouvertures communes. */
function majCommunes(salle, idx) {
  etat.communes = (etat.communes || []).filter((c) => !(c.a.salle === salle && c.a.ref === idx) && !(c.b.salle === salle && c.b.ref === idx))
    .map((c) => { const f = (x) => (x.salle === salle && typeof x.ref === 'number' && x.ref > idx ? { ...x, ref: x.ref - 1 } : x); return { a: f(c.a), b: f(c.b) }; });
}

/** Supprime l'ouverture o de la pièce k. */
function supprimerOuverture(k, o) {
  const S = salles(etat)[k];
  const idx = S.ouvertures.indexOf(o);
  if (idx < 0) return;
  S.ouvertures.splice(idx, 1);
  S.nbOuv[o.mur] = Math.max(0, (S.nbOuv[o.mur] || 0) - 1);
  majCommunes(k, idx);
  sauver();
}

/** Retire l'ouverture d'entrée d'une pièce de départ (sans lien) : elle n'a alors plus d'ouverture sur le mur 1. */
function supprimerEntree(k) {
  const S = salles(etat)[k];
  Object.assign(S.entree.porte, { largeur: null, hauteur: null, allege: null, distanceCoinGauche: null, vitreHaut: false, vitreBas: false });
  etat.communes = (etat.communes || []).filter((c) => !((c.a.salle === k && c.a.ref === 'entree') || (c.b.salle === k && c.b.ref === 'entree')));
  sauver();
}

function ajusterOuvertures(i, n) {
  const liste = etat.ouvertures.filter((o) => o.mur === i);
  for (let k = liste.length; k < n; k++) etat.ouvertures.push(nouvelleOuv(i));
  for (let k = liste.length; k > n; k--) {
    const derniere = etat.ouvertures.filter((o) => o.mur === i).pop();
    const idx = etat.ouvertures.indexOf(derniere);
    etat.ouvertures.splice(idx, 1);
    majCommunes(etat.pieces.length, idx);
  }
}

/** Ouvertures déjà mesurées depuis une pièce voisine et qui tombent sur le mur i. */
function voisinesDuMur(i) {
  const sl = salles(etat);
  return ouverturesVoisines(sl, sl.length - 1, i, etat.communes);
}

function reprendreOuverture(i, k) {
  const c = voisinesDuMur(i)[k];
  if (!c) return;
  const sl = salles(etat), act = sl.length - 1;
  const o = miroirOuverture(c.o, i, c.distanceCoinGauche, niveauSol(sl, c.salle) - niveauSol(sl, act));
  etat.ouvertures.push(o);
  etat.nbOuv[i] = (etat.nbOuv[i] || 0) + 1;
  etat.communes = (etat.communes || []).concat([{ a: { salle: act, ref: etat.ouvertures.length - 1 }, b: { salle: c.salle, ref: c.ref } }]);
  sauver();
  rendre();
}

/** Tableau : pour chaque mur, sa longueur et le nombre d'ouvertures. */
function etapeNbOuvTableau() {
  const n = etat.piece.murs.length;
  const entree = !(etat.lien && estRefTremie(etat.lien.ouv));
  for (let i = 0; i < n; i++) if (etat.nbOuv[i] == null) etat.nbOuv[i] = etat.ouvertures.filter((o) => o.mur === i).length;
  const lignes = [...Array(n).keys()].map((i) => `<div class="ligne-ouv" style="display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid #2a3a4a">
      <div style="flex:1"><b>Mur ${i + 1}</b><div class="aide" style="margin:0">${fmt(ctxMur(i, 'x').longueur)} cm${i === 0 && entree ? ' · entrée en plus' : ''}</div></div>
      <div class="stepper" style="margin:0"><button type="button" data-d="-1" data-i="${i}" aria-label="Moins">−</button>
      <input data-k="nbOuv.${i}" data-num inputmode="numeric" type="text" autocomplete="off" style="width:56px">
      <button type="button" data-d="1" data-i="${i}" aria-label="Plus">+</button></div></div>`).join('');
  ecranMesure({
    sansCadre: false,
    aide: `Combien d'ouvertures y a-t-il sur chaque mur${entree ? ' (en plus de l\'ouverture d\'entrée)' : ''} ? Portes, fenêtres, ouvertures sans porte ni fenêtre.`,
    dessin: () => planSVG(etat, {}),
    corps: lignes,
    apres: () => {
      for (let i = 0; i < n; i++) {
        const v = Math.max(0, Math.min(12, Math.round(etat.nbOuv[i] || 0)));
        etat.nbOuv[i] = v;
        ajusterOuvertures(i, v);
      }
      sauver();
      barre();
    },
  });
  app.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
    const i = b.dataset.i, c = $('[data-k="nbOuv.' + i + '"]');
    c.value = String(Math.max(0, Math.min(12, (nombre(c.value) || 0) + Number(b.dataset.d))));
    c.dispatchEvent(new Event('input'));
  }));
}

/** Tableau des ouvertures déclarées (à mesurer), avec la reprise des ouvertures déjà mesurées depuis une pièce voisine. */
function etapeListeOuv() {
  const n = etat.piece.murs.length, sl = salles(etat);
  const mesuree = (o) => o.type && o.largeur > 0 && o.hauteur > 0 && o.distanceCoinGauche != null;
  const lignes = [];
  for (let i = 0; i < n; i++) {
    const liste = etat.ouvertures.filter((o) => o.mur === i);
    liste.forEach((o, j) => {
      const titre = etapesOuverture(o, i, j, liste.length)[0].t;
      lignes.push(`<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid #2a3a4a">
        <div style="flex:1"><b>Mur ${i + 1}</b> · ${o.type ? LIBELLE[o.type] : 'Ouverture'} ${j + 1}/${liste.length}
        <div class="aide" style="margin:0">${mesuree(o) ? `${fmt(o.largeur)} × ${fmt(o.hauteur)} cm${o.allege > 0 ? ` · allège ${fmt(o.allege)}` : ''}` : 'à mesurer'}</div></div>
        <button type="button" class="sec" style="flex:none;width:auto;padding:8px 14px" data-va="${esc(titre)}">${mesuree(o) ? 'Modifier' : 'Mesurer'}</button></div>`);
    });
  }
  const voisines = [];
  for (let i = 0; i < n; i++) voisinesDuMur(i).forEach((c, k) => voisines.push({ i, k, c }));
  const act = sl.length - 1;
  const cartes = voisines.length ? `<div class="carte"><p class="resume centre">Déjà mesurées depuis une pièce voisine :</p>
    <div class="lignes" style="flex-direction:column;gap:8px">${voisines.map(({ i, k, c }) => {
      const m = miroirOuverture(c.o, i, c.distanceCoinGauche, niveauSol(sl, c.salle) - niveauSol(sl, act));
      const dif = m.allege !== (c.o.allege ?? null) || m.hauteur !== (c.o.hauteur ?? null);
      return `<button type="button" style="flex:none;white-space:normal" data-reprendre="${i}:${k}">Mur ${i + 1} · ${LIBELLE[c.o.type] || 'Ouverture'} de « ${esc(nomSalle(sl[c.salle], c.salle))} » · ${fmt(c.o.largeur)} cm — c'est la même${dif ? ` (de ce côté : ${m.allege != null ? `allège ${fmt(m.allege)}, ` : ''}hauteur ${fmt(m.hauteur)} cm, à cause de la marche)` : ''}</button>`;
    }).join('')}</div></div>` : '';
  app.innerHTML = `<div class="plan" id="dessin">${planSVG(etat, {})}</div>
    <p class="aide">Ouvertures de la pièce. Touchez « Mesurer » pour commencer par celle-ci, ou « Suivant » pour les mesurer dans l'ordre.${lignes.length ? '' : ' Aucune ouverture n\'est encore déclarée sur les murs.'}</p>
    ${lignes.length ? `<div class="carte">${lignes.join('')}</div>` : ''}${cartes}`;
  app.querySelectorAll('[data-va]').forEach((b) => b.addEventListener('click', () => versEtape(b.dataset.va)));
  app.querySelectorAll('[data-reprendre]').forEach((b) => b.addEventListener('click', () => {
    const [i, k] = b.dataset.reprendre.split(':').map(Number);
    reprendreOuverture(i, k);
  }));
}

// ---------- Marches extérieures (pas des escaliers) ----------
/** Hauteur à franchir entre le sol extérieur et le sol de la pièce j (seuil du bâtiment + niveau de la pièce) ; 0 s'il n'y a pas de sol extérieur plus bas. */
function hauteurMarchesSalle(sl, j) {
  try {
    const hs = Number(etat.seuil && etat.seuil.hauteur) || 0;
    const rac = sl.findIndex((x) => x && !x.lien), et = etagesSalles(sl);
    if (!(hs > 0) || rac < 0 || et[j] !== et[rac]) return 0;
    return Math.max(0, hs + niveauSol(sl, j));
  } catch { return 0; }
}
const hauteurMarches = () => { const sl = salles(etat); return hauteurMarchesSalle(sl, sl.length - 1); };

function etapeListeMarches() {
  const H = hauteurMarches();
  const vue = cloison && cloison.type === 'marches' ? cloison.i : null;
  const lignes = (etat.marches || []).map((m, j) => ({ m, j })).filter(({ m }) => vue == null || m.mur === vue).map(({ m, j }) => {
    const ok = m.nombre > 0 && m.longueur > 0 && m.profondeur > 0 && m.distanceCoinGauche != null;
    return `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid #2a3a4a">
      <div style="flex:1"><b>Mur ${m.mur + 1}</b> · ${m.nombre > 0 ? m.nombre : '?'} marche(s)
      <div class="aide" style="margin:0">${ok ? `${fmt(m.longueur)} cm de large · ${fmt(m.profondeur)} cm de profondeur · à ${fmt(m.distanceCoinGauche)} cm du coin gauche` : 'à mesurer'}</div></div>
      <button type="button" class="sec" style="flex:none;width:auto;padding:8px 14px" data-mm="${j}">Modifier</button>
      <button type="button" class="danger" style="flex:none;width:auto;padding:8px 14px" data-ms="${j}" title="Supprimer ces marches">✕</button></div>`;
  });
  app.innerHTML = `<div class="plan" id="dessin">${planSVG(etat, {})}</div>
    <p class="aide"><b>Marches extérieures</b> — ce ne sont pas des escaliers : quelques marches posées contre un mur, entre le sol extérieur et le niveau de cette pièce (${fmt(H)} cm à franchir). Placez-vous à l'intérieur, face au mur, et regardez vers l'extérieur : les marches descendent devant vous. Pour un vrai escalier, utilisez une trémie.${lignes.length ? '' : ' Aucune marche pour le moment.'}</p>
    ${lignes.length ? `<div class="carte">${lignes.join('')}</div>` : ''}
    <div class="lignes" style="margin-bottom:12px"><button id="bAjMarches" type="button">＋ Ajouter des marches</button></div>`;
  $('#bAjMarches').addEventListener('click', () => {
    etat.marches = etat.marches || [];
    etat.marches.push({ mur: vue != null ? vue : 0, nombre: 2, distanceCoinGauche: null, longueur: null, profondeur: null });
    sauver();
    versEtape(`Marches ${etat.marches.length} · ${vue != null ? 'nombre' : 'mur'}`);
  });
  app.querySelectorAll('[data-mm]').forEach((b) => b.addEventListener('click', () => versEtape(`Marches ${Number(b.dataset.mm) + 1} · ${vue != null ? 'nombre' : 'mur'}`)));
  app.querySelectorAll('[data-ms]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmer('Supprimer ces marches ?', 'Oui, supprimer'))) return;
    etat.marches.splice(Number(b.dataset.ms), 1);
    sauver(); rendre();
  }));
}

/** Les cinq écrans d'un jeu de marches : mur, nombre, position, longueur, profondeur. */
function etapesMarches(m, j) {
  const T = (s) => `Marches ${j + 1} · ${s}`;
  const ch = (k) => `marches.${j}.${k}`;
  const Lmur = () => (etat.piece.murs[m.mur] ? etat.piece.murs[m.mur].longueur : 0);
  const regard = " Placez-vous à l'intérieur de la pièce, face au mur, et regardez vers l'extérieur : les marches descendent devant vous. Ce ne sont pas des escaliers.";
  const debord = () => (m.distanceCoinGauche != null && m.longueur > 0 && Lmur() > 0 && m.distanceCoinGauche + m.longueur > Lmur() + 0.5
    ? `Attention : les marches dépassent le mur (${fmt(m.distanceCoinGauche)} + ${fmt(m.longueur)} = ${fmt(m.distanceCoinGauche + m.longueur)} cm pour un mur de ${fmt(Lmur())} cm).` : '');
  return [
    { t: T('mur'), f: () => {
      app.innerHTML = `<div class="plan" id="dessin">${planSVG(etat, { murActif: m.mur })}</div>
        <p class="aide">Sur quel mur se trouvent ces marches extérieures (pas un escalier) ?</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-bottom:12px">${etat.piece.murs.map((mm, i) => `<button type="button" class="${m.mur === i ? '' : 'sec'}" data-w="${i}" style="width:auto;padding:10px 14px">Mur ${i + 1} · ${fmt(mm.longueur)} cm</button>`).join('')}</div>`;
      app.querySelectorAll('[data-w]').forEach((b) => b.addEventListener('click', () => { m.mur = Number(b.dataset.w); sauver(); aller(etat.etape + 1); }));
    } },
    { t: T('nombre'), f: () => ecranMesure({
      aide: `Combien de marches (pas un escalier) ? Comptez les marches séparées du sol jusqu'au seuil, sans le seuil lui-même.${regard}`,
      planMur: m.mur,
      dessin: () => marchesSVG(etat, m, 'nombre'),
      corps: champ('Nombre de marches', ch('nombre'), 'num') + '<p class="aide" id="noteMarche" style="margin:8px 0 0"></p>',
      apres: () => { const H = hauteurMarches(), N = Math.round(m.nombre); const el = $('#noteMarche'); if (el) el.textContent = N > 0 ? `Hauteur à franchir : ${fmt(H)} cm. Chaque marche monte de ${fmt(H / (N + 1))} cm (la dernière hauteur mène au seuil).` : ''; },
    }) },
    { t: T('position'), f: () => ecranMesure({
      aide: `Mesurez la distance entre le coin gauche du mur et le bord gauche des marches : c'est la flèche rouge.${regard}`,
      planMur: m.mur,
      dessin: () => marchesSVG(etat, m, 'position'),
      corps: champ('Distance depuis le coin gauche (cm)', ch('distanceCoinGauche'), 'num') + ALERTE,
      apres: () => montrerAlerte(debord()),
    }) },
    { t: T('longueur'), f: () => ecranMesure({
      aide: `Mesurez la longueur de la marche, d'un bout à l'autre le long du mur : c'est la flèche rouge.${regard}`,
      planMur: m.mur,
      dessin: () => marchesSVG(etat, m, 'longueur'),
      corps: champ('Longueur de la marche (cm)', ch('longueur'), 'num') + ALERTE,
      apres: () => montrerAlerte(debord()),
    }) },
    { t: T('profondeur'), f: () => ecranMesure({
      aide: `Mesurez la profondeur d'une marche, du mur vers l'extérieur : c'est la flèche rouge. Toutes les marches ont la même profondeur.${regard}`,
      planMur: m.mur,
      dessin: () => marchesSVG(etat, m, 'profondeur'),
      corps: champ('Profondeur d\'une marche (cm)', ch('profondeur'), 'num'),
    }) },
  ];
}

function etapeTypeOuv(o) {
  app.innerHTML = `
    <div class="duo"><div class="plan" id="mini">${planSVG(etat, { murActif: o.mur })}</div><div class="plan" id="dessin">${murFace({ longueur: ctxMur(o.mur, o).longueur, ouvs: ctxMur(o.mur, o).ouvs, hauteur: ctxMur(o.mur, o).hauteur, titre: ctxMur(o.mur, o).titre })}</div></div>
    <p class="aide">Quel type d'ouverture ?</p>
    <div class="types">
      ${['porte', 'fenetre', 'ouverture'].map((t) => `<button type="button" data-t="${t}" class="${o.type === t ? 'on' : ''}">${pictogramme(t)}<span>${t === 'ouverture' ? 'Ouverture sans porte ni fenêtre' : LIBELLE[t]}</span></button>`).join('')}
    </div>`;
  app.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
    const t = b.dataset.t;
    if (o.type !== t) {
      o.type = t;
      o.mode = t === 'porte' ? 'battante' : t === 'fenetre' ? 'fixe' : null;
    }
    sauver();
    aller(etat.etape + 1);
  }));
}

function etapeEpaisseurOuv(o) {
  if (o.epaisseur == null) {
    const avant = etat.ouvertures.filter((x) => x.mur === o.mur && x !== o && x.epaisseur != null).pop();
    const e = avant ? avant.epaisseur : (o.mur === 0 ? etat.entree.epaisseurMur : null);
    if (e != null) { o.epaisseur = e; sauver(); }
  }
  ecranMesure({
    aide: 'Mesurez l\'épaisseur du mur à cet endroit : c\'est la flèche rouge. (Reprise de la mesure précédente sur ce mur : corrigez-la si elle change.)',
    planMur: o.mur,
    dessin: () => murEpaisseur(o.epaisseur, o.type),
    corps: champ('Épaisseur du mur (cm)', chem(o, 'epaisseur'), 'num'),
  });
}

function etapeOuvMesure(o, mesure, label, k, aide) {
  const surMur = etat.ouvertures.filter((x) => x.mur === o.mur);
  const manque = surMur.slice(0, surMur.indexOf(o)).map((x, j) => (x.largeur > 0 && x.distanceCoinGauche != null ? 0 : j + 1)).filter(Boolean);
  if (manque.length) aide += ` Attention : l'ouverture ${manque.join(', ')} de ce mur n'a pas encore toutes ses mesures (largeur ou position) : elle n'est pas dessinée.`;
  const dist = k === 'distanceCoinGauche' || k === 'largeur';
  ecranMesure({
    aide,
    planMur: o.mur,
    dessin: () => ouvFace(mesure, { ...o, num: surMur.indexOf(o) + 1 }, ctxMur(o.mur, o)),
    corps: champ(label, chem(o, k), 'num') + (dist ? ALERTE : ''),
    apres: dist ? () => montrerAlerte(depassement(o.distanceCoinGauche, o.largeur, etat.piece.murs[o.mur] && etat.piece.murs[o.mur].longueur)) : undefined,
  });
}

/**
 * Hauteur d'une ouverture : constante, ou variable (dessus en pente sous un toit : points {x depuis le bord gauche de l'ouverture, h}).
 * base : chemin de l'ouverture dans la fiche ('ouvertures.2' ou 'entree.porte').
 */
function etapeHauteurOuv(o, base, dessin, aide, mur) {
  if (o.hauteurConstante == null) o.hauteurConstante = true;
  if (!Array.isArray(o.points)) o.points = [];
  const W = o.largeur > 0 ? o.largeur : 90;
  const ch = (k) => `${base}.${k}`;
  const r1 = (n) => Math.round(n * 10) / 10;
  app.innerHTML = `
    <div class="duo"><div class="plan" id="mini"></div><div class="plan" id="dessin"></div></div>
    <p class="aide">${aide} La hauteur est-elle la même sur toute la largeur (${fmt(W)} cm) ?</p>
    <div class="choix" style="margin-bottom:12px">${bouton(ch('hauteurConstante'), 'true', 'Hauteur constante')}${bouton(ch('hauteurConstante'), 'false', 'Hauteur variable')}</div>
    <div id="gConst" class="carte">${champ('Hauteur (cm)', ch('hauteur'), 'num plein')}</div>
    <div id="gVar" hidden>
      <div class="carte">
        <p class="aide">Mesurez la hauteur de l'ouverture à chaque point où elle change, depuis son bord gauche. Insérez les points intermédiaires avec le bouton « + » bleu.</p>
        <div class="entete-mur"><span></span><span>Distance du bord gauche (cm)</span><span>Hauteur (cm)</span><span></span></div>
        <div id="lignesH"></div>
      </div>
    </div>`;
  const variable = () => o.hauteurConstante === false;
  const maj = () => {
    $('#gConst').hidden = variable();
    $('#gVar').hidden = !variable();
    if (variable()) { const v = o.points.filter((p) => p.h > 0).map((p) => p.h); if (v.length) o.hauteur = Math.max(...v); sauver(); }
    $('#mini').innerHTML = planSVG(etat, mur != null ? { murActif: mur, zoom: true } : {});
    $('#dessin').innerHTML = dessin();
  };
  const lignes = () => {
    o.points.sort((x, y) => x.x - y.x);
    const P = o.points;
    const plus = (k) => `<button type="button" class="sec plus-point" data-plus="${k}" title="Insérer un point ici" aria-label="Insérer un point ici">+</button>`;
    $('#lignesH').innerHTML = (P.length && P[0].x > 0.01 ? plus(0) : '') + P.map((p, k) => `
      <div class="mur" data-k="${k}">
        <b>${k + 1}</b>
        <input data-champ="x" type="text" inputmode="decimal" value="${p.x}">
        <input data-champ="h" type="text" inputmode="decimal" value="${p.h}">
        <button type="button" class="danger" data-sup title="Supprimer ce point">✕</button>
      </div>${k < P.length - 1 ? plus(k + 1) : (p.x < W - 0.01 ? plus(k + 1) : '')}`).join('');
    $('#lignesH').querySelectorAll('.mur').forEach((ligne) => {
      const k = +ligne.dataset.k;
      ligne.querySelectorAll('input').forEach((inp) => {
        inp.addEventListener('input', () => { o.points[k][inp.dataset.champ] = nombre(inp.value) ?? 0; sauver(); maj(); });
        inp.addEventListener('change', () => { if (o.points.some((p, m) => m && p.x < o.points[m - 1].x)) lignes(); });
      });
      ligne.querySelector('[data-sup]').addEventListener('click', () => { o.points.splice(k, 1); sauver(); lignes(); maj(); });
    });
    $('#lignesH').querySelectorAll('[data-plus]').forEach((b) => b.addEventListener('click', () => {
      const k = +b.dataset.plus, av = P[k - 1], ap = P[k];
      let x, hh;
      if (av && ap) { x = r1((av.x + ap.x) / 2); hh = r1((av.h + ap.h) / 2); } else if (ap) { x = 0; hh = ap.h; } else { x = W; hh = av.h; }
      P.splice(k, 0, { x, h: hh });
      sauver(); lignes(); maj();
      const cx = $('#lignesH').querySelector(`.mur[data-k="${k}"] input[data-champ="x"]`);
      if (cx) { cx.focus(); cx.select(); }
    }));
  };
  const prerempli = () => {
    if (variable() && !o.points.length) {
      const v = o.hauteur > 0 ? o.hauteur : 210;
      o.points = [{ x: 0, h: v }, { x: W, h: v }];
      sauver(); lignes();
    }
  };
  lier(app, () => { prerempli(); maj(); });
  prerempli(); lignes(); maj();
  app.querySelectorAll('#gConst input').forEach((inp) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aller(etat.etape + 1); } }));
  if (!variable()) $('#gConst input').focus();
}

function etapeVitrageOuv(o) {
  ecranMesure({
    aide: 'La porte est-elle vitrée ? Touchez ce qui est vitré.',
    planMur: o.mur,
    dessin: () => ouvFace('vitrage', o, ctxMur(o.mur, o)),
    corps: `<div class="coches">
      <label class="coche"><input type="checkbox" data-k="${chem(o, 'vitreHaut')}"> Vitrée en haut</label>
      <label class="coche"><input type="checkbox" data-k="${chem(o, 'vitreBas')}"> Vitrée en bas</label>
    </div>`,
  });
}

const bouton = (k, v, texte) => `<button type="button" data-k="${k}" data-v="${v}">${texte}</button>`;

function etapeModeOuv(o) {
  const porteT = o.type === 'porte';
  const m = chem(o, 'mode'), ou = chem(o, 'ouverture'), ch = chem(o, 'charniere'), co = chem(o, 'coulisse');
  const corps = porteT ? `
      <label>Type de porte</label>
      <div class="choix" style="margin-bottom:12px">${bouton(m, 'battante', 'Battante')}${bouton(m, 'coulissante', 'Coulissante')}</div>
      <div id="gBat">
        <label>Ouverture</label>
        <div class="choix" style="margin-bottom:12px">${bouton(ou, 'interieur', 'Vers l\'intérieur')}${bouton(ou, 'exterieur', 'Vers l\'extérieur')}</div>
        <label>Charnières (vues de l'intérieur, face au mur)</label>
        <div class="choix">${bouton(ch, 'gauche', 'À gauche')}${bouton(ch, 'droite', 'À droite')}</div>
      </div>
      <div id="gCou">
        <label>La porte coulisse</label>
        <div class="choix">${bouton(co, 'gauche', 'Vers la gauche')}${bouton(co, 'droite', 'Vers la droite')}</div>
      </div>` : `
      <label>Type de fenêtre</label>
      <div class="choix" style="margin-bottom:12px">${bouton(m, 'fixe', 'Fixe (ne s\'ouvre pas)')}${bouton(m, 'battant', 'Battant')}${bouton(m, 'double', 'Double battant')}${bouton(m, 'oscillo', 'Oscillo-battant')}</div>
      <div id="gBat">
        <label>Charnières (vues de l'intérieur, face au mur)</label>
        <div class="choix" style="margin-bottom:12px">${bouton(ch, 'gauche', 'À gauche')}${bouton(ch, 'droite', 'À droite')}</div>
      </div>
      <div id="gSens">
        <label>Ouverture</label>
        <div class="choix">${bouton(ou, 'interieur', 'Vers l\'intérieur')}${bouton(ou, 'exterieur', 'Vers l\'extérieur')}</div>
      </div>`;
  ecranMesure({
    sansCadre: true,
    aide: porteT ? 'Comment s\'ouvre la porte ?' : 'Comment s\'ouvre la fenêtre ? Charnières vues de l\'intérieur, en regardant le mur.',
    planMur: o.mur,
    dessin: () => (porteT ? ouvertureHaut(o) : ouvFace('mode', o, ctxMur(o.mur, o))),
    corps,
    apres: () => {
      const g = (id) => $(id);
      if (porteT) {
        g('#gBat').hidden = o.mode === 'coulissante';
        g('#gCou').hidden = o.mode !== 'coulissante';
      } else {
        g('#gBat').hidden = o.mode === 'fixe' || o.mode === 'double';
        g('#gSens').hidden = o.mode !== 'battant' && o.mode !== 'double';
        if (o.mode === 'oscillo') o.ouverture = 'interieur';
      }
    },
  });
}

/** Étapes d'une ouverture, dans l'ordre : type, épaisseur, largeur, hauteur, (allège), position, détails. */
function etapesOuverture(o, i, j, total) {
  const pre = `Mur ${i + 1} · ${o.type ? LIBELLE[o.type] : 'Ouverture'} ${j + 1}/${total}`;
  const E = [{ t: `${pre} · type`, f: () => etapeTypeOuv(o) }];
  if (!o.type) return E;
  const nom = o.type === 'fenetre' ? 'la fenêtre' : o.type === 'porte' ? 'la porte' : 'l\'ouverture';
  E.push({ t: `${pre} · épaisseur`, f: () => etapeEpaisseurOuv(o) });
  E.push({ t: `${pre} · position`, f: () => etapeOuvMesure(o, 'distance', 'Du coin gauche au bord gauche (cm)', 'distanceCoinGauche', `Face au mur ${i + 1}, à l'intérieur : le coin gauche est celui qui touche le mur précédent (le mur ${((i + etat.piece.murs.length - 1) % etat.piece.murs.length) + 1}).`) });
  if (o.type !== 'porte') {
    E.push({ t: `${pre} · allège`, f: () => etapeOuvMesure(o, 'allege', o.type === 'ouverture' ? 'Hauteur d\'allège (cm), négative si sous le sol' : 'Hauteur d\'allège (cm)', 'allege', `Mesurez la hauteur d'allège : du sol au bas de ${o.type === 'fenetre' ? 'la fenêtre' : 'l\'ouverture'} (0 si elle descend jusqu'au sol).${o.type === 'ouverture' ? ' Exceptionnellement, si elle descend sous le sol, indiquez une valeur négative (ex. -20).' : ''}`) });
  }
  E.push({ t: `${pre} · largeur`, f: () => etapeOuvMesure(o, 'largeur', 'Largeur (cm)', 'largeur', `Mesurez la largeur de ${nom}.`) });
  E.push({ t: `${pre} · hauteur`, f: () => etapeHauteurOuv(o, `ouvertures.${etat.ouvertures.indexOf(o)}`, () => ouvFace('hauteur', { ...o, num: etat.ouvertures.filter((x) => x.mur === o.mur).indexOf(o) + 1 }, ctxMur(o.mur, o)), `Mesurez la hauteur de ${nom}.`, o.mur) });
  if (o.type === 'porte') E.push({ t: `${pre} · vitrage`, f: () => etapeVitrageOuv(o) });
  if (o.type !== 'ouverture') E.push({ t: `${pre} · ouverture`, f: () => etapeModeOuv(o) });
  return E;
}

// ---------- Épaisseur des murs (sur le plan 2D de la pièce) ----------
/** Épaisseur la plus fréquente des murs d'une pièce (reprise par défaut dans la pièce suivante). */
function epaisseurDominante(sa) {
  const n = {};
  for (const v of Object.values((sa && sa.epaisseurs) || {})) if (v > 0) n[v] = (n[v] || 0) + 1;
  const t = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return t ? Number(t[0]) : null;
}

/** Une seule question : mêmes épaisseurs partout ? Sinon, mur par mur. */
function etapeEpaisseursMurs() {
  const n = etat.piece.murs.length;
  if (!etat.epaisseurs.regle) {
    const prec = [...etat.pieces].reverse().map((p) => p.epaisseurs && p.epaisseurs.regle).find((x) => x && x.valeur > 0);
    const parent = etat.lien ? salles(etat)[etat.lien.de] : null;
    const base = etat.lien ? (prec ? prec.valeur : epaisseurDominante(parent)) ?? etat.entree.epaisseurMur : etat.entree.epaisseurMur;
    etat.epaisseurs.regle = { identique: prec && prec.identique === true ? true : null, valeur: base ?? null };
    sauver();
  }
  const rg = etat.epaisseurs.regle;
  const appliquer = () => {
    if (rg.identique !== true || !(rg.valeur > 0)) return;
    for (let i = 0; i < n; i++) etat.epaisseurs[i] = rg.valeur;
    sauver();
  };
  ecranMesure({
    sansCadre: true,
    aide: 'Tous les murs de la pièce ont-ils la même épaisseur ?',
    dessin: () => planSVG(etat, {}),
    corps: `<div class="choix" style="margin-bottom:12px">${bouton('epaisseurs.regle.identique', 'true', 'Oui, la même partout')}${bouton('epaisseurs.regle.identique', 'false', 'Non')}</div>
      <div id="gEp" class="carte">${champ('Épaisseur des murs (cm)', 'epaisseurs.regle.valeur', 'num plein')}</div>
      <p id="noteEp" class="aide"></p>`,
    apres: () => {
      $('#gEp').hidden = rg.identique !== true;
      $('#noteEp').textContent = rg.identique === false ? 'Vous mesurerez ensuite l\'épaisseur de chaque mur, sur les écrans suivants.' : '';
      appliquer();
      barre();
    },
  });
}

function etapeEpaisseurMurPlan(i) {
  if (etat.epaisseurs[i] == null) {
    const ouv = etat.ouvertures.find((o) => o.mur === i && o.epaisseur > 0);
    const e = (i === 0 ? etat.entree.epaisseurMur : null) ?? (ouv ? ouv.epaisseur : null) ?? (i > 1 || (i === 1 && !etat.lien) ? etat.epaisseurs[i - 1] : null) ?? (etat.lien ? epaisseurDominante(salles(etat)[etat.lien.de]) : null) ?? (i > 0 ? etat.epaisseurs[i - 1] : null) ?? null;
    if (e != null) { etat.epaisseurs[i] = e; sauver(); }
  }
  ecranMesure({
    aide: `Mur ${i + 1} (en rouge sur le plan) : mesurez son épaisseur, c'est la flèche rouge. Le plan montre le mur autour de la pièce.`,
    dessin: () => planSVG(etat, { murActif: i, mesureEp: { valeur: etat.epaisseurs[i] } }),
    corps: champ('Épaisseur du mur (cm)', `epaisseurs.${i}`, 'num'),
  });
}

// ---------- Trémies ----------
const SENS_TXT = { plafond: 'plafond', sol: 'sol' };
const titreTremie = (k, t) => `Trémie ${k + 1} · ${t}`;
const versEtape = (titre) => { if (cloison && !parcours().some((e) => e.t === titre)) cloison = null; aller(Math.max(0, parcours().findIndex((e) => e.t === titre))); };

/** Y a-t-il une trémie dans le plafond (escalier vers l'étage) ou dans le sol (escalier vers la cave) ? */
function etapeTremies() {
  const rendreEcran = () => {
    app.innerHTML = `
      <div class="plan" id="dessin"></div>
      <p class="aide">Y a-t-il une trémie, c'est-à-dire une ouverture pour un escalier, dans le plafond de cette pièce (vers un étage) ou dans son sol (vers une cave) ?</p>
      <div id="liste"></div>
      <div class="lignes" style="flex-direction:column;gap:8px;margin-bottom:12px">
        <button id="bTP" type="button" class="sec" style="flex:none">Ajouter une trémie dans le plafond ▲</button>
        <button id="bTS" type="button" class="sec" style="flex:none">Ajouter une trémie dans le sol ▼ (cave)</button>
      </div>
      <p class="aide centre">Sans trémie, passez à l'écran suivant.</p>`;
    $('#dessin').innerHTML = planSVG(etat);
    $('#liste').innerHTML = etat.tremies.map((t, k) => `
      <div class="carte" style="margin-bottom:8px">
        <p class="resume" style="margin:0 0 8px">${t.sens === 'sol' ? '▼' : '▲'} Trémie ${k + 1} · ${SENS_TXT[t.sens]}${t.contour.ferme ? '' : ' <small>(à finir)</small>'}<br><small>${esc(texteEscalier(t.escalier))}</small></p>
        <div style="display:flex;gap:8px"><button type="button" class="sec" style="flex:1" data-edit="${k}">Modifier la trémie</button><button type="button" class="sec" style="flex:1" data-esc="${k}">Modifier l'escalier</button><button type="button" class="danger" style="width:auto;flex:none" data-del="${k}" aria-label="Supprimer cette trémie">✕</button></div>
      </div>`).join('');
    const ajouter = (sens) => {
      etat.tremies.push(nouvelleTremie(sens));
      sauver();
      versEtape(titreTremie(etat.tremies.length - 1, 'coin'));
    };
    $('#bTP').addEventListener('click', () => ajouter('plafond'));
    $('#bTS').addEventListener('click', () => ajouter('sol'));
    app.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => versEtape(titreTremie(Number(b.dataset.edit), 'coin'))));
    app.querySelectorAll('[data-esc]').forEach((b) => b.addEventListener('click', () => versEtape(titreTremie(Number(b.dataset.esc), 'escalier'))));
    app.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      const k = Number(b.dataset.del);
      const utilisee = salles(etat).some((s) => s.lien && s.lien.de === etat.pieces.length && s.lien.ouv === refTremie(k));
      if (utilisee) { prevenir('Une pièce est reliée à cette trémie : modifiez ou annulez d\'abord cette pièce.'); return; }
      confirmer('Supprimer cette trémie ?', 'Oui, supprimer').then((ok) => {
        if (!ok) return;
        etat.tremies.splice(k, 1);
        sauver();
        rendreEcran();
        barre();
      });
    }));
  };
  rendreEcran();
}

/** Choix du coin entre deux murs, sur le plafond vu de dessus. */
function etapeTremieCoin(k) {
  const t = etat.tremies[k];
  const n = etat.piece.murs.length;
  if (t.coin == null) { t.coin = 0; sauver(); }
  app.innerHTML = `
    <div class="plan" id="dessin"></div>
    <p class="aide">${t.sens === 'sol' ? 'Le sol' : 'Le plafond'} de la pièce vu de dessus. Choisissez le coin entre deux murs depuis lequel vous allez situer la trémie : touchez-le sur le plan. Les portes (jaune), fenêtres (bleu) et ouvertures (vert) vous aident à vous repérer.</p>
    <div class="carte" id="infoCoin"></div>`;
  const maj = () => {
    $('#dessin').innerHTML = planTremieSVG(etat, t, 'coin');
    $('#infoCoin').innerHTML = `<p class="resume centre">Coin <b>${t.coin + 1}</b> : entre le mur ${((t.coin + n - 1) % n) + 1} et le mur ${t.coin + 1}</p>`;
  };
  $('#dessin').addEventListener('click', (e) => {
    const c = e.target.closest('[data-coin]');
    if (c) { t.coin = Number(c.dataset.coin); sauver(); maj(); }
  });
  maj();
}

/** Les deux distances entre le coin choisi (ses deux murs) et le premier coin de la trémie. */
function etapeTremieDistances(k) {
  const t = etat.tremies[k];
  const n = etat.piece.murs.length, c = t.coin ?? 0, p = (c + n - 1) % n;
  ecranMesure({
    aide: `Coin ${c + 1} (entre le mur ${p + 1} et le mur ${c + 1}). Mesurez où se trouve le premier coin de la trémie : sa distance au mur ${c + 1}, puis sa distance au mur ${p + 1}. Ce sont les flèches rouges, mesurées perpendiculairement à chaque mur.`,
    dessin: () => planTremieSVG(etat, t, 'distances'),
    corps: `<div class="grille">${champ(`Distance au mur ${c + 1} (cm)`, `tremies.${k}.d1`, 'num')}${champ(`Distance au mur ${p + 1} (cm)`, `tremies.${k}.d2`, 'num')}</div>
      <details style="margin-top:10px"><summary class="aide">Le premier côté de la trémie n'est pas parallèle au mur ${c + 1} ?</summary>
        ${champ(`Angle avec le mur ${c + 1} (°, 0 = parallèle)`, `tremies.${k}.angle`, 'num plein')}</details>`,
  });
}

/** Contour de la trémie : mesuré comme celui d'une pièce (côtés et angles), avec fermeture automatique. */
function etapeTremieContour(k) {
  const t = etat.tremies[k];
  const C = t.contour;
  app.innerHTML = `
    <div class="plan" id="dessin"></div>
    <div class="carte">
      <p class="aide">Mesurez le contour de la trémie comme celui d'une pièce : partez de son premier coin, premier côté vers la droite (parallèle au mur), puis tournez dans le sens des aiguilles d'une montre. La valeur à saisir est en rouge.</p>
      <div id="lignesT"></div>
      <div id="ajoutT">
        <h2 id="titreT" style="margin-top:10px"></h2>
        <div class="grille">
          <div><label>Longueur (cm)</label><input id="tL" type="text" inputmode="decimal" autocomplete="off"></div>
          <div><label>Angle avec le côté suivant (°)</label><input id="tA" type="text" inputmode="decimal" value="90" autocomplete="off"></div>
        </div>
        <p class="aide" style="margin:8px 0 0">Pour le dernier côté, l'angle est celui avec le côté 1.</p>
      </div>
    </div>
    <div class="lignes" id="boutonsT" style="margin-bottom:12px">
      <button id="tSuiv" type="button">Côté suivant</button>
      <button id="tDern" type="button" class="sec">C'est le dernier côté</button>
    </div>
    <div id="suggT" hidden>
      <div class="carte sugg"><h2 id="suggTitreT"></h2><p id="suggTexteT"></p></div>
      <div class="lignes" style="margin-bottom:12px"><button id="tAuto" type="button">Fermer la trémie</button></div>
    </div>
    <div id="statutT" hidden></div>`;
  const tL = $('#tL'), tA = $('#tA');
  let focus = 'longueur';
  const proposition = () => (C.ferme || C.murs.length < 2 ? null : (fermetureUnMur(C.murs) || fermetureAuto(C.murs, C.angleA ?? 90)));

  const lignes = () => {
    $('#lignesT').innerHTML = C.murs.map((m, i) => `
      <div class="mur" data-i="${i}">
        <b>${i + 1}</b>
        <input data-champ="longueur" type="text" inputmode="decimal" value="${m.longueur}">
        <input data-champ="angle" type="text" inputmode="decimal" value="${m.angle}">
        ${i === C.murs.length - 1 ? '<button type="button" class="danger" data-sup>✕</button>' : '<span></span>'}
      </div>`).join('');
    $('#lignesT').querySelectorAll('.mur').forEach((ligne) => {
      const i = +ligne.dataset.i;
      ligne.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => { C.murs[i][inp.dataset.champ] = nombre(inp.value) ?? 0; sauver(); maj(); }));
      const sup = ligne.querySelector('[data-sup]');
      if (sup) sup.addEventListener('click', () => { C.murs.pop(); C.ferme = false; sauver(); lignes(); maj(); });
    });
  };

  const maj = () => {
    const sugg = proposition();
    const mesure = !C.ferme ? { longueur: nombre(tL.value), angle: nombre(tA.value), focus } : null;
    $('#dessin').innerHTML = planTremieSVG(etat, t, 'contour', { mesure, fantome: sugg ? sugg.murs : null });
    $('#ajoutT').hidden = C.ferme;
    $('#boutonsT').hidden = C.ferme;
    $('#titreT').textContent = `Côté ${C.murs.length + 1}`;
    $('#suggT').hidden = !sugg;
    if (sugg) {
      const un = sugg.murs.length === 1;
      $('#suggTitreT').textContent = un ? 'Fermer la trémie avec le dernier côté ?' : 'Fermer la trémie automatiquement ?';
      $('#suggTexteT').innerHTML = un
        ? `Dernier côté : <b>${fmt(sugg.murs[0].longueur)} cm</b>, déduit des autres mesures (angle avec le côté 1 : ${fmt(sugg.murs[0].angle)}°).`
        : `Côté ${C.murs.length + 1} : <b>${fmt(sugg.murs[0].longueur)} cm</b> · côté ${C.murs.length + 2} : <b>${fmt(sugg.murs[1].longueur)} cm</b> (en supposant un angle de ${fmt(C.angleA ?? 90)}° au premier coin).`;
    }
    const st = $('#statutT');
    st.hidden = !(C.ferme && C.murs.length >= 3);
    if (!st.hidden) {
      const a = analyser(C.murs, true);
      const ok = a.ecart <= 0.5 && Math.abs(a.ecartAngle) <= 0.2;
      st.innerHTML = `<div class="carte">${ok ? '<p class="ok">✓ La trémie se ferme.</p>' : `<p class="alerte">La trémie ne se ferme pas tout à fait : écart de <b>${fmt(a.ecart)} cm</b>.</p>`}
        <p class="resume">Surface : <b>${fmt(a.aire / 10000)} m²</b>${origineTremie(etat, t) ? '' : '<br>Renseignez d\'abord sa position (écrans précédents).'}</p></div>
        <div class="lignes" style="margin-bottom:12px">${ok ? '' : '<button id="tAjuste" type="button">Ajuster automatiquement</button>'}<button id="tRouvre" type="button" class="sec">Corriger les côtés</button></div>`;
      const aj = $('#tAjuste');
      if (aj) aj.addEventListener('click', () => { C.murs = ajuster(C.murs) || repartir(C.murs); sauver(); lignes(); maj(); });
      $('#tRouvre').addEventListener('click', () => { C.ferme = false; sauver(); lignes(); maj(); });
    }
  };

  const ajouterCote = (dernier) => {
    const L = nombre(tL.value), A = nombre(tA.value);
    if (!(L > 0)) { tL.focus(); return; }
    if (!(A > 0 && A < 360)) { tA.focus(); return; }
    C.murs.push({ longueur: L, angle: A });
    if (dernier) C.ferme = true;
    sauver();
    tL.value = ''; tA.value = '90'; focus = 'longueur';
    lignes(); maj();
    if (!dernier) tL.focus();
  };
  tL.addEventListener('focus', () => { focus = 'longueur'; maj(); });
  tA.addEventListener('focus', () => { focus = 'angle'; maj(); });
  tL.addEventListener('input', maj); tA.addEventListener('input', maj);
  tL.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); tA.focus(); tA.select(); } });
  tA.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ajouterCote(false); } });
  $('#tSuiv').addEventListener('click', () => ajouterCote(false));
  $('#tDern').addEventListener('click', () => ajouterCote(true));
  $('#tAuto').addEventListener('click', () => {
    const f = proposition();
    if (!f) return;
    C.murs.push(...f.murs);
    C.ferme = true;
    sauver(); lignes(); maj();
  });
  lignes();
  maj();
  if (!C.ferme) tL.focus();
}

/** Épaisseur du plancher, au bord de la trémie. */
function etapeTremiePlancher(k) {
  const t = etat.tremies[k];
  if (t.plancher == null) {
    const avant = etat.tremies.find((x) => x.plancher > 0);
    t.plancher = avant ? avant.plancher : 25;
    sauver();
  }
  ecranMesure({
    aide: `Mesurez l'épaisseur du plancher, au bord de la trémie (la tranche visible de la dalle ou du plancher entre les deux niveaux).`,
    dessin: () => planTremieSVG(etat, t, 'plancher'),
    corps: champ('Épaisseur du plancher (cm)', `tremies.${k}.plancher`, 'num plein'),
  });
}

// ---------- Escalier d'une trémie ----------
const escalierDe = (tr) => { if (!tr.escalier) tr.escalier = nouvelEscalier(); return tr.escalier; };
const geomEscalier = (k) => {
  const t = etat.tremies[k];
  return geometrieEscalier(etat, t, escalierDe(t), hauteurAFranchir(etat, t));
};
/** Dessin d'un écran d'escalier : l'escalier seul, dans le sens de la montée (sauf pour situer l'escalier dans la trémie). */
const dessinEscalier = (k, mode, focus) => {
  const t = etat.tremies[k];
  if (mode === 'escalier') return planEscalierSeulSVG(geometrieSeule(escalierDe(t), hauteurAFranchir(etat, t)), { focus });
  return planTremieSVG(etat, t, mode, { escalier: geomEscalier(k), focus });
};
const resumeEscalier = (k) => {
  const g = geomEscalier(k);
  if (!g) return '';
  const t = etat.tremies[k], es = escalierDe(t);
  let html = `<p class="resume centre">Hauteur à franchir : <b>${fmt(g.hauteur)} cm</b> · <b>${g.nbMarches}</b> marches + palier(s) · contremarche calculée : <b>${fmt(g.contremarche)} cm</b></p>`;
  const sans = es.volees.map((v, j) => (v.marches > 0 && !(v.longueur > 0) ? j + 1 : 0)).filter(Boolean);
  const estimees = es.volees.map((v, j) => (v.marches > 0 && v.estime && v.longueur > 0 ? j + 1 : 0)).filter(Boolean);
  if (estimees.length) html += `<p class="aide centre">Longueur de la volée ${estimees.join(', ')} estimée pour que l'escalier tienne dans la trémie. Mesurez-la pour la corriger.</p>`;
  if (sans.length) html += `<p class="aide centre">Longueur non donnée pour la volée ${sans.join(', ')} : le dessin suppose ${GIRON_DEFAUT} cm par marche. Mesurez-la pour un dessin exact.</p>`;
  const em = emprise(etat, t, es);
  if (em && !em.entre) {
    const d = em.debord, L = [];
    if (d.debut >= 1) L.push(`${fmt(d.debut)} cm au-delà du début du côté d'arrivée`);
    if (d.fin >= 1) L.push(`${fmt(d.fin)} cm au-delà de la fin du côté d'arrivée`);
    if (d.fond >= 1) L.push(`${fmt(d.fond)} cm au-delà du fond de la trémie`);
    html += `<p class="danger-t centre" style="margin:8px 0">L'escalier dépasse de la trémie : ${L.join(', ')}. Vérifiez la longueur des volées, la largeur ou la position.</p>`;
  }
  return html;
};
function ecranEscalier(k, { aide, focus, corps, mode = 'escalier', apres }) {
  const t = etat.tremies[k];
  app.innerHTML = `<div class="plan" id="dessin"></div><p class="aide">${aide}</p><div class="carte" id="corpsEsc">${corps}</div><div id="resEsc"></div>`;
  const maj = () => {
    $('#dessin').innerHTML = dessinEscalier(k, mode, focus);
    $('#resEsc').innerHTML = resumeEscalier(k);
    apres && apres();
  };
  lier(app, maj);
  maj();
  app.querySelectorAll('input[type="text"]').forEach((inp) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aller(etat.etape + 1); } }));
  const premier = app.querySelector('input[data-num]');
  if (premier) premier.focus();
  return maj;
}

/** Y a-t-il un escalier, et combien de paliers ou tournants entre le bas et le haut ? */
function etapeEscalierQuestion(k) {
  const t = etat.tremies[k], es = escalierDe(t);
  const rendre = () => {
    app.innerHTML = `
      <div class="plan" id="dessin"></div>
      <p class="aide">Un escalier passe-t-il par cette trémie ?</p>
      <div class="lignes" style="margin-bottom:12px"><button type="button" id="eOui" class="sec ${es.present === true ? 'on' : ''}">Oui</button><button type="button" id="eNon" class="sec ${es.present === false ? 'on' : ''}">Non</button></div>
      <div id="nbJ" ${es.present ? '' : 'hidden'}>
        <p class="aide">Combien de paliers ou de tournants y a-t-il entre le bas et le haut de l'escalier ? (0 : escalier droit ; 1 : un quart tournant ou un palier ; 2 : un tournant en bas et un en haut, « double quart tournant »…)</p>
        <div class="lignes" style="margin-bottom:12px">${[0, 1, 2, 3].map((n) => `<button type="button" class="sec ${es.jonctions.length === n ? 'on' : ''}" data-n="${n}">${n}</button>`).join('')}</div>
      </div>
      <div id="resEsc"></div>`;
    $('#dessin').innerHTML = planTremieSVG(etat, t, 'escalier', { escalier: geomEscalier(k) });
    $('#resEsc').innerHTML = es.present ? resumeEscalier(k) : '';
    $('#eOui').addEventListener('click', () => { es.present = true; sauver(); rendre(); barre(); });
    $('#eNon').addEventListener('click', () => { es.present = false; sauver(); rendre(); barre(); });
    app.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => { ajusterJonctions(es, Number(b.dataset.n)); sauver(); rendre(); barre(); }));
  };
  rendre();
}

/** Côté de la trémie où arrive le haut de l'escalier, et décalage de l'axe. */
function etapeEscalierArrivee(k) {
  const t = etat.tremies[k], es = escalierDe(t);
  if (es.cote == null) { es.cote = 0; sauver(); }
  let ajuste = null;
  { const em = emprise(etat, t, es); if (em && !em.entre && voleesLibres(es).length) { const rr = ajusterALaTremie(etat, t, es); if (rr.change) { ajuste = rr; sauver(); } } }
  ecranEscalier(k, {
    aide: (ajuste ? `<b>Longueur des volées non mesurées ajustée (giron ${fmt(ajuste.giron)} cm) pour que l'escalier tienne dans la trémie.</b> ` : '') + `Touchez le côté de la trémie par lequel l'escalier arrive à ${t.sens === 'sol' ? 'ce niveau (en haut de l\'escalier)' : 'l\'étage (en haut de l\'escalier)'}. Ensuite, si l'escalier n'est pas centré sur ce côté, donnez le décalage (positif vers la fin du côté, négatif vers le début).`,
    mode: 'cote',
    corps: `<p class="aide" style="margin-top:0">Où se trouve l'escalier le long de ce côté ?</p>
      ${voleesLibres(es).length ? '<div class="lignes" style="margin-bottom:10px"><button type="button" data-ajuster>Ajuster les volées non mesurées à la trémie</button></div>' : ''}
      <div class="lignes" style="margin-bottom:10px"><button type="button" class="sec" data-place="debut">Contre le début du côté</button><button type="button" class="sec" data-place="centre">Centré</button><button type="button" class="sec" data-place="fin">Contre la fin du côté</button></div>
      ${champ('Ou décalage précis de l\'axe par rapport au milieu du côté (cm, 0 = centré, + vers la fin du côté)', `tremies.${k}.escalier.decalage`, 'num plein')}`,
  });
  const placer = (mode) => {
    const em = emprise(etat, t, es);
    if (!em) return;
    const [a0, a1] = em.u, [t0, t1] = em.tr.u;
    es.decalage = Math.round(((es.decalage || 0) + (mode === 'debut' ? t0 - a0 : mode === 'fin' ? t1 - a1 : (t0 + t1) / 2 - (a0 + a1) / 2)) * 10) / 10;
    sauver();
    const ch = $('[data-k="tremies.' + k + '.escalier.decalage"]');
    if (ch) ch.value = es.decalage;
    $('#dessin').innerHTML = planTremieSVG(etat, t, 'cote', { escalier: geomEscalier(k) });
    $('#resEsc').innerHTML = resumeEscalier(k);
  };
  app.querySelectorAll('[data-ajuster]').forEach((b) => b.addEventListener('click', () => {
    const rr = ajusterALaTremie(etat, t, es);
    sauver();
    const ch = $('[data-k="tremies.' + k + '.escalier.decalage"]');
    if (ch) ch.value = es.decalage;
    $('#dessin').innerHTML = planTremieSVG(etat, t, 'cote', { escalier: geomEscalier(k) });
    $('#resEsc').innerHTML = resumeEscalier(k) + (rr.change ? `<p class="aide centre">Giron estimé : ${fmt(rr.giron)} cm.</p>` : '');
  }));
  app.querySelectorAll('[data-place]').forEach((b) => b.addEventListener('click', () => placer(b.dataset.place)));
  $('#dessin').addEventListener('click', (e) => {
    const c = e.target.closest('[data-cote]');
    if (!c) return;
    es.cote = Number(c.dataset.cote); sauver();
    $('#dessin').innerHTML = planTremieSVG(etat, t, 'cote', { escalier: geomEscalier(k) });
    $('#resEsc').innerHTML = resumeEscalier(k);
  });
}

function etapeEscalierLargeur(k) {
  const es = escalierDe(etat.tremies[k]);
  ecranEscalier(k, {
    aide: 'Mesurez la largeur de l\'escalier (l\'emmarchement), d\'un bord à l\'autre des marches.',
    corps: champ('Largeur de l\'escalier (cm)', `tremies.${k}.escalier.largeur`, 'num plein'),
  });
}

/** Une volée droite : nombre de marches et longueur horizontale mesurée sur la ligne de foulée. */
function etapeEscalierVolee(k, j) {
  const es = escalierDe(etat.tremies[k]);
  const nbV = es.volees.length;
  const nom = nbV === 1 ? 'L\'escalier' : j === 0 ? 'La première volée (en bas)' : j === nbV - 1 ? 'La dernière volée (en haut)' : `La volée ${j + 1}`;
  const idx = 2 * j;
  let lg0 = es.volees[j].longueur;
  ecranEscalier(k, {
    focus: idx,
    aide: `${nom} (en rouge) : comptez ses marches (sans palier ni marches balancées) et mesurez sa longueur horizontale, du début de la première marche à la fin de la dernière.`,
    corps: `<div class="grille">${champ('Nombre de marches', `tremies.${k}.escalier.volees.${j}.marches`, 'num')}${champ(es.volees[j].estime ? 'Longueur horizontale (cm) · estimée, à mesurer' : 'Longueur horizontale (cm)', `tremies.${k}.escalier.volees.${j}.longueur`, 'num')}</div>`,
    apres: () => { const v = es.volees[j]; if (v.estime && v.longueur !== lg0) delete v.estime; lg0 = v.longueur; },
  });
}

/** Un tournant ou palier entre deux volées : type, angle, sens, profondeur. */
function etapeEscalierJonction(k, j) {
  const t = etat.tremies[k], es = escalierDe(t), jo = es.jonctions[j];
  const idx = 2 * j + 1;
  const rendre = () => {
    app.innerHTML = `
      <div class="plan" id="dessin"></div>
      <p class="aide">Tournant ${j + 1} (en rouge), entre la volée ${j + 1} et la volée ${j + 2}.</p>
      <div class="carte">
        <label>Type</label>
        <div class="lignes" style="margin-bottom:10px"><button type="button" class="sec ${jo.type === 'palier' ? 'on' : ''}" data-type="palier">Palier</button><button type="button" class="sec ${jo.type === 'balance' ? 'on' : ''}" data-type="balance">Marches balancées</button></div>
        ${jo.type === 'balance' ? '' : `<label>Après le palier, l'escalier tourne de</label>
        <div class="lignes" style="margin-bottom:10px">${[[0, 'Tout droit'], [90, '90°'], [180, '180°']].map(([a, l]) => `<button type="button" class="sec ${jo.angle === a ? 'on' : ''}" data-angle="${a}">${l}</button>`).join('')}</div>`}
        ${(jo.type !== 'balance' && jo.angle === 0) ? '' : `<label>${jo.type === 'balance' ? 'En montant, le tournant (3 marches en éventail, 90°) tourne vers votre' : 'En montant, l\'escalier tourne vers votre'}</label>
        <div class="lignes" style="margin-bottom:10px"><button type="button" class="sec ${jo.sens === 'gauche' ? 'on' : ''}" data-sens="gauche">Gauche</button><button type="button" class="sec ${jo.sens === 'droite' ? 'on' : ''}" data-sens="droite">Droite</button></div>${jo.sens ? '' : '<p class="aide" style="margin-top:0">À choisir : en attendant, le dessin montre un tournant vers la gauche.</p>'}`}
        ${jo.type === 'balance' ? '' : `<div class="grille">${champ('Profondeur du palier (cm)', `tremies.${k}.escalier.jonctions.${j}.profondeur`, 'num plein')}</div>`}
      </div>
      <div id="resEsc"></div>`;
    $('#dessin').innerHTML = dessinEscalier(k, 'escalier', idx);
    $('#resEsc').innerHTML = resumeEscalier(k);
    const re = () => { sauver(); rendre(); };
    app.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => { jo.type = b.dataset.type; if (jo.type === 'balance') jo.angle = 90; re(); }));
    app.querySelectorAll('[data-angle]').forEach((b) => b.addEventListener('click', () => { jo.angle = Number(b.dataset.angle); re(); }));
    app.querySelectorAll('[data-sens]').forEach((b) => b.addEventListener('click', () => { jo.sens = b.dataset.sens; re(); }));
    lier(app, () => { $('#dessin').innerHTML = dessinEscalier(k, 'escalier', idx); $('#resEsc').innerHTML = resumeEscalier(k); });
  };
  rendre();
}

/** À l'étage (ou à la cave) : on part du coin de la trémie pour situer le coin de départ de nos mesures. */
function etapeDepartTremie() {
  const L = etat.lien;
  const X = salles(etat)[L.de];
  const t = X.tremies[indexTremie(L.ouv)];
  const haut = t.sens !== 'sol';
  ecranMesure({
    aide: `Vous êtes ${haut ? 'à l\'étage, en haut de l\'escalier' : 'à la cave, en bas de l\'escalier'}. Le coin de départ de vos mesures est celui entre le dernier mur et le mur 1. Donnez sa position par rapport au premier coin de la trémie : distance de ce coin au mur 1, puis au dernier mur (flèches rouges). Les valeurs mesurées en ${haut ? 'bas' : 'haut'} sont reprises : corrigez-les si besoin.`,
    dessin: () => planDepartSVG(t, L),
    corps: `<div class="grille">${champ('Distance au mur 1 (cm)', 'lien.d1', 'num')}${champ('Distance au dernier mur (cm)', 'lien.d2', 'num')}</div>
      <details style="margin-top:10px"><summary class="aide">Le mur 1 n'est pas parallèle au premier côté de la trémie ?</summary>
        ${champ('Angle entre le premier côté de la trémie et le mur 1 (°, 0 = parallèle)', 'lien.angle', 'num plein')}</details>`,
  });
}

// ---------- Plafond ----------
/** Une seule question : plafond horizontal ? Si oui, une seule hauteur pour tous les murs ; sinon, mur par mur. */
function etapePlafond() {
  const n = etat.piece.murs.length;
  if (!etat.hauteurs.plafond) {
    const prec = [...etat.pieces].reverse().map((p) => p.hauteurs && p.hauteurs.plafond).find((x) => x && x.valeur > 0);
    etat.hauteurs.plafond = { horizontal: prec && prec.horizontal === true ? true : null, valeur: prec ? prec.valeur : 250 };
    sauver();
  }
  const pl = etat.hauteurs.plafond;
  const appliquer = () => {
    if (pl.horizontal !== true || !(pl.valeur > 0)) return;
    for (let i = 0; i < n; i++) etat.hauteurs[i] = { constante: true, valeur: pl.valeur, points: [] };
    sauver();
  };
  ecranMesure({
    sansCadre: true,
    planMur: -1,
    aide: 'Le plafond est-il horizontal dans toute la pièce ? (même hauteur sous plafond partout)',
    dessin: () => murFace({ longueur: etat.piece.murs[0].longueur, ouvs: ctxMur(0).ouvs, hauteur: pl.horizontal === true && pl.valeur > 0 ? pl.valeur : 250, mesure: 'hmur', titre: 'Mur 1' }),
    corps: `<div class="choix" style="margin-bottom:12px">${bouton('hauteurs.plafond.horizontal', 'true', 'Oui, horizontal')}${bouton('hauteurs.plafond.horizontal', 'false', 'Non')}</div>
      <div id="gPlaf" class="carte">${champ('Hauteur sous plafond (cm)', 'hauteurs.plafond.valeur', 'num plein')}</div>
      <p id="notePlaf" class="aide"></p>`,
    apres: () => {
      $('#gPlaf').hidden = pl.horizontal !== true;
      $('#notePlaf').textContent = pl.horizontal === false ? 'Vous mesurerez ensuite la hauteur de chaque mur, sur les écrans suivants.' : '';
      appliquer();
      barre();
    },
  });
}

// ---------- Hauteur des murs ----------
function etapeHauteur(i) {
  const L = etat.piece.murs[i].longueur;
  if (!etat.hauteurs[i]) {
    // On reprend la hauteur saisie pour le mur précédent (sa dernière hauteur si elle était variable).
    const prev = i > 0 ? etat.hauteurs[i - 1] : null;
    let v = 250;
    if (prev) v = prev.constante === false ? ((prev.points || []).slice(-1)[0] || {}).h || prev.valeur || 250 : (prev.valeur > 0 ? prev.valeur : 250);
    etat.hauteurs[i] = { constante: true, valeur: v, points: [] };
    sauver();
  }
  const h = etat.hauteurs[i];
  if (!h.points) h.points = [];
  const ch = (k) => `hauteurs.${i}.${k}`;
  app.innerHTML = `
    <div class="duo"><div class="plan" id="mini"></div><div class="plan" id="dessin"></div></div>
    <p class="aide"><b>Mur ${i + 1} · longueur ${fmt(L)} cm.</b> La hauteur du mur (du sol au plafond) est-elle la même partout ?</p>
    <div class="choix" style="margin-bottom:12px">${bouton(ch('constante'), 'true', 'Hauteur constante')}${bouton(ch('constante'), 'false', 'Hauteur variable')}</div>
    <div id="gConst" class="carte">${champ('Hauteur du mur (cm)', ch('valeur'), 'num plein')}</div>
    <div id="gVar" hidden>
      <div class="carte">
        <p class="aide">Mesurez chaque point où la hauteur change, à partir du premier coin du mur (le coin gauche). Le tableau est prérempli avec le début et la fin du mur : corrigez les hauteurs, et insérez les points intermédiaires avec le bouton « + » bleu.</p>
        <div class="entete-mur"><span></span><span>Distance du 1er coin (cm)</span><span>Hauteur (cm)</span><span></span></div>
        <div id="lignesH"></div>
      </div>
      <p class="aide">Touchez le bouton « + » bleu entre deux lignes pour insérer un point à cet endroit, puis corrigez sa distance et sa hauteur.</p>
    </div>`;
  const variable = () => h.constante === false;
  const maj = () => {
    $('#gConst').hidden = variable();
    $('#gVar').hidden = !variable();
    $('#mini').innerHTML = planSVG(etat, { murActif: i });
    $('#dessin').innerHTML = murFace({
      longueur: L,
      ouvs: ctxMur(i).ouvs,
      hauteur: variable() ? h.points : (h.valeur > 0 ? h.valeur : 250),
      mesure: variable() ? 'point' : 'hmur',
      point: null,
      titre: `Mur ${i + 1} · ${fmt(L)} cm`,
    });
  };
  const lignes = () => {
    h.points.sort((a, b) => a.x - b.x);
    const plus = (k) => `<button type="button" class="sec plus-point" data-plus="${k}" title="Insérer un point ici" aria-label="Insérer un point ici">+</button>`;
    const P = h.points;
    $('#lignesH').innerHTML = (P.length && P[0].x > 0.01 ? plus(0) : '') + P.map((p, k) => `
      <div class="mur" data-k="${k}">
        <b>${k + 1}</b>
        <input data-champ="x" type="text" inputmode="decimal" value="${p.x}">
        <input data-champ="h" type="text" inputmode="decimal" value="${p.h}">
        <button type="button" class="danger" data-sup title="Supprimer ce point">✕</button>
      </div>${k < P.length - 1 ? plus(k + 1) : (p.x < L - 0.01 ? plus(k + 1) : '')}`).join('');
    $('#lignesH').querySelectorAll('.mur').forEach((ligne) => {
      const k = +ligne.dataset.k;
      ligne.querySelectorAll('input').forEach((inp) => {
        inp.addEventListener('input', () => { h.points[k][inp.dataset.champ] = nombre(inp.value) ?? 0; sauver(); maj(); });
        inp.addEventListener('change', () => { if (h.points.some((p, m) => m && p.x < h.points[m - 1].x)) lignes(); }); // remet les lignes dans l'ordre des distances
      });
      ligne.querySelector('[data-sup]').addEventListener('click', () => { h.points.splice(k, 1); sauver(); lignes(); maj(); });
    });
    $('#lignesH').querySelectorAll('[data-plus]').forEach((b) => b.addEventListener('click', () => {
      const k = +b.dataset.plus; // le nouveau point prend la place k
      const av = P[k - 1], ap = P[k];
      let x, hh;
      if (av && ap) { x = r1((av.x + ap.x) / 2); hh = r1((av.h + ap.h) / 2); }
      else if (ap) { x = 0; hh = ap.h; }
      else { x = L; hh = av.h; }
      P.splice(k, 0, { x, h: hh });
      sauver(); lignes(); maj();
      const champX = $('#lignesH').querySelector(`.mur[data-k="${k}"] input[data-champ="x"]`);
      if (champX) { champX.focus(); champX.select(); }
    }));
  };
  const r1 = (n) => Math.round(n * 10) / 10;
  // Prérempli : début et fin du mur à la hauteur courante.
  const prerempli = () => {
    if (variable() && !h.points.length) {
      const v = h.valeur > 0 ? h.valeur : 250;
      h.points = [{ x: 0, h: v }, { x: L, h: v }];
      sauver();
      lignes();
    }
  };
  lier(app, () => { prerempli(); maj(); });
  prerempli();
  lignes();
  maj();
  app.querySelectorAll('#gConst input').forEach((inp) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aller(etat.etape + 1); } }));
  if (!variable()) $('#gConst input').focus();
}

// ---------- Vue 3D ----------
let cam3d = { az: 0.5, el: 0.65, zoom: 1 };
let devant3d = false;
const niveauxCaches = new Set();
const NOM_NIVEAU = (n) => (n === 0 ? 'Niveau de départ' : n > 0 ? (n === 1 ? 'Étage' : 'Étage ' + n) : n === -1 ? 'Cave' : 'Sous-sol ' + -n);
function etapeVue3D() {
  const m = construireTout(etat);
  if (!m) { app.innerHTML = '<p class="aide">La vue 3D demande une pièce fermée avec ses murs.</p>'; return; }
  app.innerHTML = `
    <canvas id="cv3d" class="cv3d"></canvas>
    <p class="aide" style="text-align:center">Glissez pour tourner · pincez ou molette pour zoomer</p>
    <div class="lignes" style="margin-bottom:12px;flex-wrap:wrap" id="ligneNiveaux"></div>
    <div class="lignes" style="margin-bottom:12px">
      <button id="bDevant" type="button" class="sec"></button>
      <button id="bRecentre" type="button" class="sec">Recentrer</button>
    </div>
    <div class="lignes" style="margin-bottom:12px"><button id="bPlan2d" type="button">Plan 2D · modifier une pièce</button></div>
    <div class="lignes" style="margin-bottom:12px" id="ligneFermer"></div>
    <div class="lignes" style="margin-bottom:12px"><button id="bPng3d" type="button" class="sec">Télécharger PNG</button></div>`;
  $('#bPlan2d').addEventListener('click', () => { en3d = false; versEtape('Pièces'); });
  if (en3d) {
    $('#ligneFermer').innerHTML = '<button id="bFermer3d" type="button" class="sec">Retour à l\'écran précédent</button>';
    $('#bFermer3d').addEventListener('click', () => rendre());
  }
  const cv = $('#cv3d');
  const ctx = cv.getContext('2d');
  let w = 0, h = 0;
  const taille = () => {
    const dpr = window.devicePixelRatio || 1;
    w = cv.clientWidth; h = cv.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const rendu = () => {
    dessiner(ctx, w, h, { ...m, faces: m.faces.filter((f) => !niveauxCaches.has(f.niv)) }, cam3d, devant3d);
    $('#bDevant').textContent = `Murs de devant : ${devant3d ? 'visibles' : 'masqués'}`;
  };
  const niveaux = () => {
    const L = $('#ligneNiveaux');
    if (m.niveaux.length < 2) { L.hidden = true; return; }
    L.innerHTML = m.niveaux.slice().reverse().map((n) => `<button type="button" class="sec${niveauxCaches.has(n) ? '' : ' on'}" style="flex:none" data-n="${n}">${niveauxCaches.has(n) ? '☐' : '☑'} ${NOM_NIVEAU(n)}</button>`).join('');
    L.querySelectorAll('[data-n]').forEach((b) => b.addEventListener('click', () => {
      const n = Number(b.dataset.n);
      if (niveauxCaches.has(n)) niveauxCaches.delete(n);
      else if (niveauxCaches.size < m.niveaux.length - 1) niveauxCaches.add(n);
      niveaux(); rendu();
    }));
  };
  m.niveaux.forEach((n) => { if (!m.niveaux.includes(n)) niveauxCaches.delete(n); });
  niveaux();
  taille(); rendu();
  window.onresize = () => { taille(); rendu(); };
  const borne = (v, a, b) => Math.max(a, Math.min(b, v));
  const ptrs = new Map();
  let d0 = 0;
  const ecart = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) d0 = ecart();
  });
  cv.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    if (ptrs.size === 1) {
      cam3d.az += (e.clientX - p.x) * 0.01;
      cam3d.el = borne(cam3d.el + (e.clientY - p.y) * 0.008, 0.12, 1.5);
      p.x = e.clientX; p.y = e.clientY;
    } else {
      p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size === 2) { const d = ecart(); cam3d.zoom = borne(cam3d.zoom * d / d0, 0.4, 4); d0 = d; }
    }
    rendu();
  });
  const fin = (e) => ptrs.delete(e.pointerId);
  cv.addEventListener('pointerup', fin);
  cv.addEventListener('pointercancel', fin);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); cam3d.zoom = borne(cam3d.zoom * (e.deltaY < 0 ? 1.1 : 0.9), 0.4, 4); rendu(); }, { passive: false });
  $('#bDevant').addEventListener('click', () => { devant3d = !devant3d; rendu(); });
  $('#bRecentre').addEventListener('click', () => { cam3d = { az: 0.5, el: 0.65, zoom: 1 }; rendu(); });
  $('#bPng3d').addEventListener('click', () => {
    const rouge = document.createElement('canvas');
    rouge.width = cv.width; rouge.height = cv.height;
    const c2 = rouge.getContext('2d');
    c2.fillStyle = '#182029'; c2.fillRect(0, 0, rouge.width, rouge.height);
    c2.drawImage(cv, 0, 0);
    rouge.toBlob((b) => enregistrer(b, 'vue3d.png'), 'image/png');
  });
}

// ---------- Plusieurs pièces ----------
let alignFait = false, alignInfo = '', alignAlertes = [], alerteOuverte = null;
// Historique des corrections validées (pour les annuler une à une) et correction globale de l'étage.
const histCorr = [];
const memoriser = () => { histCorr.push(JSON.stringify(etat)); if (histCorr.length > 10) histCorr.shift(); };
let globalOuvert = false, verrousG = new Set(), cacheG = null;
const planG = () => {
  const cle = JSON.stringify(etat) + [...verrousG].join(',');
  if (!cacheG || cacheG.cle !== cle) cacheG = { cle, res: planGlobal(etat, verrousG) };
  return cacheG.res;
};
let ajoutPiece = false; // l'écran « Pièces » est en train de faire choisir l'ouverture
let ouvChoisie = null; // "pièce:ouverture"
let pieceChoisie = null; // pièce touchée sur le plan, à modifier
let modeRealign = 'etage';
let tolDessous = TOLERANCE_REALIGNEMENT;
let rapportRealign = ''; // compte rendu du dernier réalignement de l'étage
let avantRealign = null; // fiche avant le réalignement (pour l'annuler)
let infoCommunes = ''; // ouvertures communes reconnues automatiquement
let communeOuverte = null; // indice (dans etat.communes) de l'ouverture commune en cours de correction
let niveauVu = null; // niveau (étage) affiché sur le plan des pièces
let murChoisi = null; // mur de cette pièce à modifier
let soloEp = null; // mur dont on ne modifie que l'épaisseur (depuis le plan des pièces)
let sousMenu = null; // sous-menu du mur choisi : null | 'ouv' | { o, suppr }
let confirmSuppr = false; // demande de confirmation avant de supprimer la pièce choisie

const nomP = (j) => nomSalle(salles(etat)[j], j);

/** Rend la pièce k modifiable : elle devient la pièce en cours (les autres sont rangées, les liens suivent). */
/** Écran (indice dans le parcours) où modifier l'élément choisi : le mur, une ouverture, la porte d'entrée… */
function indexEtape(cible) {
  const P = parcoursComplet();
  const trouve = (t) => Math.max(0, P.findIndex((e) => e.t === t));
  if (!cible) return 0;
  if (cible.type === 'mur') return trouve('Murs');
  if (cible.type === 'tremies') return trouve('Trémies');
  if (cible.type === 'marches') return trouve('Marches extérieures');
  if (cible.type === 'hauteur') return trouve(`Mur ${cible.i + 1} · hauteur`);
  if (cible.type === 'epaisseur') return trouve(`Mur ${cible.i + 1} · épaisseur`);
  if (cible.type === 'entree') return trouve(etat.lien ? (estRefTremie(etat.lien.ouv) ? 'Départ depuis la trémie' : 'Position de l\'ouverture d\'entrée') : 'Type de l\'ouverture d\'entrée'); // pièce de départ : on peut changer le type (porte, fenêtre, ouverture libre)
  const o = cible.o;
  const liste = etat.ouvertures.filter((x) => x.mur === o.mur);
  return trouve(`Mur ${o.mur + 1} · ${o.type ? LIBELLE[o.type] : 'Ouverture'} ${liste.indexOf(o) + 1}/${liste.length} · type`);
}

function modifierPiece(k, cible = null) {
  instantane = JSON.stringify(etat);
  if (cible && cible.type === 'hauteur') { // la pièce passe en hauteurs mur par mur (certaines fiches n'ont pas encore de réglage de plafond)
    const P0 = salles(etat)[k];
    if (!P0.hauteurs) P0.hauteurs = {};
    if (!P0.hauteurs.plafond) P0.hauteurs.plafond = { horizontal: false, valeur: (P0.hauteurs[0] && P0.hauteurs[0].valeur) || 250 };
    else if (P0.hauteurs.plafond.horizontal !== false) P0.hauteurs.plafond.horizontal = false;
  }
  const sl = salles(etat), n = sl.length;
  if (k !== n - 1) {
    sl.forEach((p, j) => { if (!p.nom || !p.nom.trim()) { p.nom = `Pièce ${j + 1}`; if (j === n - 1) etat.nom = p.nom; } });
    const ordre = [...sl.keys()].filter((j) => j !== k).concat(k);
    const nouveau = new Map(ordre.map((ancien, i) => [ancien, i]));
    const rangees = ordre.map((j) => sl[j]);
    for (const p of rangees) if (p.lien) p.lien.de = nouveau.get(p.lien.de);
    etat.communes = (etat.communes || []).map((c) => ({ a: { ...c.a, salle: nouveau.get(c.a.salle) }, b: { ...c.b, salle: nouveau.get(c.b.salle) } }));
    const cible = rangees[rangees.length - 1];
    etat.pieces = rangees.slice(0, -1).map((p) => extraire(p));
    remplir(etat, cible);
  }
  ajoutPiece = false; ouvChoisie = null; pieceChoisie = null; murChoisi = null; sousMenu = null; cloison = null;
  soloEp = cible && cible.type === 'epaisseur' ? cible.i : null;
  if (cible && cible.type === 'nouvelleOuv') {
    const o = nouvelleOuv(cible.i);
    etat.ouvertures.push(o);
    etat.nbOuv[cible.i] = (etat.nbOuv[cible.i] || 0) + 1;
    cible = { type: 'ouv', o };
  }
  { const P = parcoursComplet(), t = P[indexEtape(cible)].t;
    cloison = cible && ['mur', 'hauteur', 'tremies', 'entree', 'ouv', 'marches'].includes(cible.type) ? cible : null;
    etat.etape = Math.max(0, parcours().findIndex((e) => e.t === t)); }
  sauver();
  rendre();
}

/** La pièce k et toutes celles qui n'existent que par elle (reliées à elle, directement ou non). */
function piecesDependantes(k) {
  const sl = salles(etat), lot = new Set([k]);
  for (let change = true; change;) {
    change = false;
    sl.forEach((p, j) => { if (!lot.has(j) && p.lien && lot.has(p.lien.de)) { lot.add(j); change = true; } });
  }
  return [...lot].sort((a, b) => a - b);
}

function supprimerPiece(k) {
  cloison = null;
  const sl = salles(etat), n = sl.length;
  const sup = new Set(piecesDependantes(k));
  const restent = [...sl.keys()].filter((j) => !sup.has(j));
  const nouveau = new Map(restent.map((ancien, i) => [ancien, i]));
  const rangees = restent.map((j) => sl[j]);
  for (const p of rangees) if (p.lien) p.lien.de = nouveau.get(p.lien.de);
  etat.communes = (etat.communes || [])
    .filter((c) => !sup.has(c.a.salle) && !sup.has(c.b.salle))
    .map((c) => ({ a: { ...c.a, salle: nouveau.get(c.a.salle) }, b: { ...c.b, salle: nouveau.get(c.b.salle) } }));
  if (!rangees.length) {
    const vide = neuf();
    Object.assign(etat, extraire(vide), { pieces: [], communes: [], lien: null, nom: '', tremies: [] });
    etat.etape = 0;
  } else {
    const derniere = rangees[rangees.length - 1];
    etat.pieces = rangees.slice(0, -1).map((p) => extraire(p));
    remplir(etat, derniere);
  }
  ajoutPiece = false; ouvChoisie = null; pieceChoisie = null; murChoisi = null; confirmSuppr = false;
  alignFait = false; alignInfo = ''; alignAlertes = [];
  sauver();
  if (rangees.length) versEtape('Pièces'); else rendre();
}

function annulerPiece() {
  cloison = null;
  if (!etat.pieces.length) return;
  const prec = etat.pieces.pop();
  etat.communes = (etat.communes || []).filter((c) => c.a.salle <= etat.pieces.length && c.b.salle <= etat.pieces.length);
  remplir(etat, prec);
  ajoutPiece = false; ouvChoisie = null;
  etat.etape = parcours().length - 2;
  sauver();
  rendre();
}

function demarrerPiece(salle, ref) {
  cloison = null;
  const X = salles(etat)[salle];
  const parTremie = estRefTremie(ref);
  const ov = parTremie ? null : ouvertureDe(X, ref);
  const o = ov && ov.o;
  const e = ov ? (X.epaisseurs[ov.mur] ?? o.epaisseur ?? X.entree.epaisseurMur ?? null) : null;
  etat.pieces.push(extraire(etat));
  etat.piece = { murs: [], ferme: false, angleA: 90 };
  etat.entree = parTremie
    ? { epaisseurMur: null, porte: { largeur: null, hauteur: null, vitreHaut: false, vitreBas: false, ouverture: 'interieur', charniere: 'gauche', distanceCoinGauche: null } }
    : entreeDepuis(o, e);
  etat.ouvertures = []; etat.nbOuv = {}; etat.epaisseurs = {}; etat.hauteurs = {}; etat.nom = ''; etat.tremies = []; etat.marches = []; etat.calcules = [];
  { const tr = parTremie ? X.tremies[indexTremie(ref)] : null;
    etat.lien = { de: salle, ouv: ref, decalage: { along: 0, normal: 0 }, ...(tr ? { d1: tr.d1, d2: tr.d2, angle: 0 } : {}) }; }
  ajoutPiece = false; ouvChoisie = null;
  etat.etape = 0;
  sauver();
  rendre();
}

/** Carte de modification : pièce touchée → mur → élément du mur (le mur lui-même ou une ouverture). */
/** Écarts d'une ouverture commune à deux pièces (null si tout concorde). */
function problemeCommune(sl, ps, c) {
  const ec = ecartCommune(sl, ps, c.a, c.b);
  if (!ec) return null;
  const L = [];
  if (Math.abs(ec.along) > 3) L.push(`décalées de ${fmt(Math.abs(ec.along))} cm le long du mur`);
  if (Math.abs(ec.normal) > 3) L.push(`écart de ${fmt(Math.abs(ec.normal))} cm dans l'épaisseur du mur`);
  if (Math.abs(ec.largeur) > 2) L.push(`largeurs différentes (${fmt(Math.abs(ec.largeur))} cm d'écart)`);
  if (ec.angle > 2) L.push(`murs non parallèles (${fmt(ec.angle)}°)`);
  return L.length ? L : null;
}

/** Ouvertures communes dont les valeurs ne concordent pas : une carte qui sert de bouton de correction. */
function cartesCommunes(sl, ps) {
  const nom = (x) => `« ${esc(nomP(x.salle))} »`;
  return (etat.communes || []).map((c, i) => {
    const pb = problemeCommune(sl, ps, c);
    if (!pb) return '';
    if (communeOuverte !== i) {
      return `<div class="carte" style="border-color:#ff6b6b"><button type="button" class="sec" data-commune="${i}" style="flex:none;text-align:left;white-space:normal">⚠ Ouverture commune ${nom(c.a)} ↔ ${nom(c.b)} : ${pb.join(', ')}. Touchez pour corriger.</button></div>`;
    }
    const decaler = ['a', 'b'].map((cote) => {
      const j = c[cote].salle, cl = structuredClone(etat), sc = salles(cl);
      const d = decalerPourCommune(sc, cl.communes[i], j);
      if (!d) return '';
      const reste = (cl.communes || []).filter((cc) => problemeCommune(sc, poses(sc), cc)).length - (etat.communes || []).filter((cc) => problemeCommune(sl, ps, cc)).length;
      const avant = new Set(toutesAlertes(sl).map((x) => `${x.piece}:${x.murA}:${x.salle}:${x.murB}`));
      const nouv = toutesAlertes(sc).filter((x) => !avant.has(`${x.piece}:${x.murA}:${x.salle}:${x.murB}`)).length;
      const verdict = reste < 0 && !nouv ? `<span style="color:#7ee787">✓ Corrige ${-reste} ouverture${-reste > 1 ? 's' : ''} commune${-reste > 1 ? 's' : ''} sans créer d'autre écart.</span>`
        : `<span style="color:#f0b429">⚠ ${reste < 0 ? `Corrige ${-reste} ouverture${-reste > 1 ? 's' : ''} commune${-reste > 1 ? 's' : ''}` : 'Ne corrige pas les autres ouvertures communes'}${reste > 0 ? ` et en dérègle ${reste}` : ''}${nouv ? `, crée ${nouv} alerte${nouv > 1 ? 's' : ''} d'alignement` : ''}.</span>`;
      return `<div class="carte"><p class="resume centre"><b>Décaler « ${esc(nomP(j))} » de ${texteDecalage({ along: d.along, normal: d.normal })}</b></p><p class="aide centre">${verdict}</p>
        <div class="plan" style="margin:8px 0">${planEnsembleSVG(cl, { zoomCommune: cl.communes[i] })}</div><button type="button" data-comm-dec="${i}:${cote}">Valider ce décalage</button></div>`;
    }).join('');
    return `<div class="carte" style="border-color:#ff6b6b"><p class="resume centre"><b>Ouverture commune ${nom(c.a)} ↔ ${nom(c.b)}</b></p>
      <div class="plan" style="margin:8px 0">${planEnsembleSVG(etat, { zoomCommune: c })}</div>
      <p class="aide centre" style="margin-top:0"><span style="color:#ff6b6b">■</span> ${nom(c.a)} · <span style="color:#f0b429">■</span> ${nom(c.b)} · vues de dessus</p>
      <p class="aide centre">Ces deux ouvertures sont censées être la même, mais : ${pb.join(', ')}. Vérifiez vos mesures puis corrigez celle qui est fausse.</p>
      ${decaler ? `<p class="aide centre">Si c'est la position de la pièce qui est fausse, vous pouvez la décaler :</p>${decaler}` : ''}
      <div class="lignes" style="flex-direction:column;gap:8px">
        <button type="button" style="flex:none" data-comm-edit="${i}:a">Modifier l'ouverture de ${nom(c.a)}</button>
        <button type="button" style="flex:none" data-comm-edit="${i}:b">Modifier l'ouverture de ${nom(c.b)}</button>
        <button type="button" class="sec" style="flex:none" data-comm-sep="${i}">Ce n'est pas la même ouverture</button>
        <button type="button" class="sec" style="flex:none" data-comm-fin>Fermer</button>
      </div></div>`;
  }).join('');
}

function carteSelection(sl) {
  if (pieceChoisie == null) return '<p class="aide centre">Touchez une pièce sur le plan pour la modifier.</p>';
  const S = sl[pieceChoisie];
  const nom = esc(nomP(pieceChoisie));
  if (murChoisi == null && confirmSuppr) {
    const lot = piecesDependantes(pieceChoisie), autres = lot.filter((j) => j !== pieceChoisie);
    return `<div class="carte" style="border-color:var(--danger)"><p class="resume centre"><b>Supprimer « ${nom} » ?</b></p>
      <p class="aide centre">${autres.length ? `Les pièces reliées à celle-ci par une ouverture ou une trémie seront supprimées aussi : ${autres.map((j) => `« ${esc(nomP(j))} »`).join(', ')}. ` : ''}Cette suppression est définitive.</p>
      <div class="lignes" style="flex-direction:column;gap:8px"><button id="bSupprOui" type="button" class="danger" style="flex:none">Oui, supprimer${autres.length ? ` (${lot.length} pièces)` : ''}</button><button id="bSupprNon" type="button" class="sec" style="flex:none">Non, la garder</button></div></div>`;
  }
  if (murChoisi == null) {
    return `<div class="carte"><p class="resume centre"><b>« ${nom} »</b> : quel mur voulez-vous modifier ?</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center">${S.piece.murs.map((m, i) => `<button type="button" class="sec" data-mur="${i}" style="width:auto;padding:10px 14px">Mur ${i + 1} · ${fmt(m.longueur)} cm</button>`).join('')}</div>
      <div class="lignes" style="margin-top:12px;flex-direction:column;gap:8px"><button id="bTrem" type="button" style="flex:none">Les trémies de la pièce${(S.tremies || []).length ? ' (' + S.tremies.length + ')' : ''}</button>${(() => { const d = S.lien && !estRefTremie(S.lien.ouv) && S.lien.decalage; return d && (Math.abs(d.along) > 0.01 || Math.abs(d.normal) > 0.01) ? `<button id="bDecal0" type="button" class="sec" style="flex:none">Remettre à zéro le décalage de la pièce (${fmt(Math.hypot(d.along, d.normal))} cm)</button>` : ''; })()}<button id="bModif" type="button" class="sec" style="flex:none">Reprendre la pièce depuis le début</button><button id="bSuppr" type="button" class="danger" style="flex:none">Supprimer cette pièce</button></div></div>`;
  }
  const surMur = S.ouvertures.map((o, idx) => ({ o, idx })).filter((x) => x.o.mur === murChoisi);
  const nomO = (o, j) => `${o.type ? LIBELLE[o.type] : 'Ouverture'} ${j + 1}`;
  const btn = (attr, txt, cls = '') => `<button type="button" ${cls ? `class="${cls}" ` : ''}style="flex:none" ${attr}>${txt}</button>`;
  const titre = `<p class="resume centre"><b>« ${nom} » · mur ${murChoisi + 1}</b>`;
  if (sousMenu && sousMenu.entree) {
    const reliee = sl.some((x) => x && x.lien && x.lien.de === pieceChoisie && x.lien.ouv === 'entree');
    if (sousMenu.suppr) {
      return `<div class="carte" style="border-color:var(--danger)">${titre} · ouverture d'entrée</b></p><p class="aide centre">Supprimer cette ouverture ? Le mur 1 n'aura plus d'ouverture d'entrée. Cette suppression est définitive.</p>
        <div class="lignes" style="flex-direction:column;gap:8px">${btn('data-m="supprEntreeOui"', 'Oui, supprimer', 'danger')}${btn('data-m="supprEntreeNon"', 'Non, la garder', 'sec')}</div></div>`;
    }
    return `<div class="carte">${titre} · ouverture d'entrée</b></p>
      <div class="lignes" style="flex-direction:column;gap:8px">${btn('data-m="modEntree"', 'Modifier cette ouverture')}${reliee ? '' : btn('data-m="supprEntree"', 'Supprimer cette ouverture', 'danger')}</div>
      ${reliee ? '<p class="aide centre">Cette ouverture relie une autre pièce (par exemple une terrasse) : supprimez d\'abord cette pièce pour pouvoir la retirer.</p>' : ''}
      <div class="lignes" style="margin-top:12px">${btn('data-m="retOuv"', '‹ Les ouvertures du mur', 'sec')}</div></div>`;
  }
  if (sousMenu && sousMenu.o) {
    const j = surMur.findIndex((x) => x.o === sousMenu.o);
    if (j < 0) { sousMenu = 'ouv'; } else if (sousMenu.suppr) {
      return `<div class="carte" style="border-color:var(--danger)">${titre} · ${nomO(sousMenu.o, j)}</b></p><p class="aide centre">Supprimer cette ouverture ? Cette suppression est définitive.</p>
        <div class="lignes" style="flex-direction:column;gap:8px">${btn('data-m="supprOui"', 'Oui, supprimer', 'danger')}${btn('data-m="supprNon"', 'Non, la garder', 'sec')}</div></div>`;
    } else {
      return `<div class="carte">${titre} · ${nomO(sousMenu.o, j)}</b></p>
        <div class="lignes" style="flex-direction:column;gap:8px">${btn('data-m="modOuv"', 'Modifier cette ouverture')}${btn('data-m="supprOuv"', 'Supprimer cette ouverture', 'danger')}</div>
        <div class="lignes" style="margin-top:12px">${btn('data-m="retOuv"', '‹ Les ouvertures du mur', 'sec')}</div></div>`;
    }
  }
  if (sousMenu === 'ouv') {
    const el = [];
    if (murChoisi === 0) {
      const lib = S.lien ? (estRefTremie(S.lien.ouv) ? `Le départ depuis la trémie de « ${esc(nomP(S.lien.de))} »` : `L'ouverture partagée avec « ${esc(nomP(S.lien.de))} »`) : (() => { const t = S.entree && S.entree.porte && S.entree.porte.type; return t && t !== 'porte' ? `La première ouverture · ${LIBELLE[t].toLowerCase()}` : 'La porte d\'entrée'; })();
      el.push(btn('data-elem="entree"', !S.lien && !(S.entree && S.entree.porte && S.entree.porte.largeur > 0) ? 'L\'ouverture d\'entrée : à définir (supprimée)' : lib));
    }
    surMur.forEach(({ o }, j) => el.push(btn(`data-oi="${j}"`, `${nomO(o, j)}${o.largeur > 0 ? ' · ' + fmt(o.largeur) + ' cm' : ''}`)));
    el.push(btn('data-m="ajoutOuv"', '＋ Ajouter une ouverture', 'sec'));
    return `<div class="carte">${titre} · ouvertures</b> : laquelle modifier ?</p>
      <div class="lignes" style="flex-direction:column;gap:8px">${el.join('')}</div>
      <div class="lignes" style="margin-top:12px">${btn('data-m="retMur"', '‹ Retour au mur', 'sec')}</div></div>`;
  }
  return `<div class="carte">${titre}</b> : que voulez-vous modifier ?</p>
    <div class="lignes" style="flex-direction:column;gap:8px">
      ${btn('data-m="mur"', 'Le mur lui-même (longueur, angle)')}
      ${btn('data-m="hauteur"', 'La hauteur du mur')}
      ${btn('data-m="epaisseur"', "L'épaisseur du mur")}
      ${btn('data-m="ouv"', `Les ouvertures du mur (${surMur.length + (murChoisi === 0 ? 1 : 0)})`)}
      ${hauteurMarchesSalle(sl, pieceChoisie) > 0 ? btn('data-m="marches"', `Les marches extérieures du mur (${(S.marches || []).filter((x) => x.mur === murChoisi).length}) · pas un escalier`) : ''}
    </div>
    <div class="lignes" style="margin-top:12px"><button id="bAutreMur" type="button" class="sec">‹ Un autre mur</button></div></div>`;
}

/** Réaligne tous les murs de l'étage : façades d'abord (on déplace les pièces), puis murs intérieurs (distances intérieures). */
function realigner(niveau, maj, tol = TOLERANCE_REALIGNEMENT) {
  const sl = salles(etat);
  const frais = !avantRealign;
  if (frais) avantRealign = JSON.stringify(etat);
  modeRealign = 'etage';
  const rap = reajusterEtage(sl, niveau, tol);
  const L = [];
  for (const d of rap.deplacees) L.push(`« ${esc(nomP(d.piece))} » déplacée de ${texteDecalage({ along: d.along, normal: d.normal })} pour aligner sa façade.`);
  for (const m of rap.murs) L.push(`Mur ${m.mur + 1} de « ${esc(nomP(m.piece))} » déplacé de ${fmt(Math.abs(m.delta))} cm ${m.delta > 0 ? 'vers l\'extérieur' : 'vers l\'intérieur'} (ses murs voisins sont ajustés).`);
  for (const i of rap.impossibles) L.push(`Non réglé : mur ${i.murA + 1} de « ${esc(nomP(i.pieceA))} » et mur ${i.murB + 1} de « ${esc(nomP(i.pieceB))} » (${fmt(Math.abs(i.d))} cm) : ce sont des façades ou des murs de départ, qu'on ne touche pas.`);
  for (const p of rap.proches) L.push(`Presque en prolongement, mais écartés de ${fmt(Math.abs(p.d))} cm (plus que ${fmt(tol)} cm) : mur ${p.murA + 1} de « ${esc(nomP(p.pieceA))} » et mur ${p.murB + 1} de « ${esc(nomP(p.pieceB))} ».`);
  const plusLarge = rap.proches.some((p) => Math.abs(p.d) <= 10) && tol < 10;
  if (rap.conflits) L.push('Certaines façades demandent des déplacements contraires : vérifiez vos mesures.');
  const rien = !rap.deplacees.length && !rap.murs.length;
  if (rien && frais) avantRealign = null;
  rapportRealign = `<div class="carte"><p class="resume"><b>${rien ? `Rien à réaligner : les murs en prolongement le sont déjà (écarts de moins de ${fmt(tol)} cm).` : `Étage réaligné (écarts de moins de ${fmt(tol)} cm).`}</b>${L.length ? '<br>' + L.join('<br>') : ''}</p>${plusLarge ? '<div class="lignes" style="margin-top:8px"><button id="bRealign10" type="button">Réaligner aussi jusqu\'à 10 cm</button></div>' : ''}${avantRealign ? '<div class="lignes" style="margin-top:8px"><button id="bRealignAnnule" type="button" class="sec">Annuler le réalignement</button></div>' : ''}</div>`;
  sauver();
  alignFait = true; alignInfo = ''; alignAlertes = [];
  maj();
}

/** Aligne les façades de l'étage sur celles du dessous, et remonte les murs du dessous pour qu'ils collent. */
let choixDessous = {};
function realignerDessous(niveau, maj, tol = TOLERANCE_REALIGNEMENT, reprise = false, interieurs = modeRealign === 'dessousInt') {
  if (reprise && avantRealign) etat = depuis(JSON.parse(avantRealign)) || etat; // on repart de la fiche d'avant, avec les réponses données
  else if (!reprise) choixDessous = {};
  const sl = salles(etat);
  const frais = !avantRealign;
  if (frais) avantRealign = JSON.stringify(etat);
  modeRealign = interieurs ? 'dessousInt' : 'dessous';
  tolDessous = tol;
  const rap = alignerSurDessous(sl, niveau, tol, { choix: choixDessous, interieurs });
  const L = [];
  for (const d of rap.deplacees) L.push(`L'étage (à partir de « ${esc(nomP(d.piece))} ») est déplacé de ${fmt(Math.hypot(d.x, d.y))} cm pour que ses façades coïncident avec celles du dessous.`);
  for (const m of rap.murs) L.push(`${interieurs ? 'Mur intérieur' : 'Façade'} : mur ${m.mur + 1} de « ${esc(nomP(m.piece))} » déplacé de ${fmt(Math.abs(m.delta))} cm ${m.delta > 0 ? 'vers l\'extérieur' : 'vers l\'intérieur'}.`);
  for (const h of rap.hauteurs) L.push(`Mur ${h.mur + 1} de « ${esc(nomP(h.piece))} » (${rap.cave ? 'cave' : 'dessous'}) : hauteur ${h.de != null ? `${fmt(h.de)} cm → ` : 'variable → '}${fmt(h.a)} cm pour toucher ${rap.cave ? 'le sol du niveau du dessus' : 'l\'étage'}.`);
  for (const g of rap.gardes) L.push(`Mur ${g.mur + 1} de « ${esc(nomP(g.piece))} » (${rap.cave ? 'cave' : 'dessous'}) : sa hauteur prolonge une pente voisine, on la garde.`);
  for (const i of rap.impossibles) L.push(`Non réglé : mur ${i.murB + 1} de « ${esc(nomP(i.pieceB))} » (${fmt(Math.abs(i.d))} cm) : c'est le mur de départ, qu'on ne touche pas.`);
  for (const p of rap.proches) L.push(`Presque aligné, mais écarté de ${fmt(Math.abs(p.d))} cm (plus que ${fmt(tol)} cm) : mur ${p.murA + 1} de « ${esc(nomP(p.pieceA))} » et mur ${p.murB + 1} de « ${esc(nomP(p.pieceB))} ».`);
  for (const p of rap.debords) L.push(`Mur ${p.murB + 1} de « ${esc(nomP(p.pieceB))} » : sa face extérieure ${p.d > 0 ? 'dépasse' : 'est en retrait'} de ${fmt(Math.abs(p.d))} cm par rapport au mur ${p.murA + 1} de « ${esc(nomP(p.pieceA))} » en dessous (murs d'épaisseurs différentes). Vos mesures sont gardées : rien n'a été déplacé.`);
  if (rap.conflits) L.push('Certaines façades demandent des déplacements contraires : vérifiez vos mesures.');
  const plusLarge = rap.proches.some((p) => Math.abs(p.d) <= 10) && tol < 10;
  const rien = !rap.deplacees.length && !rap.murs.length && !rap.hauteurs.length && !rap.questions.length;
  if (rien && frais) avantRealign = null;
  const cartesQ = rap.questions.map((x) => `<div class="carte" style="margin-top:8px"><p class="resume">Mur ${x.wj + 1} de « ${esc(nomP(x.j))} » (${niveau < 0 ? 'cave' : 'étage'}) et mur ${x.wi + 1} de « ${esc(nomP(x.i))} » (${niveau < 0 ? 'niveau du dessus' : 'dessous'}) : ${x.anti ? `ces murs se prolongent l'un l'autre par leur face intérieure, avec ${fmt(Math.abs(x.dI))} cm d'écart.` : `face intérieure : ${fmt(Math.abs(x.dI))} cm d'écart ; face extérieure : ${fmt(Math.abs(x.dE))} cm d'écart (épaisseurs différentes).`} Que faut-il aligner ?</p><div class="lignes" style="flex-wrap:wrap;margin-top:8px"><button type="button" style="flex:none" data-q="${x.cle}" data-r="int">Les faces intérieures</button>${x.extPossible ? `<button type="button" class="sec" style="flex:none" data-q="${x.cle}" data-r="ext">Les faces extérieures</button>` : ''}<button type="button" class="sec" style="flex:none" data-q="${x.cle}" data-r="non">Ne rien changer</button></div></div>`).join('');
  rapportRealign = `<div class="carte"><p class="resume"><b>${rap.questions.length && !rap.deplacees.length && !rap.murs.length && !rap.hauteurs.length ? 'Une question avant d\'aligner :' : rien ? `Rien à ajuster : les ${interieurs ? 'murs intérieurs' : 'façades'} coïncident déjà avec ceux du dessous (écarts de moins de ${fmt(tol)} cm).` : (interieurs ? 'Murs intérieurs alignés sur ceux du dessous.' : 'Façades alignées sur le niveau du dessous.')}</b>${L.length ? '<br>' + L.join('<br>') : ''}</p>${cartesQ}${plusLarge ? '<div class="lignes" style="margin-top:8px"><button id="bRealign10" type="button">Aligner aussi jusqu\'à 10 cm</button></div>' : ''}${avantRealign ? '<div class="lignes" style="margin-top:8px"><button id="bRealignAnnule" type="button" class="sec">Annuler l\'alignement</button></div>' : ''}</div>`;
  sauver();
  alignFait = true; alignInfo = ''; alignAlertes = [];
  maj();
}

/** Raccorde les hauteurs (pentes) des murs d'un niveau : au coin, fin d'un mur = début du suivant. */
function raccorder(niveau, maj) {
  const frais = !avantRealign;
  if (frais) avantRealign = JSON.stringify(etat);
  modeRealign = 'hauteurs';
  const rap = raccorderHauteurs(salles(etat), niveau);
  const L = [];
  const parPiece = new Map();
  for (const c of rap.changes) parPiece.set(c.piece, [...(parPiece.get(c.piece) || []), c.mur + 1]);
  for (const [p, murs] of parPiece) L.push(`« ${esc(nomP(p))} » : hauteurs raccordées aux coins (mur${murs.length > 1 ? 's' : ''} ${murs.join(', ')}).`);
  for (const x of rap.ressauts) L.push(`Ressaut gardé dans « ${esc(nomP(x.piece))} » : ${fmt(x.ecart)} cm entre le mur ${x.murA + 1} et le mur ${x.murB + 1} (pignon ou marche ?). Corrigez si c'est une erreur de mesure.`);
  const rien = !rap.changes.length;
  if (rien && frais) avantRealign = null;
  rapportRealign = `<div class="carte"><p class="resume"><b>${rien ? 'Les hauteurs se raccordent déjà aux coins (écarts de moins de 5 cm).' : 'Hauteurs des murs raccordées.'}</b>${L.length ? '<br>' + L.join('<br>') : ''}</p>${avantRealign ? '<div class="lignes" style="margin-top:8px"><button id="bRealignAnnule" type="button" class="sec">Annuler le raccord</button></div>' : ''}</div>`;
  sauver();
  maj();
}

function etapePieces() {
  app.innerHTML = '<div class="lignes" id="onglets" style="margin-bottom:8px"></div><div class="plan" id="plan"></div><div id="zone"></div>';
  niveauVu = null;
  const maj = () => {
    const sl = salles(etat);
    const et = etagesSalles(sl);
    const niveaux = [...new Set(et)].sort((a, b) => a - b);
    if (niveauVu == null || !niveaux.includes(niveauVu)) niveauVu = et[et.length - 1];
    const nomNiv = (n) => (n === 0 ? 'Niveau de départ' : n > 0 ? (n === 1 ? 'Étage' : 'Étage ' + n) : n === -1 ? 'Cave' : 'Sous-sol ' + -n);
    const ong = $('#onglets');
    ong.innerHTML = niveaux.length > 1 ? niveaux.map((n) => `<button type="button" style="flex:none" data-niv="${n}"${n === niveauVu ? '' : ' class="sec"'}>${nomNiv(n)}</button>`).join('') : '';
    ong.querySelectorAll('[data-niv]').forEach((b) => b.addEventListener('click', () => { niveauVu = Number(b.dataset.niv); confirmSuppr = false; pieceChoisie = null; murChoisi = null; ouvChoisie = null; maj(); }));
    $('#plan').innerHTML = planEnsembleSVG(etat, { niveau: niveaux.length > 1 ? niveauVu : undefined, selection: ajoutPiece, choisi: ouvChoisie, pieceChoisie, murChoisi: pieceChoisie != null && murChoisi != null ? { piece: pieceChoisie, mur: murChoisi } : null });
    const zone = $('#zone');
    if (ajoutPiece) {
      const libres = ouvertureLibres(sl, etat.communes).filter((x) => x.libre);
      zone.innerHTML = libres.length
        ? `<p class="aide">Par quelle ouverture venez-vous de passer ? Touchez-la sur le plan (cercle rouge). Les ouvertures déjà reliées à une pièce ne sont plus proposées.</p>
           ${ouvChoisie ? '<div class="lignes" style="margin-bottom:12px"><button id="bGo" type="button">Mesurer la pièce suivante</button></div>' : ''}
           <div class="lignes"><button id="bNon" type="button" class="sec">Annuler</button></div>`
        : `<p class="aide">Il n'y a aucune ouverture libre à relier (portes ou ouvertures sans porte, pas déjà reliées). Ajoutez-en une à la pièce concernée avec « Précédent ».</p>
           <div class="lignes"><button id="bNon" type="button" class="sec">Retour</button></div>`;
      $('#bGo') && $('#bGo').addEventListener('click', () => { const [a, b] = ouvChoisie.split(':'); demarrerPiece(Number(a), b === 'entree' || estRefTremie(b) ? b : Number(b)); });
      $('#bNon').addEventListener('click', () => { ajoutPiece = false; ouvChoisie = null; maj(); });
      return;
    }
    if (!ajoutPiece) {
      const pr = communesProbables(sl, etat.communes);
      if (pr.length) {
        etat.communes = (etat.communes || []).concat(pr);
        sauver();
        infoCommunes += pr.filter((c) => !problemeCommune(sl, poses(sl), c)).map((c) => `<div class="carte"><p class="resume">Ouverture commune reconnue : « ${esc(nomP(c.a.salle))} » ↔ « ${esc(nomP(c.b.salle))} ».</p></div>`).join('');
      }
    }
    let infoAlign = '';
    // Tant que l'épaisseur de tous les murs n'est pas donnée, on n'aligne rien : les mesures sont intérieures et l'alignement serait faussé.
    const epOk = (x) => !!(x && x.piece && x.piece.ferme && x.piece.murs.every((_, i) => x.epaisseurs && x.epaisseurs[i] > 0));
    const toutesEp = sl.every(epOk);
    if (sl.length > 1 && sl[sl.length - 1].lien && !alignFait && epOk(sl[sl.length - 1])) {
      alignFait = true;
      const ra = aligner(sl, sl.length - 1);
      if (ra.applique) {
        sauver();
        infoAlign += `<div class="carte"><p class="resume">Alignement automatique : « ${esc(nomP(sl.length - 1))} » a été décalée de ${texteDecalage({ along: ra.applique.along, normal: ra.applique.normal })} pour aligner ${ra.auto.length} mur${ra.auto.length > 1 ? 's' : ''} (écarts d'au plus ${fmt(Math.max(...ra.auto.map((m) => Math.abs(m.d))))} cm).</p></div>`;
      }
      if (ra.conflit) infoAlign += '<div class="carte" style="border-color:#ff6b6b"><p class="resume">Des murs presque alignés demandent des décalages contraires : je n\'ai rien aligné sur ce sens. Vérifiez vos mesures.</p></div>';
      alignAlertes = ra.alertes; alerteOuverte = null;
      alignInfo = infoAlign;
    }
    infoAlign = alignInfo;
    const lesAlertes = [...alignAlertes.map((m) => ({ ...m, salle: sl.length - 1 })), ...(toutesEp ? mitoyens(sl) : [])];
    const alertesAlign = lesAlertes.map((m, ia) => {
      const last = m.salle, nA = esc(nomP(m.piece)), nB = esc(nomP(last));
      const resume = `mur ${m.murA + 1} de « ${nA} » et mur ${m.murB + 1} de « ${nB} »`;
      const titre = m.mitoyen ? 'Murs mitoyens' : 'Murs presque alignés';
      if (alerteOuverte !== ia) {
        return `<div class="carte" style="border-color:#ff6b6b"><button type="button" class="sec" data-alerte="${ia}" style="flex:none;text-align:left;white-space:normal">⚠ ${m.mitoyen ? `Murs mitoyens : ${fmt(m.g)} cm entre les deux pièces pour un mur de ${fmt(m.ideal)} cm` : `Murs presque alignés, décalés de ${fmt(Math.abs(m.d))} cm`} : ${resume}. Touchez pour corriger.</button></div>`;
      }
      const zm = { a: { salle: m.piece, mur: m.murA }, b: { salle: last, mur: m.murB } };
      const effets = {};
      for (const c of ['a', 'b', 'c']) { const cl = structuredClone(etat), sc = salles(cl); effets[c] = { ...effetCorrection(salles(etat), sc, last, m, c), cl }; }
      const meilleur = ['b', 'a', 'c'].filter((c) => effets[c].ok).sort((p, q) => effets[p].nouvelles.length - effets[q].nouvelles.length)[0];
      const option = (c, t) => {
        const ef = effets[c];
        if (!ef.ok) return '';
        const sc = salles(ef.cl);
        const nom = (x) => esc(nomSalle(sc[x], x));
        const verdict = ef.nouvelles.length
          ? `<p class="aide centre" style="color:#f0b429">⚠ Résout cet écart mais en crée ${ef.nouvelles.length > 1 ? 'd\'autres' : 'un autre'} : ${ef.nouvelles.map((x) => `mur ${x.murA + 1} de « ${nom(x.piece)} » et mur ${x.murB + 1} de « ${nom(x.salle)} » (${fmt(Math.abs(x.d))} cm)`).join(' ; ')}.</p>`
          : '<p class="aide centre" style="color:#7ee787">✓ Résout cet écart sans en créer d\'autre.</p>';
        return `<div class="carte"><p class="resume centre"><b>${t}${c === meilleur ? ' · recommandé' : ''}</b></p>${verdict}<div class="plan" style="margin:8px 0">${planEnsembleSVG(ef.cl, { zoomMurs: zm })}</div>
        <button type="button" data-corr="${ia}:${c}">Valider cette correction</button></div>`;
      };
      return `<div class="carte" style="border-color:#ff6b6b"><p class="resume centre"><b>${titre} : ${resume}</b></p>
        <div class="plan" style="margin:8px 0">${planEnsembleSVG(etat, { zoomMurs: zm })}</div>
        <p class="aide centre"><span style="color:#ff6b6b">■</span> ${nA} · <span style="color:#f0b429">■</span> ${nB} · vues de dessus, écart de ${fmt(Math.abs(m.d))} cm</p>
        <p class="aide centre">${m.mitoyen ? `Ces deux murs devraient former une seule cloison de ${fmt(m.ideal)} cm : l'intervalle entre les deux pièces est de ${fmt(m.g)} cm. ` : ''}Vérifiez d'abord vos mesures. Sinon, choisissez le mur à déplacer : la dimension intérieure de cette pièce change de ${fmt(Math.abs(m.d))} cm. Aperçu du résultat :</p>
        ${option('c', `Centrer : chaque mur se déplace de ${fmt(Math.abs(m.d) / 2)} cm`)}${option('b', `Déplacer le mur ${m.murB + 1} de « ${nB} »`)}${option('a', `Déplacer le mur ${m.murA + 1} de « ${nA} »`)}
        <div class="lignes"><button type="button" class="sec" data-alerte-fermer>Fermer</button></div></div>`;
    }).join('');
    const ps = poses(sl);
    const mal = chevauchements(sl, ps);
    const alertes = mal.map(([a, b]) => {
      const cibleFix = sl[b].lien ? b : a;
      const c = corriger(sl, cibleFix);
      const base = sl[cibleFix].lien && sl[cibleFix].lien.decalage;
      return `<div class="carte" style="border-color:#ff6b6b"><p class="resume"><b>« ${esc(nomP(b))} » chevauche « ${esc(nomP(a))} ».</b><br>${
        c ? `Correction proposée : décaler « ${esc(nomP(cibleFix))} » de ${texteDecalage(c, base)}.` : 'Aucun décalage simple ne règle le problème : vérifiez les longueurs, les angles ou la position de la porte entre ces pièces.'}</p>${
        c ? `<div class="lignes"><button type="button" data-fix="${cibleFix}:${c.along}:${c.normal}">Appliquer la correction</button></div>` : ''}</div>`;
    }).join('');
    let carteGlobale = '';
    if (toutesEp && sl.length > 1) {
      const nbEcarts = toutesAlertes(sl).length + problemesCommunes(sl, ps, etat.communes).length;
      if (nbEcarts || verrousG.size) {
        if (!globalOuvert) carteGlobale = `<div class="carte" style="border-color:#4cc2ff"><button type="button" id="bGlobal" style="flex:none;white-space:normal">Proposer une correction globale de l'étage (${nbEcarts} écart${nbEcarts > 1 ? 's' : ''})</button></div>`;
        else {
          const g = planG();
          const nomS = (j) => esc(nomP(j));
          const lignes = g.etapes.map((e, k) => `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-top:1px solid #2a3a4a"><div style="flex:1" class="resume">${e.type === 'decalage' ? `« ${nomS(e.salle)} » décalée de ${fmt(e.cm)} cm` : `Mur ${e.mur + 1} de « ${nomS(e.salle)} » : ${fmt(e.cm)} cm${e.mitoyen ? ' (cloison)' : ''}`}</div><button type="button" class="sec" style="flex:none;width:auto;padding:6px 10px" data-verrou="${e.cles.join(';')}">Garder cette mesure</button></div>`).join('');
          const gardes = [...verrousG].map((c) => { const [a, b] = c.split(':'); return a === 'dec' ? `décalage de « ${nomS(Number(b))} »` : `mur ${Number(b) + 1} de « ${nomS(Number(a))} »`; });
          carteGlobale = `<div class="carte" style="border-color:#4cc2ff"><p class="resume centre"><b>Correction globale proposée</b></p>
            <p class="aide centre">${g.apres ? `Règle ${g.avant - g.apres} écart${g.avant - g.apres > 1 ? 's' : ''} sur ${g.avant}` : `Règle les ${g.avant} écarts`}, en déplaçant au total ${fmt(g.total)} cm : la plus petite correction trouvée, les écarts étant partagés entre les murs quand c'est possible. Si une mesure est bonne, gardez-la : je cherche une autre solution.</p>
            <div class="plan" style="margin:8px 0">${planEnsembleSVG(g.etat, {})}</div>
            ${lignes ? `<div>${lignes}</div>` : '<p class="aide centre">Aucune correction ne règle ces écarts : vérifiez vos mesures.</p>'}
            ${gardes.length ? `<p class="aide centre">Mesures gardées : ${gardes.join(', ')}. <button type="button" class="sec" id="bLibere" style="width:auto;padding:4px 10px">Tout libérer</button></p>` : ''}
            <div class="lignes" style="margin-top:8px">${g.etapes.length ? '<button type="button" id="bGlobalOk">Appliquer la correction globale</button>' : ''}<button type="button" class="sec" id="bGlobalFin">Fermer</button></div></div>`;
        }
      }
    }
    const carteAnnuler = histCorr.length ? '<div class="lignes" style="margin-bottom:12px"><button type="button" id="bAnnulCorr" class="sec">Annuler la dernière correction</button></div>' : '';
    const nonPlacees = sl.filter((s, j) => !ps[j] && j < sl.length - 1).length;
    const nbNiveau = et.filter((x) => x === niveauVu).length;
    zone.innerHTML = `${rapportRealign}${carteAnnuler}${carteGlobale}${infoCommunes}${cartesCommunes(sl, ps)}${infoAlign}${alertesAlign}${alertes}
      <p class="resume centre">${sl.length} pièce${sl.length > 1 ? 's' : ''} mesurée${sl.length > 1 ? 's' : ''}${nonPlacees ? ' (certaines ne sont pas placées)' : ''}</p>
      ${carteSelection(sl)}
      ${toutesEp && nbNiveau > 1 && pieceChoisie == null ? '<div class="lignes" style="margin-bottom:12px"><button id="bRealign" type="button" class="sec">Réaligner les murs de l\'étage</button></div>' : ''}
      ${toutesEp && pieceChoisie == null && niveaux.includes(niveauVu > 0 ? niveauVu - 1 : niveauVu + 1) && niveauVu !== 0 ? `<div class="lignes" style="margin-bottom:12px"><button id="bDessous" type="button" class="sec">Aligner les façades ${niveauVu > 0 ? 'sur celles du dessous' : 'de la cave sur celles du rez'}</button></div><div class="lignes" style="margin-bottom:12px"><button id="bDessousInt" type="button" class="sec">Aligner les murs intérieurs ${niveauVu > 0 ? 'sur ceux du dessous' : 'de la cave sur ceux du rez'}</button></div>` : ''}
      ${pieceChoisie == null && nbNiveau >= 1 ? '<div class="lignes" style="margin-bottom:12px"><button id="bRaccord" type="button" class="sec">Raccorder les hauteurs des murs (pentes)</button></div>' : ''}
      ${!toutesEp && sl.length > 1 ? '<p class="aide centre">L\'alignement des murs sera proposé quand l\'épaisseur de tous les murs aura été donnée.</p>' : ''}
      <p class="aide centre">Voulez-vous ajouter une pièce ?</p>
      ${BOUTONS_FICHIER}
      <div class="lignes" style="margin:12px 0"><button id="bSupprFiche" type="button" class="danger">Supprimer tout le plan</button></div>
      <div class="lignes"><button id="bAjout" type="button"${pieceChoisie != null ? ' class="sec"' : ''}>Ajouter une pièce</button></div>`;
    lierFichier();
    $('#bSupprFiche').addEventListener('click', supprimerFiche);
    const bra = $('#bRealign');
    if (bra) bra.addEventListener('click', () => realigner(niveauVu, maj));
    const b10 = $('#bRealign10');
    if (b10) b10.addEventListener('click', () => (modeRealign === 'etage' ? realigner(niveauVu, maj, 10) : realignerDessous(niveauVu, maj, 10, false, modeRealign === 'dessousInt')));
    app.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { choixDessous[b.dataset.q] = b.dataset.r; realignerDessous(niveauVu, maj, tolDessous, true, modeRealign === 'dessousInt'); }));
    const bdes = $('#bDessous');
    if (bdes) bdes.addEventListener('click', () => realignerDessous(niveauVu, maj, TOLERANCE_REALIGNEMENT, false, false));
    const brac = $('#bRaccord');
    if (brac) brac.addEventListener('click', () => raccorder(niveauVu, maj));
    const bdesI = $('#bDessousInt');
    if (bdesI) bdesI.addEventListener('click', () => realignerDessous(niveauVu, maj, TOLERANCE_REALIGNEMENT, false, true));
    const bru = $('#bRealignAnnule');
    if (bru) bru.addEventListener('click', () => { if (avantRealign) { etat = depuis(JSON.parse(avantRealign)) || etat; sauver(); } rapportRealign = ''; avantRealign = null; alignFait = true; maj(); });
    const bs = $('#bSuppr');
    if (bs) bs.addEventListener('click', () => { confirmSuppr = true; maj(); });
    const bso = $('#bSupprOui');
    if (bso) bso.addEventListener('click', () => supprimerPiece(pieceChoisie));
    const bsn = $('#bSupprNon');
    if (bsn) bsn.addEventListener('click', () => { confirmSuppr = false; maj(); });
    const bt = $('#bTrem');
    if (bt) bt.addEventListener('click', () => modifierPiece(pieceChoisie, { type: 'tremies' }));
    zone.querySelectorAll('[data-alerte]').forEach((b) => b.addEventListener('click', () => { alerteOuverte = Number(b.dataset.alerte); maj(); }));
    zone.querySelectorAll('[data-alerte-fermer]').forEach((b) => b.addEventListener('click', () => { alerteOuverte = null; maj(); }));
    zone.querySelectorAll('[data-corr]').forEach((b) => b.addEventListener('click', () => {
      const [ia, c] = b.dataset.corr.split(':'), m = lesAlertes[Number(ia)];
      if (m) memoriser();
      if (m && corrigerAlerte(sl, m.salle, m, c)) { alignFait = false; alignInfo = ''; alignAlertes = []; alerteOuverte = null; sauver(); }
      maj();
    }));
    zone.querySelectorAll('[data-commune]').forEach((b) => b.addEventListener('click', () => { communeOuverte = Number(b.dataset.commune); maj(); }));
    zone.querySelectorAll('[data-comm-edit]').forEach((b) => b.addEventListener('click', () => {
      const [i, cote] = b.dataset.commEdit.split(':'), c = etat.communes[Number(i)], x = c[cote];
      communeOuverte = null;
      modifierPiece(x.salle, x.ref === 'entree' ? { type: 'entree' } : { type: 'ouv', o: sl[x.salle].ouvertures[x.ref] });
    }));
    zone.querySelectorAll('[data-comm-dec]').forEach((b) => b.addEventListener('click', () => {
      const [i, cote] = b.dataset.commDec.split(':'), c = etat.communes[Number(i)];
      if (c) memoriser();
      if (c && decalerPourCommune(sl, c, c[cote].salle)) { alignFait = false; alignInfo = ''; alignAlertes = []; communeOuverte = null; sauver(); }
      maj();
    }));
    zone.querySelectorAll('[data-comm-sep]').forEach((b) => b.addEventListener('click', () => { etat.communes.splice(Number(b.dataset.commSep), 1); communeOuverte = null; sauver(); maj(); }));
    zone.querySelectorAll('[data-comm-fin]').forEach((b) => b.addEventListener('click', () => { communeOuverte = null; maj(); }));
    const bd0 = $('#bDecal0');
    if (bd0) bd0.addEventListener('click', () => { salles(etat)[pieceChoisie].lien.decalage = { along: 0, normal: 0 }; alignFait = true; sauver(); maj(); });
    const bm = $('#bModif');
    if (bm) bm.addEventListener('click', () => modifierPiece(pieceChoisie));
    zone.querySelectorAll('[data-mur]').forEach((b) => b.addEventListener('click', () => { murChoisi = Number(b.dataset.mur); sousMenu = null; maj(); }));
    const bRet = $('#bAutreMur');
    if (bRet) bRet.addEventListener('click', () => { murChoisi = null; sousMenu = null; maj(); });
    const surMurCourant = () => salles(etat)[pieceChoisie].ouvertures.filter((x) => x.mur === murChoisi);
    zone.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
      const m = b.dataset.m, k = pieceChoisie, i = murChoisi;
      if (m === 'mur') modifierPiece(k, { type: 'mur', i });
      else if (m === 'hauteur') modifierPiece(k, { type: 'hauteur', i });
      else if (m === 'epaisseur') modifierPiece(k, { type: 'epaisseur', i });
      else if (m === 'marches') modifierPiece(k, { type: 'marches', i });
      else if (m === 'ouv') { sousMenu = 'ouv'; maj(); }
      else if (m === 'retMur') { sousMenu = null; maj(); }
      else if (m === 'retOuv') { sousMenu = 'ouv'; maj(); }
      else if (m === 'ajoutOuv') modifierPiece(k, { type: 'nouvelleOuv', i });
      else if (m === 'modOuv') modifierPiece(k, { type: 'ouv', o: sousMenu.o });
      else if (m === 'supprOuv') { sousMenu = { o: sousMenu.o, suppr: true }; maj(); }
      else if (m === 'modEntree') modifierPiece(k, { type: 'entree' });
      else if (m === 'supprEntree') { sousMenu = { entree: true, suppr: true }; maj(); }
      else if (m === 'supprEntreeNon') { sousMenu = { entree: true }; maj(); }
      else if (m === 'supprEntreeOui') { supprimerEntree(k); sousMenu = 'ouv'; maj(); }
      else if (m === 'supprNon') { sousMenu = { o: sousMenu.o }; maj(); }
      else if (m === 'supprOui') { supprimerOuverture(k, sousMenu.o); sousMenu = 'ouv'; maj(); }
    }));
    zone.querySelectorAll('[data-oi]').forEach((b) => b.addEventListener('click', () => { sousMenu = { o: surMurCourant()[Number(b.dataset.oi)] }; maj(); }));
    zone.querySelectorAll('[data-elem]').forEach((b) => b.addEventListener('click', () => {
      const Sx = salles(etat)[pieceChoisie];
      if (!Sx.lien && Sx.entree.porte.largeur > 0) { sousMenu = { entree: true }; maj(); } else modifierPiece(pieceChoisie, { type: 'entree' });
    }));
    zone.querySelectorAll('[data-fix]').forEach((b) => b.addEventListener('click', () => {
      memoriser();
      const [k, along, normal] = b.dataset.fix.split(':');
      salles(etat)[Number(k)].lien.decalage = { along: Number(along), normal: Number(normal) };
      sauver(); maj();
    }));
    const bg = $('#bGlobal');
    if (bg) bg.addEventListener('click', () => { globalOuvert = true; maj(); });
    const bgf = $('#bGlobalFin');
    if (bgf) bgf.addEventListener('click', () => { globalOuvert = false; maj(); });
    const bl = $('#bLibere');
    if (bl) bl.addEventListener('click', () => { verrousG = new Set(); maj(); });
    zone.querySelectorAll('[data-verrou]').forEach((b) => b.addEventListener('click', () => { b.dataset.verrou.split(';').forEach((c) => verrousG.add(c)); maj(); }));
    const bgo = $('#bGlobalOk');
    if (bgo) bgo.addEventListener('click', () => {
      memoriser();
      etat = depuis(JSON.parse(JSON.stringify(planG().etat))) || etat;
      verrousG = new Set(); globalOuvert = false; cacheG = null;
      alignFait = true; alignInfo = ''; alignAlertes = []; alerteOuverte = null; communeOuverte = null;
      sauver(); maj();
    });
    const bac = $('#bAnnulCorr');
    if (bac) bac.addEventListener('click', () => {
      const snap = histCorr.pop();
      if (snap) { etat = depuis(JSON.parse(snap)) || etat; sauver(); }
      alignFait = true; alignInfo = ''; alignAlertes = []; alerteOuverte = null; communeOuverte = null; cacheG = null;
      maj();
    });
    $('#bAjout').addEventListener('click', () => { ajoutPiece = true; ouvChoisie = null; maj(); });
  };
  $('#plan').addEventListener('click', (e) => {
    if (!ajoutPiece) {
      const q = e.target.closest('[data-piece]');
      if (q) { pieceChoisie = Number(q.dataset.piece); murChoisi = null; confirmSuppr = false; maj(); }
      return;
    }
    const t = e.target.closest('[data-ref]');
    if (!t) return;
    ouvChoisie = t.dataset.ref;
    maj();
  });
  infoCommunes = ''; communeOuverte = null; rapportRealign = ''; avantRealign = null; confirmSuppr = false; ajoutPiece = false; ouvChoisie = null; pieceChoisie = null; murChoisi = null;
  alignFait = false; alignInfo = ''; alignAlertes = [];
  maj();
}

// ---------- Plan final ----------
function etapePlanFinal() {
  app.innerHTML = `
    <div class="plan" id="plan"></div>
    <div class="carte" id="bilan"></div>`;
  etat.rotation = etat.rotationPiece;
  $('#plan').innerHTML = planSVG(etat);
  etat.rotation = 0;
  const nb = (t) => etat.ouvertures.filter((o) => o.type === t && o.mur < etat.piece.murs.length).length;
  const a = analyser(etat.piece.murs, true);
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  $('#bilan').innerHTML = `<p class="resume">Surface : <b>${fmt(a.aire / 10000)} m²</b> · ${etat.piece.murs.length} murs<br>
    Ouvertures (en plus de l'ouverture d'entrée) : <b>${nb('porte')}</b> porte(s), <b>${nb('fenetre')}</b> fenêtre(s), <b>${nb('ouverture')}</b> ouverture(s) libre(s)<br>
    ${legende(etat).map(esc).join('<br>')}</p>`;
}

// ---------- Fichier de sauvegarde ----------
/** Enregistre toute la fiche dans un fichier, pour la recharger plus tard. */
function sauvegarderFichier() {
  const d = new Date(), z = (n) => String(n).padStart(2, '0');
  const horodatage = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}h${z(d.getMinutes())}`;
  const ad = etat.adresse;
  const propre = (t) => String(t || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '');
  const nom = [horodatage, ...[ad.ville, ad.rue, ad.numero, ad.boite].map(propre).filter(Boolean)].join('_');
  const { rotation, rotationPiece, ...fiche } = etat;
  const contenu = { format: 'speedyplan', version: 2, enregistre: new Date().toISOString(), fiche };
  enregistrer(new Blob([JSON.stringify(contenu, null, 1)], { type: 'application/json' }), `${nom}.speedyplan.json`);
}

/** Recharge une fiche depuis un fichier choisi par la personne. */
async function ouvrirFichier(fichier) {
  let fiche = null;
  try {
    const c = JSON.parse(await fichier.text());
    fiche = c && c.format === 'speedyplan' ? depuis(c.fiche) : null;
  } catch { fiche = null; }
  if (!fiche) { await prevenir('Ce fichier n\'est pas une sauvegarde SpeedyPlan lisible.'); return; }
  const vide = !etat.piece.murs.length && !etat.pieces.length && !etat.adresse.rue;
  if (!vide && !(await confirmer('Remplacer le plan en cours par celui du fichier ?', 'Oui, remplacer'))) return;
  arreterBoussole();
  etat = fiche;
  ajoutPiece = false; ouvChoisie = null; pieceChoisie = null; murChoisi = null;
  sauver();
  rendre();
}

/** Boutons « Enregistrer / Ouvrir un fichier » (à placer dans un écran, puis appeler lierFichier). */
const BOUTONS_FICHIER = `<div class="lignes" style="margin-top:16px">
  <button id="bSauveFichier" type="button" class="sec">Enregistrer dans un fichier</button>
  <button id="bOuvreFichier" type="button" class="sec">Ouvrir un fichier</button>
  <input id="fichierIn" type="file" accept=".json,application/json" hidden>
</div>`;
function lierFichier() {
  $('#bSauveFichier').addEventListener('click', sauvegarderFichier);
  $('#bOuvreFichier').addEventListener('click', () => $('#fichierIn').click());
  $('#fichierIn').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) ouvrirFichier(f); });
}

function enregistrer(blob, nom) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nom;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- Démarrage ----------
rendre();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
