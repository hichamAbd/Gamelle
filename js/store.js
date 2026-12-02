// État de l'appli, sauvegarde locale, annulation et calculs (restes, courses, semaines).
import { keyOf, family, toBase, guessAisle, DEFAULT_PANTRY, fmtFamily, unitLabel } from './ingredients.js';

const KEY = 'gamelle:state';
export const SLOTS = ['Petit-déjeuner', 'Déjeuner', 'Goûter', 'Dîner'];

function fresh() {
  return {
    v: 1,
    settings: { people: 1, leftoverDays: 3 },
    recipes: [],
    meals: [],
    catalog: {},
    shopping: {},
    fridge: {},
    celebrated: {},
  };
}

export let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) { /* stockage illisible : on repart de zéro */ }
  return fresh();
}

function migrate(s) {
  const base = fresh();
  const out = Object.assign(base, s);
  out.settings = Object.assign(fresh().settings, s.settings || {});
  return out;
}

// Appelé après chaque enregistrement (la sauvegarde GitHub s'y branche).
let onSave = null;
export function setOnSave(fn) { onSave = fn; }

export function save() {
  state.updatedAt = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* plein : rien à faire */ }
  if (onSave) onSave();
}

// silent : état venu de GitHub, inutile de le renvoyer.
export function replaceState(s, opts = {}) {
  state = migrate(s);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* plein */ }
  if (!opts.silent && onSave) onSave();
}

// ---------- Annuler ----------
let undoSnap = null;
export function snapshot() { undoSnap = JSON.stringify(state); }
export function undo() {
  if (!undoSnap) return false;
  state = migrate(JSON.parse(undoSnap));
  undoSnap = null;
  save();
  return true;
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- Dates (chaînes AAAA-MM-JJ, heure locale) ----------
const pad = (n) => String(n).padStart(2, '0');
export const toStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromStr = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const today = () => toStr(new Date());
export const addDays = (s, n) => { const d = fromStr(s); d.setDate(d.getDate() + n); return toStr(d); };
export const dayDiff = (a, b) => Math.round((fromStr(b) - fromStr(a)) / 86400000);
export function weekStart(s) {
  const d = fromStr(s);
  const wd = (d.getDay() + 6) % 7; // lundi = 0
  d.setDate(d.getDate() - wd);
  return toStr(d);
}
export const weekDays = (ws) => Array.from({ length: 7 }, (_, i) => addDays(ws, i));

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const dayName = (s) => DAYS[fromStr(s).getDay()];
export const dayNum = (s) => fromStr(s).getDate();
export const monthName = (s) => MONTHS[fromStr(s).getMonth()];
export const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
export function weekLabel(ws) {
  const we = addDays(ws, 6);
  if (monthName(ws) === monthName(we)) return `${dayNum(ws)} – ${dayNum(we)} ${monthName(we)}`;
  return `${dayNum(ws)} ${monthName(ws)} – ${dayNum(we)} ${monthName(we)}`;
}
export const dateLabel = (s) => `${cap(dayName(s))} ${dayNum(s)} ${monthName(s)}`;

// ---------- Repas ----------
export const rank = (slot) => { const i = SLOTS.indexOf(slot); return i < 0 ? 4 : i; };
export const recipeById = (id) => state.recipes.find((r) => r.id === id);
export const mealById = (id) => state.meals.find((m) => m.id === id);

export function mealsOn(date) {
  return state.meals
    .filter((m) => m.date === date)
    .sort((a, b) => rank(a.slot) - rank(b.slot) || a.created - b.created);
}

// a vient-il avant b dans le temps ?
export function before(a, b) {
  if (a.date !== b.date) return a.date < b.date;
  if (rank(a.slot) !== rank(b.slot)) return rank(a.slot) < rank(b.slot);
  return (a.created || 0) < (b.created || 0);
}

// Restes produits par un repas cuisiné.
export function batch(m) {
  const produced = Math.max(0, (m.cook || 0) - (m.eaters || 0));
  const placed = state.meals.filter((x) => x.kind === 'leftover' && x.sourceId === m.id).reduce((n, x) => n + (x.eaters || 1), 0);
  const tossed = m.tossed || 0;
  return { produced, placed, tossed, remaining: Math.max(0, produced - placed - tossed) };
}

export function leftoverStatus(m) {
  const src = mealById(m.sourceId);
  if (!src) return { kind: 'lost' };
  if (!before(src, m)) return { kind: 'early', src };
  const days = dayDiff(src.date, m.date);
  if (!src.frozen && days > state.settings.leftoverDays) return { kind: 'old', src, days };
  return { kind: 'ok', src, days };
}

// Restes encore disponibles pour un moment donné (date + repas).
export function availableBatches(date, slot, exceptMealId) {
  const target = { date, slot, created: Number.MAX_SAFE_INTEGER };
  return state.meals
    .filter((m) => m.kind === 'recipe' && before(m, target))
    .map((m) => {
      const b = batch(m);
      // si on modifie un repas de restes existant, ses portions comptent comme libres
      if (exceptMealId) {
        const ex = mealById(exceptMealId);
        if (ex && ex.sourceId === m.id) b.remaining += ex.eaters || 1;
      }
      return { meal: m, recipe: recipeById(m.recipeId), ...b, days: dayDiff(m.date, date) };
    })
    .filter((b) => b.remaining > 0 && b.recipe && (b.meal.frozen || b.days <= state.settings.leftoverDays + 4))
    .sort((a, b) => (a.meal.date < b.meal.date ? 1 : -1));
}

// Restes à placer, affichés en haut de la semaine.
export function trayBatches(ws) {
  const we = addDays(ws, 6);
  return state.meals
    .filter((m) => m.kind === 'recipe' && m.date <= we)
    .map((m) => ({ meal: m, recipe: recipeById(m.recipeId), ...batch(m) }))
    .filter((b) => b.remaining > 0 && b.recipe && (b.meal.frozen || dayDiff(b.meal.date, ws) <= state.settings.leftoverDays))
    .sort((a, b) => (a.meal.date < b.meal.date ? -1 : 1));
}

export function removeMeal(id) {
  // un repas cuisiné supprimé emporte ses restes placés
  state.meals = state.meals.filter((m) => m.id !== id && m.sourceId !== id);
}

// ---------- Semaines ----------
export const weekComplete = (ws) => weekDays(ws).every((d) => state.meals.some((m) => m.date === d));
export const plannedDays = (ws) => weekDays(ws).filter((d) => state.meals.some((m) => m.date === d)).length;

export function streak() {
  let w = weekStart(today());
  if (!weekComplete(w)) w = addDays(w, -7);
  let n = 0;
  while (weekComplete(w) && n < 520) { n++; w = addDays(w, -7); }
  return n;
}

export const savedPortions = () => state.meals.filter((m) => m.kind === 'leftover').reduce((n, m) => n + (m.eaters || 1), 0);

// ---------- Ingrédients connus ----------
export function catalogEntry(key) { return state.catalog[key] || {}; }
export function isPantry(key) {
  const c = state.catalog[key];
  if (c && typeof c.pantry === 'boolean') return c.pantry;
  return DEFAULT_PANTRY.includes(key);
}
export function aisleOf(key, unit) {
  const c = state.catalog[key];
  return (c && c.aisle) || guessAisle(key, unit);
}
export function setCatalog(key, patch) {
  state.catalog[key] = Object.assign({}, state.catalog[key] || {}, patch);
}

// Tous les ingrédients utilisés dans les recettes : clé -> nom affiché
export function knownIngredients() {
  const map = new Map();
  for (const r of state.recipes) for (const ing of r.ingredients) {
    const k = keyOf(ing.name);
    if (!map.has(k)) map.set(k, state.catalog[k]?.name || ing.name);
  }
  return map;
}

// ---------- Courses ----------
export function weekShop(ws) {
  if (!state.shopping[ws]) state.shopping[ws] = { checked: {}, extras: [], forced: {} };
  const w = state.shopping[ws];
  w.checked ||= {}; w.extras ||= []; w.forced ||= {};
  return w;
}

export function shoppingList(ws) {
  const days = new Set(weekDays(ws));
  const items = new Map();
  for (const m of state.meals) {
    if (m.kind !== 'recipe' || !days.has(m.date)) continue;
    const r = recipeById(m.recipeId);
    if (!r) continue;
    const factor = (m.cook || r.portions) / (r.portions || 1);
    for (const ing of r.ingredients) {
      const k = keyOf(ing.name);
      if (!items.has(k)) items.set(k, { key: k, name: state.catalog[k]?.name || ing.name, fams: {}, recipes: new Set(), unit: ing.unit, noQty: false });
      const it = items.get(k);
      it.recipes.add(r.name);
      if (ing.qty == null) { it.noQty = true; continue; }
      const fam = family(ing.unit);
      it.fams[fam] ||= { base: 0, unit: ing.unit };
      it.fams[fam].base += toBase(ing.qty * factor, ing.unit);
    }
  }
  const w = state.shopping[ws] || { checked: {}, extras: [], forced: {} };
  const list = [];
  const pantry = [];
  for (const it of items.values()) {
    const parts = Object.entries(it.fams).map(([fam, f]) => (fam === 'count' ? '× ' : '') + fmtFamily(fam, f.base, f.unit));
    const entry = {
      id: 'i:' + it.key, key: it.key, name: it.name, qty: parts.join(' + '),
      from: [...it.recipes].join(', '), aisle: aisleOf(it.key, it.unit), unit: it.unit,
      checked: !!(w.checked || {})['i:' + it.key], extra: false,
    };
    if (isPantry(it.key) && !(w.forced || {})[it.key]) pantry.push(entry); else list.push(entry);
  }
  for (const x of w.extras || []) {
    const k = keyOf(x.text);
    list.push({ id: 'x:' + x.id, key: k, name: x.text, qty: '', from: '', aisle: aisleOf(k, ''), checked: !!(w.checked || {})['x:' + x.id], extra: true, extraId: x.id });
  }
  return { list, pantry };
}

export { unitLabel };
