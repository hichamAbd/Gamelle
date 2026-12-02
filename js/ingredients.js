// Lecture des lignes d'ingrédients ("200 g de riz"), rayons et mise en forme des quantités.

const NUM_WORDS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12 };
const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };

// Unités : [identifiant, regex (sur le texte en minuscules), famille, facteur vers l'unité de base]
const UNITS = [
  ['kg', /^(kg|kilos?|kilogrammes?)(?=[\s.]|$)/, 'mass', 1000],
  ['g', /^(g|gr|grammes?)(?=[\s.]|$)/, 'mass', 1],
  ['l', /^(l|litres?)(?=[\s.]|$)/, 'vol', 1000],
  ['dl', /^(dl)(?=[\s.]|$)/, 'vol', 100],
  ['cl', /^(cl)(?=[\s.]|$)/, 'vol', 10],
  ['ml', /^(ml)(?=[\s.]|$)/, 'vol', 1],
  ['cs', /^(c\.?\s?à\.?\s?s\.?|c\.?\s?a\.?\s?s\.?|càs|cas|cs|cuill?(?:è|e)re?s?\s+à\s+soupe|cuil\.?\s+à\s+soupe|c\.\s?à\s+soupe|cuillerées?\s+à\s+soupe)(?=[\s.]|$)/, 'cs', 1],
  ['cc', /^(c\.?\s?à\.?\s?c\.?|c\.?\s?a\.?\s?c\.?|càc|cc|cuill?(?:è|e)re?s?\s+à\s+café|cuil\.?\s+à\s+café|c\.\s?à\s+café|cuillerées?\s+à\s+café)(?=[\s.]|$)/, 'cc', 1],
  ['pincée', /^(pincées?)(?=[\s.]|$)/, 'pincée', 1],
  ['sachet', /^(sachets?)(?=[\s.]|$)/, 'sachet', 1],
  ['boîte', /^(bo[iî]tes?)(?=[\s.]|$)/, 'boîte', 1],
  ['bocal', /^(bocal|bocaux)(?=[\s.]|$)/, 'bocal', 1],
  ['brique', /^(briques?)(?=[\s.]|$)/, 'brique', 1],
  ['tranche', /^(tranches?)(?=[\s.]|$)/, 'tranche', 1],
  ['gousse', /^(gousses?)(?=[\s.]|$)/, 'gousse', 1],
  ['botte', /^(bottes?)(?=[\s.]|$)/, 'botte', 1],
  ['bouquet', /^(bouquets?)(?=[\s.]|$)/, 'bouquet', 1],
  ['brin', /^(brins?)(?=[\s.]|$)/, 'brin', 1],
  ['feuille', /^(feuilles?)(?=[\s.]|$)/, 'feuille', 1],
  ['verre', /^(verres?)(?=[\s.]|$)/, 'verre', 1],
  ['tasse', /^(tasses?)(?=[\s.]|$)/, 'tasse', 1],
  ['pot', /^(pots?)(?=[\s.]|$)/, 'pot', 1],
  ['paquet', /^(paquets?)(?=[\s.]|$)/, 'paquet', 1],
  ['barquette', /^(barquettes?)(?=[\s.]|$)/, 'barquette', 1],
  ['filet', /^(filets?)(?=\s+d)/, 'filet', 1],
  ['morceau', /^(morceaux?)(?=[\s.]|$)/, 'morceau', 1],
  ['poignée', /^(poignées?)(?=[\s.]|$)/, 'poignée', 1],
  ['cube', /^(cubes?)(?=[\s.]|$)/, 'cube', 1],
  ['tige', /^(tiges?)(?=[\s.]|$)/, 'tige', 1],
  ['rouleau', /^(rouleaux?)(?=[\s.]|$)/, 'rouleau', 1],
  ['louche', /^(louches?)(?=[\s.]|$)/, 'louche', 1],
];

const UNIT_LABEL = {
  kg: ['kg', 'kg'], g: ['g', 'g'], l: ['L', 'L'], dl: ['dl', 'dl'], cl: ['cl', 'cl'], ml: ['ml', 'ml'],
  cs: ['c. à soupe', 'c. à soupe'], cc: ['c. à café', 'c. à café'],
  bocal: ['bocal', 'bocaux'], morceau: ['morceau', 'morceaux'], rouleau: ['rouleau', 'rouleaux'],
};
export function unitLabel(unit, qty) {
  if (!unit) return '';
  const l = UNIT_LABEL[unit];
  if (l) return qty > 1 ? l[1] : l[0];
  return qty > 1 ? unit + 's' : unit;
}

function readNumber(s) {
  let m = s.match(/^(\d+)\s*\/\s*(\d+)/);
  if (m) return [Number(m[1]) / Number(m[2]), m[0].length];
  m = s.match(/^(\d+)\s+(\d)\s*\/\s*(\d)/);
  if (m) return [Number(m[1]) + Number(m[2]) / Number(m[3]), m[0].length];
  m = s.match(/^(\d+(?:[.,]\d+)?)(?:\s*(?:-|à)\s*\d+(?:[.,]\d+)?)?/);
  if (m) {
    let v = Number(m[1].replace(',', '.'));
    let len = m[0].length;
    const f = s.slice(len).match(/^\s*([½¼¾⅓⅔])/);
    if (f) { v += FRACTIONS[f[1]]; len += f[0].length; }
    return [v, len];
  }
  m = s.match(/^([½¼¾⅓⅔])/);
  if (m) return [FRACTIONS[m[1]], 1];
  m = s.match(/^(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze)(?=\s)/i);
  if (m) return [NUM_WORDS[m[1].toLowerCase()], m[0].length];
  return [null, 0];
}

function stripArticle(s) {
  return s.replace(/^(de la |de l['’]|des |du |de |d['’])/i, '').trim();
}

// "200 g de riz basmati, rincé" -> { qty: 200, unit: 'g', name: 'riz basmati', note: 'rincé' }
export function parseLine(line) {
  let s = line.replace(/\s+/g, ' ').replace(/^[-•*·–]\s*/, '').trim();
  if (!s) return null;
  const [qty, len] = readNumber(s);
  let unit = '';
  if (qty !== null) {
    s = s.slice(len).trim();
    const low = s.toLowerCase();
    for (const [id, re] of UNITS) {
      const m = low.match(re);
      if (m) {
        unit = id;
        s = s.slice(m[0].length).replace(/^\.\s*/, '').trim();
        break;
      }
    }
  }
  s = stripArticle(s);
  let note = '';
  const cut = s.search(/[,(]/);
  if (cut > 0) {
    note = s.slice(cut).replace(/^[,(\s]+|[)\s]+$/g, '');
    s = s.slice(0, cut).trim();
  }
  if (!s) return null;
  return { qty, unit, name: s, note };
}

export function parseLines(text) {
  return text.split('\n').map(parseLine).filter(Boolean);
}

// Clé de regroupement : minuscules, sans accents, au singulier.
export function keyOf(name) {
  return name
    .toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/).filter(Boolean)
    .map((w) => (w.length > 3 && /[sx]$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w))
    .join(' ');
}

export function family(unit) {
  if (!unit) return 'count';
  const u = UNITS.find((x) => x[0] === unit);
  return u ? u[2] : unit;
}
export function toBase(qty, unit) {
  const u = UNITS.find((x) => x[0] === unit);
  return u ? qty * u[3] : qty;
}

const nf1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

export function fmtNum(v) {
  const whole = Math.floor(v + 1e-9);
  const frac = v - whole;
  const map = [[0.25, '¼'], [0.5, '½'], [0.75, '¾'], [1 / 3, '⅓'], [2 / 3, '⅔']];
  for (const [f, g] of map) {
    if (Math.abs(frac - f) < 0.02) return (whole ? whole + ' ' : '') + g;
  }
  return nf2.format(v);
}

// Quantité d'une famille, à partir de l'unité de base, pour la liste de courses.
export function fmtFamily(fam, base, unitHint) {
  if (fam === 'mass') return base >= 1000 ? nf1.format(base / 1000) + ' kg' : Math.round(base) + ' g';
  if (fam === 'vol') {
    if (base >= 1000) return nf1.format(base / 1000) + ' L';
    if (base % 10 === 0) return Math.round(base / 10) + ' cl';
    return Math.round(base) + ' ml';
  }
  if (fam === 'count') return String(Math.ceil(base - 1e-9));
  const q = Math.ceil(base * 4 - 1e-9) / 4;
  return fmtNum(q) + ' ' + unitLabel(unitHint, q);
}

export function fmtIngredient(ing, factor = 1) {
  if (ing.qty == null) return ing.name;
  const q = ing.qty * factor;
  const u = unitLabel(ing.unit, q);
  const sep = u && /^[aeiouyhéèêœ]/i.test(ing.name) ? " d’" : u ? ' de ' : ' ';
  return fmtNum(q) + (u ? ' ' + u : '') + sep + ing.name;
}

// ---------- Rayons ----------

export const AISLES = [
  ['legumes', 'Fruits et légumes', '🥕'],
  ['pain', 'Boulangerie', '🥖'],
  ['viande', 'Boucherie et poisson', '🍗'],
  ['cremerie', 'Crèmerie et œufs', '🧀'],
  ['sale', 'Épicerie salée', '🥫'],
  ['epices', 'Épices et condiments', '🧂'],
  ['sucre', 'Épicerie sucrée', '🍫'],
  ['surgeles', 'Surgelés', '🧊'],
  ['boissons', 'Boissons', '🧃'],
  ['maison', 'Maison et hygiène', '🧽'],
  ['autres', 'Autres', '🛒'],
];
export const aisleName = (id) => (AISLES.find((a) => a[0] === id) || AISLES[AISLES.length - 1])[1];
export const aisleEmoji = (id) => (AISLES.find((a) => a[0] === id) || AISLES[AISLES.length - 1])[2];

const DICT = {
  legumes: 'tomate oignon oignon rouge ail carotte courgette aubergine poivron salade laitue epinard pomme de terre patate patate douce poireau chou chou fleur brocoli champignon concombre avocat citron citron vert orange pomme poire banane fraise framboise myrtille raisin kiwi mangue ananas persil coriandre basilic menthe ciboulette aneth thym romarin echalote gingembre celeri navet radis potiron courge butternut haricot vert fenouil betterave endive mache roquette clementine mandarine pamplemousse cerise peche abricot melon pasteque piment asperge artichaut blette panais topinambour cebette oignon nouveau citronnelle lime grenade figue prune legume fruit herbe fraiche jeune pousse',
  pain: 'pain baguette brioche pain de mie croissant pita pain burger bun pain complet pain pita naan',
  viande: 'poulet blanc de poulet cuisse de poulet escalope boeuf boeuf hache steak steak hache veau porc agneau dinde canard viande viande hachee hache lardon saucisse chorizo merguez bacon jambon blanc jambon cru jambon saumon saumon fume thon frais cabillaud crevette poisson moule colin merlu sardine fraiche gambas calamar seiche truite filet de poisson rouget dorade bar roti cote de porc chipolata knack',
  cremerie: 'lait beurre creme creme fraiche creme liquide yaourt yogourt fromage fromage rape fromage blanc emmental gruyere parmesan mozzarella feta chevre comte ricotta mascarpone oeuf skyr raclette reblochon camembert brie cheddar burrata halloumi pate feuilletee pate brisee pate sablee pate a pizza tofu lait vegetal',
  sale: 'pate spaghetti penne tagliatelle fusilli coquillette macaroni lasagne riz riz basmati riz rond semoule couscous quinoa boulgour lentille lentille corail pois chiche haricot rouge haricot blanc chapelure bouillon bouillon cube sauce tomate concentre de tomate coulis de tomate tomate concassee pulpe de tomate conserve mais olive cornichon mayonnaise ketchup huile huile d olive huile de tournesol lait de coco creme de coco nouille nouille de riz tortilla wrap chips biscotte pesto tahini puree vermicelle polenta thon sardine flocon de pomme de terre fecule',
  epices: 'sel sel fin gros sel fleur de sel poivre cumin curry paprika curcuma cannelle muscade noix de muscade herbe de provence origan laurier piment d espelette ras el hanout gingembre moulu moutarde vinaigre vinaigre balsamique sauce soja harissa safran coriandre moulue epice garam masala sauce worcestershire nuoc mam sauce piquante tabasco zaatar sumac clou de girofle badiane cardamome piment en poudre ail en poudre',
  sucre: 'sucre sucre roux sucre glace sucre vanille chocolat chocolat noir chocolat au lait miel confiture levure levure chimique levure boulangere vanille extrait de vanille cacao cafe the infusion cereale flocon d avoine biscuit compote sirop amande poudre d amande noisette noix raisin sec datte farine maizena fecule de mais pepite de chocolat sirop d erable caramel pate a tartiner beurre de cacahuete cacahuete pistache graine',
  surgeles: 'surgele glace frite petits pois haricot vert surgele epinard surgele poelee legume surgele',
  boissons: 'eau eau gazeuse jus jus d orange soda vin vin blanc vin rouge biere cidre limonade',
  maison: 'papier toilette essuie tout sopalin savon lessive eponge dentifrice shampoing gel douche sac poubelle liquide vaisselle pastille lave vaisselle film alimentaire papier cuisson aluminium mouchoir',
};
// Liste de [expression, rayon], expressions multi-mots, les plus longues d'abord.
const PHRASES = (() => {
  const out = [];
  for (const [aisle, txt] of Object.entries(DICT)) {
    // Les expressions sont séparées par des espaces : on rejoue le découpage avec la liste connue de mots composés.
    for (const p of splitPhrases(txt)) out.push([keyOf(p), aisle]);
  }
  return out.sort((a, b) => b[0].length - a[0].length);
})();

function splitPhrases(txt) {
  // Les mots composés connus restent ensemble ; le reste est découpé mot à mot.
  const compounds = [
    'pomme de terre', 'patate douce', 'oignon rouge', 'oignon nouveau', 'citron vert', 'chou fleur', 'haricot vert', 'herbe fraiche', 'jeune pousse',
    'pain de mie', 'pain burger', 'pain complet', 'pain pita',
    'blanc de poulet', 'cuisse de poulet', 'boeuf hache', 'steak hache', 'viande hachee', 'jambon blanc', 'jambon cru', 'saumon fume', 'thon frais', 'filet de poisson', 'cote de porc', 'sardine fraiche',
    'creme fraiche', 'creme liquide', 'fromage rape', 'fromage blanc', 'pate feuilletee', 'pate brisee', 'pate sablee', 'pate a pizza', 'lait vegetal',
    'riz basmati', 'riz rond', 'lentille corail', 'pois chiche', 'haricot rouge', 'haricot blanc', 'bouillon cube', 'sauce tomate', 'concentre de tomate', 'coulis de tomate', 'tomate concassee', 'pulpe de tomate', 'huile d olive', 'huile de tournesol', 'lait de coco', 'creme de coco', 'nouille de riz', 'flocon de pomme de terre',
    'sel fin', 'gros sel', 'fleur de sel', 'noix de muscade', 'herbe de provence', 'piment d espelette', 'ras el hanout', 'gingembre moulu', 'vinaigre balsamique', 'sauce soja', 'coriandre moulue', 'garam masala', 'sauce worcestershire', 'nuoc mam', 'sauce piquante', 'clou de girofle', 'piment en poudre', 'ail en poudre',
    'sucre roux', 'sucre glace', 'sucre vanille', 'chocolat noir', 'chocolat au lait', 'levure chimique', 'levure boulangere', 'extrait de vanille', 'flocon d avoine', 'poudre d amande', 'raisin sec', 'fecule de mais', 'pepite de chocolat', 'sirop d erable', 'pate a tartiner', 'beurre de cacahuete',
    'petits pois', 'haricot vert surgele', 'epinard surgele', 'poelee legume', 'legume surgele',
    'eau gazeuse', 'jus d orange', 'vin blanc', 'vin rouge',
    'papier toilette', 'essuie tout', 'gel douche', 'sac poubelle', 'liquide vaisselle', 'pastille lave vaisselle', 'film alimentaire', 'papier cuisson',
  ];
  let rest = ' ' + txt + ' ';
  const found = [];
  for (const c of compounds.sort((a, b) => b.length - a.length)) {
    if (rest.includes(' ' + c + ' ')) {
      found.push(c);
      rest = rest.split(' ' + c + ' ').join(' ');
    }
  }
  return found.concat(rest.split(' ').filter(Boolean));
}

export function guessAisle(key, unit) {
  const k = ' ' + key + ' ';
  for (const [p, aisle] of PHRASES) {
    if (k.includes(' ' + p + ' ')) {
      if ((unit === 'boîte' || unit === 'bocal') && (aisle === 'legumes' || aisle === 'viande')) return 'sale';
      return aisle;
    }
  }
  return 'autres';
}

export const DEFAULT_PANTRY = ['sel', 'poivre', 'eau', 'sel fin', 'gros sel'];

export const FOOD_EMOJI = ['🍝', '🍛', '🍲', '🥘', '🍜', '🥗', '🍕', '🌮', '🌯', '🥙', '🍔', '🥪', '🍳', '🥞', '🍗', '🥩', '🐟', '🍤', '🍚', '🍙', '🥔', '🥕', '🥦', '🍆', '🫑', '🍅', '🧅', '🫘', '🥟', '🍱', '🧆', '🫕', '🍰', '🥧', '🍪', '🍮', '🥐', '🥖', '🧀', '🍎', '🍌', '🍓', '🥑', '🌶️'];
