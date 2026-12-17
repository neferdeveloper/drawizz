/**
 * Turns plain Turkish (or English) spoken maths into formula source.
 *
 * There is no model here on purpose: a small deterministic compiler is predictable,
 * works offline, and can show the user exactly what it understood, which a remote model
 * cannot promise on a tablet with no connection. Anything it does not recognise is left
 * alone and reported, so nothing silently changes a formula.
 */

export interface CompileResult {
  source: string;
  /** Words that were understood, in order — shown as a hint under the field. */
  understood: string[];
  /** Phrases the compiler could not map, so the UI can say so instead of guessing. */
  unknown: string[];
}

/**
 * Word matching that understands Turkish letters.
 *
 * JavaScript's `\b` is ASCII-only, so `\büç\b` never matches: "üç" is entirely
 * non-ASCII and the boundary assertions fail at both ends. These helpers use Unicode
 * letter lookarounds instead, which is what makes spoken Turkish work at all.
 */
function wordPattern(word: string): RegExp {
  return new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`, 'gu');
}

const GREEK: Record<string, string> = {
  alfa: 'alpha',
  alpha: 'alpha',
  beta: 'beta',
  gamma: 'gamma',
  delta: 'delta',
  epsilon: 'epsilon',
  zeta: 'zeta',
  eta: 'eta',
  teta: 'theta',
  tita: 'theta',
  theta: 'theta',
  iyota: 'iota',
  kappa: 'kappa',
  lambda: 'lambda',
  lamda: 'lambda',
  mü: 'mu',
  mu: 'mu',
  nü: 'nu',
  nu: 'nu',
  ksi: 'xi',
  pi: 'pi',
  ro: 'rho',
  sigma: 'sigma',
  tau: 'tau',
  fi: 'phi',
  phi: 'phi',
  ki: 'chi',
  psi: 'psi',
  omega: 'omega',
  omega_buyuk: 'Omega',
  delta_buyuk: 'Delta',
  sigma_buyuk: 'Sigma',
  omega_büyük: 'Omega',
};

/** Symbol words, longest first so "karekök" wins over "kare". */
const SYMBOL_WORDS: [string, string][] = [
  ['kare kök', '\\sqrt'],
  ['karekök', '\\sqrt'],
  ['karesi', '^2'],
  ['kare', '^2'],
  ['küpü', '^3'],
  ['eksi sonsuz', '-\\infty'],
  ['sonsuza', '\\infty'],
  ['sonsuz', '\\infty'],
  ['çarpı', '\\times'],
  ['çarpım', '\\cdot'],
  ['bölü', '\\div'],
  ['artı', '+'],
  ['eksi', '-'],
  ['eşittir', '='],
  ['denktir', '\\equiv'],
  ['yaklaşık', '\\approx'],
  ['küçük eşit', '\\le'],
  ['büyük eşit', '\\ge'],
  ['küçüktür', '<'],
  ['büyüktür', '>'],
  ['eşit değil', '\\ne'],
  ['eşit', '='],
  ['kere', '\\times'],
  ['derece', '^{\\circ}'],
  ['yüzde', '\\%'],
  ['infinity', '\\infty'],
  ['cubed', '^3'],
  ['küp', '^3'],
  ['kısmi türev', '\\partial'],
  ['türev', "'"],
  ['plus', '+'],
  ['minus', '-'],
  ['equals', '='],
  ['times', '\\times'],
];

const NUMBER_WORDS: Record<string, string> = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  sıfır: '0',
  bir: '1',
  iki: '2',
  üç: '3',
  dört: '4',
  beş: '5',
  altı: '6',
  yedi: '7',
  sekiz: '8',
  dokuz: '9',
  on: '10',
  yirmi: '20',
  otuz: '30',
  kırk: '40',
  elli: '50',
  altmış: '60',
  yetmiş: '70',
  seksen: '80',
  doksan: '90',
  yüz: '100',
  bin: '1000',
};

export const SPOKEN_EXAMPLES_TR = [
  "integral 0'dan 1'e kadar x kare dx",
  'karekök içinde x kare artı 1',
  'a bölü b eşittir c',
  'x üzeri 2 artı y üzeri 2 eşittir r kare',
  'toplam i eşittir 1 den n e kadar i kare',
];

export const SPOKEN_EXAMPLES_EN = [
  'integral from 0 to 1 x squared dx',
  'square root of x squared plus 1',
  'a over b equals c',
  'x to the power 2 plus y squared',
  'sum from i equals 1 to n i squared',
];

/** Replaces written-out numbers, but only whole words so "5" inside "15" is untouched. */
function replaceNumberWords(text: string): { text: string; used: string[] } {
  const used: string[] = [];
  let out = text;
  for (const [word, digits] of Object.entries(NUMBER_WORDS)) {
    const pattern = wordPattern(word);
    if (pattern.test(out)) {
      used.push(word);
      out = out.replace(wordPattern(word), digits);
    }
  }
  return { text: out, used };
}

/** Read bounds without consuming the rest of the expression. */
const VALUE = String.raw`(?:[+-]|(?:eksi|artı|minus|plus)\s+)?(?:\d+(?:\.\d+)?|sonsuz|infinity|pi|[a-z])`;
const RANGE = new RegExp(
  String.raw`(?<![\p{L}\d])(?:([a-z])\s*(?:eşittir|eşit|=)\s*)?(${VALUE})\s*'?\s*[dt][ae]n\s+(${VALUE})\s*'?\s*y?[ae](?!\p{L})(?:\s+kadar)?`,
  'u',
);
const EN_RANGE = new RegExp(
  String.raw`\bfrom\s+(?:([a-z])\s*(?:equals|=)\s*)?(${VALUE})\s+to\s+(${VALUE})(?!\p{L})`,
  'u',
);
function bound(value: string) {
  return value
    .replace(/^(?:eksi|minus)\s+/, '-')
    .replace(/^(?:artı|plus)\s+/, '+')
    .replace(/sonsuz|infinity/, '\\infty')
    .replace(/pi$/, '\\pi');
}

function splitOperator(phrase: string) {
  const match =
    /(?<![\p{L}\\])((?:integral|entegral)(?:i|in)?|(?:sigma\s+)?toplam(?:ı)?|sum|çarpım(?:ı)?|product|limit|sigma(?=\s+from))(?!\p{L})/u.exec(
      phrase,
    );
  if (!match) return { prefix: '', body: phrase, differential: '' };
  const word = match[0];
  const op = /^(?:in|en)tegral/.test(word)
    ? 'int'
    : word === 'limit'
      ? 'lim'
      : /^(çarpım|product)/.test(word)
        ? 'prod'
        : 'sum';
  if (op === 'prod' && !/kadar|from/.test(phrase))
    return { prefix: '', body: phrase, differential: '' };
  let body = phrase.replace(word, ' ').trim();
  let lower = '';
  let upper = '';
  if (op === 'lim') {
    const approach =
      new RegExp(
        String.raw`([a-z])\s*(?:giderken|yaklaşırken|goes to|tends to|to|→|->)\s*(${VALUE})(?!\p{L})`,
        'u',
      ).exec(body) ??
      new RegExp(
        String.raw`([a-z])\s+(${VALUE})'?\s*(?:y?[ae])?\s+(?:giderken|yaklaşırken)`,
        'u',
      ).exec(body);
    if (approach) {
      lower = approach[1] + ' \\to ' + bound(approach[2]!);
      body = body.replace(approach[0], ' ');
    }
  } else {
    const range = RANGE.exec(body) ?? EN_RANGE.exec(body);
    if (range) {
      lower = (range[1] ? range[1] + '=' : '') + bound(range[2]!);
      upper = bound(range[3]!);
      body = body.replace(range[0], ' ');
    }
    const limits = new RegExp(
      String.raw`(üst sınır[ıi]?|üstten|yukarıdan|alt sınır[ıi]?|alttan|aşağıdan)\s*[:=]?\s*(${VALUE})(?!\p{L})`,
      'gu',
    );
    body = body.replace(limits, (_, label: string, value: string) => {
      if (/^[üy]/.test(label)) upper = bound(value);
      else lower = bound(value);
      return ' ';
    });
  }
  let differential = '';
  body = body.replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s+/g, ' ');
  if (op === 'int') {
    body = body.replace(/(?:^|\s)d\s*([a-zA-Z])$/u, (_, variable: string) => {
      differential = '\\,d' + variable;
      return '';
    });
  }
  const prefix = '\\' + op + (lower ? '_{' + lower + '}' : '') + (upper ? '^{' + upper + '}' : '');
  return { prefix, body, differential };
}

function applySymbolWords(text: string): { text: string; used: string[] } {
  let out = text;
  const used: string[] = [];
  for (const [word, replacement] of SYMBOL_WORDS) {
    const pattern = wordPattern(word);
    if (pattern.test(out)) {
      used.push(replacement || word);
      out = out.replace(wordPattern(word), replacement);
    }
  }
  return { text: out, used };
}

function replaceGreek(text: string): { text: string; used: string[] } {
  const used: string[] = [];
  // One pass with every name as an alternative, longest first. Replacing word by word
  // let a later entry match inside an earlier replacement: "teta" became `\theta`, then
  // "theta" matched the tail of that command and produced `\\theta`.
  const names = Object.keys(GREEK).sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(?<![\\\\\\p{L}])(?:${names.join('|')})(?!\\p{L})`, 'gu');
  const out = text.replace(pattern, (match) => {
    const command = GREEK[match];
    if (!command) return match;
    used.push(match);
    return `\\${command} `;
  });
  return { text: out, used };
}

/**
 * Word-level patterns that need their neighbours, applied before the token pass:
 * "üzeri 2", "alt indis 1", "bölü", "karekök içinde ...".
 */
function applyStructural(text: string): { text: string; used: string[] } {
  let out = text;
  const used: string[] = [];

  const rules: [RegExp, string, string][] = [
    // "karekök içinde X" — matched on the spoken word, because at this point the text has
    // not been turned into \sqrt yet. The filler word "içinde" must not survive.
    [/(?:karekök|kare kök)\s*(?:içinde|içindeki|içindekiler)?\s+(.+)$/gu, '\\sqrt{$1}', 'karekök'],
    [/(\S+)\s+kare(?!\p{L})/gu, '$1^{2}', 'kare'],
    [
      /(\S+)\s+(?:üzeri|üs|üstü|üzerinde)\s+((?:(?:eksi|minus)\s+)?[-+]?(?:\d+(?:\.\d+)?|\([^)]*\)|\\[a-z]+|\p{L}(?!\p{L}))(?:\^(?:\{\d+\}|\d+))?)/gu,
      '$1^{$2}',
      'üzeri',
    ],
    [/(\S+)\s+(?:alt\s*indis|altta)\s+(\d+|\p{L}+)/gu, '$1_{$2}', 'alt indis'],
    [/(\S+)\s+(?:üst\s*indis|üstte)\s+(\d+|\p{L}+)/gu, '$1^{$2}', 'üst indis'],
    [/vektör\s+(\p{L})(?!\p{L})/gu, '\\vec{$1}', 'vektör'],
    // Functions must also survive next to parentheses and in a fraction.
    [/(?<![\\\p{L}])(sin|cos|tan|cot|log|ln|exp)(?!\p{L})/gu, '\\$1', 'fonksiyon'],
    [
      /(\\(?:sin|cos|tan|cot|log|ln|exp)\s+\S+|\([^()]+\)|\S+)\s+(?:bölü|over)\s+(\\(?:sin|cos|tan|cot|log|ln|exp)\s+\S+|\([^()]+\)|\S+)/gu,
      '\\frac{$1}{$2}',
      'bölü',
    ],
  ];

  for (const [pattern, replacement, label] of rules) {
    if (pattern.test(out)) {
      used.push(label);
      out = out.replace(pattern, replacement);
    }
  }
  return { text: out, used };
}

export function compileSpoken(input: string): CompileResult {
  const raw = input.trim();
  if (!raw) return { source: '', understood: [], unknown: [] };
  const understood: string[] = [];
  let working = raw
    .replaceAll('İ', 'i')
    .replace(/\p{L}{2,}/gu, (word) => word.toLowerCase())
    .replaceAll('’', "'")
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\s+/g, ' ');
  // Separate spoken case endings before number conversion (sıfırdan bire).
  const suffixes = new RegExp(
    '(?<!\\p{L})(' +
      Object.keys(NUMBER_WORDS).join('|') +
      '|pi|sonsuz)([dt][ae]n|y?[ae])(?!\\p{L})',
    'gu',
  );
  working = working.replace(suffixes, (whole, number: string, suffix: string) =>
    Object.hasOwn(NUMBER_WORDS, whole) ? whole : number + ' ' + suffix,
  );
  const numbers = replaceNumberWords(working);
  understood.push(...numbers.used);
  const { prefix, body, differential } = splitOperator(numbers.text);
  if (prefix) understood.push(prefix);
  working = body
    .replace(/(?<!\p{L})(?:square root of|square root)(?!\p{L})/gu, 'karekök içinde')
    .replace(/(?<!\p{L})to the power(?: of)?(?!\p{L})/gu, 'üzeri')
    .replace(/(?<!\p{L})(?:squared|karesi)(?!\p{L})/gu, 'kare')
    .replace(/(?<!\p{L})divided by(?!\p{L})/gu, 'bölü')
    .replace(/(?<!\p{L})(?:sinüs|sinus)(?!\p{L})/gu, 'sin')
    .replace(/(?<!\p{L})(?:kosinüs|kosinus)(?!\p{L})/gu, 'cos')
    .replace(/(?<!\p{L})tanjant(?!\p{L})/gu, 'tan')
    .replace(/(?<!\p{L})pi sayısı(?!\p{L})/gu, 'pi')
    .replace(/(?<!\p{L})(\p{L})'(?:in|ın|un|ün)\s+(kare|küpü)(?!\p{L})/gu, '$1 $2');

  const greek = replaceGreek(working);
  const structural = applyStructural(greek.text);
  const symbols = applySymbolWords(structural.text);
  understood.push(...greek.used, ...structural.used, ...symbols.used);
  working = symbols.text;
  for (const filler of [
    'içinde',
    'içindeki',
    'için',
    'ile',
    'olan',
    'tane',
    'sayısı',
    'şeklinde',
    'the',
    'of',
  ]) {
    working = working.replace(wordPattern(filler), ' ');
  }
  const unknown = Array.from(working.matchAll(/(?<![\\\p{L}])\p{L}{3,}/gu), (match) => match[0]);
  const expression = working
    .replace(/\s+/g, ' ')
    .replace(/\s*([=+\-*/^_])\s*/g, '$1')
    .trim();
  return {
    source: [prefix, expression].filter(Boolean).join(' ') + differential,
    understood: [...new Set(understood)],
    unknown: [...new Set(unknown)],
  };
}

/** Preserve explicit TeX. A script alone can also be part of a spoken integrand. */
export function looksLikeFormulaSource(text: string): boolean {
  if (/[\\$]/.test(text)) return true;
  if (/(?:integral|entegral|toplam|limit|from|artı|üzeri|bölü|eşittir)/iu.test(text)) return false;
  return /[\^_{}]/.test(text);
}

export function normalizeFormulaInput(text: string): CompileResult {
  if (!looksLikeFormulaSource(text)) {
    const compiled = compileSpoken(text);
    if (compiled.understood.length) return compiled;
  }
  return { source: text.trim(), understood: [], unknown: [] };
}
