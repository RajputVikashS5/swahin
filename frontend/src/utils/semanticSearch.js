// Client-side semantic & fuzzy product search for SWAH.IN.
// Combines concept/synonym expansion, stemming, character n-gram similarity,
// and typo-tolerant fuzzy matching so queries return similar products even
// without exact keyword matches.

const CONCEPT_GROUPS = [
  ['hoodie', 'hoodies', 'sweatshirt', 'pullover', 'fleece', 'jumper', 'winter', 'warm', 'cozy', 'layer', 'layering', 'heavyweight', 'outerwear', 'jacket', 'zip', 'zipup'],
  ['tee', 'tees', 'tshirt', 't-shirt', 'shirt', 'top', 'tops', 'jersey', 'cotton', 'summer', 'casual', 'daily', 'everyday', 'basic', 'graphic', 'print', 'printed'],
  ['oversized', 'baggy', 'loose', 'relaxed', 'drop', 'dropped', 'boxy', 'wide', 'streetwear', 'urban', 'skater', 'hiphop', 'street'],
  ['pendant', 'pendants', 'chain', 'chains', 'necklace', 'necklaces', 'locket', 'charm', 'charms', 'jewelry', 'jewellery', 'chrome', 'silver', 'metallic', 'steel', 'gothic', 'grunge', 'y2k', 'punk', 'edgy', 'dark', 'cross', 'skull', 'dagger', 'angel', 'star'],
  ['ring', 'rings', 'band', 'signet', 'bracelet', 'bracelets', 'cuff', 'wrist', 'earring', 'earrings', 'stud', 'hoop', 'accessory', 'accessories', 'iced', 'drip', 'bling', 'aesthetic'],
  ['lighter', 'lighters', 'case', 'cases', 'holder', 'cover', 'sleeve', 'flame', 'metal', 'pocket', 'smoking', 'collectible'],
  ['pant', 'pants', 'trouser', 'trousers', 'bottom', 'bottoms', 'cargo', 'cargos', 'jogger', 'joggers', 'jeans', 'denim', 'sweatpant', 'sweatpants', 'track', 'parachute', 'fit'],
  ['cap', 'caps', 'hat', 'hats', 'beanie', 'beanies', 'headwear', 'bucket'],
  ['bag', 'bags', 'tote', 'crossbody', 'sling', 'backpack', 'pouch', 'wallet', 'carry'],
  ['shoe', 'shoes', 'sneaker', 'sneakers', 'kicks', 'boot', 'boots', 'footwear', 'slide', 'slides'],
  ['black', 'dark', 'noir', 'shadow', 'obsidian', 'charcoal', 'monochrome', 'midnight'],
  ['white', 'cream', 'ivory', 'offwhite', 'bone', 'light', 'clean', 'minimal'],
  ['green', 'lime', 'neon', 'acid', 'volt', 'olive', 'emerald'],
  ['grey', 'gray', 'ash', 'smoke', 'washed', 'vintage', 'faded', 'distressed'],
  ['men', 'mens', 'man', 'male', 'guy', 'guys', 'boy', 'boys', 'him', 'unisex'],
  ['women', 'womens', 'woman', 'female', 'girl', 'girls', 'lady', 'ladies', 'her', 'unisex'],
  ['new', 'latest', 'fresh', 'drop', 'drops', 'arrival', 'arrivals', 'recent', 'trending', 'trend', 'hot', 'hype', 'limited'],
  ['best', 'bestseller', 'bestsellers', 'popular', 'loved', 'favorite', 'favourite', 'top', 'famous', 'classic', 'iconic', 'musthave', 'viral'],
  ['gift', 'gifts', 'present', 'combo', 'set', 'bundle', 'party', 'club', 'night', 'date', 'outfit', 'fit', 'drip', 'cool', 'stylish', 'fashion'],
  ['budget', 'cheap', 'affordable', 'under', 'deal', 'sale', 'discount', 'offer', 'value'],
  ['premium', 'luxury', 'heavy', 'quality', 'thick', 'designer', 'exclusive', 'signature', 'essential', 'essentials'],
];

const SYNONYM_MAP = new Map();
for (const group of CONCEPT_GROUPS) {
  for (const term of group) {
    if (!SYNONYM_MAP.has(term)) SYNONYM_MAP.set(term, new Set());
    const set = SYNONYM_MAP.get(term);
    for (const related of group) {
      if (related !== term) set.add(related);
    }
  }
}

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'for', 'and', 'or', 'of', 'to', 'in', 'on', 'with', 'me', 'my',
  'i', 'want', 'show', 'find', 'looking', 'something', 'like', 'wear', 'buy', 'is',
]);

function normalize(str) {
  return String(str ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stem(word) {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith('ing') && word.length > 5) return word.slice(0, -3);
  if (word.endsWith('ers') && word.length > 5) return word.slice(0, -3);
  if (word.endsWith('es') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('ed') && word.length > 4) return word.slice(0, -2);
  if (word.endsWith('s') && word.length > 3 && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function trigrams(str) {
  const padded = `  ${str}  `;
  const set = new Set();
  for (let i = 0; i <= padded.length - 3; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

function diceSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ta = trigrams(a);
  const tb = trigrams(b);
  let shared = 0;
  for (const g of ta) {
    if (tb.has(g)) shared++;
  }
  return (2 * shared) / (ta.size + tb.size);
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function getExpandedTerms(token) {
  const s = stem(token);
  const out = new Set();
  for (const cand of [token, s]) {
    const syns = SYNONYM_MAP.get(cand);
    if (syns) {
      for (const r of syns) {
        out.add(r);
        out.add(stem(r));
      }
    }
  }
  return [...out];
}

function buildProductIndex(p) {
  const name = normalize(p.name);
  const category = normalize(p.category);
  const subcategory = normalize(p.subcategory);
  const productType = normalize(p.productType);
  const gender = normalize(p.gender);
  const description = normalize(p.description || p.shortDescription);
  const badges = normalize(Array.isArray(p.badges) ? p.badges.join(' ') : '');
  const colors = normalize(Array.isArray(p.colors) ? p.colors.join(' ') : '');
  const tags = normalize(Array.isArray(p.tags) ? p.tags.join(' ') : p.tags);

  const primaryText = [name, category, subcategory, productType, badges].filter(Boolean).join(' ');
  const fullText = [primaryText, gender, colors, tags, description].filter(Boolean).join(' ');
  const tokens = [...new Set(fullText.split(' ').filter(Boolean))];
  const stemmedTokens = [...new Set(tokens.map(stem))];

  return { name, category, subcategory, productType, gender, description, badges, colors, tags, primaryText, fullText, tokens, stemmedTokens };
}

function scoreProduct(product, queryRaw, queryTokens) {
  const idx = buildProductIndex(product);
  let score = 0;

  // Whole-phrase bonus
  if (idx.name.includes(queryRaw)) score += 120;
  else if (idx.primaryText.includes(queryRaw)) score += 70;
  else if (idx.fullText.includes(queryRaw)) score += 35;

  // Price intent boost (e.g., "cheap", "budget", "affordable", "under")
  const wantsBudget = queryTokens.some((t) => ['cheap', 'budget', 'affordable', 'low', 'sale', 'discount', 'value'].includes(t));
  if (wantsBudget && Number(product.price) > 0) {
    if (product.originalPrice && product.originalPrice > product.price) score += 28;
    if (Number(product.price) <= 999) score += 18;
  }

  for (const qt of queryTokens) {
    const qs = stem(qt);
    let tokenScore = 0;

    // 1. Direct or prefix match on primary fields
    if (idx.name.split(' ').some((w) => w === qt || stem(w) === qs)) tokenScore = Math.max(tokenScore, 60);
    else if (idx.category.includes(qt) || idx.subcategory.includes(qt) || idx.productType.includes(qt)) tokenScore = Math.max(tokenScore, 48);
    else if (idx.badges.includes(qt) || idx.colors.includes(qt) || idx.tags.includes(qt)) tokenScore = Math.max(tokenScore, 42);
    else if (idx.gender.includes(qt)) tokenScore = Math.max(tokenScore, 34);
    else if (idx.name.includes(qt) || idx.stemmedTokens.some((w) => w.startsWith(qs) && qs.length >= 3)) tokenScore = Math.max(tokenScore, 32);
    else if (idx.fullText.includes(qt)) tokenScore = Math.max(tokenScore, 24);

    // 2. Semantic concept / synonym expansion match
    const expanded = getExpandedTerms(qt);
    if (expanded.length > 0) {
      let bestSynScore = 0;
      for (const syn of expanded) {
        if (idx.name.split(' ').some((w) => w === syn || stem(w) === syn)) {
          bestSynScore = Math.max(bestSynScore, 34);
        } else if (idx.category.includes(syn) || idx.subcategory.includes(syn) || idx.productType.includes(syn)) {
          bestSynScore = Math.max(bestSynScore, 30);
        } else if (idx.badges.includes(syn) || idx.colors.includes(syn) || idx.tags.includes(syn)) {
          bestSynScore = Math.max(bestSynScore, 26);
        } else if (idx.gender.includes(syn) || idx.description.includes(syn)) {
          bestSynScore = Math.max(bestSynScore, 18);
        }
        if (bestSynScore >= 34) break;
      }
      tokenScore = Math.max(tokenScore, bestSynScore);
    }

    // 3. Fuzzy / typo-tolerant match (Levenshtein + trigram similarity)
    if (tokenScore < 20 && qt.length >= 3) {
      let bestFuzzy = 0;
      for (const wt of idx.tokens) {
        if (wt.length < 3) continue;
        const dist = levenshtein(qs, stem(wt));
        if (dist === 1) bestFuzzy = Math.max(bestFuzzy, 28);
        else if (dist === 2 && qt.length >= 5) bestFuzzy = Math.max(bestFuzzy, 18);
        else {
          const sim = diceSimilarity(qt, wt);
          if (sim >= 0.48) bestFuzzy = Math.max(bestFuzzy, Math.round(sim * 26));
        }
      }
      tokenScore = Math.max(tokenScore, bestFuzzy);
    }

    score += tokenScore;
  }

  // Whole-query trigram fallback for very short or descriptive queries
  if (score === 0 && queryRaw.length >= 3) {
    const sim = Math.max(
      diceSimilarity(queryRaw, idx.name),
      diceSimilarity(queryRaw, idx.category),
      diceSimilarity(queryRaw, idx.subcategory),
    );
    if (sim >= 0.34) {
      score = Math.round(sim * 40);
    }
  }

  return score;
}

/**
 * Search products semantically, returning matches sorted by relevance score.
 * @param {Array} products
 * @param {string} rawQuery
 * @returns {Array}
 */
export function semanticSearchProducts(products, rawQuery) {
  const normalized = normalize(rawQuery);
  if (!normalized || !Array.isArray(products)) return [];

  const allTokens = normalized.split(' ').filter(Boolean);
  const meaningful = allTokens.filter((t) => !STOP_WORDS.has(t));
  const queryTokens = meaningful.length > 0 ? meaningful : allTokens;

  const scored = [];
  for (const product of products) {
    const score = scoreProduct(product, normalized, queryTokens);
    if (score >= 16) {
      scored.push({ product, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((item) => item.product);
}
