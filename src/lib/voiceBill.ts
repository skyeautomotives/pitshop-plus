// Turns a spoken bill ("KL 07 AB 1234 Rajesh 98765 43210 engine oil 450 labour 500")
// into bill fields. Works on English and Malayalam text, and on both mixed.

export interface VoiceItem {
  description: string;
  quantity: string;
  price: string;
  /** Set when the name was matched to an item the workshop has billed before. */
  known: boolean;
}

export interface VoiceBill {
  customerName: string;
  phone: string;
  vehicleReg: string;
  items: VoiceItem[];
  labour: string;
  painting: string;
  washing: string;
  discount: { mode: "amount" | "percent"; value: string } | null;
  /** Words that could not be placed anywhere. */
  leftover: string[];
}

/** An item the workshop has billed before, with its last price. */
export interface KnownItem {
  description: string;
  price: string;
}

// ---------- Malayalam to Latin letters (for matching, not for display) ----------

const ML_VOWELS: Record<string, string> = {
  "അ": "a", "ആ": "aa", "ഇ": "i", "ഈ": "ii", "ഉ": "u", "ഊ": "uu", "ഋ": "ru",
  "എ": "e", "ഏ": "ee", "ഐ": "ai", "ഒ": "o", "ഓ": "oo", "ഔ": "au",
};
const ML_SIGNS: Record<string, string> = {
  "ാ": "aa", "ി": "i", "ീ": "ii", "ു": "u", "ൂ": "uu", "ൃ": "ru", "െ": "e", "േ": "ee",
  "ൈ": "ai", "ൊ": "o", "ോ": "oo", "ൌ": "au", "ൗ": "au",
};
const ML_CONSONANTS: Record<string, string> = {
  "ക": "k", "ഖ": "kh", "ഗ": "g", "ഘ": "gh", "ങ": "ng", "ച": "ch", "ഛ": "ch", "ജ": "j", "ഝ": "jh", "ഞ": "nj",
  "ട": "t", "ഠ": "t", "ഡ": "d", "ഢ": "d", "ണ": "n", "ത": "th", "ഥ": "th", "ദ": "d", "ധ": "d", "ന": "n",
  "പ": "p", "ഫ": "f", "ബ": "b", "ഭ": "b", "മ": "m", "യ": "y", "ര": "r", "ല": "l", "വ": "v", "ശ": "sh",
  "ഷ": "sh", "സ": "s", "ഹ": "h", "ള": "l", "ഴ": "zh", "റ": "r",
};
const ML_CHILLU: Record<string, string> = { "ൺ": "n", "ൻ": "n", "ർ": "r", "ൽ": "l", "ൾ": "l", "ൿ": "k", "ം": "m", "ഃ": "h" };
const VIRAMA = "്";

export function transliterate(text: string): string {
  let out = "";
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c in ML_VOWELS) out += ML_VOWELS[c];
    else if (c in ML_CHILLU) out += ML_CHILLU[c];
    else if (c in ML_CONSONANTS) {
      const next = chars[i + 1];
      // "റ്റ" sounds like "tt".
      if (c === "റ" && next === VIRAMA && chars[i + 2] === "റ") {
        out += "tt";
        i += 2;
        if (chars[i + 1] === VIRAMA) i++;
        else if (!(chars[i + 1] in ML_SIGNS)) out += "a";
        continue;
      }
      out += ML_CONSONANTS[c];
      if (next === VIRAMA) i++;
      else if (!(next in ML_SIGNS)) out += "a";
    } else if (c in ML_SIGNS) out += ML_SIGNS[c];
    else if (c === VIRAMA || c === "‌" || c === "‍") continue;
    else out += c.toLowerCase();
  }
  return out;
}

/**
 * A rough sound key, so "engine oil" and "എഞ്ചിൻ ഓയിൽ" (enchin oyil) give the same key.
 * Vowels are dropped and letters that sound alike are grouped.
 */
export function soundKey(text: string): string {
  let s = transliterate(text).toLowerCase().replace(/[^a-z0-9]/g, "");
  s = s
    .replace(/ph/g, "f")
    .replace(/ch|sh|zh/g, (m) => (m === "ch" ? "j" : m === "sh" ? "s" : "l"))
    .replace(/th/g, "t")
    .replace(/ck/g, "k")
    .replace(/x/g, "ks")
    .replace(/qu?/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/g(?=[eiy])/g, "j")
    .replace(/c/g, "k")
    .replace(/ng/g, "n");
  const groups: Record<string, string> = { b: "p", f: "p", d: "t", g: "k", z: "s", w: "v", m: "n" };
  let key = "";
  for (const ch of s) {
    if ("aeiouyh".includes(ch)) continue;
    const g = groups[ch] ?? ch;
    if (key.endsWith(g)) continue;
    key += g;
  }
  return key;
}

// ---------- Numbers ----------

const EN_NUMBERS: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80,
  ninety: 90, hundred: 100, thousand: 1000, lakh: 100000, lakhs: 100000, lac: 100000,
};

// Malayalam number words, including the joining forms ("നൂറ്റി" in "നൂറ്റി അമ്പത്").
// Longest first, so a word is split into its parts ("ഇരുപത്തിയഞ്ച്" = 20 + 5).
const ML_NUMBERS: [string, number][] = (
  [
    ["പൂജ്യം", 0], ["ഒന്ന്", 1], ["ഒരു", 1], ["രണ്ട്", 2], ["മൂന്ന്", 3], ["നാല്", 4], ["അഞ്ച്", 5], ["ആറ്", 6],
    ["ഏഴ്", 7], ["എട്ട്", 8], ["ഒമ്പത്", 9], ["ഒൻപത്", 9], ["പത്ത്", 10], ["പതിനൊന്ന്", 11], ["പന്ത്രണ്ട്", 12],
    ["പതിമൂന്ന്", 13], ["പതിനാല്", 14], ["പതിനഞ്ച്", 15], ["പതിനാറ്", 16], ["പതിനേഴ്", 17], ["പതിനെട്ട്", 18],
    ["പത്തൊമ്പത്", 19], ["ഇരുപത്", 20], ["ഇരുപത്തി", 20], ["മുപ്പത്", 30], ["മുപ്പത്തി", 30], ["നാല്പത്", 40],
    ["നാൽപത്", 40], ["നാൽപ്പത്", 40], ["നാല്പത്തി", 40], ["നാൽപത്തി", 40], ["നാൽപ്പത്തി", 40], ["അമ്പത്", 50],
    ["അൻപത്", 50], ["അമ്പത്തി", 50], ["അൻപത്തി", 50], ["അറുപത്", 60], ["അറുപത്തി", 60], ["എഴുപത്", 70],
    ["എഴുപത്തി", 70], ["എൺപത്", 80], ["എൺപത്തി", 80], ["തൊണ്ണൂറ്", 90], ["തൊണ്ണൂറ്റി", 90],
    ["നൂറ്", 100], ["നൂറ്റി", 100], ["ഇരുനൂറ്", 200], ["ഇരുനൂറ്റി", 200], ["മുന്നൂറ്", 300], ["മുന്നൂറ്റി", 300],
    ["നാനൂറ്", 400], ["നാനൂറ്റി", 400], ["അഞ്ഞൂറ്", 500], ["അഞ്ഞൂറ്റി", 500], ["അറുനൂറ്", 600], ["അറുനൂറ്റി", 600],
    ["എഴുനൂറ്", 700], ["എഴുനൂറ്റി", 700], ["എണ്ണൂറ്", 800], ["എണ്ണൂറ്റി", 800], ["തൊള്ളായിരം", 900],
    ["തൊള്ളായിരത്തി", 900], ["ആയിരം", 1000], ["ആയിരത്തി", 1000], ["രണ്ടായിരം", 2000], ["രണ്ടായിരത്തി", 2000],
    ["മൂവായിരം", 3000], ["മൂവായിരത്തി", 3000], ["നാലായിരം", 4000], ["നാലായിരത്തി", 4000], ["അയ്യായിരം", 5000],
    ["അയ്യായിരത്തി", 5000], ["ലക്ഷം", 100000],
    // After a joining "ി" the next vowel glides: "ഇരുപത്തി" + "യഞ്ച്".
    ["യൊന്ന്", 1], ["യഞ്ച്", 5], ["യാറ്", 6], ["യേഴ്", 7], ["യെട്ട്", 8], ["യൊമ്പത്", 9], ["യൊൻപത്", 9],
  ] as [string, number][]
).sort((a, b) => b[0].length - a[0].length);

const GLIDE_VOWELS: Record<string, string> = { "ാ": "ആ", "ി": "ഇ", "ീ": "ഈ", "ു": "ഉ", "െ": "എ", "േ": "ഏ", "ൊ": "ഒ", "ോ": "ഓ" };

/** The number parts of a Malayalam word, or null if it isn't a number. */
function mlNumberParts(word: string): number[] | null {
  const parts: number[] = [];
  let rest = word;
  while (rest) {
    let hit = ML_NUMBERS.find(([w]) => rest.startsWith(w));
    // After a joining "ി" the next number starts with "യ": "നാനൂറ്റിയമ്പത്" = 400 + 50.
    if (!hit && rest.startsWith("യ") && parts.length) {
      const after = rest[1] ?? "";
      const vowel = GLIDE_VOWELS[after];
      const bare = vowel ? vowel + rest.slice(2) : "അ" + rest.slice(1);
      const again = ML_NUMBERS.find(([w]) => bare.startsWith(w));
      if (again) hit = [rest.slice(0, rest.length - (bare.length - again[0].length)), again[1]];
    }
    if (!hit) return null;
    parts.push(hit[1]);
    rest = rest.slice(hit[0].length);
  }
  return parts.length ? parts : null;
}

// English number words as Malayalam speech recognition writes them ("ഫോർ ഫിഫ്റ്റി" = four fifty).
const ML_EN_NUMBERS: Record<string, number> = {
  "സീറോ": 0, "സിറോ": 0, "വൺ": 1, "വൻ": 1, "ടു": 2, "റ്റു": 2, "ത്രീ": 3, "ഫോർ": 4, "ഫോറ്": 4, "ഫൈവ്": 5,
  "സിക്സ്": 6, "സെവൻ": 7, "സെവെൻ": 7, "എയ്റ്റ്": 8, "എയിറ്റ്": 8, "എയ്‌റ്റ്": 8, "നൈൻ": 9, "ടെൻ": 10,
  "ഇലവൻ": 11, "ഇലെവൻ": 11, "ട്വൽവ്": 12, "ട്വെൽവ്": 12, "തേർട്ടീൻ": 13, "തെർട്ടീൻ": 13, "ഫോർട്ടീൻ": 14,
  "ഫിഫ്റ്റീൻ": 15, "സിക്സ്റ്റീൻ": 16, "സെവന്റീൻ": 17, "എയ്റ്റീൻ": 18, "നൈന്റീൻ": 19, "ട്വന്റി": 20,
  "ട്വെന്റി": 20, "തേർട്ടി": 30, "തെർട്ടി": 30, "തർട്ടി": 30, "ഫോർട്ടി": 40, "ഫിഫ്റ്റി": 50, "സിക്സ്റ്റി": 60,
  "സെവന്റി": 70, "എയ്റ്റി": 80, "എയിറ്റി": 80, "നൈന്റി": 90, "ഹൺഡ്രഡ്": 100, "ഹൻഡ്രഡ്": 100,
  "ഹണ്ട്രഡ്": 100, "ഹൺട്രഡ്": 100, "തൗസൻഡ്": 1000, "തൗസന്റ്": 1000, "തൌസൻഡ്": 1000, "തൗസണ്ട്": 1000,
  "ലാഖ്": 100000, "ലാക്ക്": 100000,
};
const ML_EN_LATIN = Object.entries(ML_EN_NUMBERS).map(([w, v]) => [transliterate(w), v] as const);

/** An English number word in Malayalam letters, allowing for small spelling differences. */
function mlEnglishNumber(word: string): number | null {
  if (word in ML_EN_NUMBERS) return ML_EN_NUMBERS[word];
  const latin = transliterate(word);
  if (latin.length < 5) return null;
  const hit = ML_EN_LATIN.find(([w]) => w.length >= 5 && editDistance(latin, w) <= 1);
  return hit ? hit[1] : null;
}

/** Number parts of one word (English or Malayalam), or null. */
function numberParts(word: string): number[] | null {
  if (word in EN_NUMBERS) return [EN_NUMBERS[word]];
  if (/[\u0d00-\u0d7f]/.test(word)) {
    const en = mlEnglishNumber(word);
    return en !== null ? [en] : mlNumberParts(word);
  }
  return null;
}

/** Adds up number parts the way they are spoken: "four hundred fifty", "four fifty", "നൂറ്റി അമ്പത്". */
function combine(parts: number[]): number {
  let total = 0;
  let current = 0;
  let prev = -1;
  for (const v of parts) {
    if (v === 100) current = (current || 1) * 100;
    else if (v === 1000 || v === 100000) {
      total += (current || 1) * v;
      current = 0;
    } else if (prev > 0 && prev < 100 && current === prev && v >= 10 && v < 100) {
      // "four fifty" = 450, "eleven fifty" = 1150.
      current = current * 100 + v;
    } else current += v;
    prev = v;
  }
  return total + current;
}

// ---------- Words with a meaning ----------

type Field = "name" | "phone" | "vehicle" | "labour" | "painting" | "washing" | "discount" | "km" | "advance" | "model";

// Literal words (English, and Malayalam as recognisers write them).
const KEYWORDS: [string[], Field][] = [
  [["customer name", "customer", "name", "mister", "mr", "പേര്", "കസ്റ്റമർ", "കസ്റ്റമറുടെ പേര്", "ഉടമ"], "name"],
  [["phone number", "mobile number", "phone", "mobile", "contact", "ഫോൺ നമ്പർ", "മൊബൈൽ നമ്പർ", "ഫോൺ", "മൊബൈൽ"], "phone"],
  [["vehicle number", "registration number", "vehicle", "registration", "reg number", "reg no", "car number", "bike number", "വണ്ടി നമ്പർ", "വാഹന നമ്പർ", "വണ്ടി", "വാഹനം", "രജിസ്ട്രേഷൻ"], "vehicle"],
  [["labour charge", "labor charge", "labour", "labor", "service charge", "work charge", "ലേബർ ചാർജ്", "ലേബർ", "പണിക്കൂലി", "കൂലി", "സർവീസ് ചാർജ്"], "labour"],
  [["painting charge", "painting", "paint work", "പെയിന്റിംഗ്", "പെയിന്റിങ്", "പെയിന്റ്"], "painting"],
  [["washing charge", "washing", "water wash", "wash", "വാഷിംഗ്", "വാഷിങ്", "വാഷ്", "കഴുകൽ"], "washing"],
  [["discount", "less", "ഡിസ്കൗണ്ട്", "ഡിസ്‌കൗണ്ട്", "കിഴിവ്", "കുറവ്"], "discount"],
];

// The same words by sound, for English words written in Malayalam letters.
const SOUND_KEYWORDS: [string, Field][] = [
  ["customer", "name"],
  ["labour", "labour"],
  ["painting", "painting"],
  ["washing", "washing"],
  ["discount", "discount"],
  ["vehicle", "vehicle"],
  ["mobile", "phone"],
].map(([w, f]) => [soundKey(w), f as Field]);

const FILLERS = new Set([
  "rs", "rupees", "rupee", "rupaye", "inr", "and", "then", "next", "plus", "also", "is", "for", "the", "of", "at", "@", "price",
  "amount", "cost", "number", "no", "item", "items", "bill", "each", "per", "piece", "ഒന്നിന്", "ഓരോന്നിനും",
  "രൂപ", "രൂപയ്ക്ക്", "രൂപയുടെ", "പിന്നെ", "ഉം", "അടുത്തത്", "ആണ്", "വില", "ഐറ്റം", "നമ്പർ",
]);
const UNIT_WORDS = new Set([
  "nos", "no", "number", "numbers", "pcs", "pc", "piece", "pieces", "litre", "litres", "liter", "liters", "ltr", "l", "kg", "set", "sets",
  "എണ്ണം", "ലിറ്റർ", "കിലോ", "സെറ്റ്",
]);
const TIMES_WORDS = new Set(["x", "into", "times", "*", "×", "multiplied"]);
const PERCENT_WORDS = new Set(["percent", "percentage", "%", "ശതമാനം", "പേഴ്സന്റ്"]);
const SEPARATORS = new Set([",", ";", "|", "."]);

// ---------- Tokens ----------

type Token =
  | { kind: "word"; text: string }
  | { kind: "num"; value: number; text: string; digits: string; spokenDigits: boolean }
  | { kind: "sep" }
  | { kind: "key"; field: Field };

function rawTokens(text: string): string[] {
  const s = text
    .normalize("NFC")
    // Malayalam digits.
    .replace(/[൦-൯]/g, (d) => String(d.charCodeAt(0) - 0x0d66))
    // Recognisers sometimes write "four fifty" as a time.
    .replace(/\b(\d{1,2}):(\d{2})\b/g, "$1$2")
    // "1,150" is a number; other commas separate items.
    .replace(/(\d),(\d{3})\b/g, "$1$2")
    .replace(/₹\s*/g, " ")
    .replace(/(\d)\s*\/-/g, "$1")
    .replace(/(\d)(%)/g, "$1 $2")
    // Keep "1.5" but treat a full stop at the end of a phrase as a break.
    .replace(/\.(?!\d)/g, " . ")
    .replace(/[,;|।\n]/g, (m) => ` ${m === "\n" || m === "।" ? "." : m} `)
    .replace(/[!?()"]/g, " ");
  return s.split(/\s+/).filter(Boolean);
}

function lower(w: string): string {
  return w.toLowerCase();
}

/** Splits "450rs" or "450രൂപ" into the number and the rest. */
function splitAmountSuffix(w: string): string[] {
  const m = /^(\d+(?:\.\d+)?)(rs|rupees|രൂപ|\/-|nos|pcs|ltr|l)$/i.exec(w);
  return m ? [m[1], m[2]] : [w];
}

// Extra words for a complaint (job card).
const COMPLAINT_KEYWORDS: [string[], Field][] = [
  [["kilometre", "kilometres", "kilometer", "kilometers", "km", "kms", "odometer", "meter reading", "reading", "കിലോമീറ്റർ", "കി.മീ", "ഓടിയത്"], "km"],
  [["advance", "advance amount", "അഡ്വാൻസ്", "മുൻകൂർ"], "advance"],
  [["vehicle name", "model", "bike model", "car model", "വണ്ടിയുടെ പേര്", "മോഡൽ"], "model"],
];

function tokenize(text: string, keywords: [string[], Field][] = KEYWORDS): Token[] {
  const words: string[] = [];
  // "double nine" = "nine nine".
  for (const w of rawTokens(text).flatMap(splitAmountSuffix)) {
    const prev = words[words.length - 1];
    if (prev && /^(double|triple|ഡബിൾ|ട്രിപ്പിൾ|ട്രിപ്പിൽ)$/i.test(prev) && numberParts(lower(w))?.length === 1) {
      words.pop();
      words.push(w, w);
      if (/^(triple|ട്രിപ്പിൾ|ട്രിപ്പിൽ)$/i.test(prev)) words.push(w);
    } else words.push(w);
  }
  const out: Token[] = [];
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    const lw = lower(w);
    if (SEPARATORS.has(w)) {
      out.push({ kind: "sep" });
      i++;
      continue;
    }
    // Keywords, longest phrase first.
    let matched: { field: Field; len: number } | null = null;
    for (const [phrases, field] of keywords) {
      for (const p of phrases) {
        const parts = p.split(" ");
        if (parts.length > words.length - i) continue;
        if (parts.every((part, k) => lower(words[i + k]) === part) && (!matched || parts.length > matched.len))
          matched = { field, len: parts.length };
      }
    }
    if (!matched && /[ഀ-ൿ]/.test(w)) {
      const key = soundKey(w);
      const hit = key.length >= 3 ? SOUND_KEYWORDS.find(([k]) => k === key) : undefined;
      if (hit) matched = { field: hit[1], len: 1 };
    }
    if (matched) {
      out.push({ kind: "key", field: matched.field });
      i += matched.len;
      continue;
    }
    // Numbers: digits, or a run of number words.
    if (/^\d+(\.\d+)?$/.test(w)) {
      out.push({ kind: "num", value: Number(w), text: w, digits: w.includes(".") ? "" : w, spokenDigits: false });
      i++;
      continue;
    }
    const first = numberParts(lw);
    if (first) {
      const run: number[][] = [first];
      const runWords = [w];
      let j = i + 1;
      while (j < words.length) {
        const lj = lower(words[j]);
        const p = numberParts(lj);
        if (!p) break;
        run.push(p);
        runWords.push(words[j]);
        j++;
      }
      // "nine eight four seven..." is a phone number said digit by digit.
      const singleDigits = run.every((p) => p.length === 1 && p[0] < 10);
      if (singleDigits && run.length >= 3) {
        const digits = run.map((p) => String(p[0])).join("");
        out.push({ kind: "num", value: Number(digits), text: runWords.join(" "), digits, spokenDigits: true });
      } else {
        const value = combine(run.flat());
        out.push({ kind: "num", value, text: runWords.join(" "), digits: String(value), spokenDigits: false });
      }
      i = j;
      continue;
    }
    out.push({ kind: "word", text: w });
    i++;
  }
  return out;
}

// ---------- Phone and vehicle number ----------

/** Indian vehicle state codes. */
const STATES = new Set(
  "AN AP AR AS BR CG CH DD DL DN GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD OR PB PY RJ SK TN TR TS UK UP WB".split(" "),
);

// Letter names as Malayalam recognisers write them ("കെ എൽ" = KL).
const ML_LETTERS: Record<string, string> = {
  "എ": "A", "ഏ": "A", "ബി": "B", "സി": "C", "ഡി": "D", "ഇ": "E", "ഈ": "E", "എഫ്": "F", "ജി": "G", "എച്ച്": "H",
  "ഐ": "I", "ജെ": "J", "കെ": "K", "എൽ": "L", "എം": "M", "എൻ": "N", "ഒ": "O", "ഓ": "O", "പി": "P", "ക്യു": "Q",
  "ആർ": "R", "എസ്": "S", "ടി": "T", "യു": "U", "വി": "V", "ഡബ്ല്യു": "W", "എക്സ്": "X", "വൈ": "Y", "ഇസഡ്": "Z",
  "സെഡ്": "Z", "കെഎൽ": "KL", "ബീ": "B", "സീ": "C", "ഡീ": "D", "ജീ": "G", "ജേ": "J", "കേ": "K", "പീ": "P",
  "ക്യൂ": "Q", "ടീ": "T", "യൂ": "U", "വീ": "V", "ഡബ്ല്യൂ": "W", "എക്സ്‌": "X", "എല്": "L", "എൽഎൽ": "LL",
};

/** The letters and digits a token adds to a vehicle number, or null. */
function regPiece(t: Token): string | null {
  if (t.kind === "num") return t.digits || null;
  if (t.kind !== "word") return null;
  if (t.text in ML_LETTERS) return ML_LETTERS[t.text];
  const up = t.text.toUpperCase().replace(/[-.]/g, "");
  return /^[A-Z0-9]+$/.test(up) && up.length <= 10 ? up : null;
}

const REG = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/;

function formatReg(m: RegExpExecArray): string {
  return [m[1], m[2].padStart(2, "0"), m[3], m[4]].filter(Boolean).join(" ");
}

/** Finds a vehicle number starting at token i. Returns it and how many tokens it used. */
function vehicleAt(tokens: Token[], i: number, afterKeyword: boolean): { reg: string; len: number } | null {
  const first = regPiece(tokens[i]);
  if (!first) return null;
  let best: { reg: string; len: number } | null = null;
  let s = "";
  for (let j = i; j < tokens.length && j < i + 10; j++) {
    const piece = regPiece(tokens[j]);
    if (!piece) break;
    s += piece;
    if (s.length > 12) break;
    const m = REG.exec(s);
    const likely = m && STATES.has(m[1]) && m[4].length >= 3 && (m[3] !== "" || (m[1] === "KL" && m[4].length === 4));
    if (m && STATES.has(m[1]) && (likely || afterKeyword)) best = { reg: formatReg(m), len: j - i + 1 };
  }
  if (best) return best;
  if (afterKeyword) {
    // Any other format, said after "vehicle number".
    let reg = "";
    let len = 0;
    for (let j = i; j < tokens.length; j++) {
      const piece = regPiece(tokens[j]);
      if (!piece || reg.length + piece.length > 12) break;
      reg += piece;
      len++;
    }
    if (reg.length >= 4 && /\d/.test(reg)) return { reg, len };
  }
  return null;
}

/** Finds a 10 digit mobile number starting at token i. */
function phoneAt(tokens: Token[], i: number, afterKeyword: boolean): { phone: string; len: number } | null {
  let s = "";
  for (let j = i; j < tokens.length && j < i + 12; j++) {
    const t = tokens[j];
    if (t.kind !== "num" || !t.digits) break;
    s += t.digits;
    const d = s.replace(/^(\+?91|0)(?=\d{10}$)/, "");
    if (d.length === 10 && /^[6-9]/.test(d)) return { phone: `${d.slice(0, 5)} ${d.slice(5)}`, len: j - i + 1 };
    if (afterKeyword && d.length >= 6 && (j + 1 >= tokens.length || tokens[j + 1].kind !== "num")) return { phone: s, len: j - i + 1 };
    if (s.length > 12) break;
  }
  return null;
}

// ---------- Item names ----------

/** "ഓയിലിന്" (for the oil) -> "ഓയിൽ". */
function stripMlCase(word: string): string {
  if (!/[ഀ-ൿ]$/.test(word) || [...word].length < 4) return word;
  const chillu: Record<string, string> = { "ല": "ൽ", "ന": "ൻ", "ര": "ർ", "ണ": "ൺ", "ള": "ൾ" };
  for (const suffix of ["ിന്", "ിനു", "ക്ക്", "ിന്റെ", "ുടെ"]) {
    if (word.endsWith(suffix)) {
      const stem = word.slice(0, -suffix.length);
      const last = stem.slice(-1);
      return last in chillu ? stem.slice(0, -1) + chillu[last] : stem;
    }
  }
  return word;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9ഀ-ൿ]/g, "");

/** The workshop's own item that sounds like what was said, if there is one. */
export function matchKnownItem(spoken: string, known: KnownItem[]): KnownItem | null {
  const p = plain(spoken);
  if (!p) return null;
  const exact = known.find((k) => plain(k.description) === p);
  if (exact) return exact;
  const key = soundKey(spoken);
  if (key.length < 2) return null;
  let best: { item: KnownItem; score: number } | null = null;
  for (const k of known) {
    const kk = soundKey(k.description);
    if (!kk) continue;
    const d = editDistance(key, kk);
    const allowed = Math.max(key.length, kk.length) >= 6 ? 1 : 0;
    if (d <= allowed && (!best || d < best.score)) best = { item: k, score: d };
  }
  return best?.item ?? null;
}

// Common first words of part and job names, to tell where a spoken name ends.
const ITEM_WORDS = new Set(
  (
    "engine oil brake pad pads shoe filter air clutch chain sprocket spark plug battery tyre tire tube bulb light head horn mirror " +
    "cable bearing gear service general coolant grease belt fuse wiper glass seat handle lever piston ring gasket kit washer nut " +
    "bolt bush mount shock absorber fork disc rotor pump radiator alternator starter fan ac indicator silencer front rear new " +
    "wheel alignment balancing puncture body side stand fitting repair change top overhaul carburettor carburetor nozzle injector"
  )
    .split(" ")
    .map(soundKey),
);

function isItemWord(word: string, known: KnownItem[]): boolean {
  const key = soundKey(word);
  return Boolean(key) && (ITEM_WORDS.has(key) || known.some((k) => soundKey(k.description.split(/\s+/)[0] ?? "") === key));
}

/** Where the first item word is, after at least one word that isn't one (0 if none). */
function itemStart(words: string[], known: KnownItem[]): number {
  if (isItemWord(words[0], known)) return 0;
  for (let k = 1; k < words.length && k <= 4; k++) if (isItemWord(words[k], known)) return k;
  return 0;
}

/** How many of the words before a price are the customer's name. */
function nameEnd(words: string[], known: KnownItem[]): number {
  for (let k = 1; k < words.length; k++) if (isItemWord(words[k], known)) return Math.min(k, 4);
  return words.length >= 3 ? 2 : 1;
}

function tidyItem(words: string[]): string {
  const s = words.join(" ").trim();
  return /^[a-z]/.test(s) ? s[0].toUpperCase() + s.slice(1) : s;
}

function tidyName(words: string[]): string {
  return words
    .map((w) => (/^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ")
    .trim();
}

// ---------- Putting it together ----------

function amount(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

export function parseVoiceBill(text: string, known: KnownItem[] = []): VoiceBill {
  const tokens = tokenize(text);
  const out: VoiceBill = {
    customerName: "",
    phone: "",
    vehicleReg: "",
    items: [],
    labour: "",
    painting: "",
    washing: "",
    discount: null,
    leftover: [],
  };

  let field: Field | null = null;
  let words: string[] = [];
  let qty: number | null = null;
  // Words that came straight after the vehicle or phone number.
  let afterId = false;

  const pushItem = (price: number | null) => {
    const name = words.filter((w) => !FILLERS.has(lower(w)));
    words = [];
    const q = qty;
    qty = null;
    if (name.length === 0) {
      if (price !== null) out.leftover.push(amount(price));
      return;
    }
    // "KL 07 AB 1234 Jose oil change 600": the words before the item are the name.
    if (afterId && price !== null && !out.customerName && out.items.length === 0 && name.length >= 2) {
      const cut = itemStart(name, known);
      if (cut > 0) out.customerName = tidyName(name.splice(0, cut));
    }
    afterId = false;
    name[name.length - 1] = stripMlCase(name[name.length - 1]);
    const spoken = tidyItem(name);
    const match = matchKnownItem(spoken, known);
    if (price === null && !match) {
      // Words said before anything else, with no price, are usually the customer's name.
      if (!out.customerName && out.items.length === 0 && name.length <= 4) out.customerName = tidyName(name);
      else out.leftover.push(spoken);
      return;
    }
    out.items.push({
      description: match ? match.description : spoken,
      quantity: q !== null ? String(q) : "1",
      price: price !== null ? amount(price) : match!.price,
      known: Boolean(match),
    });
  };

  const isWordAt = (k: number) => tokens[k]?.kind === "word" && !FILLERS.has(lower((tokens[k] as { text: string }).text));

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];

    if (tok.kind === "sep") {
      if (field === "name" && words.length) out.customerName = tidyName(words.slice(0, 4));
      else if (words.length) pushItem(null);
      words = [];
      field = null;
      afterId = false;
      continue;
    }

    if (tok.kind === "key") {
      afterId = false;
      if (field === "name" && words.length) out.customerName = tidyName(words.slice(0, 4));
      else if (words.length) pushItem(null);
      words = [];
      field = tok.field;
      // The amount for a charge comes right after its name.
      if (["labour", "painting", "washing", "discount"].includes(field)) {
        let k = i + 1;
        while (tokens[k]?.kind === "word" && FILLERS.has(lower((tokens[k] as { text: string }).text))) k++;
        const n = tokens[k];
        if (n?.kind === "num") {
          const v = amount(n.value);
          if (field === "discount") {
            const pct = tokens[k + 1]?.kind === "word" && PERCENT_WORDS.has(lower((tokens[k + 1] as { text: string }).text));
            out.discount = { mode: pct ? "percent" : "amount", value: v };
            i = pct ? k + 1 : k;
          } else {
            out[field as "labour" | "painting" | "washing"] = v;
            i = k;
          }
          field = null;
        }
      }
      continue;
    }

    // A phone or vehicle number can come anywhere, with or without its keyword.
    const phone = phoneAt(tokens, i, field === "phone");
    if (phone && (!out.phone || field === "phone")) {
      if (words.length && field === "name") out.customerName = tidyName(words.slice(0, 4));
      else if (words.length) pushItem(null);
      words = [];
      out.phone = phone.phone;
      i += phone.len - 1;
      field = null;
      afterId = true;
      continue;
    }
    const reg = vehicleAt(tokens, i, field === "vehicle");
    if (reg && (!out.vehicleReg || field === "vehicle") && !(tok.kind === "num" && field !== "vehicle")) {
      if (words.length && field === "name") out.customerName = tidyName(words.slice(0, 4));
      else if (words.length) pushItem(null);
      words = [];
      out.vehicleReg = reg.reg;
      i += reg.len - 1;
      field = null;
      afterId = true;
      continue;
    }

    if (field === "name") {
      if (tok.kind === "word") {
        if (!FILLERS.has(lower(tok.text))) words.push(tok.text);
        continue;
      }
      // A number after the name: the words before it that make an item are not the name.
      const cut = words.length >= 2 ? nameEnd(words, known) : words.length;
      out.customerName = tidyName(words.slice(0, cut));
      words = words.slice(cut);
      field = null;
    }

    if (field === "phone" || field === "vehicle") field = null;

    if (tok.kind === "word") {
      if (TIMES_WORDS.has(lower(tok.text)) || PERCENT_WORDS.has(lower(tok.text))) continue;
      words.push(tok.text);
      continue;
    }

    if (tok.kind === "num") {
      const next = tokens[i + 1];
      const nextWord = next?.kind === "word" ? lower(next.text) : "";
      // "2 nos", "1 litre"
      if (UNIT_WORDS.has(nextWord)) {
        qty = tok.value;
        i++;
        continue;
      }
      // "2 x 575", "2 into 575"
      if (TIMES_WORDS.has(nextWord) && tokens[i + 2]?.kind === "num") {
        qty = tok.value;
        const price = tokens[i + 2] as { value: number };
        i += 2;
        if (words.length) pushItem(price.value);
        else {
          // Name comes after: "2 x 575 brake pad" is unusual; keep the price for the next words.
          out.leftover.push(amount(price.value));
        }
        continue;
      }
      // "2 brake pad 1150": a small number before the name is how many.
      if (words.length === 0 && tok.value > 0 && tok.value <= 50 && isWordAt(i + 1)) {
        qty = tok.value;
        continue;
      }
      if (words.length) {
        pushItem(tok.value);
        continue;
      }
      out.leftover.push(tok.text);
    }
  }

  if (field === "name" && words.length) out.customerName = tidyName(words.slice(0, 4));
  else if (words.length) pushItem(null);
  return out;
}

/** True when nothing at all was understood. */
export function isEmptyVoiceBill(v: VoiceBill): boolean {
  return !v.customerName && !v.phone && !v.vehicleReg && v.items.length === 0 && !v.labour && !v.painting && !v.washing && !v.discount;
}

// ---------- Complaints (job cards) ----------

export interface VoiceComplaint {
  customerName: string;
  phone: string;
  vehicleReg: string;
  vehicleName: string;
  odometerKm: string;
  advance: string;
  /** Everything else that was said: the problems. */
  description: string;
}

const KM_WORDS = new Set(["km", "kms", "kilometre", "kilometres", "kilometer", "kilometers", "കിലോമീറ്റർ"]);
// Words that start a problem rather than a name.
const PROBLEM_WORDS = new Set(
  "problem issue noise sound leak leakage checking check not no starting start pulling vibration smoke heating overheating hard slow full"
    .split(" ")
    .map(soundKey),
);

const isProblemWord = (w: string) => {
  const k = soundKey(w);
  return Boolean(k) && (ITEM_WORDS.has(k) || PROBLEM_WORDS.has(k));
};

export function parseVoiceComplaint(text: string): VoiceComplaint {
  const own = KEYWORDS.filter(([, f]) => f === "name" || f === "phone" || f === "vehicle");
  const tokens = tokenize(text, [...own, ...COMPLAINT_KEYWORDS]);
  const out: VoiceComplaint = { customerName: "", phone: "", vehicleReg: "", vehicleName: "", odometerKm: "", advance: "", description: "" };
  const parts: string[] = [];
  let field: Field | null = null;
  let words: string[] = [];
  let afterId = false;

  const flush = () => {
    if (words.length === 0) return;
    if (field === "name") out.customerName = tidyName(words.slice(0, 4));
    else if (field === "model") out.vehicleName = tidyName(words.slice(0, 4));
    else {
      let run = words;
      // A name said straight after the vehicle or phone number.
      if (afterId && !out.customerName && parts.length === 0 && !isProblemWord(run[0])) {
        const k = run.findIndex(isProblemWord);
        const cut = k === -1 ? (run.length <= 3 ? run.length : 0) : Math.min(k, 3);
        if (cut > 0) {
          out.customerName = tidyName(run.slice(0, cut));
          run = run.slice(cut);
        }
      }
      if (run.length) parts.push(run.join(" "));
    }
    words = [];
    afterId = false;
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.kind === "sep") {
      flush();
      field = null;
      continue;
    }
    if (tok.kind === "key") {
      flush();
      field = tok.field;
      if (field === "km" || field === "advance") {
        let k = i + 1;
        while (tokens[k]?.kind === "word" && FILLERS.has(lower((tokens[k] as { text: string }).text))) k++;
        const n = tokens[k];
        if (n?.kind === "num") {
          if (field === "km") out.odometerKm = String(Math.round(n.value));
          else out.advance = amount(n.value);
          i = k;
        }
        field = null;
      } else if (["labour", "painting", "washing", "discount"].includes(field)) {
        // Not part of a complaint: keep the words as said.
        words.push((tok as { field: string }).field);
        field = null;
      }
      continue;
    }

    const phone = phoneAt(tokens, i, field === "phone");
    if (phone && (!out.phone || field === "phone")) {
      flush();
      out.phone = phone.phone;
      i += phone.len - 1;
      field = null;
      afterId = true;
      continue;
    }
    const reg = vehicleAt(tokens, i, field === "vehicle");
    if (reg && (!out.vehicleReg || field === "vehicle") && !(tok.kind === "num" && field !== "vehicle")) {
      flush();
      out.vehicleReg = reg.reg;
      i += reg.len - 1;
      field = null;
      afterId = true;
      continue;
    }
    if (field === "phone" || field === "vehicle") field = null;

    if (tok.kind === "num") {
      const next = tokens[i + 1];
      if ((next?.kind === "word" && KM_WORDS.has(lower(next.text))) || (next?.kind === "key" && next.field === "km")) {
        flush();
        out.odometerKm = String(Math.round(tok.value));
        i++;
        continue;
      }
      if (field === "name") {
        flush();
        field = null;
      }
      words.push(tok.text);
      continue;
    }
    if (tok.kind !== "word") continue;
    if (field === "name") {
      if (FILLERS.has(lower(tok.text))) continue;
      // A name is rarely longer than three words; then the problem starts.
      if (words.length >= 3 || (words.length >= 1 && isProblemWord(tok.text))) {
        flush();
        field = null;
      }
    }
    words.push(tok.text);
  }
  flush();

  const description = parts.join(", ").replace(/\s+/g, " ").trim();
  out.description = /^[a-z]/.test(description) ? description[0].toUpperCase() + description.slice(1) : description;
  return out;
}

export function isEmptyVoiceComplaint(v: VoiceComplaint): boolean {
  return Object.values(v).every((x) => !x);
}

// ---------- One field at a time ----------

/**
 * A spoken amount or count: "four fifty" -> "450", "നാനൂറ്റി അമ്പത് രൂപ" -> "450".
 * If no number is found, what was heard is kept so the person can see and fix it.
 */
export function spokenNumber(text: string): string {
  const nums = tokenize(text.replace(/\brs\.?(?=\d)/gi, "rs "), []).filter((t) => t.kind === "num") as Extract<Token, { kind: "num" }>[];
  if (nums.length === 0) return text.trim();
  // "4 50" or "12 500" written as separate groups of digits are one number.
  if (nums.length > 1 && nums.every((n) => !n.spokenDigits && n.digits) && nums.slice(1).every((n) => n.digits.length >= 2))
    return nums.map((n) => n.digits).join("");
  return String(nums[0].value);
}

/** A spoken phone number, as "98765 43210" when it is a mobile number. */
export function spokenPhone(text: string): string {
  const tokens = tokenize(text, []);
  for (let i = 0; i < tokens.length; i++) {
    const p = phoneAt(tokens, i, true);
    if (p) return p.phone;
  }
  const digits = tokens.map((t) => (t.kind === "num" ? t.digits : "")).join("");
  return digits || text.trim();
}

/** A spoken vehicle number: "K L seven A B twelve thirty four" -> "KL 07 AB 1234". */
export function spokenReg(text: string): string {
  const tokens = tokenize(text, []);
  for (let i = 0; i < tokens.length; i++) {
    const r = vehicleAt(tokens, i, true);
    if (r) return r.reg;
  }
  return tokens
    .map((t) => (t.kind === "num" ? t.digits : t.kind === "word" ? (regPiece(t) ?? "") : ""))
    .join("")
    .slice(0, 20);
}

/** Spoken words for a text box, with the first letter in capitals. */
export function spokenText(text: string): string {
  const s = text.replace(/\s+/g, " ").trim();
  return /^[a-z]/.test(s) ? s[0].toUpperCase() + s.slice(1) : s;
}

/** A spoken name: each word starts with a capital. */
export function spokenName(text: string): string {
  return tidyName(text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean));
}

/** One spoken part line: "2 brake pad 575" -> item, quantity and price. */
export function spokenItem(text: string, known: KnownItem[] = []): { description: string; quantity?: string; price?: string } {
  const v = parseVoiceBill(text, known);
  const item = v.items[0];
  if (item && v.items.length === 1) return { description: item.description, quantity: item.quantity, price: item.price };
  return { description: spokenText(text) };
}
