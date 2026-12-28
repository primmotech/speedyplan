import {
  analyser, fermetureAuto, repartir, orientationFacade, nomCardinal, capDepuisOrientation, norm360,
} from './geometry.js';
import { planSVG, seuilSVG, legende, fmt } from './plan.js';
import { porteFace, murEpaisseur, porteOuverture, boussole } from './dessins.js';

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
});

function charger() {
  try {
    const s = JSON.parse(localStorage.getItem(CLE));
    if (s && s.piece && s.entree) return fusion(neuf(), s);
  } catch { /* données illisibles : on repart de zéro */ }
  return neuf();
}
function fusion(base, src) {
  for (const k of Object.keys(base)) {
    if (src[k] === undefined) continue;
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) base[k] = fusion(base[k], src[k]);
    else base[k] = src[k];
  }
  return base;
}

let etat = charger();
const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch { /* stockage plein */ } };

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');

// ---------- Accès par chemin ("entree.porte.largeur") ----------
const lire = (chemin) => chemin.split('.').reduce((o, k) => o[k], etat);
function ecrire(chemin, v) {
  const ks = chemin.split('.');
  const dernier = ks.pop();
  ks.reduce((o, k) => o[k], etat)[dernier] = v;
}
const nombre = (txt) => {
  const t = String(txt).replace(',', '.').trim();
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
    const evt = el.tagName === 'BUTTON' ? 'click' : 'input';
    el.addEventListener(evt, () => {
      if (el.type === 'checkbox') ecrire(el.dataset.k, el.checked);
      else if (el.tagName === 'BUTTON') {
        const d = el.dataset.v;
        ecrire(el.dataset.k, d === 'true' ? true : d === 'false' ? false : d);
        racine.querySelectorAll(`button[data-k="${el.dataset.k}"]`).forEach((b) => b.classList.toggle('on', b === el));
      } else if (el.dataset.num !== undefined) ecrire(el.dataset.k, nombre(el.value));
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
function ecranMesure({ aide, dessin, corps, apres }) {
  app.innerHTML = `
    <div class="plan" id="dessin"></div>
    <p class="aide">${aide}</p>
    <div class="carte">${corps}</div>`;
  const maj = () => { $('#dessin').innerHTML = dessin(); apres && apres(); };
  lier(app, maj);
  maj();
  app.querySelectorAll('input[type="text"]').forEach((inp) => inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); aller(etat.etape + 1); }
  }));
  const premier = app.querySelector('input[data-num]');
  if (premier) premier.focus();
}

const porte = () => etat.entree.porte;

// ---------- Parcours ----------
const ETAPES = [
  { t: 'Adresse', f: etapeAdresse },
  { t: 'Orientation', f: etapeBoussole },
  { t: 'Seuil', f: etapeSeuil },
  { t: 'Épaisseur du mur', f: etapeEpaisseur },
  { t: 'Largeur de la porte', f: () => etapePorteMesure('largeur', 'Largeur de la porte (cm)', 'entree.porte.largeur', 'Mesurez la largeur de la porte, cadre compris ou non, comme vous le souhaitez, mais toujours pareil.') },
  { t: 'Hauteur de la porte', f: () => etapePorteMesure('hauteur', 'Hauteur de la porte (cm)', 'entree.porte.hauteur', 'Mesurez la hauteur de la porte, du sol au haut du cadre.') },
  { t: 'Vitrage', f: etapeVitrage },
  { t: 'Ouverture', f: etapeOuverture },
  { t: 'Position de la porte', f: () => etapePorteMesure('distance', 'Du coin gauche au bord gauche de la porte (cm)', 'entree.porte.distanceCoinGauche', 'À l\'intérieur, face à la porte : le coin gauche est celui que vous avez à votre main gauche. C\'est aussi le coin où vous finirez la mesure.') },
  { t: 'Murs', f: etapeMurs },
];

function barre() {
  const i = etat.etape;
  $('#progres').innerHTML = ETAPES.map((_, k) =>
    `<button type="button" data-i="${k}" class="${k === i ? 'actif' : k < i ? 'fait' : ''}" aria-label="Étape ${k + 1}"></button>`).join('');
  $('#progres').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => aller(+b.dataset.i)));
  $('#titreEtape').innerHTML = `<b>${ETAPES[i].t}</b> <span>${i + 1} / ${ETAPES.length}</span>`;
  $('#prec').disabled = i === 0;
  $('#suiv').disabled = i === ETAPES.length - 1;
  document.documentElement.style.setProperty('--hh', `${$('header').offsetHeight}px`);
}
function aller(i) {
  arreterBoussole();
  etat.etape = Math.max(0, Math.min(ETAPES.length - 1, i));
  sauver();
  rendre();
  window.scrollTo(0, 0);
}
$('#prec').addEventListener('click', () => aller(etat.etape - 1));
$('#suiv').addEventListener('click', () => aller(etat.etape + 1));

function rendre() {
  barre();
  ETAPES[etat.etape].f();
  document.documentElement.style.setProperty('--hh', `${$('header').offsetHeight}px`);
}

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
    </div>`;
  lier(app);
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
  return `Visée vers la porte : <b>${Math.round(etat.azimut)}°</b> (${nomCardinal(etat.azimut)}) · ` +
    `façade orientée vers le <b>${nomCardinal(f).toLowerCase()}</b> (${Math.round(f)}°)`;
}

function etapeBoussole() {
  app.innerHTML = `
    <div class="plan" id="dessin"></div>
    <p class="aide">Placez-vous dans la rue, face au bien. Visez la porte d'entrée avec le téléphone
      (tenu comme pour une photo, ou à plat avec le haut vers la porte), puis figez la valeur. L'angle à mesurer est l'arc rouge, compté depuis le nord.</p>
    <div class="carte">
      <div class="gros" id="cap">—</div>
      <p class="centre" id="capNom">Boussole éteinte</p>
      <div class="lignes">
        <button id="bDem" type="button" class="sec">Activer la boussole</button>
        <button id="bFige" type="button" disabled>Figer la valeur</button>
      </div>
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
    aide: 'Y a-t-il un seuil (une marche) entre la route et la porte, ou le bien est-il de plain-pied avec la route ? Si oui, mesurez sa hauteur : c\'est la flèche rouge.',
    dessin: () => seuilSVG(etat.seuil.present, etat.seuil.hauteur),
    corps: `
      <div class="choix">
        <button type="button" data-k="seuil.present" data-v="false">De plain-pied</button>
        <button type="button" data-k="seuil.present" data-v="true">Il y a un seuil</button>
      </div>
      <div id="hauteurSeuil" style="margin-top:12px">${champ('Hauteur du seuil (cm)', 'seuil.hauteur', 'num')}</div>`,
    apres: () => { $('#hauteurSeuil').hidden = etat.seuil.present !== true; },
  });
}

// ---------- Porte et mur d'entrée ----------
function etapeEpaisseur() {
  ecranMesure({
    aide: 'Vous venez d\'entrer. Mesurez l\'épaisseur du mur d\'entrée, dans l\'embrasure de la porte : c\'est la flèche rouge.',
    dessin: () => murEpaisseur(etat.entree.epaisseurMur),
    corps: champ('Épaisseur du mur (cm)', 'entree.epaisseurMur', 'num'),
  });
}

function etapePorteMesure(mesure, label, chemin, aide) {
  ecranMesure({
    aide,
    dessin: () => porteFace(mesure, porte()),
    corps: champ(label, chemin, 'num'),
  });
}

function etapeVitrage() {
  ecranMesure({
    aide: 'La porte est-elle vitrée ? Touchez ce qui est vitré.',
    dessin: () => porteFace('vitrage', porte()),
    corps: `<div class="coches">
      <label class="coche"><input type="checkbox" data-k="entree.porte.vitreHaut"> Vitrée en haut</label>
      <label class="coche"><input type="checkbox" data-k="entree.porte.vitreBas"> Vitrée en bas</label>
    </div>`,
  });
}

function etapeOuverture() {
  ecranMesure({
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
      <p class="aide">Face au mur de la porte, partez du coin gauche et mesurez le mur d'entrée, puis tournez dans le sens des aiguilles d'une montre. Le dernier mur revient au coin gauche. La valeur à saisir est en rouge sur le dessin.</p>
      <div class="entete-mur"><span></span><span>Longueur (cm)</span><span>Angle avec le suivant (°)</span><span></span></div>
      <div id="lignes"></div>
      <div id="ajout">
        <h2 id="titreAjout" style="margin-top:10px"></h2>
        <div class="grille">
          <div><label>Longueur (cm)</label><input id="nL" type="text" inputmode="decimal" autocomplete="off"></div>
          <div><label>Angle avec le mur suivant (°)</label><input id="nA" type="text" inputmode="decimal" value="90" autocomplete="off"></div>
        </div>
        <div class="lignes" style="margin-top:10px">
          <button id="bSuiv" type="button">Mur suivant</button>
          <button id="bDern" type="button" class="sec">C'est le dernier mur</button>
        </div>
        <p class="aide" style="margin:8px 0 0">Pour le dernier mur, l'angle est celui avec le mur 1.</p>
      </div>
    </div>
    <div class="carte sugg" id="sugg" hidden>
      <h2>Fermer la pièce automatiquement ?</h2>
      <p id="suggTexte"></p>
      <div class="grille" style="margin-bottom:10px">
        <div><label>Angle au coin de départ (°)</label><input data-k="piece.angleA" data-num type="text" inputmode="decimal"></div>
      </div>
      <div class="lignes">
        <button id="bFant" type="button" class="sec">Voir sur le dessin</button>
        <button id="bAuto" type="button">Fermer la pièce</button>
      </div>
    </div>
    <div class="carte" id="statut" hidden></div>
    <div class="carte" id="export" hidden>
      <h2>Plan</h2>
      <div class="lignes">
        <button id="bSvg" type="button">Télécharger SVG</button>
        <button id="bPng" type="button" class="sec">Télécharger PNG</button>
      </div>
    </div>
    <div class="lignes" style="margin:16px 0"><button id="bNeuf" type="button" class="danger">Nouveau relevé</button></div>`;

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
    const f = fermetureAuto(etat.piece.murs, etat.piece.angleA ?? 90);
    if (!f) return;
    etat.piece.murs.push(...f.murs);
    etat.piece.ferme = true;
    sauver(); rendreLignes(); majMurs();
  });
  $('#bSvg').addEventListener('click', () => telecharger('svg'));
  $('#bPng').addEventListener('click', () => telecharger('png'));
  $('#bNeuf').addEventListener('click', () => {
    if (!confirm('Effacer ce relevé et recommencer ?')) return;
    arreterBoussole();
    etat = neuf();
    sauver();
    rendre();
  });
  if (!etat.piece.ferme) nL.focus();
}

function ajouter(dernier) {
  const L = nombre($('#nL').value), A = nombre($('#nA').value);
  if (!(L > 0)) { $('#nL').focus(); return; }
  if (!(A > 0 && A < 360)) { $('#nA').focus(); return; }
  etat.piece.murs.push({ longueur: L, angle: A });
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
    ligne.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', () => {
      const v = nombre(inp.value);
      etat.piece.murs[i][inp.dataset.champ] = v ?? 0;
      sauver(); majMurs();
    }));
    const sup = ligne.querySelector('[data-sup]');
    if (sup) sup.addEventListener('click', () => {
      etat.piece.murs.pop();
      etat.piece.ferme = false;
      sauver(); rendreLignes(); majMurs();
    });
  });
  $('#ajout').hidden = etat.piece.ferme;
  $('#titreAjout').textContent = `Mur ${murs.length + 1}`;
}

function majMurs() {
  const { murs, ferme } = etat.piece;
  const nL = $('#nL'), nA = $('#nA');
  const sugg0 = !ferme && murs.length >= 2 ? fermetureAuto(murs, etat.piece.angleA ?? 90) : null;
  const mesure = !ferme && nL ? { focus: focusMesure, longueur: nombre(nL.value), angle: nombre(nA.value) } : null;
  $('#plan').innerHTML = planSVG(etat, { mesure, fermeture: voirFantome && sugg0 ? sugg0.murs : null });

  // Fermeture automatique proposée dès 2 murs.
  const sugg = $('#sugg');
  sugg.hidden = ferme || murs.length < 2;
  if (!sugg.hidden) {
    $('#bAuto').disabled = !sugg0;
    $('#bFant').disabled = !sugg0;
    $('#bFant').textContent = voirFantome ? 'Masquer' : 'Voir sur le dessin';
    $('#suggTexte').innerHTML = sugg0
      ? `Mur ${murs.length + 1} : <b>${fmt(sugg0.murs[0].longueur)} cm</b> (angle ${fmt(sugg0.murs[0].angle)}°)<br>Mur ${murs.length + 2} : <b>${fmt(sugg0.murs[1].longueur)} cm</b> (angle ${fmt(sugg0.murs[1].angle)}° avec le mur 1)`
      : 'Impossible avec ces angles : mesurez un mur de plus.';
  }
  $('#ajout').hidden = ferme;

  // Statut de la pièce fermée.
  const st = $('#statut');
  st.hidden = !(ferme && murs.length >= 3);
  $('#export').hidden = st.hidden;
  if (!st.hidden) {
    const a = analyser(murs, true);
    const okPos = a.ecart <= 0.5, okAng = Math.abs(a.ecartAngle) <= 0.2;
    let html = '';
    if (okPos && okAng) html = `<p class="ok">✓ La pièce se ferme.</p>`;
    else {
      html = `<p class="alerte">La pièce ne se ferme pas tout à fait : écart de <b>${fmt(a.ecart)} cm</b>` +
        (okAng ? '' : `, somme des angles décalée de <b>${fmt(a.ecartAngle)}°</b>`) + `.</p>
        <div class="lignes"><button id="bRep" type="button">Répartir l'écart</button></div>`;
    }
    html += `<p class="resume">Surface : <b>${fmt(a.aire / 10000)} m²</b> (${murs.length} murs)</p>`;
    const p = porte();
    if (p.largeur > 0 && p.distanceCoinGauche != null && p.distanceCoinGauche + p.largeur > murs[0].longueur) {
      html += `<p class="danger-t">La porte dépasse la longueur du mur 1.</p>`;
    }
    html += `<div class="lignes"><button id="bRouvrir" type="button" class="sec">Ajouter ou corriger des murs</button></div>`;
    st.innerHTML = html;
    const rep = $('#bRep');
    if (rep) rep.addEventListener('click', () => {
      etat.piece.murs = repartir(etat.piece.murs);
      sauver(); rendreLignes(); majMurs();
    });
    $('#bRouvrir').addEventListener('click', () => { etat.piece.ferme = false; sauver(); rendreLignes(); majMurs(); });
  }
}

// ---------- Export ----------
async function telecharger(type) {
  const svg = planSVG(etat, { clair: true, legende: legende(etat) });
  const nom = ['plan', etat.adresse.rue, etat.adresse.numero].filter(Boolean).join('-').replace(/[^\w-]+/g, '_').toLowerCase() || 'plan';
  if (type === 'svg') return enregistrer(new Blob([svg], { type: 'image/svg+xml' }), `${nom}.svg`);
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const img = new Image();
  await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; img.src = url; });
  const echelle = 2000 / img.width;
  const cv = document.createElement('canvas');
  cv.width = 2000; cv.height = Math.round(img.height * echelle);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  URL.revokeObjectURL(url);
  cv.toBlob((b) => enregistrer(b, `${nom}.png`), 'image/png');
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
