// Hlavní skript stránky: karty dinů a bossů, hledání a okna pro úpravy.
import { STATS, shownStats, level, statValue, formatStat, readLibrary, withVariants, variantName } from './stats.js';
import { paint } from './paint.js';

const $ = id => document.getElementById(id);
// Ochrana proti vložení HTML z textů, které zadal uživatel.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const nf = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 2 });
// Kolik kusů materiálu odpovídá 1 polymeru. Ceny jsou v ceníku uložené v polymeru.
const DEFAULT_MATERIALS = [['Polymer', 1], ['Metal', 12], ['Kůže', 9], ['Černé perly', 0.67], ['Střelný prach', 8], ['Stimulanty', 5],
  ['Narkotika', 5], ['Elektronika', 8], ['Gemy', 3.5], ['Mutagen', 0.015], ['Element Exti.', 0.1], ['Element Gen2', 1.45],
  ['Koláče', 0.15], ['Krystal', 6], ['Bílé perly', 8]].map(([name, rate]) => ({ name, rate }));

const selected = new Map(); // id dina → index zvolené varianty
let species, palette, data, isAdmin = false, library = [];
const byId = new Map();

const getJson = async url => {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
};
const css = id => palette[id] ? `rgb(${palette[id].slice(1).join()})` : 'transparent';
const materials = () => data.settings.materials ?? DEFAULT_MATERIALS;
let picked = {}; // id karty → název materiálu, každá karta má vlastní
try { picked = JSON.parse(localStorage.getItem('materialy')) ?? {}; } catch { /* úložiště může být zakázané */ }
const material = id => materials().find(m => m.name === picked[id]) ?? materials()[0];
// Zaokrouhluje se nahoru na celé kusy; toFixed odstraní chyby desetinných čísel.
const convert = (polymer, id) => nf.format(Math.ceil(+(polymer * material(id).rate).toFixed(6)));
const shownIndex = d => d.variants[selected.get(d.id)] ? selected.get(d.id) : 0;
const nameOf = d => d.title || byId.get(d.species).name;

function toast(text, error) {
  const t = $('toast');
  t.textContent = text;
  t.className = 'toast on' + (error ? ' error' : '');
  // popover se zobrazí i nad otevřeným oknem úprav
  if (t.matches(':popover-open')) t.hidePopover();
  t.showPopover();
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), error ? 6000 : 2200);
}

async function save(next) {
  try {
    const r = await fetch('api/cenik', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
  } catch (e) {
    toast(`Neuloženo (${e.message}). Běží server?`, true);
    return false;
  }
  data = next;
  render();
  toast('Uloženo');
  return true;
}

/* ---------- ceník ---------- */

const delta = (now, before) => now === before ? '' : `<span class="delta ${now > before ? 'up' : 'down'}">${now > before ? '+' : '−'}${Math.abs(now - before)}</span>`;

function statsTable(sp, levels, before = levels) {
  const imp = $('imprint').checked ? 1 : 0;
  return `<table class="stats"><thead><tr><th>Stat</th><th>Body</th><th>Hodnota</th></tr></thead>${shownStats(sp).map(s =>
    `<tr${(levels[s.i] || 0) === (before[s.i] || 0) ? '' : ' class="changed"'}><th>${esc(sp.statNames?.[s.i] ?? s.name)}</th>
     <td class="pts">${delta(levels[s.i] || 0, before[s.i] || 0)}${levels[s.i] || 0}</td>
     <td class="val">${formatStat(sp, s.i, statValue(sp, s.i, levels[s.i] || 0, imp, data.settings.statMultipliers))}</td></tr>`).join('')}</table>`;
}

function priceTable(price, id) {
  if (price == null) return '<table class="prices"><tr><th>Cena</th><td>Dohodou</td></tr></table>';
  return `<div class="priceBox"><label class="pay">Platba v <select data-material="${esc(id)}">${materials().map(m =>
    `<option${m === material(id) ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
    <table class="prices"><tr><th>Cena</th><td data-polymer="${+price}">${convert(price, id)}</td></tr></table></div>`;
}

function pickMaterial(select) {
  const id = select.dataset.material, cell = select.closest('.priceBox').querySelector('[data-polymer]');
  picked[id] = select.value;
  try { localStorage.setItem('materialy', JSON.stringify(picked)); } catch { /* jen se nezapamatuje */ }
  cell.textContent = convert(+cell.dataset.polymer, id);
}

/** from = předchozí varianta, proti které se zvýrazní rozdíly */
function card(d, from) {
  const sp = byId.get(d.species), index = shownIndex(d), v = d.variants[index];
  const el = document.createElement('article');
  el.className = 'card';
  const used = v.colors.map((c, i) => sp.regions[i] && palette[c] ? `<span style="background:${css(c)}" title="${esc(`${sp.regions[i]}: ${c} ${palette[c][0]}`)}"></span>` : '').join('');
  el.innerHTML = `
    <div class="scene"><canvas role="img" aria-label="${esc(sp.name)}"></canvas></div>
    <div class="body">
      <div><div class="head"><h2>${esc(nameOf(d))}</h2><span class="lvl">level ${level(v.levels)}</span></div>
      ${d.title ? `<p class="species">${esc(sp.name)}</p>` : ''}</div>
      ${d.variants.length > 1 ? `<div class="variants" role="group" aria-label="Varianta"><span>Varianta</span>${d.variants.map((x, i) =>
        `<button data-variant="${i}" aria-pressed="${i === index}">${esc(x.name)}</button>`).join('')}</div>` : ''}
      ${used ? `<div class="swatches">${used}</div>` : ''}
      ${from ? `<p class="diffNote">${shownStats(sp).some(s => (from.levels[s.i] || 0) !== (v.levels[s.i] || 0)) ? 'Rozdíl proti variantě' : 'Stejné staty jako varianta'} ${esc(from.name)}</p>` : ''}
      ${statsTable(sp, v.levels, from?.levels)}
      ${d.note ? `<p class="note">${esc(d.note)}</p>` : ''}
      ${priceTable(v.price, d.id)}
      ${isAdmin ? '<button class="btn edBtn">Upravit</button>' : ''}
    </div>`;
  paint(el.querySelector('canvas'), sp, v.colors, palette).catch(console.warn);
  el.querySelector('.edBtn')?.addEventListener('click', () => openEditor(d));
  el.querySelectorAll('[data-variant]').forEach(b => b.addEventListener('click', () => {
    if (+b.dataset.variant === index) return;
    selected.set(d.id, +b.dataset.variant);
    const next = card(d, v);
    el.replaceWith(next);
    next.querySelector('[aria-pressed=true]').focus({ preventScroll: true });
  }));
  return el;
}

function bossCard(b) {
  const el = document.createElement('article');
  el.className = 'card';
  el.innerHTML = `
    <div class="scene">${bossImage(b)}</div>
    <div class="body">
      <div><div class="head"><h2>${esc(b.name)}</h2><span class="lvl">${esc(b.map)}</span></div></div>
      ${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}
      ${priceTable(b.price, b.id)}
      ${isAdmin ? '<button class="btn edBtn">Upravit</button>' : ''}
    </div>`;
  el.querySelector('.edBtn')?.addEventListener('click', () => openBossEditor(b));
  return el;
}

// cover = fotka bez průhlednosti, vyplní celou plochu
const bossImage = (b, src = `img/boss/${b.img}`) => b.img ? `<img class="${b.cover ? 'cover' : ''}" src="${esc(src)}" alt="${esc(b.name)}">` : '';

const showsBosses = () => location.hash === '#bossove';

function dinoCards(q) {
  const list = data.dinos.filter(d => byId.has(d.species)
    && `${d.title} ${byId.get(d.species).name}`.toLocaleLowerCase('cs').includes(q));
  const key = {
    name: () => 0,
    level: d => level(d.variants[shownIndex(d)].levels), // level, který je na kartě vidět
    variants: d => d.variants.length,
  }[$('sort').value];
  list.sort((a, b) => key(b) - key(a) || nameOf(a).localeCompare(nameOf(b), 'cs'));
  return list.map(d => card(d));
}

function bossCards(q) {
  const list = data.bosses.filter(b => `${b.name} ${b.map}`.toLocaleLowerCase('cs').includes(q));
  const maps = data.bosses.map(b => b.map);
  list.sort({
    map: (a, b) => maps.indexOf(a.map) - maps.indexOf(b.map), // mapy v pořadí, v jakém byly přidané
    name: (a, b) => a.name.localeCompare(b.name, 'cs'),
    price: (a, b) => (b.price ?? -1) - (a.price ?? -1),
  }[$('sortBoss').value]);
  return list.map(bossCard);
}

function render() {
  const s = data.settings, bosses = showsBosses();
  document.title = $('title').textContent = s.title || 'ARK ceník';
  $('subtitle').textContent = s.subtitle || '';
  $('headline').textContent = bosses ? s.headlineBoss || 'Bossové' : s.headline || 'Dinové na prodej';
  $('contact').textContent = s.contact || '';

  for (const [id, on] of [['tabDinos', !bosses], ['tabBosses', bosses]]) {
    if (on) $(id).setAttribute('aria-current', 'page'); else $(id).removeAttribute('aria-current');
  }
  $('sort').hidden = $('imprintBox').hidden = bosses;
  $('sortBoss').hidden = !bosses;
  $('search').placeholder = bosses ? 'Hledat bosse nebo mapu' : 'Hledat dina';
  $('addBtn').textContent = bosses ? 'Přidat bosse' : 'Přidat dina';

  const q = $('search').value.trim().toLocaleLowerCase('cs');
  const cards = bosses ? bossCards(q) : dinoCards(q);
  $('grid').replaceChildren(...cards);
  $('empty').hidden = cards.length > 0;
  $('empty').textContent = (bosses ? data.bosses : data.dinos).length ? 'Tomuhle hledání nic neodpovídá.'
    : isAdmin ? `Zatím tu nic není. Začni tlačítkem ${$('addBtn').textContent}.` : 'Ceník se připravuje.';
}

/* ---------- úpravy ---------- */

const priceText = price => price == null ? '' : nf.format(price);

// Tisíce se oddělují už při psaní, kurzor se proto vrací podle počtu číslic za ním.
function readPrice(el) {
  const after = el.value.slice(el.selectionStart).replace(/\D/g, '').length;
  const digits = el.value.replace(/,.*/, '').replace(/\D/g, '').slice(0, 12);
  const price = digits ? +digits : null;
  el.value = priceText(price);
  let pos = el.value.length;
  for (let left = after; left > 0 && pos > 0;) if (/\d/.test(el.value[--pos])) left--;
  if (/\s/.test(el.value[pos - 1] ?? '')) pos--; // před mezeru, ať Backspace maže číslici
  el.setSelectionRange(pos, pos);
  return price;
}

// Upravuje se kopie (d), takže Zrušit nic nezmění. Bez parametru orig se zakládá nový din.
function openEditor(orig) {
  const d = structuredClone(orig ?? { id: crypto.randomUUID(), species: '', title: '', note: '',
    variants: [{ name: '', levels: Array(12).fill(0), colors: Array(6).fill(0), price: null }] });
  let v = d.variants[orig ? shownIndex(orig) : 0]; // právě upravovaná varianta
  const form = $('editForm');

  form.innerHTML = `
    <h2>${orig ? 'Upravit dina' : 'Přidat dina'}</h2>
    <div class="lib">
      <label class="field"><span>Vyplnit z knihovny Smart Breedingu (.asb)</span><input type="file" accept=".asb,.json" id="libFile"></label>
      <select id="libPick" aria-label="Din z knihovny" hidden></select>
    </div>
    <div class="variantEdit">
      <div class="variants" id="edVariants" role="group" aria-label="Varianta"></div>
      <div id="edVariantName" class="variantName">
        <label class="field"><span>Název varianty</span><input id="edVName" maxlength="20" placeholder="Např. A"></label>
        <button type="button" class="btn danger" id="delVariant">Odebrat variantu</button></div>
    </div>
    <div class="edit">
      <div>
        <div class="scene"><canvas></canvas></div>
        <p id="edLevel" class="hint"></p>
        <div id="edColors" class="field"></div>
      </div>
      <div>
        <label class="field"><span>Druh</span><input id="edSpecies" list="speciesList" required autocomplete="off" value="${esc(byId.get(d.species)?.name)}"></label>
        <datalist id="speciesList">${species.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist>
        <label class="field"><span>Vlastní název (nepovinné)</span><input id="edTitle" maxlength="60" value="${esc(d.title)}"></label>
        <div><h3>Body ve statech (včetně mutací)</h3><div class="six" id="edStats"></div></div>
        <label class="field"><span>Cena v polymeru</span><input id="edPrice" inputmode="numeric" autocomplete="off" placeholder="Dohodou"></label>
        <p class="hint">Na ostatní materiály se přepočítá sama. Když pole necháš prázdné, ukáže se „Dohodou“.</p>
        <label class="field"><span>Poznámka</span><textarea id="edNote" rows="2" maxlength="500">${esc(d.note)}</textarea></label>
      </div>
    </div>
    <div class="actions">
      ${orig ? '<button type="button" class="btn danger" id="edDelete">Smazat</button>' : ''}
      <button type="button" class="btn" id="edCancel">Zrušit</button>
      <button class="btn primary">Uložit</button>
    </div>`;

  const canvas = form.querySelector('canvas');
  const refresh = () => {
    const sp = byId.get(d.species);
    $('edLevel').textContent = sp ? `Level ${level(v.levels)} po vyklubání` : 'Nejdřív vyber druh.';
    canvas.hidden = !sp;
    if (sp) paint(canvas, sp, v.colors, palette).catch(console.warn);
  };
  const drawFields = () => {
    const sp = byId.get(d.species);
    $('edStats').innerHTML = (sp ? shownStats(sp) : STATS).map(s => `<label class="field"><span>${esc(sp?.statNames?.[s.i] ?? s.name)}</span>
      <input type="number" min="0" max="999" step="1" data-stat="${s.i}" value="${v.levels[s.i] || 0}"></label>`).join('');
    $('edColors').innerHTML = sp ? sp.regions.map((r, i) => r ? `<label class="region">${esc(r)}
      <input type="number" min="0" max="255" step="1" data-color="${i}" value="${v.colors[i] || 0}" title="ID barvy"><i style="background:${css(v.colors[i])}"></i></label>` : '').join('') : '';
    refresh();
  };
  const drawVariants = () => {
    const many = d.variants.length > 1;
    $('edVariants').innerHTML = (many ? '<span>Varianta</span>' + d.variants.map((x, i) =>
      `<button type="button" data-variant="${i}" aria-pressed="${x === v}">${esc(x.name || '?')}</button>`).join('') : '')
      + '<button type="button" class="add" id="addVariant">Přidat variantu</button>';
    $('edVariantName').hidden = !many;
    $('edVName').value = v.name;
  };
  const showVariant = x => { v = x; drawVariants(); drawFields(); $('edPrice').value = priceText(v.price); };
  const drawLibrary = () => {
    const pick = $('libPick'), groups = new Map();
    pick.hidden = !library.length;
    // Má-li din víc variant, nabízí se jen stejný druh.
    library.forEach((c, i) => (d.variants.length < 2 || c.species === d.species) && groups.set(c.species, [...groups.get(c.species) ?? [], [c, i]]));
    pick.innerHTML = '<option value="">Vyber dina z knihovny</option>' + [...groups].map(([id, list]) => [byId.get(id).name, list])
      .sort((a, b) => a[0].localeCompare(b[0], 'cs')).map(([n, list]) => `<optgroup label="${esc(n)}">${list
        .sort((a, b) => level(b[0].levels) - level(a[0].levels))
        .map(([c, i]) => `<option value="${i}">${esc(`${n}: ${c.name}, level ${level(c.levels)}, HP ${c.levels[0]}, DMG ${c.levels[8]}`)}</option>`).join('')}</optgroup>`).join('');
  };

  $('libFile').onchange = async e => {
    try {
      library = readLibrary(JSON.parse((await e.target.files[0].text()).replace(/^\uFEFF/, '')), byId);
      drawLibrary();
      toast(library.length ? `Načteno ${library.length} dinů` : 'V knihovně není žádný známý din', !library.length);
    } catch (err) { toast('Knihovnu nejde načíst: ' + err.message, true); }
  };
  $('libPick').onchange = e => {
    const c = library[e.target.value];
    if (!c) return;
    d.species = c.species;
    Object.assign(v, { name: variantName(c.name) || v.name, levels: [...c.levels], colors: [...c.colors] });
    drawVariants();
    $('edSpecies').value = byId.get(c.species).name;
    $('edSpecies').setCustomValidity('');
    drawFields();
  };
  $('edSpecies').oninput = e => {
    const sp = species.find(s => s.name.toLowerCase() === e.target.value.trim().toLowerCase());
    e.target.setCustomValidity(sp ? '' : 'Vyber druh ze seznamu.');
    if ((sp?.id ?? '') !== d.species) { d.species = sp?.id ?? ''; drawFields(); }
  };
  $('edVariants').onclick = e => {
    if (e.target.id === 'addVariant') {
      if (!v.name && d.variants.length === 1) v.name = 'A';
      const free = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(l => !d.variants.some(x => x.name === l)) ?? '';
      const copy = { ...structuredClone(v), name: free };
      d.variants.push(copy);
      showVariant(copy);
      drawLibrary();
    } else if (e.target.dataset.variant) showVariant(d.variants[e.target.dataset.variant]);
  };
  $('edVName').oninput = e => {
    v.name = e.target.value.trim();
    $('edVariants').querySelector('[aria-pressed=true]').textContent = v.name || '?';
  };
  $('delVariant').onclick = () => {
    d.variants.splice(d.variants.indexOf(v), 1);
    showVariant(d.variants[0]);
    drawLibrary();
  };
  $('edStats').oninput = e => { v.levels[e.target.dataset.stat] = Math.max(0, Math.trunc(+e.target.value) || 0); refresh(); };
  $('edColors').oninput = e => {
    v.colors[e.target.dataset.color] = +e.target.value || 0;
    e.target.nextElementSibling.style.background = css(+e.target.value);
    refresh();
  };
  $('edPrice').oninput = e => { v.price = readPrice(e.target); };
  $('edCancel').onclick = () => $('editor').close();
  if (orig) $('edDelete').onclick = async () => {
    if (confirm(`Smazat ${nameOf(orig)} z ceníku?`) && await save({ ...data, dinos: data.dinos.filter(x => x.id !== d.id) })) $('editor').close();
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const sp = byId.get(d.species);
    const names = d.variants.map(x => x.name);
    if (names.length > 1 && (names.includes('') || new Set(names).size < names.length)) return toast('Každá varianta potřebuje vlastní název.', true);
    const shown = new Set(shownStats(sp).map(s => s.i));
    Object.assign(d, {
      species: sp.id, title: $('edTitle').value.trim(), note: $('edNote').value.trim(),
      variants: d.variants.map(x => ({
        ...x,
        levels: x.levels.map((n, i) => shown.has(i) || i === 9 ? n : 0), // body schované pro tento druh nesmí tajně zvedat level
      })).sort((a, b) => a.name.localeCompare(b.name, 'cs')), // A je vždy první
    });
    selected.set(d.id, d.variants.findIndex(x => x.name === v.name));
    if (await save({ ...data, dinos: orig ? data.dinos.map(x => x.id === d.id ? d : x) : [...data.dinos, d] })) $('editor').close();
  };

  showVariant(v);
  drawLibrary();
  if (!orig) $('edSpecies').setCustomValidity('Vyber druh ze seznamu.');
  $('editor').showModal();
}

function openBossEditor(orig) {
  const b = structuredClone(orig ?? { id: crypto.randomUUID(), name: '', map: '', price: null, note: '', img: '', cover: false });
  let upload = null; // nový obrázek, odešle se až při uložení
  $('editForm').innerHTML = `
    <h2>${orig ? 'Upravit bosse' : 'Přidat bosse'}</h2>
    <div class="edit">
      <div>
        <div class="scene" id="bossScene">${bossImage(b)}</div>
        <label class="field"><span>Obrázek</span><input type="file" accept="image/*" id="bossFile"></label>
        <button type="button" class="btn" id="bossNoImg">Odebrat obrázek</button>
      </div>
      <div>
        <label class="field"><span>Název</span><input id="bossName" required maxlength="60" autocomplete="off" value="${esc(b.name)}"></label>
        <label class="field"><span>Mapa</span><input id="bossMap" list="mapList" maxlength="40" autocomplete="off" value="${esc(b.map)}"></label>
        <datalist id="mapList">${[...new Set(data.bosses.map(x => x.map))].map(m => `<option value="${esc(m)}">`).join('')}</datalist>
        <label class="field"><span>Cena v polymeru</span><input id="edPrice" inputmode="numeric" autocomplete="off" placeholder="Dohodou" value="${priceText(b.price)}"></label>
        <p class="hint">Na ostatní materiály se přepočítá sama. Když pole necháš prázdné, ukáže se „Dohodou“.</p>
        <label class="field"><span>Poznámka</span><textarea id="edNote" rows="3" maxlength="500">${esc(b.note)}</textarea></label>
      </div>
    </div>
    <div class="actions">
      ${orig ? '<button type="button" class="btn danger" id="edDelete">Smazat</button>' : ''}
      <button type="button" class="btn" id="edCancel">Zrušit</button>
      <button class="btn primary">Uložit</button>
    </div>`;

  const setImage = (img, cover, src) => {
    Object.assign(b, { img, cover });
    $('bossScene').innerHTML = bossImage(b, src);
    $('bossNoImg').hidden = !img;
  };
  $('bossNoImg').hidden = !b.img;
  $('bossNoImg').onclick = () => { upload = null; $('bossFile').value = ''; setImage('', false); };
  $('bossFile').onchange = async e => {
    if (!e.target.files[0]) return;
    try {
      const { blob, cover } = await shrinkImage(e.target.files[0]);
      upload = blob;
      setImage('nový', cover, URL.createObjectURL(blob));
    } catch { toast('Tenhle obrázek nejde načíst.', true); }
  };
  $('edPrice').oninput = e => { b.price = readPrice(e.target); };
  $('edCancel').onclick = () => $('editor').close();
  if (orig) $('edDelete').onclick = async () => {
    if (confirm(`Smazat ${orig.name} z ceníku?`) && await save({ ...data, bosses: data.bosses.filter(x => x.id !== b.id) })) $('editor').close();
  };
  $('editForm').onsubmit = async e => {
    e.preventDefault();
    Object.assign(b, { name: $('bossName').value.trim(), map: $('bossMap').value.trim(), note: $('edNote').value.trim() });
    if (!b.name) return toast('Vyplň název bosse.', true);
    if (upload) {
      try {
        const r = await fetch('api/obrazek', { method: 'PUT', body: upload });
        if (!r.ok) throw new Error((await r.json()).error);
        b.img = (await r.json()).img;
        upload = null;
      } catch (err) { return toast(`Obrázek se nenahrál (${err.message}).`, true); }
    }
    if (await save({ ...data, bosses: orig ? data.bosses.map(x => x.id === b.id ? b : x) : [...data.bosses, b] })) $('editor').close();
  };
  $('editor').showModal();
}

/** Zmenší obrázek na nejvýš 800 px, převede ho na WebP a zjistí, jestli má průhledné pozadí. */
async function shrinkImage(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const ctx = c.getContext('2d');
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const cover = ctx.getImageData(0, 0, c.width, c.height).data.every((x, i) => i % 4 < 3 || x > 250);
  return { cover, blob: await new Promise((ok, fail) => c.toBlob(b => b ? ok(b) : fail(new Error('WebP')), 'image/webp', 0.88)) };
}

function openSettings() {
  const s = data.settings;
  $('settingsForm').innerHTML = `<h2>Nastavení</h2>
    <label class="field"><span>Název ceníku</span><input name="title" maxlength="80" value="${esc(s.title)}"></label>
    <label class="field"><span>Nadpis u dinů</span><input name="headline" maxlength="80" placeholder="Dinové na prodej" value="${esc(s.headline)}"></label>
    <label class="field"><span>Nadpis u bossů</span><input name="headlineBoss" maxlength="80" placeholder="Bossové" value="${esc(s.headlineBoss)}"></label>
    <label class="field"><span>Popis pod nadpisem</span><textarea name="subtitle" rows="2">${esc(s.subtitle)}</textarea></label>
    <label class="field"><span>Kontakt (Discord, jméno ve hře)</span><input name="contact" value="${esc(s.contact)}"></label>
    <div class="actions"><button type="button" class="btn" id="setCancel">Zrušit</button><button class="btn primary">Uložit</button></div>`;
  $('setCancel').onclick = () => $('settings').close();
  $('settingsForm').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries([...new FormData(e.target)].map(([k, v]) => [k, v.trim()]));
    if (await save({ ...data, settings: { ...s, ...f } })) $('settings').close();
  };
  $('settings').showModal();
}

async function openConverter() {
  let hasPassword;
  try { ({ hasPassword } = await getJson('api/prevodnik')); }
  catch { return toast('Převodník nejde otevřít. Zavři okno serveru a spusť znovu start.bat.', true); }
  $('converterForm').innerHTML = `<h2>Upravit převodník</h2>
    <div><p class="hint">Kolik kusů odpovídá 1 polymeru.</p><div id="matRows"></div>
      <button type="button" class="btn" id="addMaterial">Přidat materiál</button></div>
    <label class="field"><span>${hasPassword ? 'Heslo' : 'Zvol si heslo (aspoň 4 znaky)'}</span>
      <input type="password" id="matPass" required ${hasPassword ? '' : 'minlength="4" '}maxlength="200" autocomplete="${hasPassword ? 'current' : 'new'}-password"></label>
    ${hasPassword ? '' : '<label class="field"><span>Heslo znovu</span><input type="password" id="matPass2" required maxlength="200" autocomplete="new-password"></label>'}
    <p class="formError" id="matError" role="alert"></p>
    <div class="actions"><button type="button" class="btn" id="matCancel">Zrušit</button><button class="btn primary">Uložit</button></div>`;
  const addRow = m => $('matRows').insertAdjacentHTML('beforeend', `<div class="matRow">
    <input data-m="name" required maxlength="40" placeholder="Materiál" aria-label="Materiál" value="${esc(m.name)}">
    <input data-m="rate" required type="number" min="0.000001" step="any" placeholder="Za 1 polymer" aria-label="Kusů za 1 polymer" value="${m.rate}">
    <button type="button" class="btn">Odebrat</button></div>`);
  materials().forEach(addRow);
  $('addMaterial').onclick = () => { addRow({ name: '', rate: '' }); $('matRows').lastElementChild.querySelector('input').focus(); };
  $('matRows').onclick = e => { if (e.target.tagName === 'BUTTON') e.target.parentElement.remove(); };
  $('matCancel').onclick = () => $('converter').close();
  $('converterForm').onsubmit = async e => {
    e.preventDefault();
    const fail = text => { $('matError').textContent = text; };
    fail('');
    const list = [...$('matRows').children].map(row => ({
      name: row.querySelector('[data-m=name]').value.trim(), rate: +row.querySelector('[data-m=rate]').value }));
    if (!list.length || list.some(m => !m.name) || new Set(list.map(m => m.name)).size !== list.length)
      return fail('Převodník potřebuje aspoň jeden materiál a každý s jiným názvem.');
    if (!hasPassword && $('matPass').value !== $('matPass2').value) return fail('Hesla se neshodují.');
    try {
      const r = await fetch('api/prevodnik', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('matPass').value, materials: list }) });
      if (!r.ok) return fail((await r.json()).error);
    } catch { return fail('Neuloženo. Běží server?'); }
    data = { ...data, settings: { ...data.settings, materials: list } };
    render();
    $('converter').close();
    toast('Uloženo');
  };
  $('converter').showModal();
}

/* ---------- start ---------- */

try {
  const db = await getJson('data/species.json');
  species = db.species;
  palette = db.colors;
  // Hra má pro stejného dina několik blueprintů, proto aliases.
  for (const s of species) for (const id of [s.id, ...s.aliases ?? []]) byId.set(id, s);
  // Úpravy fungují jen přes lokální server, zveřejněný web je pouze pro čtení.
  if (LOCAL) data = await getJson('api/cenik').then(d => (isAdmin = true, d)).catch(() => null);
  data ??= await getJson('data/cenik.json');
  data.dinos = data.dinos.map(withVariants);
  data.bosses ??= [];
  $('admin').hidden = !isAdmin;
  $('grid').addEventListener('change', e => { if (e.target.matches('[data-material]')) pickMaterial(e.target); });
  $('addBtn').onclick = () => showsBosses() ? openBossEditor() : openEditor();
  addEventListener('hashchange', () => { $('search').value = ''; render(); });
  $('settingsBtn').onclick = openSettings;
  $('converterBtn').onclick = openConverter;
  for (const id of ['search', 'sort', 'sortBoss', 'imprint']) $(id).addEventListener('input', render);
  render();
} catch (e) {
  console.error(e);
  $('empty').hidden = false;
  $('empty').textContent = 'Ceník se nepodařilo načíst. Spusť ho přes start.bat, ne přímo otevřením souboru.';
}
