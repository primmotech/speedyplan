// Dessin du plafond (ou du sol) d'une pièce vu de dessus, avec la trémie qu'on est en train de coder.
import { sommets } from './geometry.js';
import { fleche, texteRouge, ROUGE } from './dessins.js';
import { ptsPiece, repereCoin, origineTremie, polygoneTremie, contourLocal } from './tremie.js';
import { fmt, contourExterieur, epaisseurConnue } from './plan.js';

const VIOLET = '#c792ea';
const FONT = 'font-family="system-ui,sans-serif"';
const r = (n) => Math.round(n * 100) / 100;
const tourne = (p, a) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });

/**
 * mode : 'coin' (choix du coin), 'distances' (les deux distances), 'contour' (mesure des côtés de la trémie).
 * opt.mesure = { longueur, angle, focus } pour le côté en cours (mode contour) ; opt.fantome = côtés de fermeture proposés.
 */
export function planTremieSVG(room, trOrig, mode, opt = {}) {
  const P = ptsPiece(room);
  const n = P.length;
  // Distances pas encore saisies : on dessine une trémie EXEMPLE décalée des deux murs, pour bien voir ce qu'on mesure.
  const ex = (() => {
    const xs0 = P.map((p) => p.x), ys0 = P.map((p) => p.y);
    const t = Math.min(Math.max(...xs0) - Math.min(...xs0), Math.max(...ys0) - Math.min(...ys0));
    return { d1: t * 0.3, d2: t * 0.42, l: t * 0.42, h: t * 0.28 };
  })();
  const modeEx = mode === 'distances';
  const tr = { ...trOrig, d1: trOrig.d1 > 0 ? trOrig.d1 : modeEx ? ex.d1 : 0, d2: trOrig.d2 > 0 ? trOrig.d2 : modeEx ? ex.d2 : 0 };
  const origine = origineTremie(room, tr);
  const poly = polygoneTremie(room, tr);
  // Épaisseur des murs (quand elle est connue) : bande autour du contour intérieur.
  const epM = (i) => (room.epaisseurs && room.epaisseurs[i] > 0 ? room.epaisseurs[i] : epaisseurConnue(room, i));
  const ext = P.length >= 3 && P.some((_, i) => epM(i) > 0) ? contourExterieur(P, epM) : null;
  const tous = [...P, ...(ext || [])];

  // Trémie en cours de mesure : sommets déjà relevés, placés dans le repère de la pièce.
  let partiel = null, rouge = null, fant = null, exemple = null;
  const placer = (p) => {
    if (!origine) return p;
    const q = tourne(p, origine.cap);
    return { x: q.x + origine.T0.x, y: q.y + origine.T0.y };
  };
  if (mode === 'contour' && origine) {
    const murs = tr.contour.murs;
    const S = sommets(murs);
    partiel = (tr.contour.ferme && murs.length >= 3 ? contourLocal(tr) : S.pts).map(placer);
    if (!tr.contour.ferme && opt.mesure) {
      const dep = S.pts[murs.length];
      const h = S.cap * Math.PI / 180;
      const Ls = opt.mesure.longueur > 0 ? opt.mesure.longueur : (murs.length ? murs[murs.length - 1].longueur : 100);
      const fin = { x: dep.x + Ls * Math.cos(h), y: dep.y + Ls * Math.sin(h) };
      rouge = { a: placer(dep), b: placer(fin), connu: opt.mesure.longueur > 0, Ls };
      tous.push(rouge.b);
    }
    if (opt.fantome && opt.fantome.length) fant = sommets([...murs, ...opt.fantome]).pts.slice(murs.length).map(placer);
    tous.push(...partiel, ...(fant || []));
  } else if (poly) tous.push(...poly);
  else if (modeEx && origine) {
    const R = [{ x: 0, y: 0 }, { x: ex.l, y: 0 }, { x: ex.l, y: ex.h }, { x: 0, y: ex.h }].map((p) => { const q = tourne(p, origine.cap); return { x: q.x + origine.T0.x, y: q.y + origine.T0.y }; });
    exemple = R;
    tous.push(...R);
  }
  else if (origine) tous.push(origine.T0);

  if (opt.escalier) for (const m of opt.escalier.marches) tous.push(...m.poly);
  if (opt.escalier) for (const q of opt.escalier.pieces) tous.push(...q.poly);
  const xs = tous.map((p) => p.x), ys = tous.map((p) => p.y);
  const taille = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 100);
  const police = taille / 26, trait = taille / 170, marge = police * 3.2;
  const minX = Math.min(...xs) - marge, minY = Math.min(...ys) - marge;
  const W = Math.max(...xs) + marge - minX, H = Math.max(...ys) + marge - minY;
  const Pt = (p) => `${r(p.x)},${r(p.y)}`;

  let svg = '';
  if (ext) svg += `<path d="${ext.map((p, i) => (i ? 'L' : 'M') + Pt(p)).join(' ')} Z ${P.map((p, i) => (i ? 'L' : 'M') + Pt(p)).join(' ')} Z" fill="rgba(76,194,255,.30)" fill-rule="evenodd" stroke="#4cc2ff" stroke-width="${r(trait * 0.7)}" stroke-linejoin="round"/>`;
  svg += `<polygon points="${P.map(Pt).join(' ')}" fill="rgba(76,194,255,.08)" stroke="#4cc2ff" stroke-width="${r(trait * 1.6)}" stroke-linejoin="round"/>`;

  // Les ouvertures de la pièce (porte d'entrée comprise) sur leurs murs, et le numéro de chaque mur : pour bien repérer les coins.
  const COUL = { porte: '#f0b429', fenetre: '#7fd6ff', ouverture: '#3fb97f' };
  const ouvs = [];
  const pe = room.entree && room.entree.porte;
  if (pe && pe.largeur > 0 && pe.distanceCoinGauche != null && !(room.lien && String(room.lien.ouv).startsWith('t'))) ouvs.push({ mur: 0, type: 'porte', d: pe.distanceCoinGauche, l: pe.largeur });
  for (const o of room.ouvertures || []) if (o.type && o.largeur > 0 && o.distanceCoinGauche != null && o.mur < n) ouvs.push({ mur: o.mur, type: o.type, d: o.distanceCoinGauche, l: o.largeur });
  for (const o of ouvs) {
    const a = P[o.mur], b = P[(o.mur + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    const d0 = Math.max(0, Math.min(L, o.d)), d1 = Math.max(0, Math.min(L, o.d + o.l));
    svg += `<line x1="${r(a.x + u.x * d0)}" y1="${r(a.y + u.y * d0)}" x2="${r(a.x + u.x * d1)}" y2="${r(a.y + u.y * d1)}" stroke="${COUL[o.type] || '#f0b429'}" stroke-width="${r(trait * 6)}" stroke-linecap="butt" pointer-events="none"/>`;
  }
  P.forEach((p, i) => {
    const q = P[(i + 1) % n], L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const u = { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
    const mx = (p.x + q.x) / 2 - u.y * police * 1.7, my = (p.y + q.y) / 2 + u.x * police * 1.7; // côté intérieur
    svg += `<text x="${r(mx)}" y="${r(my + police * 0.3)}" fill="#8b9bab" font-size="${r(police * 0.8)}" text-anchor="middle" pointer-events="none" ${FONT}>mur ${i + 1}</text>`;
    // longueur du mur, à l'extérieur (au-delà de la bande d'épaisseur)
    const ox = (p.x + q.x) / 2 + u.y * (epM(i) + police * 1.1), oy = (p.y + q.y) / 2 - u.x * (epM(i) + police * 1.1);
    svg += `<text x="${r(ox)}" y="${r(oy + police * 0.33)}" fill="#e6edf3" font-size="${r(police * 0.95)}" font-weight="600" text-anchor="middle" pointer-events="none" ${FONT}>${fmt(L)}</text>`;
  });

  // Coins numérotés (mode coin) ; le coin choisi est en rouge.
  if (mode === 'coin') {
    P.forEach((p, i) => {
      const choisi = tr.coin === i;
      svg += `<circle data-coin="${i}" cx="${r(p.x)}" cy="${r(p.y)}" r="${r(police * (choisi ? 1.25 : 1))}" fill="${choisi ? ROUGE : 'rgba(255,77,77,.25)'}" stroke="${ROUGE}" stroke-width="${r(trait * 1.4)}" style="cursor:pointer"/>`;
      svg += `<text x="${r(p.x)}" y="${r(p.y + police * 0.32)}" fill="#fff" font-size="${r(police * 0.9)}" font-weight="700" text-anchor="middle" pointer-events="none" ${FONT}>${i + 1}</text>`;
    });
  } else if (tr.coin != null && tr.coin < n) {
    const c = P[tr.coin];
    svg += `<circle cx="${r(c.x)}" cy="${r(c.y)}" r="${r(police * 0.9)}" fill="${ROUGE}"/><text x="${r(c.x)}" y="${r(c.y + police * 0.32)}" fill="#fff" font-size="${r(police * 0.85)}" font-weight="700" text-anchor="middle" ${FONT}>${tr.coin + 1}</text>`;
  }

  // Trémie terminée.
  if (poly && mode !== 'contour') {
    svg += `<polygon points="${poly.map(Pt).join(' ')}" fill="rgba(199,146,234,.25)" stroke="${VIOLET}" stroke-width="${r(trait * 2)}" stroke-dasharray="${r(trait * 6)} ${r(trait * 4)}"/>`;
  }

  // Choix du côté d'arrivée de l'escalier : les côtés de la trémie sont cliquables.
  if (mode === 'cote' && poly) {
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], choisi = tr.escalier && tr.escalier.cote === i;
      svg += `<line data-cote="${i}" x1="${r(p.x)}" y1="${r(p.y)}" x2="${r(q.x)}" y2="${r(q.y)}" stroke="${choisi ? ROUGE : '#ff9a9a'}" stroke-width="${r(trait * (choisi ? 7 : 5))}" stroke-linecap="round" style="cursor:pointer"/>`;
      const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
      svg += `<circle data-cote="${i}" cx="${r(mx)}" cy="${r(my)}" r="${r(police * 0.95)}" fill="${choisi ? ROUGE : 'rgba(255,77,77,.35)'}" stroke="${ROUGE}" stroke-width="${r(trait * 1.2)}" style="cursor:pointer"/><text x="${r(mx)}" y="${r(my + police * 0.32)}" fill="#fff" font-size="${r(police * 0.9)}" font-weight="700" text-anchor="middle" pointer-events="none" ${FONT}>${i + 1}</text>`;
    });
  }

  // Escalier (vu de dessus, du bas vers le haut) ; opt.focus : l'élément mis en évidence (indice dans le tableau des pièces).
  if (opt.escalier) {
    const g = opt.escalier;
    g.pieces.forEach((p, i) => {
      const f = opt.focus === i;
      const col = p.type === 'volee' ? 'rgba(155,209,107,.22)' : 'rgba(240,180,41,.25)';
      svg += `<polygon points="${p.poly.map(Pt).join(' ')}" fill="${f ? 'rgba(255,77,77,.28)' : col}" stroke="${f ? ROUGE : '#9bd16b'}" stroke-width="${r(trait * (f ? 2.6 : 1.4))}" stroke-linejoin="round"/>`;
    });
    for (const m of g.marches) svg += `<polygon points="${m.poly.map(Pt).join(' ')}" fill="none" stroke="#9bd16b" stroke-width="${r(trait * 0.8)}" stroke-opacity=".8"/>`;
    const t = g.haut;
    const fin = { x: t.centre.x + t.direction.x * police * 2.2, y: t.centre.y + t.direction.y * police * 2.2 };
    { const d = t.direction, pn = { x: -d.y, y: d.x }, h = police * 0.8, b = { x: t.centre.x + d.x * police * 0.2, y: t.centre.y + d.y * police * 0.2 };
      svg += `<polygon points="${Pt({ x: fin.x, y: fin.y })} ${Pt({ x: fin.x - d.x * h + pn.x * h * 0.6, y: fin.y - d.y * h + pn.y * h * 0.6 })} ${Pt({ x: fin.x - d.x * h - pn.x * h * 0.6, y: fin.y - d.y * h - pn.y * h * 0.6 })}" fill="#9bd16b"/><line x1="${r(b.x)}" y1="${r(b.y)}" x2="${r(fin.x - d.x * h)}" y2="${r(fin.y - d.y * h)}" stroke="#9bd16b" stroke-width="${r(trait * 2.2)}"/>`; }
    svg += `<text x="${r(fin.x + t.direction.x * police * 1.5)}" y="${r(fin.y + t.direction.y * police * 1.5 + police * 0.3)}" fill="#9bd16b" font-size="${r(police * 0.85)}" font-weight="700" text-anchor="middle" ${FONT}>étage</text>`;
  }

  // Trémie exemple (distances pas encore données ou contour pas encore mesuré).
  if (exemple) {
    svg += `<polygon points="${exemple.map(Pt).join(' ')}" fill="rgba(199,146,234,.18)" stroke="${VIOLET}" stroke-width="${r(trait * 2)}" stroke-dasharray="${r(trait * 6)} ${r(trait * 4)}"/>`;
    const cx = exemple.reduce((q, p) => q + p.x, 0) / 4, cy = exemple.reduce((q, p) => q + p.y, 0) / 4;
    svg += `<text x="${r(cx)}" y="${r(cy + police * 0.3)}" fill="${VIOLET}" font-size="${r(police * 0.8)}" text-anchor="middle" pointer-events="none" ${FONT}>exemple de trémie</text>`;
  }

  // Les deux distances : du côté de la trémie aux deux murs du coin, flèches rouges perpendiculaires.
  if (mode === 'distances' && origine) {
    const { T0, nc, np } = origine;
    const f1 = { x: T0.x - nc.x * (tr.d1 || 0), y: T0.y - nc.y * (tr.d1 || 0) };
    const f2 = { x: T0.x - np.x * (tr.d2 || 0), y: T0.y - np.y * (tr.d2 || 0) };
    const flechePerp = (f, texte) => {
      const L = Math.hypot(T0.x - f.x, T0.y - f.y);
      if (L < 1) return '';
      const px = -(T0.y - f.y) / L, py = (T0.x - f.x) / L;
      const m = { x: (f.x + T0.x) / 2 + px * police * 1.6, y: (f.y + T0.y) / 2 + py * police * 1.6 };
      return fleche(f.x, f.y, T0.x, T0.y, r(trait * 2.2), r(police * 0.9)) + texteRouge(m.x, m.y + police * 0.3, texte, 'middle', r(police * 1.1));
    };
    svg += flechePerp(f1, `${trOrig.d1 > 0 ? fmt(trOrig.d1) : '?'} cm`);
    svg += flechePerp(f2, `${trOrig.d2 > 0 ? fmt(trOrig.d2) : '?'} cm`);
    svg += `<circle cx="${r(T0.x)}" cy="${r(T0.y)}" r="${r(police * 0.55)}" fill="${VIOLET}" stroke="#fff" stroke-width="${r(trait)}"/>`;
  }

  // Contour en cours de mesure.
  if (mode === 'contour' && partiel) {
    if (fant) svg += `<polyline points="${fant.map(Pt).join(' ')}" fill="none" stroke="#3fb97f" stroke-width="${r(trait * 1.8)}" stroke-dasharray="${r(trait * 5)} ${r(trait * 4)}"/>`;
    if (tr.contour.ferme) svg += `<polygon points="${partiel.map(Pt).join(' ')}" fill="rgba(199,146,234,.25)" stroke="${VIOLET}" stroke-width="${r(trait * 2.2)}"/>`;
    else svg += `<polyline points="${partiel.map(Pt).join(' ')}" fill="none" stroke="${VIOLET}" stroke-width="${r(trait * 2.4)}" stroke-linejoin="round"/>`;
    svg += `<circle cx="${r(partiel[0].x)}" cy="${r(partiel[0].y)}" r="${r(police * 0.5)}" fill="${VIOLET}"/>`;
    if (rouge) {
      svg += fleche(rouge.a.x, rouge.a.y, rouge.b.x, rouge.b.y, r(trait * 2.4), r(police * 0.9));
      const m = { x: (rouge.a.x + rouge.b.x) / 2, y: (rouge.a.y + rouge.b.y) / 2 };
      svg += texteRouge(m.x, m.y - police * 0.7, rouge.connu ? `${fmt(rouge.Ls)} cm` : '? cm', 'middle', r(police * 1.1));
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(minX)} ${r(minY)} ${r(W)} ${r(H)}" role="img" aria-label="Plafond de la pièce vu de dessus">${svg}</svg>`;
}

/**
 * À l'étage : le coin de départ A' (mur 1 vers la droite, dernier mur vers le haut, coin supposé droit pour le schéma)
 * et la trémie, avec les deux distances en rouge. lien = { d1, d2, angle }.
 */
export function planDepartSVG(tr, lien) {
  const d1 = lien.d1 ?? 0, d2 = lien.d2 ?? 0, cap = -(lien.angle || 0) * Math.PI / 180;
  const v = { x: d2, y: d1 };
  const pts = (tr.contour.ferme && tr.contour.murs.length >= 3 ? contourLocal(tr) : [{ x: 0, y: 0 }]).map((p) => { const q = tourne(p, cap); return { x: q.x + v.x, y: q.y + v.y }; });
  const tous = [...pts, { x: 0, y: 0 }, v];
  const xs = tous.map((p) => p.x), ys = tous.map((p) => p.y);
  const Lx = Math.max(...xs) * 1.25 + 60, Ly = Math.max(...ys) * 1.25 + 60;
  const taille = Math.max(Lx, Ly, 150);
  const police = taille / 26, trait = taille / 170, marge = police * 3;
  const minX = -marge, minY = -marge * 1.2, W = Lx + 2 * marge, H = Ly + 2.2 * marge;
  const Pt = (p) => `${r(p.x)},${r(p.y)}`;
  let svg = `<polyline points="${Lx},0 0,0 0,${Ly}" fill="none" stroke="#4cc2ff" stroke-width="${r(trait * 2)}" stroke-linejoin="round"/>`;
  svg += `<text x="${r(Lx)}" y="${r(-police * 0.8)}" fill="#8b9bab" font-size="${r(police * 0.85)}" text-anchor="end" ${FONT}>mur 1 →</text>`;
  svg += `<text x="${r(-police * 0.6)}" y="${r(Ly)}" fill="#8b9bab" font-size="${r(police * 0.85)}" text-anchor="end" ${FONT}>dernier mur</text>`;
  svg += `<circle cx="0" cy="0" r="${r(police * 0.6)}" fill="#4cc2ff"/><text x="${r(police * 0.9)}" y="${r(-police * 0.8)}" fill="#e6edf3" font-size="${r(police * 0.85)}" ${FONT}>départ</text>`;
  if (pts.length > 2) svg += `<polygon points="${pts.map(Pt).join(' ')}" fill="rgba(199,146,234,.25)" stroke="${VIOLET}" stroke-width="${r(trait * 2)}" stroke-dasharray="${r(trait * 6)} ${r(trait * 4)}"/>`;
  svg += fleche(v.x, 0, v.x, v.y, r(trait * 2.2), r(police * 0.9)) + texteRouge(v.x + police * 0.9, v.y / 2 + police * 0.3, `${lien.d1 > 0 ? fmt(lien.d1) : '?'} cm`, 'start', r(police * 1.1));
  svg += fleche(0, v.y, v.x, v.y, r(trait * 2.2), r(police * 0.9)) + texteRouge(v.x / 2, v.y + police * 1.8, `${lien.d2 > 0 ? fmt(lien.d2) : '?'} cm`, 'middle', r(police * 1.1));
  svg += `<circle cx="${r(v.x)}" cy="${r(v.y)}" r="${r(police * 0.55)}" fill="${VIOLET}" stroke="#fff" stroke-width="${r(trait)}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(minX)} ${r(minY)} ${r(W)} ${r(H)}" role="img" aria-label="Coin de départ et trémie, vus de dessus">${svg}</svg>`;
}

/**
 * L'escalier tout seul (vue de dessus), dans le sens de la montée : le départ en bas du dessin, l'arrivée à l'étage en flèche.
 * g : résultat de geometrieSeule ; opt.focus : indice (dans g.pieces) de l'élément en rouge.
 */
export function planEscalierSeulSVG(g, opt = {}) {
  if (!g) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 120"><text x="150" y="64" fill="#8b9bab" font-size="13" text-anchor="middle" font-family="system-ui,sans-serif">Pas encore d\'escalier à dessiner</text></svg>';
  const pts = g.pieces.flatMap((p) => p.poly);
  const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x)), y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
  const w0 = x1 - x0, h0 = y1 - y0;
  const taille = Math.max(w0, h0, 120), police = taille / 16, trait = taille / 200;
  // l'emprise du dessin comprend aussi les mots « départ » et « étage » et la flèche d'arrivée
  const dep0 = g.pieces[0].debut, dd = g.pieces[0].d, th = g.haut;
  const extra = [{ x: dep0.x - dd.x * police * 2.4, y: dep0.y - dd.y * police * 2.4 }, { x: th.centre.x + th.direction.x * police * 4, y: th.centre.y + th.direction.y * police * 4 }];
  let minX = Math.min(x0, ...extra.map((p) => p.x)) - police * 2, maxX = Math.max(x1, ...extra.map((p) => p.x)) + police * 2;
  let minY = Math.min(y0, ...extra.map((p) => p.y)) - police, maxY = Math.max(y1, ...extra.map((p) => p.y)) + police * 2.5;
  const Pt = (p) => `${r(p.x)},${r(p.y)}`;
  let svg = '';
  g.pieces.forEach((p, i) => {
    const f = opt.focus === i;
    const col = p.type === 'volee' ? 'rgba(155,209,107,.22)' : 'rgba(240,180,41,.25)';
    svg += `<polygon points="${p.poly.map(Pt).join(' ')}" fill="${f ? 'rgba(255,77,77,.28)' : col}" stroke="${f ? ROUGE : '#9bd16b'}" stroke-width="${r(trait * (f ? 2.6 : 1.4))}" stroke-linejoin="round"/>`;
  });
  for (const m of g.marches) svg += `<polygon points="${m.poly.map(Pt).join(' ')}" fill="none" stroke="#9bd16b" stroke-width="${r(trait * 0.8)}" stroke-opacity=".8"/>`;
  // départ (en bas) et arrivée (flèche vers l'étage)
  const dep = g.pieces[0].debut, d0 = g.pieces[0].d;
  svg += `<text x="${r(dep.x - d0.x * police * 1.6)}" y="${r(dep.y - d0.y * police * 1.6 + police * 0.3)}" fill="#8b9bab" font-size="${r(police * 0.85)}" text-anchor="middle" ${FONT}>départ</text>`;
  const t = g.haut, d = t.direction, pn = { x: -d.y, y: d.x }, h = police * 0.8;
  const fin = { x: t.centre.x + d.x * police * 2.2, y: t.centre.y + d.y * police * 2.2 };
  svg += `<line x1="${r(t.centre.x)}" y1="${r(t.centre.y)}" x2="${r(fin.x - d.x * h * 0.5)}" y2="${r(fin.y - d.y * h * 0.5)}" stroke="#9bd16b" stroke-width="${r(trait * 2.2)}"/>`;
  svg += `<polygon points="${Pt(fin)} ${Pt({ x: fin.x - d.x * h + pn.x * h * 0.6, y: fin.y - d.y * h + pn.y * h * 0.6 })} ${Pt({ x: fin.x - d.x * h - pn.x * h * 0.6, y: fin.y - d.y * h - pn.y * h * 0.6 })}" fill="#9bd16b"/>`;
  svg += `<text x="${r(fin.x + d.x * police * 1.4)}" y="${r(fin.y + d.y * police * 1.4 + police * 0.3)}" fill="#9bd16b" font-size="${r(police * 0.85)}" font-weight="700" text-anchor="middle" ${FONT}>étage</text>`;
  svg += `<text x="${r((minX + maxX) / 2)}" y="${r(maxY - police * 0.4)}" fill="#e6edf3" font-size="${r(police * 0.9)}" font-weight="700" text-anchor="middle" ${FONT}>${fmt(w0)} × ${fmt(h0)} cm hors tout</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r(minX)} ${r(minY)} ${r(maxX - minX)} ${r(maxY - minY)}">${svg}</svg>`;
}
