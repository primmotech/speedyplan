// Dessin du plan en SVG (texte pur, réutilisé à l'écran et pour l'export).
import { analyser, nomCardinal, orientationFacade } from './geometry.js';

const D2R = Math.PI / 180;
const SOMBRE = { fond: 'none', mur: '#4cc2ff', remplissage: 'rgba(76,194,255,.10)', texte: '#e6edf3', doux: '#8b9bab', porte: '#f0b429', erreur: '#ff6b6b' };
const CLAIR = { fond: '#ffffff', mur: '#111111', remplissage: 'rgba(0,0,0,.05)', texte: '#111111', doux: '#555555', porte: '#b36b00', erreur: '#c62828' };

export const fmt = (n) => Number((+n).toFixed(1)).toLocaleString('fr-FR');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r = (n) => Math.round(n * 100) / 100;

/** Lignes de légende (adresse, orientation, seuil, porte) pour l'export. */
export function legende(etat) {
  const a = etat.adresse;
  const lignes = [];
  const rue = [a.rue, a.numero].filter(Boolean).join(' ') + (a.boite ? ` bte ${a.boite}` : '');
  const adr = [rue, [a.cp, a.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  if (adr) lignes.push(adr);
  if (etat.azimut != null) {
    const f = orientationFacade(etat.azimut);
    lignes.push(`Façade orientée ${nomCardinal(f).toLowerCase()} (${Math.round(f)}°)`);
  }
  if (etat.seuil.present === true) lignes.push(`Seuil : ${etat.seuil.hauteur != null ? fmt(etat.seuil.hauteur) + ' cm' : 'oui'}`);
  if (etat.seuil.present === false) lignes.push('De plain-pied avec la route');
  const p = etat.entree.porte;
  if (p.largeur > 0) {
    const vit = [p.vitreHaut && 'vitrée en haut', p.vitreBas && 'vitrée en bas'].filter(Boolean).join(' et ');
    lignes.push(`Porte ${fmt(p.largeur)} × ${p.hauteur ? fmt(p.hauteur) : '?'} cm${vit ? ', ' + vit : ''}`);
  }
  return lignes;
}

export function planSVG(etat, opt = {}) {
  const c = opt.clair ? CLAIR : SOMBRE;
  const murs = etat.piece.murs;
  const ferme = etat.piece.ferme;
  const porte = etat.entree.porte;
  const d = porte.distanceCoinGauche, w = porte.largeur;
  const avecPorte = murs.length > 0 && w > 0 && d != null;

  if (murs.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120"><text x="150" y="64" fill="${c.doux}" font-size="13" text-anchor="middle" font-family="system-ui,sans-serif">Le plan apparaît dès le premier mur</text></svg>`;
  }

  const a = analyser(murs, ferme);
  const pts = a.pts;
  const n = murs.length;

  // Emprise du dessin (y du plan vers le haut ; converti en y SVG = -y).
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  if (avecPorte) { xs.push(d, d + w); ys.push(-w, w); }
  let minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const taille = Math.max(maxX - minX, maxY - minY, 100);
  const police = taille / 28;
  const marge = police * 3.4;
  minX -= marge; maxX += marge; minY -= marge; maxY += marge;
  // Place pour la flèche du nord (en haut à droite).
  const R = taille * 0.07;
  const avecNord = etat.azimut != null;
  if (avecNord) maxX += R * 1.2;
  const lignesLeg = opt.legende || [];
  const hLeg = lignesLeg.length ? police * 1.5 * lignesLeg.length + police : 0;

  const largeur = maxX - minX, hauteur = maxY - minY;
  const vbX = minX, vbY = -maxY, vbW = largeur, vbH = hauteur + hLeg;
  const trait = taille / 160;

  const P = (p) => `${r(p.x)},${r(-p.y)}`;
  let svg = '';

  // Fond + pièce.
  const contour = a.contour;
  const chemin = contour.map((p, i) => (i ? 'L' : 'M') + P(p)).join(' ') + (ferme ? ' Z' : '');
  svg += `<path d="${chemin}" fill="${ferme ? c.remplissage : 'none'}" stroke="${c.mur}" stroke-width="${r(trait)}" stroke-linejoin="round" stroke-linecap="round"/>`;

  // Écart de fermeture.
  if (ferme && a.ecart > 0.5) {
    svg += `<line x1="${r(pts[n].x)}" y1="${r(-pts[n].y)}" x2="0" y2="0" stroke="${c.erreur}" stroke-width="${r(trait * 1.4)}" stroke-dasharray="${r(trait * 3)} ${r(trait * 2)}"/>`;
    svg += `<circle cx="${r(pts[n].x)}" cy="${r(-pts[n].y)}" r="${r(trait * 2.5)}" fill="${c.erreur}"/>`;
  }

  // Porte sur le mur 1 (de gauche à droite, pièce du côté y > 0).
  if (avecPorte) {
    const xg = d, xd = d + w;
    svg += `<line x1="${r(xg)}" y1="0" x2="${r(xd)}" y2="0" stroke="${c.porte}" stroke-width="${r(trait * 3)}" stroke-linecap="butt"/>`;
    const interieur = porte.ouverture !== 'exterieur';
    const gauche = porte.charniere !== 'droite';
    const sens = interieur ? -1 : 1; // y SVG : négatif = vers la pièce
    const charn = gauche ? xg : xd;
    const libre = gauche ? xd : xg;
    const sweep = (gauche ? 0 : 1) ^ (interieur ? 0 : 1);
    svg += `<path d="M${r(libre)},0 A${r(w)},${r(w)} 0 0 ${sweep} ${r(charn)},${r(sens * w)} L${r(charn)},0" fill="none" stroke="${c.porte}" stroke-width="${r(trait * 0.8)}" stroke-dasharray="${r(trait * 2)} ${r(trait * 1.5)}"/>`;
    svg += `<line x1="${r(charn)}" y1="0" x2="${r(charn)}" y2="${r(sens * w)}" stroke="${c.porte}" stroke-width="${r(trait * 1.2)}"/>`;
    if (d > 0) svg += cote(0, xg, `${fmt(d)}`, police * 0.85, c.porte, police * 2.3);
  }

  // Cotes extérieures des murs et angles intérieurs.
  let cap = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[i + 1];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L > 0.01) {
      const nx = (q.y - p.y) / L, ny = -(q.x - p.x) / L; // normale vers l'extérieur (sens anti-horaire)
      const mx = (p.x + q.x) / 2 + nx * police * 1.15, my = (p.y + q.y) / 2 + ny * police * 1.15;
      svg += `<text x="${r(mx)}" y="${r(-my)}" fill="${c.texte}" font-size="${r(police)}" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,sans-serif" font-weight="600">${fmt(murs[i].longueur)}</text>`;
    }
    // angle au sommet de fin du mur i
    const dernierFerme = ferme && i === n - 1;
    const V = dernierFerme ? pts[0] : q;
    const arriere = Math.atan2(p.y - q.y, p.x - q.x);
    cap += 180 - murs[i].angle;
    const avant = cap * D2R;
    let bx = Math.cos(arriere) + Math.cos(avant), by = Math.sin(arriere) + Math.sin(avant);
    const lb = Math.hypot(bx, by);
    if (lb < 1e-6) { bx = -Math.sin(avant); by = Math.cos(avant); } else { bx /= lb; by /= lb; }
    if (murs[i].angle > 180) { bx = -bx; by = -by; }
    const ax = V.x + bx * police * 2.1, ay = V.y + by * police * 2.1;
    svg += `<text x="${r(ax)}" y="${r(-ay)}" fill="${c.doux}" font-size="${r(police * 0.9)}" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,sans-serif">${fmt(murs[i].angle)}°</text>`;
  }

  // Sommet de départ (coin gauche).
  svg += `<circle cx="0" cy="0" r="${r(trait * 2.2)}" fill="${c.mur}"/>`;
  svg += `<text x="${r(-police * 1.3)}" y="${r(police * 1.6)}" fill="${c.doux}" font-size="${r(police * 0.75)}" text-anchor="middle" font-family="system-ui,sans-serif">départ</text>`;

  // Flèche du nord.
  if (avecNord) {
    const al = etat.azimut * D2R;
    const vx = -Math.sin(al), vy = -Math.cos(al); // coordonnées SVG
    const cx = maxX - R * 1.4, cy = vbY + R * 1.7;
    const tx = cx + vx * R, ty = cy + vy * R;
    const bx = cx - vx * R * 0.6, by = cy - vy * R * 0.6;
    const px = -vy, py = vx;
    svg += `<line x1="${r(bx)}" y1="${r(by)}" x2="${r(tx)}" y2="${r(ty)}" stroke="${c.texte}" stroke-width="${r(trait * 1.3)}"/>`;
    svg += `<polygon points="${r(tx)},${r(ty)} ${r(tx - vx * R * 0.35 + px * R * 0.18)},${r(ty - vy * R * 0.35 + py * R * 0.18)} ${r(tx - vx * R * 0.35 - px * R * 0.18)},${r(ty - vy * R * 0.35 - py * R * 0.18)}" fill="${c.texte}"/>`;
    svg += `<text x="${r(tx + vx * police * 0.9)}" y="${r(ty + vy * police * 0.9)}" fill="${c.texte}" font-size="${r(police * 0.9)}" font-weight="700" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,sans-serif">N</text>`;
  }

  // Légende (export).
  lignesLeg.forEach((l, i) => {
    svg += `<text x="${r(vbX + police)}" y="${r(vbY + hauteur + police * 1.5 * (i + 1))}" fill="${c.texte}" font-size="${r(police * 0.95)}" font-family="system-ui,sans-serif">${esc(l)}</text>`;
  });

  const fond = c.fond === 'none' ? '' : `<rect x="${r(vbX)}" y="${r(vbY)}" width="${r(vbW)}" height="${r(vbH)}" fill="${c.fond}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(vbX)} ${r(vbY)} ${r(vbW)} ${r(vbH)}" width="${r(vbW)}" height="${r(vbH)}">${fond}${svg}</svg>`;
}

// Petite cote le long du mur 1 (distance coin gauche → porte), sous le mur.
function cote(x1, x2, texte, taille, couleur, decal) {
  return `<line x1="${r(x1)}" y1="${r(decal)}" x2="${r(x2)}" y2="${r(decal)}" stroke="${couleur}" stroke-width="${r(taille / 12)}"/>`
    + `<text x="${r((x1 + x2) / 2)}" y="${r(decal + taille * 1.2)}" fill="${couleur}" font-size="${r(taille)}" text-anchor="middle" font-family="system-ui,sans-serif">${texte}</text>`;
}
