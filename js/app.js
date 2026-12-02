import * as S from './store.js';
import { parseLines, keyOf, fmtIngredient, fmtNum, unitLabel, AISLES, aisleName, aisleEmoji, FOOD_EMOJI } from './ingredients.js';
import { ICONS } from './icons.js';
import { mascotSVG, randomLine } from './mascot.js';
import * as Sync from './sync.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many) => (n > 1 ? many : one);
const up = (t) => { t = String(t ?? ''); return t.charAt(0).toUpperCase() + t.slice(1); };
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const ui = { tab: 'week', ws: S.weekStart(S.today()), bubble: null, recipeQ: '', fridgeQ: '' };
const view = $('#view');

// ====================== Rendu principal ======================
function render() {
  if (ui.tab === 'week') view.innerHTML = weekView();
  else if (ui.tab === 'recipes') view.innerHTML = recipesView();
  else if (ui.tab === 'shop') view.innerHTML = shopView();
  else view.innerHTML = fridgeView();
  document.querySelectorAll('.tab').forEach((t) => {
    if (t.dataset.tab === ui.tab) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  const left = S.shoppingList(ui.ws).list.filter((i) => !i.checked).length;
  const badge = $('.tab[data-tab="shop"] .badge');
  badge.textContent = left;
  badge.hidden = !left;
  const p = $('.progress i');
  if (p) p.style.setProperty('--p', p.dataset.p + '%');
}

function commit(msg, undoable = true) {
  S.save();
  ui.bubble = null;
  render();
  if (sheet) sheet.refresh();
  if (msg) toast(msg, undoable);
}

const weekNav = () => {
  const cur = S.weekStart(S.today());
  return `<div class="weeknav">
    <span class="range">${S.weekLabel(ui.ws)}</span>
    ${ui.ws !== cur ? '<button class="linkbtn" data-act="week-today">Cette semaine</button>' : ''}
    <button class="iconbtn" data-act="week-prev" aria-label="Semaine précédente">${ICONS.left}</button>
    <button class="iconbtn" data-act="week-next" aria-label="Semaine suivante">${ICONS.right}</button>
  </div>`;
};

// ---------------------- Semaine ----------------------
function mascotState() {
  const tray = S.trayBatches(ui.ws);
  const old = tray.find((b) => !b.meal.frozen && S.dayDiff(b.meal.date, S.today()) > S.state.settings.leftoverDays && b.meal.date <= S.today());
  const left = tray.reduce((n, b) => n + b.remaining, 0);
  const planned = S.plannedDays(ui.ws);
  const t = S.today();
  const inWeek = t >= ui.ws && t <= S.addDays(ui.ws, 6);
  if (!S.state.recipes.length && !S.state.meals.length) return ['hungry', 'Salut, moi c’est Gamelle ! Ajoute une première recette dans l’onglet Recettes, et on remplit la semaine ensemble.'];
  if (old) return ['worried', `Tes restes de ${old.recipe.name.toLowerCase()} commencent à faire la tête. On les mange vite ?`];
  if (S.weekComplete(ui.ws)) {
    const n = S.streak();
    return ['party', n > 1 ? `Semaine bouclée, et ça fait ${n} d’affilée. Chef, oui chef !` : 'Semaine bouclée. Chef, oui chef !'];
  }
  if (left) return ['wink', `Il reste ${left} ${plural(left, 'portion', 'portions')} de restes. On en fait quoi ?`];
  if (!planned) return ['hungry', 'Semaine toute vide… J’ai l’estomac dans les talons.'];
  if (inWeek && !S.mealsOn(t).length) return ['hungry', 'Rien de prévu aujourd’hui ? Je dis ça, je dis rien.'];
  return ['happy', `${planned} jours sur 7 de prévus. On continue ?`];
}

function weekView() {
  const [mood, line] = mascotState();
  const tray = S.trayBatches(ui.ws);
  const streak = S.streak();
  const saved = S.savedPortions();
  const t = S.today();
  return `<div class="screen">
    <div class="head"><h1>Ma semaine</h1><button class="iconbtn" data-act="settings" aria-label="Réglages">${ICONS.gear}</button></div>
    ${weekNav()}
    ${syncBanner()}
    <div class="mascot-row">
      <button class="mascot-btn" data-act="mascot" aria-label="Parler à Gamelle">${mascotSVG(ui.bubble ? 'wink' : mood)}</button>
      <p class="bubble" aria-live="polite">${esc(ui.bubble || line)}</p>
    </div>
    ${streak || saved ? `<div class="stats">
      ${streak ? `<span class="stat">${ICONS.fire}${streak} ${plural(streak, 'semaine bouclée', 'semaines bouclées d’affilée')}</span>` : ''}
      ${saved ? `<span class="stat">${ICONS.leftovers}${saved} ${plural(saved, 'portion sauvée', 'portions sauvées')}</span>` : ''}
    </div>` : ''}
    ${tray.length ? `<section class="tray"><h2>Restes à placer</h2><div class="tray-list">
      ${tray.map((b) => {
        const days = S.dayDiff(b.meal.date, t);
        const old = !b.meal.frozen && days > S.state.settings.leftoverDays;
        return `<button class="lchip ${old ? 'old' : ''}" data-act="place" data-id="${b.meal.id}">
          <span class="emo">${b.recipe.emoji}</span>
          <div><b>${esc(b.recipe.name)} × ${b.remaining}</b>
          <span>${b.meal.frozen ? 'Au congélo' : old ? `Cuisiné il y a ${days} jours` : 'Cuisiné ' + S.dayName(b.meal.date)}</span></div>
        </button>`;
      }).join('')}
    </div></section>` : ''}
    <div class="days">${S.weekDays(ui.ws).map(dayBlock).join('')}</div>
  </div>`;
}

function dayBlock(d) {
  const t = S.today();
  const meals = S.mealsOn(d);
  return `<section class="day ${d < t ? 'past' : ''}">
    <div class="day-head"><h2>${S.cap(S.dayName(d))}</h2><span class="date">${S.dayNum(d)} ${S.monthName(d)}</span>${d === t ? '<span class="today-tag">Aujourd’hui</span>' : ''}</div>
    ${meals.length ? `<div class="meals">${meals.map(mealTile).join('')}</div>` : ''}
    <button class="addmeal" data-act="add" data-date="${d}">${ICONS.plus}Ajouter un repas</button>
  </section>`;
}

function mealTile(m) {
  let emo = '🍽️', name = '', meta = '', warn = false, cls = '';
  if (m.kind === 'recipe') {
    const r = S.recipeById(m.recipeId);
    emo = r?.emoji || '🍽️'; name = r?.name || 'Recette supprimée';
    const b = S.batch(m);
    if (m.frozen && b.produced) meta = '❄️ ';
    if (b.remaining) meta += `+${b.remaining} ${plural(b.remaining, 'reste', 'restes')}`;
    else if (b.produced) meta += 'Restes placés';
  } else if (m.kind === 'leftover') {
    const st = S.leftoverStatus(m);
    const r = st.src && S.recipeById(st.src.recipeId);
    emo = r?.emoji || '🍽️'; name = 'Restes de ' + (r ? r.name.charAt(0).toLowerCase() + r.name.slice(1) : '…');
    if (st.kind === 'old') { meta = `${st.days} jours`; warn = true; }
    else if (st.kind === 'early') { meta = 'Pas encore cuisiné'; warn = true; }
    else if (st.kind === 'ok') meta = st.days === 0 ? 'Du jour' : 'Du ' + S.dayName(st.src.date);
  } else {
    emo = ICONS.scooter; name = m.note || 'Je commande'; cls = 'takeout';
  }
  return `<button class="meal ${cls}" data-act="meal" data-id="${m.id}">
    <span class="emo">${emo}</span>
    <span><span class="slot">${esc(m.slot)}</span><span class="name">${esc(name)}</span></span>
    <span class="meta ${warn ? 'warn' : ''}">${warn ? '⚠︎ ' : ''}${esc(meta)}</span>
  </button>`;
}

// ---------------------- Recettes ----------------------
function sortedRecipes(q = '') {
  const k = keyOf(q);
  return S.state.recipes
    .filter((r) => !k || keyOf(r.name).includes(k) || r.ingredients.some((i) => keyOf(i.name).includes(k)))
    .sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || a.name.localeCompare(b.name, 'fr'));
}

function recipesView() {
  const n = S.state.recipes.length;
  if (!n) {
    return `<div class="screen"><div class="head"><h1>Recettes</h1></div>
      <div class="empty">${mascotSVG('hungry')}
        <h2>Ton carnet est tout neuf</h2>
        <p>Ajoute une première recette, même un simple plat de pâtes. Je m’occupe des courses et des restes.</p>
        <button class="btn primary" data-act="recipe-new">${ICONS.plus}Nouvelle recette</button>
      </div></div>`;
  }
  return `<div class="screen">
    <div class="head"><h1>Recettes</h1><button class="iconbtn" data-act="recipe-new" aria-label="Nouvelle recette">${ICONS.plus}</button></div>
    <p class="sub">${n} ${plural(n, 'recette', 'recettes')} dans ton carnet</p>
    <label class="search">${ICONS.search}<span class="sr">Chercher une recette</span>
      <input class="input" type="search" data-input="recipe-q" placeholder="Chercher : poulet, gratin…" value="${esc(ui.recipeQ)}" autocomplete="off"></label>
    <div class="list" id="recipe-list">${recipeRows()}</div>
  </div>`;
}

function recipeRows() {
  const list = sortedRecipes(ui.recipeQ);
  if (!list.length) return '<p class="hint pad">Aucune recette ne correspond.</p>';
  return list.map((r) => `<div class="item">
    <span class="emo" aria-hidden="true">${r.emoji}</span>
    <button class="txt" data-act="recipe" data-id="${r.id}"><b>${esc(r.name)}</b><span>${r.portions} ${plural(r.portions, 'portion', 'portions')}, ${r.ingredients.length} ${plural(r.ingredients.length, 'ingrédient', 'ingrédients')}</span></button>
    <button class="fav ${r.fav ? 'on' : ''}" data-act="fav" data-id="${r.id}" aria-pressed="${!!r.fav}" aria-label="Favori">${r.fav ? ICONS.heartFull : ICONS.heart}</button>
  </div>`).join('');
}

// ---------------------- Courses ----------------------
function shopView() {
  const { list, pantry } = S.shoppingList(ui.ws);
  const done = list.filter((i) => i.checked).length;
  const pct = list.length ? Math.round((done / list.length) * 100) : 0;
  const byAisle = AISLES.map(([id, name, e]) => [id, name, e, list.filter((i) => i.aisle === id)]).filter((a) => a[3].length);
  const body = list.length
    ? `<div class="progress"><i data-p="${pct}"></i></div>
       <p class="sub">${done} sur ${list.length} dans le panier</p>
       ${byAisle.map(([, name, e, items]) => `<section class="aisle"><h2><span class="e">${e}</span>${name}</h2><div class="list">
         ${items.sort((a, b) => a.checked - b.checked || a.name.localeCompare(b.name, 'fr')).map(shopRow).join('')}
       </div></section>`).join('')}`
    : `<div class="empty">${mascotSVG('hungry')}<h2>Rien à acheter pour l’instant</h2>
       <p>Planifie des recettes cette semaine : la liste se remplit toute seule.</p>
       <button class="btn" data-act="tab" data-tab="week">Voir la semaine</button></div>`;
  return `<div class="screen">
    <div class="head"><h1>Courses</h1>
      ${list.length ? `<button class="iconbtn" data-act="shop-share" aria-label="Envoyer la liste">${ICONS.share}</button>` : ''}</div>
    ${weekNav()}
    ${body}
    <form class="addrow" data-form="shop-add">
      <label class="sr" for="extra">Ajouter un article</label>
      <input class="input" id="extra" name="extra" placeholder="Ajouter : café, éponges…" autocomplete="off" enterkeyhint="done">
      <button class="btn" type="submit" aria-label="Ajouter">${ICONS.plus}</button>
    </form>
    ${pantry.length ? `<div class="pantry"><p>Au placard, donc pas sur la liste. Touche pour l’ajouter quand même cette semaine.</p>
      <div class="chips">${pantry.map((p) => `<button class="chip" data-act="shop-force" data-key="${esc(p.key)}">${esc(up(p.name))}</button>`).join('')}</div></div>` : ''}
    ${done ? '<div class="actions"><button class="btn ghost" data-act="shop-reset">Tout décocher</button></div>' : ''}
  </div>`;
}

function shopRow(i) {
  return `<div class="shop-row ${i.checked ? 'done' : ''}">
    <button class="tick" data-act="shop-toggle" data-id="${esc(i.id)}" aria-pressed="${i.checked}">
      <span class="box">${i.checked ? ICONS.check : ''}</span>
      <span class="txt"><b>${esc(up(i.name))}</b>${i.from ? `<span>${esc(i.from)}</span>` : ''}</span>
      <span class="qty">${esc(i.qty)}</span>
    </button>
    <button class="more" data-act="shop-more" data-id="${esc(i.id)}" aria-label="Options pour ${esc(up(i.name))}">${ICONS.edit}</button>
  </div>`;
}

// ---------------------- Frigo ----------------------
function fridgeIngredients() {
  const map = S.knownIngredients();
  return [...map.entries()].filter(([k]) => !S.isPantry(k)).sort((a, b) => a[1].localeCompare(b[1], 'fr'));
}

function fridgeView() {
  if (!S.state.recipes.length) {
    return `<div class="screen"><div class="head"><h1>Mon frigo</h1></div>
      <div class="empty">${mascotSVG('hungry')}<h2>Je ne connais encore aucun ingrédient</h2>
      <p>Ajoute quelques recettes : je saurai ensuite quoi te proposer avec ce que tu as.</p>
      <button class="btn primary" data-act="recipe-new">${ICONS.plus}Nouvelle recette</button></div></div>`;
  }
  const any = Object.keys(S.state.fridge).length;
  return `<div class="screen">
    <div class="head"><h1>Mon frigo</h1>${any ? '<button class="linkbtn" data-act="fridge-clear">Tout décocher</button>' : ''}</div>
    <p class="sub">Coche ce que tu as sous la main, je te dis quoi cuisiner avec tes recettes.</p>
    <label class="search">${ICONS.search}<span class="sr">Chercher un ingrédient</span>
      <input class="input" type="search" data-input="fridge-q" placeholder="Chercher un ingrédient" value="${esc(ui.fridgeQ)}" autocomplete="off"></label>
    <div class="chips fridge-chips" id="fridge-chips">${fridgeChips()}</div>
    <h2 class="sec-title">Tu peux cuisiner</h2>
    <div id="fridge-results">${fridgeResults()}</div>
  </div>`;
}

function fridgeChips() {
  const k = keyOf(ui.fridgeQ);
  return fridgeIngredients().filter(([key]) => !k || key.includes(k))
    .map(([key, name]) => `<button class="chip" data-act="fridge-toggle" data-key="${esc(key)}" aria-pressed="${!!S.state.fridge[key]}">${esc(up(name))}</button>`).join('')
    || '<p class="hint">Aucun ingrédient ne correspond.</p>';
}

function fridgeResults() {
  const have = S.state.fridge;
  if (!Object.keys(have).length) return '<p class="hint">Coche au moins un ingrédient pour voir les idées.</p>';
  const res = S.state.recipes.map((r) => {
    const keys = [...new Set(r.ingredients.map((i) => keyOf(i.name)))].filter((k) => !S.isPantry(k));
    const got = keys.filter((k) => have[k]);
    const missing = r.ingredients.filter((i) => { const k = keyOf(i.name); return !S.isPantry(k) && !have[k]; }).map((i) => i.name);
    return { r, total: keys.length, got: got.length, missing: [...new Set(missing)] };
  }).filter((x) => x.got > 0).sort((a, b) => b.got / b.total - a.got / a.total || b.got - a.got || (b.r.fav ? 1 : 0) - (a.r.fav ? 1 : 0));
  if (!res.length) return '<p class="hint">Aucune de tes recettes n’utilise ces ingrédients. Courage, la prochaine sera la bonne.</p>';
  return `<div class="list">${res.map((x) => `<div class="item">
    <span class="emo" aria-hidden="true">${x.r.emoji}</span>
    <button class="txt" data-act="recipe" data-id="${x.r.id}"><b>${esc(x.r.name)}</b>
      <span class="match">${x.got === x.total ? 'Tu as tout !' : `${x.got} ${plural(x.got, 'ingrédient', 'ingrédients')} sur ${x.total}`}</span>
      ${x.missing.length ? `<span class="miss">Il manque : ${esc(x.missing.join(', ').toLowerCase())}</span>` : ''}</button>
  </div>`).join('')}</div>`;
}

// ====================== Feuilles (fenêtres du bas) ======================
let sheet = null;

function openSheet(build, ctx = {}) {
  closeSheet(true);
  const back = document.createElement('div');
  back.className = 'backdrop';
  back.dataset.act = 'sheet-close';
  const el = document.createElement('div');
  el.className = 'sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  document.body.append(back, el);
  sheet = { el, back, build, ctx, refresh() {
    const body = $('.sheet-body', el);
    const top = body ? body.scrollTop : 0;
    const { title, body: html, foot } = build(ctx);
    el.innerHTML = `<div class="grabber"></div>
      <div class="sheet-head"><h2 id="sheet-title">${title}</h2><button class="iconbtn" data-act="sheet-close" aria-label="Fermer">${ICONS.close}</button></div>
      <div class="sheet-body">${html}</div>${foot ? `<div class="sheet-foot">${foot}</div>` : ''}`;
    el.setAttribute('aria-labelledby', 'sheet-title');
    $('.sheet-body', el).scrollTop = top;
  } };
  sheet.refresh();
  $('#toast').classList.add('top');
  document.body.style.overflow = 'hidden';
  return sheet;
}

function closeSheet(silent) {
  if (!sheet) return;
  sheet.el.remove(); sheet.back.remove();
  sheet = null;
  $('#toast').classList.remove('top');
  document.body.style.overflow = '';
  if (!silent) render();
}

const stepper = (label, value, field, act = 'step') => `<div class="stepper"><span class="lbl">${label}</span><div class="ctl">
  <button data-act="${act}" data-field="${field}" data-d="-1" aria-label="Moins">${ICONS.minus}</button>
  <output aria-live="polite">${value}</output>
  <button data-act="${act}" data-field="${field}" data-d="1" aria-label="Plus">${ICONS.plus}</button></div></div>`;

const SLOT_SHORT = { 'Petit-déjeuner': 'Petit-déj' };

function dayPicker(ctx) {
  const ws = S.weekStart(ctx.date);
  return `<div class="field"><span>Quel jour ?</span>
    <div class="weeknav"><span class="range">${S.weekLabel(ws)}</span>
      <button class="iconbtn" data-act="pick-week" data-d="-7" aria-label="Semaine précédente">${ICONS.left}</button>
      <button class="iconbtn" data-act="pick-week" data-d="7" aria-label="Semaine suivante">${ICONS.right}</button></div>
    <div class="daygrid">${S.weekDays(ws).map((d) => `<button class="chip day-chip" data-act="pick-day" data-date="${d}" aria-pressed="${d === ctx.date}">${S.cap(S.dayName(d).slice(0, 3))}<small>${S.dayNum(d)}</small></button>`).join('')}</div></div>`;
}

function slotPicker(ctx) {
  const custom = !S.SLOTS.includes(ctx.slot);
  return `<div class="field"><span>Quel repas ?</span><div class="chips">
    ${S.SLOTS.map((s) => `<button class="chip" data-act="pick-slot" data-slot="${s}" aria-pressed="${ctx.slot === s}">${SLOT_SHORT[s] || s}</button>`).join('')}
    <button class="chip" data-act="pick-slot" data-slot="" aria-pressed="${custom}">Autre…</button></div>
    ${custom ? `<input class="input gaptop" data-input="custom-slot" placeholder="Brunch, en-cas de minuit…" value="${esc(ctx.slot)}" maxlength="30">` : ''}</div>`;
}

function defaultSlot(date) {
  const used = S.mealsOn(date).map((m) => m.slot);
  if (!used.includes('Déjeuner')) return 'Déjeuner';
  if (!used.includes('Dîner')) return 'Dîner';
  return 'Dîner';
}

// ---------------------- Ajouter un repas ----------------------
function openAdd(opts) {
  const date = opts.date || defaultDate();
  const ctx = {
    date, slot: opts.slot || defaultSlot(date), kind: opts.kind || 'recipe',
    recipeId: opts.recipeId || null, cook: null, eaters: S.state.settings.people,
    sourceId: opts.sourceId || null, note: '', q: '', editId: opts.editId || null, error: '',
  };
  if (ctx.recipeId) ctx.cook = S.recipeById(ctx.recipeId)?.portions || 1;
  if (ctx.kind === 'leftover') ctx.eaters = 1;
  openSheet(addSheet, ctx);
}

function defaultDate() {
  const t = S.today();
  return t >= ui.ws && t <= S.addDays(ui.ws, 6) ? t : ui.ws;
}

function addSheet(c) {
  const kinds = [['recipe', 'Recette'], ['leftover', 'Restes'], ['takeout', 'Je commande']];
  let main = '';
  if (c.kind === 'recipe') main = addRecipePart(c);
  else if (c.kind === 'leftover') main = addLeftoverPart(c);
  else main = `<div class="field"><span>Ce soir, quelqu’un d’autre cuisine.</span>
      <input class="input" data-input="note" placeholder="Pizza, sushis, chez maman…" value="${esc(c.note)}" maxlength="40"></div>
      <p class="hint">Rien ne s’ajoute à la liste de courses pour ce repas.</p>`;
  return {
    title: c.editId ? 'Changer le repas' : c.kind === 'leftover' && c.sourceId ? 'Placer des restes' : 'Ajouter un repas',
    body: `${dayPicker(c)}${slotPicker(c)}
      <div class="field"><span>Au menu</span><div class="seg" role="group">${kinds.map(([k, l]) => `<button data-act="pick-kind" data-kind="${k}" aria-pressed="${c.kind === k}">${l}</button>`).join('')}</div></div>
      ${main}`,
    foot: `${c.error ? `<p class="note warn foot-err">${esc(c.error)}</p>` : ''}
      <button class="btn primary wide" data-act="add-save">${c.editId ? 'Enregistrer' : `Ajouter au ${S.dayName(c.date)} ${S.dayNum(c.date)}`}</button>`,
  };
}

function addRecipePart(c) {
  if (!S.state.recipes.length) {
    return `<p class="note">Ton carnet de recettes est vide pour l’instant.</p>
      <div class="actions"><button class="btn" data-act="recipe-new">${ICONS.plus}Créer une recette</button></div>`;
  }
  const r = c.recipeId && S.recipeById(c.recipeId);
  let extra = '';
  if (r) {
    const left = c.cook - c.eaters;
    extra = `<div class="field"><span>Les quantités</span>
      ${stepper('Je cuisine', `${c.cook}`, 'cook')}
      <div class="gap8"></div>
      ${stepper('On est à table', `${c.eaters}`, 'eaters')}
      ${left > 0 ? `<p class="note">${left} ${plural(left, 'portion', 'portions')} de restes à placer ensuite.</p>`
        : left === 0 ? '<p class="hint">Pile ce qu’il faut, zéro reste.</p>'
        : `<p class="note warn">Il manque ${-left} ${plural(-left, 'portion', 'portions')}. Cuisine un peu plus ?</p>`}
    </div>`;
  }
  const many = S.state.recipes.length > 6;
  return `<div class="field"><span>Quelle recette ?</span>
    ${many ? `<label class="search">${ICONS.search}<span class="sr">Chercher</span><input class="input" type="search" data-input="pick-q" placeholder="Chercher une recette" value="${esc(c.q)}" autocomplete="off"></label>` : ''}
    <div class="list" id="pick-list">${pickRows(c)}</div></div>${extra}`;
}

function pickRows(c) {
  const list = sortedRecipes(c.q);
  if (!list.length) return '<p class="hint pad">Aucune recette ne correspond.</p>';
  return list.map((r) => `<button class="item" data-act="pick-recipe" data-id="${r.id}" aria-pressed="${c.recipeId === r.id}">
    <span class="emo">${r.emoji}</span><span class="txt"><b>${esc(r.name)}${r.fav ? ' ♥' : ''}</b><span>${r.portions} ${plural(r.portions, 'portion', 'portions')}</span></span>
    ${c.recipeId === r.id ? ICONS.check : ''}</button>`).join('');
}

function addLeftoverPart(c) {
  const list = S.availableBatches(c.date, c.slot, c.editId);
  if (!list.length) {
    return '<p class="note">Pas de restes dispo avant ce repas. La prochaine fois, cuisine un peu plus !</p>';
  }
  if (!list.find((b) => b.meal.id === c.sourceId)) c.sourceId = null;
  const sel = list.find((b) => b.meal.id === c.sourceId);
  if (sel && c.eaters > sel.remaining) c.eaters = sel.remaining;
  return `<div class="field"><span>Quels restes ?</span><div class="list">
    ${list.map((b) => {
      const old = !b.meal.frozen && b.days > S.state.settings.leftoverDays;
      return `<button class="item" data-act="pick-source" data-id="${b.meal.id}" aria-pressed="${c.sourceId === b.meal.id}">
      <span class="emo">${b.recipe.emoji}</span><span class="txt"><b>${esc(b.recipe.name)}</b>
      <span>${b.remaining} ${plural(b.remaining, 'portion', 'portions')}, cuisiné ${S.dayName(b.meal.date)} ${S.dayNum(b.meal.date)}${b.meal.frozen ? ', au congélo' : ''}${old ? ` (${b.days} jours, attention)` : ''}</span></span>
      ${c.sourceId === b.meal.id ? ICONS.check : ''}</button>`;
    }).join('')}</div></div>
    ${sel ? `<div class="field">${stepper('Portions mangées', c.eaters, 'eaters')}
      ${!sel.meal.frozen && sel.days > S.state.settings.leftoverDays ? `<p class="note warn">Cuisiné il y a ${sel.days} jours. Vérifie que ça sent encore bon.</p>` : ''}</div>` : ''}`;
}

function saveAdd(c) {
  const slot = (c.slot || '').trim() || 'Repas';
  const m = { id: S.uid(), date: c.date, slot, kind: c.kind, created: Date.now() };
  if (c.kind === 'recipe') {
    if (!c.recipeId) { c.error = 'Choisis une recette dans la liste.'; return sheet.refresh(); }
    Object.assign(m, { recipeId: c.recipeId, cook: c.cook, eaters: c.eaters });
  } else if (c.kind === 'leftover') {
    if (!c.sourceId) { c.error = 'Choisis les restes à manger.'; return sheet.refresh(); }
    Object.assign(m, { sourceId: c.sourceId, eaters: c.eaters });
  } else {
    m.note = c.note.trim();
  }
  S.snapshot();
  if (c.editId) {
    const old = S.mealById(c.editId);
    if (old) { m.created = old.created; S.removeMeal(c.editId); }
  }
  S.state.meals.push(m);
  closeSheet(true);
  if (ui.tab !== 'week' && ui.tab !== 'shop') ui.tab = 'week';
  ui.ws = S.weekStart(c.date);
  commit(c.kind === 'recipe' ? 'Au menu !' : c.kind === 'leftover' ? 'Restes casés, zéro gâchis' : 'Commande notée');
  checkCelebrate(ui.ws);
}

// ---------------------- Détail d'un repas ----------------------
function openMeal(id) { openSheet(mealSheet, { id }); }

function mealSheet(c) {
  const m = S.mealById(c.id);
  if (!m) return { title: 'Repas', body: '<p class="hint">Ce repas n’existe plus.</p>' };
  const when = `${S.dateLabel(m.date)}, ${m.slot.toLowerCase()}`;
  if (m.kind === 'recipe') {
    const r = S.recipeById(m.recipeId);
    const b = S.batch(m);
    return {
      title: 'Repas',
      body: `<div class="r-hero"><div class="big">${r?.emoji || '🍽️'}</div><h2>${esc(r?.name || 'Recette supprimée')}</h2><p>${when}</p></div>
        ${stepper('Je cuisine', m.cook, 'cook', 'meal-step')}<div class="gap8"></div>${stepper('On est à table', m.eaters, 'eaters', 'meal-step')}
        ${b.produced ? `<p class="note">${leftoverSummary(b)}</p>
          <button class="toggle" data-act="meal-freeze" aria-pressed="${!!m.frozen}"><span>${ICONS.snow} Restes au congélo <small class="hint"></small></span><span class="switch"></span></button>
          ${b.remaining ? `<div class="row gaptop"><button class="btn" data-act="place" data-id="${m.id}">Placer les restes</button><button class="btn ghost" data-act="meal-toss">Jeter le reste</button></div>` : ''}` : ''}
        <div class="actions">
          ${r ? `<button class="btn" data-act="recipe" data-id="${r.id}">Voir la recette</button>` : ''}
          <div class="row"><button class="btn" data-act="meal-move">${ICONS.move}Déplacer</button><button class="btn" data-act="meal-takeout">${ICONS.scooter}Je commande</button></div>
          <button class="btn danger" data-act="meal-delete">${ICONS.trash}Retirer du menu</button>
        </div>`,
    };
  }
  if (m.kind === 'leftover') {
    const st = S.leftoverStatus(m);
    const r = st.src && S.recipeById(st.src.recipeId);
    const avail = st.src ? S.batch(st.src).remaining : 0;
    return {
      title: 'Restes',
      body: `<div class="r-hero"><div class="big">${r?.emoji || '🍽️'}</div><h2>Restes de ${esc(r ? r.name.charAt(0).toLowerCase() + r.name.slice(1) : '…')}</h2><p>${when}</p></div>
        ${st.kind === 'old' ? `<p class="note warn">Cuisiné il y a ${st.days} jours. Au-delà de ${S.state.settings.leftoverDays}, mieux vaut congeler ou vérifier.</p>`
          : st.kind === 'early' ? '<p class="note warn">Ce repas tombe avant la cuisson de la recette. Déplace l’un ou l’autre.</p>'
          : st.src ? `<p class="note">Cuisiné ${S.dateLabel(st.src.date).toLowerCase()}${st.src.frozen ? ', au congélo' : ''}.</p>` : ''}
        <div class="field">${stepper('Portions mangées', m.eaters, 'eaters', 'meal-step')}<p class="hint">Encore ${avail} ${plural(avail, 'portion disponible', 'portions disponibles')}.</p></div>
        <div class="actions">
          ${r ? `<button class="btn" data-act="recipe" data-id="${r.id}">Voir la recette</button>` : ''}
          <button class="btn" data-act="meal-move">${ICONS.move}Déplacer</button>
          <button class="btn danger" data-act="meal-delete">${ICONS.trash}Retirer du menu</button>
        </div>`,
    };
  }
  return {
    title: 'Je commande',
    body: `<div class="r-hero"><div class="big">🛵</div><h2>${esc(m.note || 'Je commande')}</h2><p>${when}</p></div>
      <div class="field"><span>Quoi ?</span><input class="input" data-input="meal-note" placeholder="Pizza, sushis, chez maman…" value="${esc(m.note || '')}" maxlength="40"></div>
      <div class="actions">
        <button class="btn" data-act="meal-cook">${ICONS.pot}Finalement, je cuisine</button>
        <button class="btn" data-act="meal-move">${ICONS.move}Déplacer</button>
        <button class="btn danger" data-act="meal-delete">${ICONS.trash}Retirer du menu</button>
      </div>`,
  };
}

function leftoverSummary(b) {
  const head = `${b.produced} ${plural(b.produced, 'portion', 'portions')} de restes`;
  if (!b.placed && !b.tossed) return `${head}, ${b.produced > 1 ? 'toutes' : 'elle est'} à placer.`;
  const parts = [];
  if (b.placed) parts.push(`${b.placed} ${plural(b.placed, 'placée', 'placées')}`);
  if (b.tossed) parts.push(`${b.tossed} ${plural(b.tossed, 'jetée', 'jetées')}`);
  parts.push(b.remaining ? `${b.remaining} à placer` : 'plus rien à placer');
  return `${head} : ${parts.join(', ')}.`;
}

// ---------------------- Déplacer ----------------------
function openMove(id, title) {
  const m = S.mealById(id);
  if (!m) return;
  openSheet(moveSheet, { id, date: m.date, slot: m.slot, title });
}
function moveSheet(c) {
  return {
    title: c.title || 'Déplacer',
    body: dayPicker(c) + slotPicker(c),
    foot: `<button class="btn primary wide" data-act="move-save">Déplacer au ${S.dayName(c.date)} ${S.dayNum(c.date)}</button>`,
  };
}

// ---------------------- Je commande à la place ----------------------
function openSwap(id) { openSheet(swapSheet, { id, note: '' }); }
function swapSheet(c) {
  const m = S.mealById(c.id);
  const r = m && S.recipeById(m.recipeId);
  return {
    title: 'Je commande',
    body: `<div class="r-hero"><div class="big">🛵</div><h2>Ce soir, on ne cuisine pas</h2><p>${m ? `${S.dateLabel(m.date)}, ${m.slot.toLowerCase()}` : ''}</p></div>
      <div class="field"><span>Quoi ?</span><input class="input" data-input="note" placeholder="Pizza, sushis, chez maman…" value="${esc(c.note)}" maxlength="40"></div>
      <p class="hint">Et ${r ? esc(r.name.toLowerCase()) : 'la recette'}, on en fait quoi ? Ses ingrédients sortent de la liste si tu l’oublies.</p>
      <div class="actions">
        <button class="btn primary" data-act="swap-move">${ICONS.move}Je décale la recette</button>
        <button class="btn" data-act="swap-drop">J’oublie la recette</button>
      </div>`,
  };
}

// ---------------------- Recette : détail ----------------------
function openRecipe(id) { openSheet(recipeSheet, { id }); }
function recipeSheet(c) {
  const r = S.recipeById(c.id);
  if (!r) return { title: 'Recette', body: '<p class="hint">Cette recette n’existe plus.</p>' };
  const planned = S.state.meals.filter((m) => m.kind === 'recipe' && m.recipeId === r.id && m.date >= S.today()).length;
  const steps = (r.steps || '').split('\n').map((s) => s.trim()).filter(Boolean);
  return {
    title: 'Recette',
    body: `<div class="r-hero"><div class="big">${r.emoji}</div><h2>${esc(r.name)}</h2>
      <p>${r.portions} ${plural(r.portions, 'portion', 'portions')}${planned ? `, prévue ${planned} ${plural(planned, 'fois', 'fois')} bientôt` : ''}</p></div>
      <button class="toggle" data-act="fav" data-id="${r.id}" aria-pressed="${!!r.fav}"><span>${r.fav ? 'Dans tes favoris' : 'Ajouter aux favoris'}</span><span class="switch"></span></button>
      <h3 class="sec-title">Ingrédients</h3>
      ${r.ingredients.length ? `<ul class="ing-list">${r.ingredients.map((i) => `<li><span class="a" aria-hidden="true">${aisleEmoji(S.aisleOf(keyOf(i.name), i.unit))}</span><span>${esc(fmtIngredient(i))}${i.note ? ` <span class="miss">(${esc(i.note)})</span>` : ''}</span></li>`).join('')}</ul>` : '<p class="hint">Aucun ingrédient pour l’instant.</p>'}
      ${steps.length ? `<h3 class="sec-title">Étapes</h3><ol class="steps">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
      <div class="actions"><div class="row"><button class="btn" data-act="recipe-edit">${ICONS.edit}Modifier</button><button class="btn danger" data-act="recipe-delete">${ICONS.trash}Supprimer</button></div></div>`,
    foot: `<button class="btn primary wide" data-act="recipe-plan">${ICONS.week}Mettre au menu</button>`,
  };
}

// ---------------------- Recette : création / modification ----------------------
function openEditor(id) {
  const r = id && S.recipeById(id);
  openSheet(editorSheet, {
    id: r ? r.id : null, name: r ? r.name : '', emoji: r ? r.emoji : '🍲', portions: r ? r.portions : 4,
    ings: r ? r.ingredients.map((i) => i.raw || fmtIngredient(i)).join('\n') : '', steps: r ? r.steps || '' : '',
    pick: false, error: '',
  });
}

function editorSheet(c) {
  return {
    title: c.id ? 'Modifier la recette' : 'Nouvelle recette',
    body: `<label class="field"><span>Nom</span><input class="input" data-input="ed-name" value="${esc(c.name)}" placeholder="Gratin dauphinois" maxlength="60" autocomplete="off"></label>
      ${c.error ? `<p class="note warn">${esc(c.error)}</p>` : ''}
      <div class="field"><span>Icône</span><div class="emoji-pick"><span class="cur">${c.emoji}</span>
        <button class="btn" data-act="ed-pick">${c.pick ? 'Fermer' : 'Changer'}</button></div>
        ${c.pick ? `<div class="emoji-grid">${FOOD_EMOJI.map((e) => `<button data-act="ed-emoji" data-e="${e}" aria-pressed="${e === c.emoji}" aria-label="${e}">${e}</button>`).join('')}</div>` : ''}</div>
      <div class="field"><span>Ça fait combien de portions ?</span>${stepper('Portions', c.portions, 'portions', 'ed-step')}</div>
      <label class="field"><span>Ingrédients</span>
        <textarea class="textarea" data-input="ed-ings" placeholder="200 g de riz&#10;2 oignons&#10;1 c. à soupe d’huile d’olive&#10;sel, poivre">${esc(c.ings)}</textarea>
        <small>Un ingrédient par ligne, avec la quantité devant si tu veux. Je fais les additions pour la liste de courses.</small></label>
      <div id="ing-preview">${ingPreview(c.ings)}</div>
      <label class="field"><span>Étapes <small class="inline">facultatif</small></span>
        <textarea class="textarea" data-input="ed-steps" placeholder="Une étape par ligne">${esc(c.steps)}</textarea></label>`,
    foot: '<button class="btn primary wide" data-act="ed-save">Enregistrer la recette</button>',
  };
}

// "sel, poivre" sur une ligne sans quantité = deux ingrédients
function splitIngredients(text) {
  const out = [];
  for (const l of text.split('\n').map((x) => x.trim()).filter(Boolean)) {
    const parts = l.includes(',') && !/[\d½¼¾⅓⅔]/.test(l) ? l.split(',').map((x) => x.trim()).filter(Boolean) : [l];
    for (const p of parts) { const i = parseLines(p)[0]; if (i) out.push({ ...i, raw: p }); }
  }
  return out;
}

function ingPreview(text) {
  const list = splitIngredients(text);
  if (!list.length) return '';
  return `<ul class="ing-list preview">${list.map((i) => {
    const q = i.qty == null ? '' : `${fmtNum(i.qty)}${i.unit ? ' ' + unitLabel(i.unit, i.qty) : ''}`;
    return `<li><span class="a" aria-hidden="true">${aisleEmoji(S.aisleOf(keyOf(i.name), i.unit))}</span><span>${esc(up(i.name))}</span><small>${esc(q)}</small></li>`;
  }).join('')}</ul>`;
}

function saveEditor(c) {
  const name = c.name.trim();
  if (!name) { c.error = 'Donne un nom à ta recette.'; sheet.refresh(); $('[data-input="ed-name"]')?.focus(); return; }
  const ingredients = splitIngredients(c.ings);
  S.snapshot();
  if (c.id) {
    Object.assign(S.recipeById(c.id), { name, emoji: c.emoji, portions: c.portions, ingredients, steps: c.steps.trim() });
  } else {
    const r = { id: S.uid(), name, emoji: c.emoji, portions: c.portions, ingredients, steps: c.steps.trim(), fav: false, created: Date.now() };
    S.state.recipes.push(r);
    c.id = r.id;
  }
  const id = c.id;
  commit('Recette enregistrée');
  openRecipe(id);
}

// ---------------------- Article de la liste ----------------------
function openShopItem(id) { openSheet(shopItemSheet, { id }); }
function shopItemSheet(c) {
  const { list, pantry } = S.shoppingList(ui.ws);
  const it = list.concat(pantry).find((i) => i.id === c.id);
  if (!it) return { title: 'Article', body: '<p class="hint">Cet article n’est plus sur la liste.</p>' };
  return {
    title: esc(up(it.name)),
    body: `<div class="field"><span>Rayon</span><div class="chips">${AISLES.map(([id, name, e]) => `<button class="chip" data-act="shop-aisle" data-aisle="${id}" aria-pressed="${it.aisle === id}">${e} ${name}</button>`).join('')}</div>
        <small class="hint">Je m’en souviendrai pour les prochaines fois.</small></div>
      ${it.extra ? '' : `<button class="toggle" data-act="shop-pantry" aria-pressed="${S.isPantry(it.key)}"><span>Toujours au placard<br><small class="hint">Ne plus le mettre sur la liste</small></span><span class="switch"></span></button>`}
      ${it.extra ? `<div class="actions"><button class="btn danger" data-act="shop-remove" data-id="${it.extraId}">${ICONS.trash}Retirer de la liste</button></div>` : ''}`,
  };
}

// ---------------------- Réglages ----------------------
function openSettings() { openSheet(settingsSheet, { pantryText: '' }); }
function settingsSheet(c) {
  const st = S.state.settings;
  const pantry = Object.entries(S.state.catalog).filter(([, v]) => v.pantry === true).map(([k, v]) => [k, v.name || k]);
  const defaults = ['sel', 'poivre', 'eau'].filter((k) => S.isPantry(k) && !pantry.find((p) => p[0] === k)).map((k) => [k, k]);
  const all = defaults.concat(pantry).sort((a, b) => a[1].localeCompare(b[1], 'fr'));
  return {
    title: 'Réglages',
    body: `<div class="kv">
        <div><b>${S.streak()}</b><span>${plural(S.streak(), 'semaine bouclée', 'semaines bouclées d’affilée')}</span></div>
        <div><b>${S.savedPortions()}</b><span>${plural(S.savedPortions(), 'portion de restes sauvée', 'portions de restes sauvées')}</span></div>
        <div><b>${S.state.recipes.length}</b><span>${plural(S.state.recipes.length, 'recette', 'recettes')} dans ton carnet</span></div>
        <div><b>${S.state.meals.length}</b><span>${plural(S.state.meals.length, 'repas planifié', 'repas planifiés')} en tout</span></div></div>
      <div class="field"><span>À table, d’habitude</span>${stepper(`${st.people} ${plural(st.people, 'personne', 'personnes')}`, st.people, 'people', 'set-step')}
        <small>Tu peux toujours changer pour un repas.</small></div>
      <div class="field"><span>Restes</span>${stepper(`Prévenir après ${st.leftoverDays} jours`, st.leftoverDays, 'leftoverDays', 'set-step')}
        <small>Les restes marqués « au congélo » ne déclenchent pas d’alerte.</small></div>
      <div class="field"><span>Toujours au placard</span>
        <div class="chips">${all.map(([k, n]) => `<button class="chip" data-act="unpantry" data-key="${esc(k)}" aria-label="Retirer ${esc(n)}">${esc(up(n))} ${ICONS.close}</button>`).join('') || '<p class="hint">Rien pour l’instant.</p>'}</div>
        <form class="addrow" data-form="pantry-add"><input class="input" name="p" placeholder="Huile d’olive, cumin…" autocomplete="off" enterkeyhint="done"><button class="btn" type="submit" aria-label="Ajouter">${ICONS.plus}</button></form>
        <small>Ces ingrédients ne vont jamais sur la liste de courses.</small></div>
      ${syncSection(c)}`,
  };
}

// ---------------------- Sauvegarde automatique (GitHub) ----------------------
const NUDGE = 'gamelle:nudge';
function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'à l’instant';
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return `le ${new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
}

function syncLine() {
  const s = Sync.status();
  if (s.error === 'auth' || s.error === 'denied' || s.error === 'repo') return ['warn', 'Ta clé GitHub ne marche plus (expirée ou retirée). Change-la pour reprendre la sauvegarde.'];
  if (s.error === 'key') return ['warn', 'Les données sur GitHub ne s’ouvrent pas avec la clé de ce téléphone.'];
  if (s.dirty && (s.error === 'offline' || !navigator.onLine)) return ['', 'Pas de connexion. Tes changements partent dès que tu es en ligne.'];
  if (s.dirty) return ['', 'Enregistrement en cours…'];
  if (s.error === 'offline') return ['', 'Pas de connexion pour l’instant. Tout est à jour sur ce téléphone.'];
  if (s.error) return ['warn', 'La dernière sauvegarde a échoué. Je réessaie au prochain changement.'];
  return ['ok', `Tout est enregistré sur GitHub${s.at ? ', ' + ago(s.at) : ''}.`];
}

function bannerKey() {
  const s = Sync.status();
  if (s.on) return ['auth', 'denied', 'repo', 'key'].includes(s.error) ? 'broken' : '';
  if (!S.state.recipes.length && !S.state.meals.length) return '';
  let until = 0;
  try { until = Number(localStorage.getItem(NUDGE)) || 0; } catch (e) { /* rien */ }
  return Date.now() < until ? '' : 'off';
}
let lastBanner = null;
function syncBanner() {
  const k = bannerKey();
  lastBanner = k;
  if (k === 'broken') {
    return `<div class="banner warn"><p>Sauvegarde en pause : ta clé GitHub ne marche plus.</p>
      <div class="row"><button class="btn" data-act="sync-retoken">Changer la clé</button></div></div>`;
  }
  if (k === 'off') {
    return `<div class="banner"><p>Active la sauvegarde automatique : tes recettes et ta semaine partent chiffrées sur ton GitHub, sans que tu y penses.</p>
      <div class="row"><button class="btn primary" data-act="sync-open">Activer</button><button class="btn ghost" data-act="sync-later">Plus tard</button></div></div>`;
  }
  return '';
}

function syncSection(c) {
  const s = Sync.status();
  if (!s.on) {
    return `<div class="field"><span>Sauvegarde automatique</span>
      <p class="hint">Pas encore activée : tout est seulement sur ce téléphone.</p>
      <div class="actions"><button class="btn primary" data-act="sync-open">Activer la sauvegarde automatique</button></div></div>`;
  }
  const [kind, line] = syncLine();
  const broken = kind === 'warn';
  return `<div class="field"><span>Sauvegarde automatique</span>
    <p class="note ${broken ? 'warn' : ''}">${esc(line)}</p>
    <small>Chaque changement part tout seul, chiffré, dans ton dépôt GitHub Gamelle. Personne ne peut le lire sans ta clé.</small>
    <div class="actions">
      ${broken ? '<button class="btn primary" data-act="sync-retoken">Changer de clé GitHub</button>' : ''}
      ${s.dirty && !broken ? '<button class="btn" data-act="sync-now">Enregistrer maintenant</button>' : ''}
      <button class="btn" data-act="sync-rekey">${ICONS.download}Refaire mon fichier-clé</button>
      ${broken ? '' : '<button class="btn" data-act="sync-retoken">Changer de clé GitHub</button>'}
      ${c.confirmStop
        ? `<p class="note warn">Ce téléphone arrête d’enregistrer sur GitHub. Tes données restent ici et sur GitHub.</p>
           <button class="btn danger" data-act="sync-stop-yes">Oui, arrêter sur ce téléphone</button>`
        : '<button class="btn ghost" data-act="sync-stop">Arrêter sur ce téléphone</button>'}
    </div></div>`;
}

const PIN_HINT = 'Il protège ton fichier-clé. Personne ne peut le réinitialiser : choisis-en un dont tu te souviendras.';
const pinField = (name, label, value = '') => `<label class="field"><span>${label}</span>
  <input class="input pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" data-input="${name}" value="${esc(value)}"></label>`;

// mode : setup (première fois), retoken (nouvelle clé GitHub), rekey (nouveau fichier-clé)
function openSync(mode = 'setup') {
  openSheet(syncSheet, { mode, step: mode === 'rekey' ? 'pin' : 'token', token: '', pin1: '', pin2: '', pin: '', file: '', fileName: '', error: '', busy: false });
}

function syncSheet(c) {
  const err = c.error ? `<p class="note warn">${esc(c.error)}</p>` : '';
  const wait = (label) => (c.busy ? 'Un instant…' : label);
  if (c.step === 'token') {
    return {
      title: c.mode === 'retoken' ? 'Nouvelle clé GitHub' : 'Sauvegarde automatique',
      body: `${c.mode === 'setup' ? '<p class="lead">Chaque changement s’enregistre tout seul, chiffré, dans ton dépôt GitHub Gamelle. Personne ne peut le lire sans ta clé, et rien ne part ailleurs.</p>' : ''}
        <ol class="howto">
          <li><b>Crée une clé GitHub</b><span>Le formulaire est déjà rempli. Sous « Repository access », choisis « Only select repositories », puis « Gamelle ». Touche « Generate token » et copie la clé.</span>
            <a class="btn" href="${Sync.TOKEN_URL}" target="_blank" rel="noopener noreferrer">${ICONS.share}Ouvrir GitHub</a></li>
          <li><b>Colle-la ici</b>
            <input class="input" data-input="gh-token" value="${esc(c.token)}" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></li>
        </ol>${err}`,
      foot: `<button class="btn primary wide" data-act="sync-token">${wait('Continuer')}</button>`,
    };
  }
  if (c.step === 'new' || c.step === 'pin') {
    return {
      title: c.step === 'pin' ? 'Nouveau fichier-clé' : 'Choisis ton code',
      body: `${c.replaceSha ? '<p class="note warn">Les données déjà sur GitHub seront remplacées par celles de ce téléphone.</p>' : ''}
        ${pinField('pin1', 'Un code à 6 chiffres', c.pin1)}${pinField('pin2', 'Encore une fois', c.pin2)}
        <p class="hint">${PIN_HINT}</p>${err}`,
      foot: `<button class="btn primary wide" data-act="${c.step === 'pin' ? 'sync-pin' : 'sync-create'}">${wait(c.step === 'pin' ? 'Continuer' : 'Activer la sauvegarde')}</button>`,
    };
  }
  if (c.step === 'restore') {
    return {
      title: 'Tout récupérer',
      body: `<p class="lead">Tes données sont déjà sur GitHub. Pour les retrouver sur ce téléphone, choisis ton fichier-clé et tape ton code.</p>
        <div class="field"><span>Fichier-clé</span>
          <label class="btn wide">${ICONS.upload}${c.fileName ? esc(c.fileName) : 'Choisir le fichier-clé'}<input class="sr" type="file" accept="application/json,.json" data-input="keyfile"></label></div>
        ${pinField('pin', 'Ton code à 6 chiffres', c.pin)}${err}
        <div class="actions">${c.confirmFresh
          ? `<p class="note warn">Sans fichier-clé, l’ancienne sauvegarde ne peut plus être ouverte. Je peux la remplacer par ce qu’il y a sur ce téléphone, avec une nouvelle clé.</p>
             <button class="btn danger" data-act="sync-fresh">Remplacer par ce téléphone</button>`
          : '<button class="btn ghost" data-act="sync-lost">Je n’ai plus mon fichier-clé</button>'}</div>`,
      foot: `<button class="btn primary wide" data-act="sync-restore">${wait('Tout récupérer')}</button>`,
    };
  }
  // step keyfile
  return {
    title: 'Ton fichier-clé',
    body: `${c.mode === 'setup' ? '<p class="note">La sauvegarde automatique est active.</p>' : ''}
      <p class="lead">Avec ton code, ce fichier te permet de tout retrouver sur un nouveau téléphone. Enregistre-le dans Fichiers, sur iCloud Drive.</p>
      <div class="actions"><button class="btn ${c.saved ? '' : 'primary'}" data-act="sync-keyfile">${ICONS.download}${c.saved ? 'L’enregistrer encore' : 'Enregistrer le fichier-clé'}</button></div>`,
    foot: `<button class="btn ${c.saved ? 'primary' : 'ghost'} wide" data-act="sheet-close">Terminé</button>`,
  };
}

function ghMessage(e) {
  const k = e && (e.kind || (e.status === 0 ? 'offline' : e.status === 401 ? 'auth' : e.status === 403 ? 'denied' : e.status === 404 ? 'repo' : 'other'));
  if (k === 'offline') return 'Pas de connexion. Réessaie quand tu es en ligne.';
  if (k === 'auth') return 'GitHub refuse cette clé. Vérifie que tu l’as copiée en entier.';
  if (k === 'denied' || k === 'repo') return 'Cette clé ne peut pas écrire dans le dépôt Gamelle. Recrée-la en choisissant « Gamelle » sous « Repository access ».';
  return 'GitHub n’a pas répondu comme prévu. Réessaie dans un moment.';
}

async function shareFile(text, name) {
  const file = new File([text], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return true; }
  } catch (err) { if (err && err.name === 'AbortError') return false; }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

async function busyStep(c, fn) {
  if (c.busy) return;
  c.busy = true; c.error = ''; sheet.refresh();
  try { await fn(); } catch (e) { c.error = typeof e === 'string' ? e : ghMessage(e); }
  c.busy = false;
  if (sheet && sheet.ctx === c) sheet.refresh();
}

function checkPins(c) {
  if (!/^\d{6}$/.test(c.pin1)) throw 'Le code doit faire exactement 6 chiffres.';
  if (c.pin1 !== c.pin2) throw 'Les deux codes ne sont pas pareils.';
}

const SYNC_ACTIONS = {
  'sync-open': () => openSync('setup'),
  'sync-retoken': () => openSync('retoken'),
  'sync-rekey': () => openSync('rekey'),
  'sync-later': () => { try { localStorage.setItem(NUDGE, String(Date.now() + 7 * 86400000)); } catch (e) { /* rien */ } render(); },
  'sync-now': () => Sync.push(),
  'sync-stop': () => { sheet.ctx.confirmStop = true; sheet.refresh(); },
  'sync-stop-yes': () => { Sync.stop(); sheet.ctx.confirmStop = false; sheet.refresh(); render(); toast('Sauvegarde arrêtée sur ce téléphone', false); },
  'sync-token': () => {
    const c = sheet.ctx;
    busyStep(c, async () => {
      const token = c.token.trim();
      if (!token) throw 'Colle d’abord ta clé GitHub.';
      if (c.mode === 'retoken') {
        await Sync.changeToken(token);
        closeSheet(true); render(); toast('Nouvelle clé enregistrée, la sauvegarde reprend', false);
        return;
      }
      const remote = await Sync.probe(token);
      c.token = token; c.remote = remote;
      c.step = remote ? 'restore' : 'new';
    });
  },
  'sync-create': () => {
    const c = sheet.ctx;
    busyStep(c, async () => {
      checkPins(c);
      await Sync.startFresh(c.token, c.replaceSha);
      c.fileText = await Sync.keyFile(c.pin1); // préparé d'avance : le partage doit suivre le toucher
      c.pin1 = c.pin2 = '';
      c.step = 'keyfile';
      render();
    });
  },
  'sync-pin': () => {
    const c = sheet.ctx;
    busyStep(c, async () => {
      checkPins(c);
      c.fileText = await Sync.keyFile(c.pin1);
      c.pin1 = c.pin2 = '';
      c.step = 'keyfile';
    });
  },
  'sync-keyfile': async () => {
    const c = sheet.ctx;
    if (await shareFile(c.fileText, Sync.KEYFILE_NAME)) { c.saved = true; sheet.refresh(); }
  },
  'sync-restore': () => {
    const c = sheet.ctx;
    busyStep(c, async () => {
      if (!c.file) throw 'Choisis d’abord ton fichier-clé.';
      if (!/^\d{6}$/.test(c.pin)) throw 'Tape ton code à 6 chiffres.';
      try {
        S.snapshot();
        await Sync.restore(c.token, c.file, c.pin, c.remote);
      } catch (e) {
        if (e.message === 'file') throw 'Ce fichier n’est pas un fichier-clé de Gamelle.';
        if (e.name === 'OperationError' || e.message === 'format') throw 'Code incorrect, ou fichier-clé d’une autre sauvegarde.';
        throw e;
      }
      closeSheet(true); render(); toast('Tout est revenu !', false);
    });
  },
  'sync-lost': () => { sheet.ctx.confirmFresh = true; sheet.refresh(); },
  'sync-fresh': () => { const c = sheet.ctx; c.replaceSha = c.remote && c.remote.sha; c.step = 'new'; c.error = ''; sheet.refresh(); },
};

// ====================== Actions ======================
const ACTIONS = {
  tab: (el) => { ui.tab = el.dataset.tab; closeSheet(true); render(); window.scrollTo(0, 0); },
  'week-prev': () => { ui.ws = S.addDays(ui.ws, -7); render(); },
  'week-next': () => { ui.ws = S.addDays(ui.ws, 7); render(); },
  'week-today': () => { ui.ws = S.weekStart(S.today()); render(); },
  settings: openSettings,
  mascot: () => {
    ui.bubble = randomLine();
    render();
    const m = $('.mascot-btn .mascot');
    if (m && !reduceMotion()) { m.classList.add('bounce'); m.addEventListener('animationend', () => m.classList.remove('bounce'), { once: true }); }
  },
  add: (el) => openAdd({ date: el.dataset.date }),
  meal: (el) => openMeal(el.dataset.id),
  place: (el) => {
    const src = S.mealById(el.dataset.id);
    let d = S.addDays(src.date, 1);
    const t = S.today();
    if (d < t && t <= S.addDays(ui.ws, 6)) d = t;
    openAdd({ date: d, kind: 'leftover', sourceId: src.id });
  },
  'sheet-close': () => closeSheet(),

  // choix dans les feuilles
  'pick-week': (el) => { sheet.ctx.date = S.addDays(sheet.ctx.date, Number(el.dataset.d)); sheet.ctx.error = ''; sheet.refresh(); },
  'pick-day': (el) => { sheet.ctx.date = el.dataset.date; sheet.ctx.error = ''; sheet.refresh(); },
  'pick-slot': (el) => { sheet.ctx.slot = el.dataset.slot; sheet.refresh(); if (!el.dataset.slot) $('[data-input="custom-slot"]')?.focus(); },
  'pick-kind': (el) => {
    const c = sheet.ctx; c.kind = el.dataset.kind; c.error = '';
    c.eaters = c.kind === 'leftover' ? 1 : S.state.settings.people;
    sheet.refresh();
  },
  'pick-recipe': (el) => {
    const c = sheet.ctx; const r = S.recipeById(el.dataset.id);
    c.recipeId = r.id; c.cook = r.portions; c.error = '';
    sheet.refresh();
  },
  'pick-source': (el) => { sheet.ctx.sourceId = el.dataset.id; sheet.ctx.error = ''; sheet.refresh(); },
  step: (el) => {
    const c = sheet.ctx; const f = el.dataset.field; const d = Number(el.dataset.d);
    if (f === 'cook') c.cook = Math.min(40, Math.max(1, c.cook + d));
    if (f === 'eaters') {
      let max = 20;
      if (c.kind === 'leftover') { const b = S.availableBatches(c.date, c.slot, c.editId).find((x) => x.meal.id === c.sourceId); max = b ? b.remaining : 1; }
      c.eaters = Math.min(max, Math.max(1, c.eaters + d));
    }
    sheet.refresh();
  },
  'add-save': () => saveAdd(sheet.ctx),

  // repas existant
  'meal-step': (el) => {
    const m = S.mealById(sheet.ctx.id); const f = el.dataset.field; const d = Number(el.dataset.d);
    if (m.kind === 'recipe') {
      const b = S.batch(m);
      if (f === 'cook') m.cook = Math.min(40, Math.max(Math.max(1, m.eaters + b.placed + b.tossed), m.cook + d));
      if (f === 'eaters') m.eaters = Math.min(m.cook - b.placed - b.tossed, Math.max(1, m.eaters + d));
    } else if (m.kind === 'leftover') {
      const src = S.mealById(m.sourceId);
      const max = (src ? S.batch(src).remaining : 0) + (m.eaters || 1);
      m.eaters = Math.min(max, Math.max(1, m.eaters + d));
    }
    commit();
  },
  'meal-freeze': () => { const m = S.mealById(sheet.ctx.id); m.frozen = !m.frozen; commit(m.frozen ? 'Au congélo, au frais' : ''); },
  'meal-toss': () => { S.snapshot(); const m = S.mealById(sheet.ctx.id); m.tossed = (m.tossed || 0) + S.batch(m).remaining; commit('Restes jetés'); },
  'meal-move': () => openMove(sheet.ctx.id),
  'meal-takeout': () => openSwap(sheet.ctx.id),
  'meal-cook': () => { const m = S.mealById(sheet.ctx.id); openAdd({ date: m.date, slot: m.slot, kind: 'recipe', editId: m.id }); },
  'meal-delete': () => { S.snapshot(); S.removeMeal(sheet.ctx.id); closeSheet(true); commit('Repas retiré'); },
  'move-save': () => {
    const c = sheet.ctx; const m = S.mealById(c.id);
    S.snapshot();
    m.date = c.date; m.slot = (c.slot || '').trim() || 'Repas'; m.created = Date.now();
    closeSheet(true); ui.ws = S.weekStart(c.date);
    commit('Repas déplacé');
    checkCelebrate(ui.ws);
  },
  'swap-move': () => {
    const c = sheet.ctx; const m = S.mealById(c.id);
    S.snapshot();
    S.state.meals.push({ id: S.uid(), date: m.date, slot: m.slot, kind: 'takeout', note: c.note.trim(), created: Date.now() });
    S.save(); render();
    openMove(m.id, 'Où décaler la recette ?');
  },
  'swap-drop': () => {
    const c = sheet.ctx; const m = S.mealById(c.id);
    S.snapshot();
    S.state.meals.push({ id: S.uid(), date: m.date, slot: m.slot, kind: 'takeout', note: c.note.trim(), created: m.created });
    S.removeMeal(m.id);
    closeSheet(true);
    commit('Bon appétit, et pas de vaisselle !');
  },

  // recettes
  'recipe-new': () => openEditor(),
  recipe: (el) => openRecipe(el.dataset.id),
  fav: (el) => { const r = S.recipeById(el.dataset.id); r.fav = !r.fav; commit(r.fav ? 'Ajoutée aux favoris' : ''); },
  'recipe-plan': () => { const id = sheet.ctx.id; openAdd({ recipeId: id, kind: 'recipe' }); },
  'recipe-edit': () => openEditor(sheet.ctx.id),
  'recipe-delete': () => {
    const id = sheet.ctx.id;
    S.snapshot();
    S.state.meals.filter((m) => m.recipeId === id).forEach((m) => S.removeMeal(m.id));
    S.state.recipes = S.state.recipes.filter((r) => r.id !== id);
    closeSheet(true);
    commit('Recette supprimée');
  },
  'ed-pick': () => { sheet.ctx.pick = !sheet.ctx.pick; sheet.refresh(); },
  'ed-emoji': (el) => { sheet.ctx.emoji = el.dataset.e; sheet.ctx.pick = false; sheet.refresh(); },
  'ed-step': (el) => { sheet.ctx.portions = Math.min(40, Math.max(1, sheet.ctx.portions + Number(el.dataset.d))); sheet.refresh(); },
  'ed-save': () => saveEditor(sheet.ctx),

  // courses
  'shop-toggle': (el) => { const w = S.weekShop(ui.ws); w.checked[el.dataset.id] = !w.checked[el.dataset.id]; if (!w.checked[el.dataset.id]) delete w.checked[el.dataset.id]; commit(); },
  'shop-more': (el) => openShopItem(el.dataset.id),
  'shop-aisle': (el) => {
    const { list, pantry } = S.shoppingList(ui.ws);
    const it = list.concat(pantry).find((i) => i.id === sheet.ctx.id);
    S.setCatalog(it.key, { aisle: el.dataset.aisle, name: S.catalogEntry(it.key).name || it.name });
    commit('Rayon retenu');
  },
  'shop-pantry': () => {
    const { list, pantry } = S.shoppingList(ui.ws);
    const it = list.concat(pantry).find((i) => i.id === sheet.ctx.id);
    const now = !S.isPantry(it.key);
    S.setCatalog(it.key, { pantry: now, name: S.catalogEntry(it.key).name || it.name });
    if (!now) delete S.weekShop(ui.ws).forced[it.key];
    closeSheet(true);
    commit(now ? `${up(it.name)} : au placard pour de bon` : `${up(it.name)} revient sur la liste`);
  },
  'shop-remove': (el) => {
    S.snapshot();
    const w = S.weekShop(ui.ws); w.extras = w.extras.filter((x) => x.id !== el.dataset.id);
    closeSheet(true); commit('Article retiré');
  },
  'shop-force': (el) => { S.weekShop(ui.ws).forced[el.dataset.key] = true; commit('Ajouté pour cette semaine'); },
  'shop-reset': () => { S.snapshot(); S.weekShop(ui.ws).checked = {}; commit('Tout est décoché'); },
  'shop-share': shareList,

  // frigo
  'fridge-toggle': (el) => {
    const k = el.dataset.key;
    if (S.state.fridge[k]) delete S.state.fridge[k]; else S.state.fridge[k] = true;
    S.save();
    el.setAttribute('aria-pressed', String(!!S.state.fridge[k]));
    $('#fridge-results').innerHTML = fridgeResults();
    const head = $('.head');
    if (head && !!Object.keys(S.state.fridge).length !== !!$('[data-act="fridge-clear"]')) render();
  },
  'fridge-clear': () => { S.snapshot(); S.state.fridge = {}; commit('Frigo remis à zéro'); },

  // réglages
  'set-step': (el) => {
    const s = S.state.settings; const f = el.dataset.field; const d = Number(el.dataset.d);
    if (f === 'people') s.people = Math.min(20, Math.max(1, s.people + d));
    if (f === 'leftoverDays') s.leftoverDays = Math.min(10, Math.max(1, s.leftoverDays + d));
    commit();
  },
  unpantry: (el) => { const k = el.dataset.key; S.setCatalog(k, { pantry: false }); commit(); },
  ...SYNC_ACTIONS,
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = ACTIONS[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el); }
});

document.addEventListener('input', (e) => {
  const el = e.target; const k = el.dataset && el.dataset.input;
  if (!k) return;
  const c = sheet && sheet.ctx;
  if (k === 'recipe-q') { ui.recipeQ = el.value; $('#recipe-list').innerHTML = recipeRows(); }
  else if (k === 'fridge-q') { ui.fridgeQ = el.value; $('#fridge-chips').innerHTML = fridgeChips(); }
  else if (k === 'pick-q') { c.q = el.value; $('#pick-list').innerHTML = pickRows(c); }
  else if (k === 'custom-slot') { c.slot = el.value; }
  else if (k === 'note') { c.note = el.value; }
  else if (k === 'meal-note') { const m = S.mealById(c.id); m.note = el.value.trim(); S.save(); render(); }
  else if (k === 'ed-name') { c.name = el.value; if (c.error) { c.error = ''; } }
  else if (k === 'ed-ings') { c.ings = el.value; $('#ing-preview').innerHTML = ingPreview(c.ings); }
  else if (k === 'ed-steps') { c.steps = el.value; }
  else if (k === 'gh-token') { c.token = el.value; }
  else if (k === 'pin1' || k === 'pin2' || k === 'pin') { el.value = el.value.replace(/\D/g, '').slice(0, 6); c[k] = el.value; }
});

document.addEventListener('change', (e) => {
  if (e.target.dataset && e.target.dataset.input === 'keyfile' && sheet) {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then((t) => { sheet.ctx.file = t; sheet.ctx.fileName = f.name; sheet.ctx.error = ''; sheet.refresh(); });
  }
});

document.addEventListener('submit', (e) => {
  const f = e.target.dataset.form;
  if (!f) return;
  e.preventDefault();
  const input = e.target.querySelector('input');
  const v = input.value.trim();
  if (!v) return;
  if (f === 'shop-add') {
    S.weekShop(ui.ws).extras.push({ id: S.uid(), text: v });
    commit('Ajouté à la liste', false);
    $('#extra')?.focus();
  } else if (f === 'pantry-add') {
    const k = keyOf(v);
    S.setCatalog(k, { pantry: true, name: S.catalogEntry(k).name || v });
    commit();
  }
});

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet) closeSheet(); });

// ====================== Partage ======================
async function shareList() {
  const { list } = S.shoppingList(ui.ws);
  const todo = list.filter((i) => !i.checked);
  const lines = [`Courses du ${S.weekLabel(ui.ws)}`];
  for (const [id, name, e] of AISLES) {
    const items = todo.filter((i) => i.aisle === id);
    if (!items.length) continue;
    lines.push('', `${e} ${name}`);
    for (const i of items) lines.push(`- ${up(i.name)}${i.qty ? ' : ' + i.qty : ''}`);
  }
  const text = lines.join('\n');
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (err) { if (err && err.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Liste copiée, colle-la où tu veux', false); }
  catch { toast('Impossible de partager ici', false); }
}

// ====================== Toast et fête ======================
let toastTimer;
function toast(msg, undoable = true) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undoable ? '<button data-act="undo">Annuler</button>' : ''}`;
  t.classList.toggle('top', !!sheet);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), undoable ? 5000 : 2600);
}
ACTIONS.undo = () => {
  if (S.undo()) { closeSheet(true); ui.bubble = null; render(); toast('C’est annulé', false); }
};

function checkCelebrate(ws) {
  if (!S.weekComplete(ws) || S.state.celebrated[ws]) return;
  S.state.celebrated[ws] = true;
  S.save();
  setTimeout(() => {
    toast('Semaine bouclée ! Tous les jours ont leur repas 🎉', false);
    if (reduceMotion()) return;
    const box = $('#confetti');
    const pieces = ['🥕', '🍅', '🧀', '🥖', '🍋', '🫑', '🥦', '🍓', '🎉'];
    for (let i = 0; i < 30; i++) {
      const s = document.createElement('span');
      s.textContent = pieces[i % pieces.length];
      s.style.setProperty('--x', Math.random() * 100 + '%');
      s.style.setProperty('--dx', (Math.random() * 120 - 60) + 'px');
      s.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
      s.style.setProperty('--d', (1.6 + Math.random() * 1.2) + 's');
      s.style.setProperty('--delay', (Math.random() * 0.5) + 's');
      box.append(s);
    }
    setTimeout(() => { box.innerHTML = ''; }, 3600);
  }, 250);
}

// ====================== Démarrage ======================
S.setOnSave(() => Sync.changed());
Sync.onChange((evt) => {
  if (evt === 'remote') {
    render();
    if (sheet && sheet.build !== syncSheet) sheet.refresh();
    return;
  }
  if (ui.tab === 'week' && bannerKey() !== lastBanner) render();
  if (sheet && sheet.build === settingsSheet && !sheet.el.contains(document.activeElement)) sheet.refresh();
});
let lastPull = 0;
function pullSoon() {
  if (Date.now() - lastPull < 15000) return;
  lastPull = Date.now();
  Sync.pull();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') Sync.push();
  else pullSoon();
});
window.addEventListener('online', () => Sync.push());
render();
pullSoon();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
