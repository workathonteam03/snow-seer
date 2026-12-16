// English / Latin-script display names for ski areas. Used only by scripts/update-resorts.mjs at
// data-generation time: the client bundle must not import this module (it only reads `name` and
// `originalName` from the generated data).
//
// Rule order, first Latin result wins:
//   (a) an existing Latin part of the name ("Уязы-Тау (Uyazy-Tau)", "…, Akan Royal Valley")
//   (b) Cyrillic (per-country variant) and Greek transliteration
//   (c) Chinese: glossary + pinyin (needs the injected `toPinyin`)
//   (d) Japanese / Korean: a Latin Wikidata label, else kana (Hepburn) + glossary / Hangul (RR)
//   (e) Persian / Arabic script: a Latin Wikidata label only
// When no rule yields a Latin name, the original is kept: a name is never partly guessed.

const LETTER = /\p{L}/u;
const NON_LATIN_LETTER = /(?=\p{L})\P{Script=Latin}/u;
const CYRILLIC_OR_GREEK = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;
const HAN = /\p{Script=Han}/u;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const HANGUL = /\p{Script=Hangul}/u;
const ARABIC = /\p{Script=Arabic}/u;
const LATIN_OR_DIGIT = /[\p{Script=Latin}\p{Nd}]/u;

/** True when `text` has a letter and every letter is Latin script (digits, punctuation, spaces ignored). */
export function isLatinText(text) {
  if (typeof text !== 'string') return false;
  return LETTER.test(text) && !NON_LATIN_LETTER.test(text);
}

const hasLetter = (text) => LETTER.test(text);
const capitalise = (word) => (word ? word[0].toUpperCase() + word.slice(1) : word);

// ---------------------------------------------------------------------------------------------
// (a) existing Latin part

/**
 * The parts of `name` for rule (a): per top-level comma piece, its text outside `(...)` first,
 * then the contents of each top-level group, in source order. An unclosed group runs to the end.
 */
function partsOf(name) {
  const pieces = [];
  let depth = 0;
  let current = { outside: '', groups: [], group: '' };
  for (const ch of name) {
    if (depth === 0 && ch === ',') {
      pieces.push(current);
      current = { outside: '', groups: [], group: '' };
    } else if (ch === '(') {
      if (depth > 0) current.group += ch;
      depth++;
    } else if (ch === ')' && depth > 0) {
      depth--;
      if (depth === 0) {
        current.groups.push(current.group);
        current.group = '';
      } else current.group += ch;
    } else if (depth > 0) current.group += ch;
    else current.outside += ch;
  }
  if (current.group) current.groups.push(current.group);
  pieces.push(current);
  return pieces.flatMap((p) => [p.outside.replace(/\s+/g, ' '), ...p.groups].map((s) => s.trim()));
}

function existingLatinPart(name) {
  const parts = partsOf(name);
  const latin = parts.find(isLatinText);
  if (!latin) return null;
  const original = parts.find((p) => hasLetter(p) && !isLatinText(p)) ?? name;
  return { display: latin, original };
}

// ---------------------------------------------------------------------------------------------
// (b) Cyrillic and Greek

const RU = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  // Kazakh and Kyrgyz letters
  ң: 'ng',
  ө: 'o',
  ү: 'u',
  ә: 'a',
  ғ: 'gh',
  қ: 'q',
  ұ: 'u',
  һ: 'h',
  і: 'i',
};
const RU_VOWELS = new Set([...'аеёиоуыэюяәөүұі']);

const UA = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'h',
  ґ: 'g',
  д: 'd',
  е: 'e',
  ж: 'zh',
  з: 'z',
  и: 'y',
  і: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ь: '',
};
// Ukrainian letters with a separate word-initial form.
const UA_INITIAL = { є: ['ye', 'ie'], ї: ['yi', 'i'], й: ['y', 'i'], ю: ['yu', 'iu'], я: ['ya', 'ia'] };

const RS = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ђ: 'đ',
  е: 'e',
  ж: 'ž',
  з: 'z',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ћ: 'ć',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'č',
  џ: 'dž',
  ш: 'š',
};
const MK = { ...RS, ѓ: 'gj', ќ: 'kj', ѕ: 'dz' };

const BG = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sht',
  ъ: 'a',
  ь: 'y',
  ю: 'yu',
  я: 'ya',
};

const GREEK = {
  α: 'a',
  β: 'v',
  γ: 'g',
  δ: 'd',
  ε: 'e',
  ζ: 'z',
  η: 'i',
  θ: 'th',
  ι: 'i',
  κ: 'k',
  λ: 'l',
  μ: 'm',
  ν: 'n',
  ξ: 'x',
  ο: 'o',
  π: 'p',
  ρ: 'r',
  σ: 's',
  ς: 's',
  τ: 't',
  υ: 'y',
  φ: 'f',
  χ: 'ch',
  ψ: 'ps',
  ω: 'o',
};
// Greek digraphs: [at word start, elsewhere].
const GREEK_PAIRS = {
  ου: ['ou', 'ou'],
  αυ: ['av', 'av'],
  ευ: ['ev', 'ev'],
  ηυ: ['iv', 'iv'],
  μπ: ['b', 'mb'],
  ντ: ['d', 'nt'],
  γγ: ['ng', 'ng'],
  γκ: ['g', 'ng'],
};

const isLetterAt = (chars, i) => i >= 0 && i < chars.length && LETTER.test(chars[i]);
const isUpper = (ch) => ch !== ch.toLowerCase();

/** Applies the source case: an all-caps run stays all caps, an uppercase letter capitalises its output. */
function withCase(out, chars, i, width) {
  if (!out || !isUpper(chars[i])) return out;
  const neighbourUpper =
    (isLetterAt(chars, i + width) && isUpper(chars[i + width])) || (isLetterAt(chars, i - 1) && isUpper(chars[i - 1]));
  return neighbourUpper ? out.toUpperCase() : capitalise(out);
}

function stripGreekAccents(text) {
  return [...text]
    .map((ch) => (/\p{Script=Greek}/u.test(ch) ? ch.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC') : ch))
    .join('');
}

/** Output for the Cyrillic letter `lower` at `i`, or undefined when the variant has no mapping. */
function cyrillicLetter(variant, chars, i, lower) {
  const prev = i > 0 ? chars[i - 1].toLowerCase() : '';
  const wordStart = !isLetterAt(chars, i - 1);
  if (variant === 'UA') {
    if (lower in UA_INITIAL) return UA_INITIAL[lower][wordStart ? 0 : 1];
    if (lower === 'г' && prev === 'з') return 'gh';
    return UA[lower];
  }
  if (variant === 'RS') return RS[lower];
  if (variant === 'MK') return MK[lower];
  if (variant === 'BG') {
    if (lower === 'я' && prev === 'и' && !isLetterAt(chars, i + 1)) return 'a';
    return BG[lower];
  }
  if (lower === 'е' || lower === 'ё') {
    const soft = wordStart || RU_VOWELS.has(prev) || prev === 'й' || prev === 'ъ' || prev === 'ь';
    return (soft ? 'y' : '') + (lower === 'е' ? 'e' : 'o');
  }
  return RU[lower];
}

function variantOf(country) {
  if (country === 'UA') return 'UA';
  if (country === 'RS' || country === 'ME' || country === 'BA') return 'RS';
  if (country === 'MK') return 'MK';
  if (country === 'BG') return 'BG';
  return 'RU';
}

const UA_APOSTROPHES = new Set(["'", '’', 'ʼ']);

function transliterateCyrillicGreek(name, country) {
  const variant = variantOf(country);
  const chars = [...stripGreekAccents(name.normalize('NFC'))];
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const lower = ch.toLowerCase();
    if (/\p{Script=Greek}/u.test(ch)) {
      const pair = (lower + (chars[i + 1] ?? '')).toLowerCase();
      if (pair in GREEK_PAIRS) {
        out += withCase(GREEK_PAIRS[pair][isLetterAt(chars, i - 1) ? 1 : 0], chars, i, 2);
        i++;
        continue;
      }
      const mapped = GREEK[lower];
      if (mapped === undefined) return null;
      out += withCase(mapped, chars, i, 1);
    } else if (/\p{Script=Cyrillic}/u.test(ch)) {
      const mapped = cyrillicLetter(variant, chars, i, lower);
      if (mapped === undefined) return null;
      out += withCase(mapped, chars, i, 1);
    } else if (
      variant === 'UA' &&
      UA_APOSTROPHES.has(ch) &&
      /\p{Script=Cyrillic}/u.test(chars[i - 1] ?? '') &&
      /\p{Script=Cyrillic}/u.test(chars[i + 1] ?? '')
    ) {
      // The Ukrainian apostrophe is not transliterated.
    } else if (LETTER.test(ch) && !/\p{Script=Latin}/u.test(ch)) {
      return null;
    } else out += ch;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Shared tokeniser for (c) and (d): glossary entries, script runs, Latin/digit words, spaces.

/**
 * Splits `text` into words: the longest glossary match at each position, maximal runs of `isRunChar`
 * (romanised by `romaniseRun`, one word each) and Latin/digit runs kept as they are. Spaces separate
 * words; any other character fails. Returns the words joined by single spaces, or null.
 */
function tokenise(text, glossary, isRunChar, romaniseRun, isSeparator = (ch) => /\s/u.test(ch)) {
  const keys = Object.keys(glossary).sort((a, b) => b.length - a.length);
  const chars = [...text];
  const words = [];
  let run = '';
  let latin = '';
  const flush = () => {
    if (run) {
      const word = romaniseRun(run);
      if (!word) return false;
      words.push(capitalise(word));
      run = '';
    }
    if (latin) {
      words.push(latin);
      latin = '';
    }
    return true;
  };
  for (let i = 0; i < chars.length;) {
    const rest = chars.slice(i).join('');
    const key = keys.find((k) => rest.startsWith(k));
    if (key) {
      if (!flush()) return null;
      words.push(glossary[key]);
      i += [...key].length;
      continue;
    }
    const ch = chars[i];
    if (isRunChar(ch)) {
      if (latin && !flush()) return null;
      run += ch;
    } else if (LATIN_OR_DIGIT.test(ch)) {
      if (run && !flush()) return null;
      latin += ch;
    } else if (isSeparator(ch)) {
      if (!flush()) return null;
    } else return null;
    i++;
  }
  if (!flush()) return null;
  return words.join(' ');
}

// ---------------------------------------------------------------------------------------------
// (c) Chinese

const ZH_GLOSSARY = {
  国际: 'International',
  滑雪度假区: 'Ski Resort',
  滑雪度假村: 'Ski Resort',
  滑雪旅游度假区: 'Ski Resort',
  滑雪场: 'Ski Resort',
  滑雪基地: 'Ski Base',
  滑雪中心: 'Ski Center',
  滑雪公园: 'Ski Park',
  滑雪大跳台: 'Big Air',
  雪场: 'Snow Park',
  冰雪大世界: 'Ice and Snow World',
};

function chinese(name, toPinyin) {
  if (typeof toPinyin !== 'function') return null;
  const romaniseRun = (run) => {
    const syllables = toPinyin(run);
    if (!Array.isArray(syllables) || syllables.length === 0) return null;
    let word = '';
    for (const [i, raw] of syllables.entries()) {
      const s = String(raw).toLowerCase();
      if (!/^\p{Script=Latin}+$/u.test(s)) return null;
      word += i > 0 && /^[aoe]/.test(s) ? `'${s}` : s;
    }
    return word;
  };
  return tokenise(name, ZH_GLOSSARY, (ch) => HAN.test(ch), romaniseRun);
}

// ---------------------------------------------------------------------------------------------
// (d) Japanese: modified Hepburn (ASCII, passport-style long vowels)

const JA_GLOSSARY = {
  スキー場: 'Ski Area',
  スキーリゾート: 'Ski Resort',
  スノーリゾート: 'Snow Resort',
  スキーパーク: 'Ski Park',
  スノーパーク: 'Snow Park',
  国際: 'International',
  温泉: 'Onsen',
  高原: 'Kogen',
};

const HIRAGANA = {
  あ: 'a',
  い: 'i',
  う: 'u',
  え: 'e',
  お: 'o',
  か: 'ka',
  き: 'ki',
  く: 'ku',
  け: 'ke',
  こ: 'ko',
  が: 'ga',
  ぎ: 'gi',
  ぐ: 'gu',
  げ: 'ge',
  ご: 'go',
  さ: 'sa',
  し: 'shi',
  す: 'su',
  せ: 'se',
  そ: 'so',
  ざ: 'za',
  じ: 'ji',
  ず: 'zu',
  ぜ: 'ze',
  ぞ: 'zo',
  た: 'ta',
  ち: 'chi',
  つ: 'tsu',
  て: 'te',
  と: 'to',
  だ: 'da',
  ぢ: 'ji',
  づ: 'zu',
  で: 'de',
  ど: 'do',
  な: 'na',
  に: 'ni',
  ぬ: 'nu',
  ね: 'ne',
  の: 'no',
  は: 'ha',
  ひ: 'hi',
  ふ: 'fu',
  へ: 'he',
  ほ: 'ho',
  ば: 'ba',
  び: 'bi',
  ぶ: 'bu',
  べ: 'be',
  ぼ: 'bo',
  ぱ: 'pa',
  ぴ: 'pi',
  ぷ: 'pu',
  ぺ: 'pe',
  ぽ: 'po',
  ま: 'ma',
  み: 'mi',
  む: 'mu',
  め: 'me',
  も: 'mo',
  や: 'ya',
  ゆ: 'yu',
  よ: 'yo',
  ら: 'ra',
  り: 'ri',
  る: 'ru',
  れ: 're',
  ろ: 'ro',
  わ: 'wa',
  ゐ: 'i',
  ゑ: 'e',
  を: 'o',
  ん: 'n',
  ゔ: 'vu',
  ぁ: 'a',
  ぃ: 'i',
  ぅ: 'u',
  ぇ: 'e',
  ぉ: 'o',
  ゃ: 'ya',
  ゅ: 'yu',
  ょ: 'yo',
  ゎ: 'wa',
  ゕ: 'ka',
  ゖ: 'ke',
};
const KANA_EXTRA = { ヷ: 'va', ヸ: 'vi', ヹ: 've', ヺ: 'vo', ヵ: 'ka', ヶ: 'ga' };
const SMALL_Y = { ゃ: 'a', ゅ: 'u', ょ: 'o' };
const SMALL_VOWELS = new Set(['ぁ', 'ぃ', 'ぅ', 'ぇ', 'ぉ']);
const LONG_MARK = 'ー';

/** Katakana → hiragana (the same table serves both). */
const toHiragana = (ch) => {
  const code = ch.codePointAt(0);
  return code >= 0x30a1 && code <= 0x30f6 ? String.fromCodePoint(code - 0x60) : ch;
};

const isKanaChar = (ch) => ch === LONG_MARK || KANA.test(ch);

function romaniseKana(run) {
  const chars = [...run].map((ch) => (ch in KANA_EXTRA ? ch : toHiragana(ch)));
  const syllables = [];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === LONG_MARK) continue;
    if (ch === 'っ') {
      syllables.push('っ');
      continue;
    }
    let base = KANA_EXTRA[ch] ?? HIRAGANA[ch];
    if (base === undefined) return null;
    const next = chars[i + 1];
    if (next in SMALL_Y && /i$/.test(base) && base.length > 1) {
      // きゃ→kya, しゃ→sha, ちゃ→cha, じゃ→ja
      const stem = base.slice(0, -1);
      base = (/(sh|ch|j)$/.test(stem) ? stem : `${stem}y`) + SMALL_Y[next];
      i++;
    } else if (SMALL_VOWELS.has(next) && base.length > 1) {
      // ファ→fa, ティ→ti, ウェ→we, シェ→she, ヴァ→va
      const stem = base === 'u' ? 'w' : base === 'tsu' ? 'ts' : base.slice(0, -1);
      const consonant = { te: 't', de: 'd', to: 't', do: 'd' }[base] ?? stem;
      base = consonant + HIRAGANA[next];
      i++;
    } else if (SMALL_VOWELS.has(next) && base === 'u') {
      base = `w${HIRAGANA[next]}`;
      i++;
    }
    syllables.push(base);
  }
  let out = '';
  for (let i = 0; i < syllables.length; i++) {
    const s = syllables[i];
    const next = syllables[i + 1];
    if (s === 'っ') {
      // Doubles the next consonant (っち→tch); dropped at the end or before a vowel.
      if (next && /^[^aeiou]/.test(next)) out += next.startsWith('ch') ? 't' : next[0];
      continue;
    }
    out += s === 'n' && next && /^[aeiouy]/.test(next) ? "n'" : s;
  }
  return out || null;
}

function japanese(name) {
  return tokenise(name, JA_GLOSSARY, isKanaChar, romaniseKana, (ch) => /\s/u.test(ch) || ch === '・');
}

// ---------------------------------------------------------------------------------------------
// (d) Korean: Revised Romanization. Only liaison and ㄹㄹ→ll are applied, not the full set of
// consonant assimilation rules (for example ㄱ+ㄴ→ngn): a known, documented gap.

const INITIALS = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const VOWELS = [
  'a',
  'ae',
  'ya',
  'yae',
  'eo',
  'e',
  'yeo',
  'ye',
  'o',
  'wa',
  'wae',
  'oe',
  'yo',
  'u',
  'wo',
  'we',
  'wi',
  'yu',
  'eu',
  'ui',
  'i',
];
// Each final as [romanised when it stays, the part that stays before a silent initial, the part that moves over].
const FINALS = [
  ['', '', ''],
  ['k', '', 'g'],
  ['k', '', 'kk'],
  ['k', 'k', 's'],
  ['n', '', 'n'],
  ['n', 'n', 'j'],
  ['n', 'n', ''],
  ['t', '', 'd'],
  ['l', '', 'r'],
  ['k', 'l', 'g'],
  ['m', 'l', 'm'],
  ['l', 'l', 'b'],
  ['l', 'l', 's'],
  ['l', 'l', 't'],
  ['p', 'l', 'p'],
  ['l', 'l', ''],
  ['m', '', 'm'],
  ['p', '', 'b'],
  ['p', 'p', 's'],
  ['t', '', 's'],
  ['t', '', 'ss'],
  ['ng', 'ng', ''],
  ['t', '', 'j'],
  ['t', '', 'ch'],
  ['k', '', 'k'],
  ['t', '', 't'],
  ['p', '', 'p'],
  ['t', '', ''],
];
const SILENT_INITIAL = 11;
const RIEUL = 5;
const FINAL_RIEUL = 8;

function decompose(ch) {
  const code = ch.codePointAt(0) - 0xac00;
  if (code < 0 || code > 0xd7a3 - 0xac00) return null;
  return { initial: Math.floor(code / 588), vowel: Math.floor((code % 588) / 28), final: code % 28 };
}

function romaniseHangulWord(word) {
  const syllables = [...word].map(decompose);
  if (syllables.some((s) => s === null)) return null;
  let out = '';
  for (let i = 0; i < syllables.length; i++) {
    const { initial, vowel, final } = syllables[i];
    const prev = syllables[i - 1];
    let onset = INITIALS[initial];
    if (prev && initial === SILENT_INITIAL) onset = FINALS[prev.final][2];
    else if (prev && initial === RIEUL && prev.final === FINAL_RIEUL) onset = 'l';
    const next = syllables[i + 1];
    const coda = next && next.initial === SILENT_INITIAL ? FINALS[final][1] : FINALS[final][0];
    out += onset + VOWELS[vowel] + coda;
  }
  return out;
}

const isHangulSyllable = (ch) => decompose(ch) !== null;

function korean(name) {
  return tokenise(name, {}, isHangulSyllable, romaniseHangulWord);
}

// ---------------------------------------------------------------------------------------------

const latinLabel = (label) => (typeof label === 'string' && isLatinText(label) ? label.trim() : null);
const isJapanese = (name, country) => KANA.test(name) || (HAN.test(name) && country === 'JP');

/** Candidate displays for rules (b) to (e), in order; each is computed lazily. */
function* wholeNameCandidates(name, country, options) {
  if (CYRILLIC_OR_GREEK.test(name)) yield () => transliterateCyrillicGreek(name, country);
  if (HAN.test(name) && country !== 'JP' && !KANA.test(name)) yield () => chinese(name, options.toPinyin);
  if (isJapanese(name, country) || HANGUL.test(name)) {
    yield () => latinLabel(options.wikidataLabel);
    if (isJapanese(name, country)) yield () => japanese(name);
    else yield () => korean(name);
  }
  if (ARABIC.test(name)) yield () => latinLabel(options.wikidataLabel);
}

/**
 * `{display, original}` for a ski-area name: `display` is Latin when a rule could produce it, and
 * `original` is the (first) non-Latin form when `display` differs from the name, otherwise null.
 * Never throws; a name that no rule converts is kept as it is.
 */
export function englishName(name, country, options = {}) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed || isLatinText(trimmed)) return { display: trimmed, original: null };
  const kept = { display: trimmed, original: null };
  try {
    const fromPart = existingLatinPart(trimmed);
    if (fromPart) return fromPart;
    for (const candidate of wholeNameCandidates(trimmed, country, options ?? {})) {
      const display = candidate();
      if (display && isLatinText(display) && display !== trimmed) return { display, original: trimmed };
    }
  } catch {
    return kept;
  }
  return kept;
}

/** True when the name has no Latin part and a Wikidata label could name it (rules d and e). */
export function needsWikidataLabel(name, country) {
  if (typeof name !== 'string' || isLatinText(name.trim())) return false;
  try {
    if (existingLatinPart(name.trim())) return false;
  } catch {
    return false;
  }
  return KANA.test(name) || HANGUL.test(name) || ARABIC.test(name) || (HAN.test(name) && country === 'JP');
}

/** Name coverage of generated areas: converted (have `originalName`) and still non-Latin, per country. */
export function nameCoverage(areas) {
  let converted = 0;
  let keptNonLatin = 0;
  const counts = new Map();
  for (const area of areas) {
    if (area.originalName) converted++;
    if (!isLatinText(area.name)) {
      keptNonLatin++;
      const key = area.country || '??';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { total: areas.length, converted, keptNonLatin, keptByCountry: Object.fromEntries(sorted) };
}

export function formatCoverage(coverage) {
  const byCountry = Object.entries(coverage.keptByCountry).map(([code, n]) => `${code} ${n}`);
  return [
    `Names: ${coverage.total} areas, ${coverage.converted} shown in English/Latin with the original kept, ${coverage.keptNonLatin} kept in the original script`,
    `Kept non-Latin by country: ${byCountry.length > 0 ? byCountry.join(', ') : 'none'}`,
  ].join('\n');
}
