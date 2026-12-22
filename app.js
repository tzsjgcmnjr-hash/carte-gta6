'use strict';
/* Carte GTA 6 — appli statique, sans serveur. La progression reste sur l'appareil. */
const PHOTOS = 'https://gta6.fbritoferreira.com/screenshots/';
const CLE = 'carte-gta6';
const $ = s => document.querySelector(s);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plat = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ');
const nb = n => n.toLocaleString('fr-FR');

/* ---------- état sauvegardé ---------- */
let etat = { fait: {}, perso: [], types: null, mode: 'tous', vue: null, fond: 'jour' };
try { etat = Object.assign(etat, JSON.parse(localStorage.getItem(CLE)) || {}); } catch (e) {}
let alerteSauvegarde = false;
function sauver() {
  try { localStorage.setItem(CLE, JSON.stringify(etat)); }
  catch (e) { if (!alerteSauvegarde) { alerteSauvegarde = true; info('Sauvegarde impossible sur cet appareil'); } }
}

let P = [], C, visibles, focus = null, choisi = null, onglet = '', ouverts = new Set();
const cleType = i => C.cats[C.types[i].c].k + '|' + C.types[i].n;

/* ---------- fond de carte : paquets de tuiles ---------- */
const BLOC = { 2: 4, 3: 4, 4: 4, 5: 8 }, paquets = new Map();
function paquet(nom) {
  if (!paquets.has(nom)) {
    paquets.set(nom, fetch('carte/' + nom + '.bin').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => {
      const n = new DataView(b).getUint32(0, true);
      return { b, d: 4 + n, i: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))) };
    }).catch(e => { paquets.delete(nom); throw e; }));
    if (paquets.size > 40) paquets.delete(paquets.keys().next().value);   // mémoire du téléphone
  }
  return paquets.get(nom);
}
const Fond = L.GridLayer.extend({
  createTile(c, fini) {
    const im = document.createElement('img'), z = c.z - 1;
    im.alt = '';
    const nom = z < 2 ? 'base' : `${z}_${Math.floor(c.y / BLOC[z])}_${Math.floor(c.x / BLOC[z])}`;
    if (!C.paquets[this.options.fond].has(nom)) { setTimeout(() => fini(null, im)); return im; }
    paquet(this.options.fond + '/' + nom).then(p => {
      const e = p.i[`${z}/${c.y}/${c.x}`];
      if (!e) return fini(null, im);
      const u = URL.createObjectURL(new Blob([new Uint8Array(p.b, p.d + e[0], e[1])], { type: 'image/webp' }));
      im.onload = im.onerror = () => { URL.revokeObjectURL(u); fini(null, im); };
      im.src = u;
    }).catch(() => fini(new Error('hors ligne'), im));
    return im;
  }
});

/* ---------- points dessinés sur canvas ---------- */
const planche = new Image(), petit = 'ontouchstart' in window ? 8 : 3;
const Point = L.CircleMarker.extend({
  _updatePath() {
    const r = this._renderer, x = r._ctx, p = this._point, o = this.o;
    if (!r._drawing || this._empty()) return;
    const z = carte.getZoom(), f = etat.fait[o.id], sel = choisi === o;
    x.save(); x.globalAlpha = f && !sel ? .5 : 1;
    if (z < 3 && !sel) {
      x.beginPath(); x.arc(p.x, p.y, z < 1.5 ? 2.6 : 4, 0, 7);
      x.fillStyle = f ? '#35d6b4' : o.coul; x.fill(); x.lineWidth = 1; x.strokeStyle = '#07182c'; x.stroke();
    } else {
      const k = sel ? 1.45 : z < 5 ? .8 : 1, w = 28 * k, h = 32 * k;
      if (sel) { x.beginPath(); x.arc(p.x, p.y, 7, 0, 7); x.fillStyle = '#ff5f8f'; x.fill(); }
      if (planche.naturalWidth) x.drawImage(planche, o.pin % 10 * 56, Math.floor(o.pin / 10) * 64, 56, 64, p.x - w / 2, p.y - h, w, h);
      if (f) {
        x.globalAlpha = 1; const a = p.x + w * .32, b = p.y - h * .9;
        x.beginPath(); x.arc(a, b, 7, 0, 7); x.fillStyle = '#35d6b4'; x.fill();
        x.beginPath(); x.moveTo(a - 3.2, b + .2); x.lineTo(a - .8, b + 2.6); x.lineTo(a + 3.4, b - 2.4);
        x.lineWidth = 2; x.strokeStyle = '#04261f'; x.stroke();
      }
    }
    x.restore();
  },
  _containsPoint(q) {
    const p = this._point;
    if (carte.getZoom() < 3) return Math.hypot(q.x - p.x, q.y - p.y) < 4 + petit;
    return Math.abs(q.x - p.x) < 13 + petit / 2 && q.y < p.y + petit && q.y > p.y - 30 - petit / 2;
  }
});

const mobile = innerWidth < 900;
const carte = L.map('carte', { crs: L.CRS.Simple, minZoom: 0, maxZoom: 8, zoomSnap: .5, zoomControl: false, preferCanvas: true,
  maxBounds: [[-900, 60], [-130, 740]], maxBoundsViscosity: .6, tapHold: true, renderer: L.canvas({ padding: .3 }) });
L.control.zoom({ position: 'bottomright', zoomInTitle: 'Zoomer', zoomOutTitle: 'Dézoomer' }).addTo(carte);
carte.attributionControl.setPrefix(false).addAttribution('<a href="https://github.com/fbritoferreira/gta6">Open GTA 6 Map</a> (CC BY 4.0)');
const groupe = L.layerGroup().addTo(carte), etiquettes = L.layerGroup();
const ll = o => [-o.y, o.x];

function objet(a) {
  const c = C.types[a[1]].c;
  return { id: a[0], t: a[1], c, x: a[2], y: a[3], nom: a[4], desc: a[5], zone: C.zones[a[6]] || '', photo: a[7], pin: a[8], coul: C.cats[c].c };
}
const PERSO = () => C.types.length - 1;
function chargerPerso() {
  P = P.filter(o => !o.perso).concat(etat.perso.map(m => ({ id: m.id, t: PERSO(), c: C.cats.length - 1, x: m.x, y: m.y, nom: m.nom, desc: m.note || '', zone: '', photo: '', pin: C.pinPerso, coul: '#fff', perso: true })));
}
function montre(o) {
  if (o === choisi) return true;
  const f = !!etat.fait[o.id];
  if (etat.mode === 'afaire' && f || etat.mode === 'faits' && !f) return false;
  return focus ? focus.ids.has(o.id) : visibles.has(o.t);
}
function dessiner() {
  const garde = [];
  for (const o of P) if (montre(o)) garde.push(o);
  groupe.clearLayers();
  for (const o of garde) {
    if (!o.m) { o.m = new Point(ll(o), { radius: 24, bubblingMouseEvents: false }); o.m.o = o; o.m.on('click', () => ouvrir(o)); }
    if (o !== choisi) groupe.addLayer(o.m);
  }
  if (choisi) groupe.addLayer(choisi.m || (dessinerUn(choisi), choisi.m));   // au-dessus des autres
  const b = $('#focus'); b.hidden = !focus;
  if (focus) b.textContent = `${focus.nom} : ${nb(focus.ids.size)}  ✕`;
}
function dessinerUn(o) { if (!o.m) { o.m = new Point(ll(o), { radius: 24, bubblingMouseEvents: false }); o.m.o = o; o.m.on('click', () => ouvrir(o)); } }

/* ---------- volets ---------- */
function volet(html, grand) {
  const y = grand && $('#volet').dataset.o === onglet ? $('#contenu').scrollTop : 0;
  $('#contenu').innerHTML = html; $('#volet').hidden = false; $('#volet').classList.toggle('grand', !!grand);
  $('#volet').dataset.o = onglet; $('#contenu').scrollTop = y;
}
function fermer() {
  onglet = ''; $('#volet').hidden = true; $('#volet').dataset.o = '';
  if (choisi) { choisi = null; dessiner(); }
  marquerOnglet();
}
function marquerOnglet() { document.querySelectorAll('#onglets button').forEach(b => b.classList.toggle('ici', b.dataset.o === onglet)); }
const pin = i => `<i class="pin" style="background-position:${-(i % 10) * 28}px ${-Math.floor(i / 10) * 32}px"></i>`;

function comptes() {
  const t = C.types.map(() => [0, 0]);
  for (const o of P) { t[o.t][1]++; if (etat.fait[o.id]) t[o.t][0]++; }
  return t;
}
const typesDe = c => C.types.map((t, i) => t.c === c ? i : -1).filter(i => i >= 0);
const somme = (T, l) => l.reduce((s, i) => [s[0] + T[i][0], s[1] + T[i][1]], [0, 0]);

function voletFiltres() {
  const T = comptes(), bas = (n, l, a) => {
    const v = l.filter(i => visibles.has(i)).length, e = !v ? 'false' : v === l.length ? 'true' : 'mixed';
    return `<button class="bascule" role="switch" aria-checked="${e}" aria-label="Afficher ${esc(n)}" ${a}></button>`;
  };
  let h = `<h2>Filtres</h2><div class="segment">${[['tous', 'Tous'], ['afaire', 'À faire'], ['faits', 'Faits']].map(([k, n]) => `<button data-mode="${k}" class="${etat.mode === k ? 'ici' : ''}">${n}</button>`).join('')}</div>
  <div class="puces"><button data-pre="depart">Par défaut</button><button data-pre="cent">Pour les 100 %</button><button data-pre="tout">Tout</button><button data-pre="rien">Rien</button></div>`;
  C.groupes.forEach((g, gi) => {
    const cs = C.cats.map((c, i) => i).filter(i => C.cats[i].g === gi && somme(T, typesDe(i))[1]);
    if (!cs.length) return;
    const tout = cs.flatMap(typesDe), plein = tout.every(i => visibles.has(i));
    h += `<div class="titre"><h3>${esc(g)}</h3><button data-groupe="${gi}">${plein ? 'Tout masquer' : 'Tout afficher'}</button></div>`;
    for (const i of cs) {
      const c = C.cats[i], l = typesDe(i), [f, n] = somme(T, l), plus = l.length > 1;
      h += `<div class="rang ${ouverts.has(i) ? 'ouvert' : ''}"><button class="nom" ${plus ? `data-ouvre="${i}" aria-expanded="${ouverts.has(i)}"` : `data-cat="${i}"`}>${pin(c.p)}<span class="deux">${esc(c.n)}<small>${c.coche ? nb(f) + ' / ' : ''}${nb(n)}</small></span>${plus ? '<svg class="fleche" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>' : ''}</button>${bas(c.n, l, `data-cat="${i}"`)}</div>`;
      if (plus && ouverts.has(i)) for (const t of l) h += `<div class="rang sous"><button class="nom" data-type="${t}"><span class="deux">${esc(C.types[t].n)}<small>${c.coche ? nb(T[t][0]) + ' / ' : ''}${nb(T[t][1])}</small></span></button>${bas(C.types[t].n, [t], `data-type="${t}"`)}</div>`;
    }
  });
  volet(h, true);
}
function voletProgres() {
  const T = comptes(), cochables = C.cats.map((c, i) => i).filter(i => C.cats[i].coche);
  const cent = cochables.filter(i => C.cats[i].cent).flatMap(typesDe), [f, n] = somme(T, cent), [ff, nn] = somme(T, cochables.flatMap(typesDe));
  const pc = (a, b) => b ? Math.floor(a / b * 1000) / 10 : 0;
  let h = `<h2>Progression</h2><div class="gros"><b>${pc(f, n).toLocaleString('fr-FR')} %</b><span class="doux">${nb(f)} sur ${nb(n)} points<br>des catégories du 100 %</span></div>
  <div class="jauge"><i style="width:${pc(f, n)}%"></i></div><p class="doux">Tous points confondus : ${nb(ff)} sur ${nb(nn)}. Touche une ligne pour n’afficher qu’elle sur la carte.</p>`;
  C.groupes.forEach((g, gi) => {
    const cs = cochables.filter(i => C.cats[i].g === gi && somme(T, typesDe(i))[1]); if (!cs.length) return;
    h += `<div class="titre"><h3>${esc(g)}</h3></div>` + cs.map(i => {
      const [a, b] = somme(T, typesDe(i));
      return `<button class="avance" data-seul="${i}"><span>${pin(C.cats[i].p)}${esc(C.cats[i].n)}<em class="${a === b ? 'ok' : ''}">${nb(a)} / ${nb(b)}</em></span><div class="jauge"><i style="width:${pc(a, b)}%"></i></div></button>`;
    }).join('');
  });
  volet(h, true);
}
const enAppli = 'serviceWorker' in navigator && location.protocol.startsWith('http') && window.top === window;
function voletSauvegarde() {
  volet(`<h2>Sauvegarde</h2><p>Ta progression est enregistrée sur cet appareil. Points cochés : ${nb(Object.keys(etat.fait).length)}, repères perso : ${nb(etat.perso.length)}. Fais une copie de temps en temps : effacer les données du navigateur l’efface aussi.</p>
  ${enAppli ? '<button class="large fort" data-act="fichier">Enregistrer un fichier</button>' : ''}
  <button class="large ${enAppli ? '' : 'fort'}" data-act="copier">Copier la sauvegarde</button>
  <h3 style="margin-top:24px">Restaurer</h3><p class="doux">Les points de la copie s’ajoutent à ceux déjà cochés ici.</p>
  <input class="champ" id="f-import" type="file" accept=".json,application/json" aria-label="Choisir un fichier de sauvegarde">
  <textarea id="t-import" placeholder="…ou colle ici une sauvegarde copiée" aria-label="Coller une sauvegarde"></textarea>
  <button class="large" data-act="importer">Restaurer le texte collé</button>
  ${enAppli ? `<h3 style="margin-top:24px">Hors ligne</h3><p class="doux">Les zones déjà vues restent disponibles sans réseau. Ce bouton charge toute la carte de ${etat.fond} (environ ${C.mo[etat.fond]} Mo). Les photos demandent du réseau la première fois.</p><button class="large" data-act="horsligne">Télécharger toute la carte</button>` : ''}
  <h3 style="margin-top:24px">À propos</h3><p class="doux">${nb(P.length - etat.perso.length)} points, données du ${new Date(C.date + 'T12:00').toLocaleDateString('fr-FR')}. Carte, points, traductions et icônes : <a href="https://github.com/fbritoferreira/gta6">Open GTA 6 Map</a>, fbritoferreira et contributeurs, <a href="https://creativecommons.org/licenses/by/4.0/deed.fr">CC BY 4.0</a>, reclassés ; autoroutes redessinées et images regroupées. Projet de fan, sans lien avec Rockstar Games ni Take-Two.</p>
  <button class="large" data-act="raz">Remettre la progression à zéro</button>`, true);
}

/* ---------- fiche d'un point ---------- */
function ouvrir(o, centrer) {
  choisi = o; dessinerUn(o); onglet = ''; marquerOnglet(); $('#resultats').hidden = true; dessiner();
  const f = etat.fait[o.id], c = C.cats[o.c], d = o.desc.replace(/; (?=[A-ZÉÀ][^:;]{1,28} ?: )/g, '\n');
  volet(`<div class="fiche"><div class="type">${pin(o.pin)}<span class="doux">${esc(C.types[o.t].n)}${o.zone ? ' · ' + esc(o.zone) : ''}</span></div><h2>${esc(o.nom)}</h2>
  ${d ? `<p>${esc(d)}</p>` : ''}<div class="actions">${c.coche ? `<button class="${f ? 'fini' : 'faire'}" data-act="fait">${f ? '✓ Fait' : 'Marquer comme fait'}</button><button data-act="suivant">Suivant à proximité</button>` : ''}${o.perso ? '<button data-act="suppr">Supprimer le repère</button>' : ''}</div>
  ${f ? `<p class="doux">Coché le ${new Date(f).toLocaleDateString('fr-FR')}</p>` : ''}
  ${o.photo ? `<img crossorigin="anonymous" alt="Capture : ${esc(o.nom)}" src="${PHOTOS + encodeURI(o.photo)}">` : ''}</div>`);
  const im = $('.fiche img');
  if (im) { im.onerror = () => { const p = document.createElement('p'); p.className = 'doux'; p.textContent = enAppli ? 'Photo indisponible sans réseau.' : 'La photo s’affichera dans la version GitHub.'; im.replaceWith(p); }; im.onclick = () => im.classList.toggle('plein'); }
  const z = centrer ? Math.max(carte.getZoom(), 5) : carte.getZoom(), pt = carte.project(ll(o), z), v = mobile ? Math.min($('#volet').offsetHeight, innerHeight * .6) / 2 : 0;
  const ici = carte.latLngToContainerPoint(ll(o));
  if (centrer || mobile && ici.y > innerHeight - 2 * v - 90) carte.setView(carte.unproject(pt.add([0, v]), z), z);
}
function basculer(o) {
  if (etat.fait[o.id]) delete etat.fait[o.id];
  else { etat.fait[o.id] = Date.now(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }
  sauver(); ouvrir(o);
}
function suivant(o) {
  let m = null, best = 1e9;
  for (const p of P) if (p.t === o.t && p !== o && !etat.fait[p.id]) { const d = (p.x - o.x) ** 2 + (p.y - o.y) ** 2; if (d < best) { best = d; m = p; } }
  if (m) ouvrir(m, true); else info('Tout est fait dans ce type');
}
let minuteur;
function info(t, bouton, action) {
  const i = $('#info'); i.textContent = t; i.hidden = false; clearTimeout(minuteur);
  if (bouton) { const b = document.createElement('button'); b.textContent = bouton; b.onclick = () => { i.hidden = true; action(); }; i.append(b); }
  minuteur = setTimeout(() => { i.hidden = true; }, bouton ? 7000 : 2600);
}

/* ---------- recherche ---------- */
let trouves = [];
function chercher() {
  const mots = plat($('#q').value).split(/\s+/).filter(Boolean), ul = $('#resultats');
  $('#q-vide').hidden = !$('#q').value;
  if (!mots.length || mots.join('').length < 2) { ul.hidden = true; return; }
  const r = [];
  for (const o of P) {
    o.s = o.s || plat([o.nom, C.types[o.t].n, C.cats[o.c].n, o.zone].join(' ')); o.sd = o.sd || plat(o.desc);
    if (mots.every(m => o.s.includes(m))) r.push([plat(o.nom).startsWith(mots[0]) ? 0 : plat(o.nom).includes(mots[0]) ? 1 : 2, o]);
    else if (mots.every(m => o.s.includes(m) || o.sd.includes(m))) r.push([3, o]);
  }
  trouves = r.sort((a, b) => a[0] - b[0]).map(x => x[1]);
  ul.innerHTML = (trouves.length ? `<li><button class="voir">Voir ${trouves.length > 1 ? 'les ' + nb(trouves.length) + ' résultats' : 'le résultat'} sur la carte</button></li>` : '<li><p>Aucun résultat. Essaie un mot plus court.</p></li>') +
    trouves.slice(0, 40).map((o, i) => `<li><button data-i="${i}">${pin(o.pin)}<span class="deux">${esc(o.nom)}<small>${esc(C.types[o.t].n)}${o.zone ? ' · ' + esc(o.zone) : ''}</small></span>${etat.fait[o.id] ? '<b class="ok">✓</b>' : ''}</button></li>`).join('');
  ul.hidden = false; ul.scrollTop = 0;
}
function cadrer(l) {
  if (!l.length) return;
  carte.fitBounds(L.latLngBounds(l.map(ll)), { paddingTopLeft: [30, 130], paddingBottomRight: [30, 90], maxZoom: 5 });
}
function isoler(nom, l) { fermer(); focus = { nom, ids: new Set(l.map(o => o.id)) }; dessiner(); cadrer(l); }

/* ---------- sauvegarde ---------- */
const copie = () => JSON.stringify({ app: CLE, v: 1, le: new Date().toISOString(), fait: etat.fait, perso: etat.perso });
function restaurer(t) {
  try {
    const d = JSON.parse(t); if (d.app !== CLE || typeof d.fait !== 'object') throw 0;
    let n = 0;
    for (const k in d.fait) if (!etat.fait[k]) { etat.fait[k] = +d.fait[k] || Date.now(); n++; }
    for (const m of d.perso || []) if (m && typeof m.id === 'string' && isFinite(m.x) && isFinite(m.y) && !etat.perso.some(p => p.id === m.id)) etat.perso.push({ id: m.id, x: +m.x, y: +m.y, nom: String(m.nom || 'Repère'), note: String(m.note || '') });
    sauver(); chargerPerso(); dessiner(); voletSauvegarde(); info(`${nb(n)} points restaurés`);
  } catch (e) { info('Ce texte n’est pas une sauvegarde valide'); }
}
async function enFichier() {
  const nom = `carte-gta6-${new Date().toLocaleDateString('sv')}.json`, f = new File([copie()], nom, { type: 'application/json' });
  try {
    if (mobile && navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f] });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = nom; a.click(); }
  } catch (e) { if (e.name !== 'AbortError') info('Échec : utilise « Copier la sauvegarde »'); }
}
async function horsLigne(b) {
  const st = etat.fond, l = [...C.paquets[st]]; let n = 0, rate = 0; b.disabled = true;
  const file = l.slice(), un = async () => { while (file.length) { try { const r = await fetch('carte/' + st + '/' + file.pop() + '.bin'); if (!r.ok) throw 0; await r.arrayBuffer(); } catch (e) { rate++; } b.textContent = `${++n} / ${l.length}`; } };
  await Promise.all([un(), un(), un(), un()]);
  b.disabled = false; b.textContent = rate ? `${rate} morceaux manquants, réessayer` : '✓ Carte disponible hors ligne';
}

/* ---------- événements ---------- */
function regler(l, v) { l.forEach(i => v ? visibles.add(i) : visibles.delete(i)); focus = null; garderTypes(); dessiner(); voletFiltres(); }
function garderTypes() { etat.types = {}; C.types.forEach((t, i) => { etat.types[cleType(i)] = visibles.has(i) ? 1 : 0; }); sauver(); }
const inverse = l => regler(l, !l.every(i => visibles.has(i)));
$('#contenu').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.mode) { etat.mode = d.mode; sauver(); dessiner(); voletFiltres(); }
  else if (d.ouvre) { const i = +d.ouvre; ouverts.has(i) ? ouverts.delete(i) : ouverts.add(i); voletFiltres(); }
  else if (d.cat) inverse(typesDe(+d.cat));
  else if (d.type) inverse([+d.type]);
  else if (d.groupe) inverse(C.cats.flatMap((c, i) => c.g === +d.groupe ? typesDe(i) : []));
  else if (d.pre) { visibles = new Set(C.types.map((t, i) => i).filter(i => { const c = C.cats[C.types[i].c]; return d.pre === 'tout' || d.pre === 'depart' && c.on || d.pre === 'cent' && c.cent; })); regler([], true); }
  else if (d.seul) { const i = +d.seul; isoler(C.cats[i].n, P.filter(o => o.c === i)); }
  else if (d.act === 'fait') basculer(choisi);
  else if (d.act === 'suivant') suivant(choisi);
  else if (d.act === 'suppr') { const id = choisi.id, m = etat.perso.find(p => p.id === id), f = etat.fait[id]; etat.perso = etat.perso.filter(p => p.id !== id); delete etat.fait[id]; sauver(); chargerPerso(); fermer(); info('Repère supprimé', 'Annuler', () => { etat.perso.push(m); if (f) etat.fait[id] = f; sauver(); chargerPerso(); dessiner(); }); }
  else if (d.act === 'creer') {
    const m = { id: 'perso-' + Date.now(), x: +d.x, y: +d.y, nom: $('#p-nom').value.trim() || 'Mon repère', note: $('#p-note').value.trim() };
    etat.perso.push(m); sauver(); chargerPerso(); ouvrir(P.find(o => o.id === m.id));
  }
  else if (d.act === 'fichier') enFichier();
  else if (d.act === 'copier') navigator.clipboard.writeText(copie()).then(() => info('Sauvegarde copiée'), () => { $('#t-import').value = copie(); $('#t-import').select(); info('Copie le texte affiché'); });
  else if (d.act === 'importer') restaurer($('#t-import').value);
  else if (d.act === 'horsligne') horsLigne(b);
  else if (d.act === 'raz') { const av = etat.fait; etat.fait = {}; sauver(); dessiner(); voletSauvegarde(); info('Progression effacée', 'Annuler', () => { etat.fait = av; sauver(); dessiner(); if (onglet === 'reglages') voletSauvegarde(); }); }
});
$('#contenu').addEventListener('change', e => { if (e.target.id === 'f-import' && e.target.files[0]) e.target.files[0].text().then(restaurer); });
$('#fermer').onclick = fermer;
$('#onglets').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; $('#resultats').hidden = true;
  if (!b.dataset.o || b.dataset.o === onglet) return fermer();
  if (choisi) { choisi = null; dessiner(); }
  onglet = b.dataset.o; marquerOnglet(); ({ filtres: voletFiltres, progres: voletProgres, reglages: voletSauvegarde })[onglet]();
};
let tq; $('#q').oninput = () => { clearTimeout(tq); tq = setTimeout(chercher, 120); };
$('#q').onfocus = () => { if ($('#q').value) chercher(); };
$('#q').onkeydown = e => { if (e.key === 'Enter' && trouves.length) $('#resultats .voir')?.click(); if (e.key === 'Escape') $('#resultats').hidden = true; };
$('#q-vide').onclick = () => { $('#q').value = ''; chercher(); $('#q').focus(); };
$('#resultats').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; $('#q').blur(); $('#resultats').hidden = true;
  if (b.dataset.i) ouvrir(trouves[+b.dataset.i], true); else isoler('« ' + $('#q').value.trim() + ' »', trouves);
};
$('#focus').onclick = () => { focus = null; dessiner(); };
carte.on('click', () => { $('#resultats').hidden = true; $('#q').blur(); if (choisi || $('#volet').dataset.o === '') fermer(); });
carte.on('contextmenu', e => {
  if (choisi) { choisi = null; dessiner(); } onglet = ''; marquerOnglet();
  volet(`<h2>Ajouter un repère ici</h2><input class="champ" id="p-nom" placeholder="Nom du repère" aria-label="Nom du repère" maxlength="80"><textarea id="p-note" placeholder="Note (facultatif)" aria-label="Note"></textarea><button class="large fort" data-act="creer" data-x="${e.latlng.lng.toFixed(2)}" data-y="${(-e.latlng.lat).toFixed(2)}">Ajouter le repère</button>`);
});
carte.on('moveend', () => { const c = carte.getCenter(); etat.vue = [+c.lat.toFixed(2), +c.lng.toFixed(2), carte.getZoom()]; sauver(); });
let fond;
function poserFond() {
  document.documentElement.dataset.fond = etat.fond;
  $('meta[name=theme-color]').content = etat.fond === 'jour' ? '#015a90' : '#07182c';
  $('#jour-nuit').setAttribute('aria-label', etat.fond === 'jour' ? 'Passer à la carte de nuit' : 'Passer à la carte de jour');
  if (fond) fond.remove();
  fond = new Fond({ fond: etat.fond, tileSize: 512, minNativeZoom: 1, maxNativeZoom: 6, maxZoom: 8, keepBuffer: 1, bounds: [[-832, 128], [-128, 704]], updateWhenZooming: false }).addTo(carte);
}
$('#jour-nuit').onclick = () => { etat.fond = etat.fond === 'jour' ? 'nuit' : 'jour'; sauver(); poserFond(); if (onglet === 'reglages') voletSauvegarde(); };
const zones = () => { const z = carte.getZoom(); z >= 1 && z <= 4.5 ? etiquettes.addTo(carte) : etiquettes.remove(); };

/* ---------- démarrage ---------- */
Promise.all(['donnees/catalogue.json', 'donnees/points.json', 'carte/liste.json'].map(u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); }))).then(([c, pts, l]) => {
  C = c; C.paquets = { jour: new Set(l.jour.paquets), nuit: new Set(l.nuit.paquets) }; C.mo = { jour: l.jour.mo, nuit: l.nuit.mo };
  C.pinPerso = C.perso;
  C.groupes.push('Mes repères'); C.cats.push({ k: 'perso', n: 'Mes repères', g: C.groupes.length - 1, c: '#fff', p: C.pinPerso, cent: 0, on: 1, coche: 1 }); C.types.push({ n: 'Repère perso', c: C.cats.length - 1 });
  P = pts.map(objet); chargerPerso();
  visibles = new Set(C.types.map((t, i) => i).filter(i => { const s = etat.types && etat.types[cleType(i)]; return s === undefined || s === null ? C.cats[C.types[i].c].on : s; }));
  if (etat.vue) carte.setView([etat.vue[0], etat.vue[1]], etat.vue[2]); else carte.fitBounds([[-776, 176], [-216, 632]], { paddingTopLeft: [0, 60], paddingBottomRight: [0, 50] });
  poserFond();
  for (const [n, x, y] of C.noms) L.marker([-y, x], { interactive: false, icon: L.divIcon({ className: 'zone', iconSize: [0, 0], html: `<span>${esc(n)}</span>` }) }).addTo(etiquettes);
  carte.on('zoomend', zones); zones(); dessiner(); $('#attente').remove();
  planche.onload = dessiner; planche.src = 'donnees/epingles.webp';
}).catch(() => { $('#attente').textContent = 'La carte n’a pas pu se charger. Vérifie ta connexion puis recharge la page.'; });
if (enAppli) navigator.serviceWorker.register('sw.js').catch(() => {});
