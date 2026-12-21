/**
 * Non-intrusive Amharic (Ge'ez / Fidel) phonetic input engine for KinKeep.
 * Transforms single ASCII keystrokes into Unicode Ge'ez syllables without blocking
 * normal typing, mobile virtual keyboards, native OS IME composition, or paste events.
 */

export type FidelRow = [string, string, string, string, string, string, string, string?];

// Standard 7 orders: [1st (ä/e), 2nd (u), 3rd (i), 4th (a), 5th (ē/E), 6th (ə/bare), 7th (o), optional 8th (wa)]
const CONSONANT_ROWS: Record<string, FidelRow> = {
  h: ["ሀ", "ሁ", "ሂ", "ሃ", "ሄ", "ህ", "ሆ", "ኋ"],
  hh: ["ሐ", "ሑ", "ሒ", "ሓ", "ሔ", "ሕ", "ሖ", "ሗ"],
  l: ["ለ", "ሉ", "ሊ", "ላ", "ሌ", "ል", "ሎ", "ሏ"],
  m: ["መ", "ሙ", "ሚ", "ማ", "ሜ", "ም", "ሞ", "ሟ"],
  r: ["ረ", "ሩ", "ሪ", "ራ", "ሬ", "ር", "ሮ", "ሯ"],
  s: ["ሰ", "ሱ", "ሲ", "ሳ", "ሴ", "ስ", "ሶ", "ሷ"],
  sh: ["ሸ", "ሹ", "ሺ", "ሻ", "ሼ", "ሽ", "ሾ", "ሿ"],
  q: ["ቀ", "ቁ", "ቂ", "ቃ", "ቄ", "ቅ", "ቆ", "ቋ"],
  b: ["በ", "ቡ", "ቢ", "ባ", "ቤ", "ብ", "ቦ", "ቧ"],
  v: ["ቨ", "ቩ", "ቪ", "ቫ", "ቬ", "ቭ", "ቮ", "ቯ"],
  t: ["ተ", "ቱ", "ቲ", "ታ", "ቴ", "ት", "ቶ", "ቷ"],
  ch: ["ቸ", "ቹ", "ቺ", "ቻ", "ቼ", "ች", "ቾ", "ቿ"],
  n: ["ነ", "ኑ", "ኒ", "ና", "ኔ", "ን", "ኖ", "ኗ"],
  ny: ["ኘ", "ኙ", "ኚ", "ኛ", "ኜ", "ኝ", "ኞ", "ኟ"],
  gn: ["ኘ", "ኙ", "ኚ", "ኛ", "ኜ", "ኝ", "ኞ", "ኟ"],
  k: ["ከ", "ኩ", "ኪ", "ካ", "ኬ", "ክ", "ኮ", "ኳ"],
  kh: ["ኸ", "ኹ", "ኺ", "ኻ", "ኼ", "ኽ", "ኾ", "ዃ"],
  w: ["ወ", "ዉ", "ዊ", "ዋ", "ዌ", "ው", "ዎ"],
  z: ["ዘ", "ዙ", "ዚ", "ዛ", "ዜ", "ዝ", "ዞ", "ዟ"],
  zh: ["ዠ", "ዡ", "ዢ", "ዣ", "ዤ", "ዥ", "ዦ", "ዧ"],
  y: ["የ", "ዩ", "ዪ", "ያ", "ዬ", "ይ", "ዮ"],
  d: ["ደ", "ዱ", "ዲ", "ዳ", "ዴ", "ድ", "ዶ", "ዷ"],
  j: ["ጀ", "ጁ", "ጂ", "ጃ", "ጄ", "ጅ", "ጆ", "ጇ"],
  g: ["ገ", "ጉ", "ጊ", "ጋ", "ጌ", "ግ", "ጎ", "ጓ"],
  tt: ["ጠ", "ጡ", "ጢ", "ጣ", "ጤ", "ጥ", "ጦ", "ጧ"],
  chh: ["ጨ", "ጩ", "ጪ", "ጫ", "ጬ", "ጭ", "ጮ", "ጯ"],
  ph: ["ጰ", "ጱ", "ጲ", "ጳ", "ጴ", "ጵ", "ጶ", "ጷ"],
  ts: ["ጸ", "ጹ", "ጺ", "ጻ", "ጼ", "ጽ", "ጾ", "ጿ"],
  x: ["ፀ", "ፁ", "ፂ", "ፃ", "ፄ", "ፅ", "ፆ"],
  f: ["ፈ", "ፉ", "ፊ", "ፋ", "ፌ", "ፍ", "ፎ", "ፏ"],
  p: ["ፐ", "ፑ", "ፒ", "ፓ", "ፔ", "ፕ", "ፖ", "ፗ"],
};

// Standalone vowels map
const VOWEL_ONLY: Record<string, string> = {
  a: "አ",
  e: "እ",
  u: "ኡ",
  i: "ኢ",
  o: "ኦ",
  E: "ኤ",
};

// Lookup tables computed once
const SIXTH_ORDER_TO_KEY: Record<string, string> = {};
const FIRST_ORDER_TO_ROW: Record<string, FidelRow> = {};
const CHAR_TO_ROW_AND_ORDER: Record<string, { key: string; row: FidelRow; order: number }> = {};

for (const [key, row] of Object.entries(CONSONANT_ROWS)) {
  SIXTH_ORDER_TO_KEY[row[5]] = key;
  FIRST_ORDER_TO_ROW[row[0]] = row;
  row.forEach((ch, idx) => {
    if (ch && !CHAR_TO_ROW_AND_ORDER[ch]) {
      CHAR_TO_ROW_AND_ORDER[ch] = { key, row, order: idx };
    }
  });
}

// Punctuation helpers for explicit double-punctuation sequences
const PUNCT_PAIRS: Record<string, string> = {
  "::": "።",
  ",,": "፣",
};

/**
 * Given text before the caret and a newly typed single ASCII character `key`,
 * returns `{ backspaceCount, insert }` if a Ge'ez transformation applies, or `null`.
 */
export function computeAmharicKeystroke(
  textBeforeCaret: string,
  key: string
): { replaceLen: number; insert: string } | null {
  if (key.length !== 1) return null;

  const prev = textBeforeCaret.slice(-1);

  // Double punctuation -> Ethiopic punctuation
  if ((key === ":" && prev === ":") || (key === "," && prev === ",")) {
    const mapped = PUNCT_PAIRS[prev + key];
    if (mapped) return { replaceLen: 1, insert: mapped };
  }

  // Upgrade 1st-order vowel + 'e' -> 5th order (e.g., se + e => ሴ, አ + e => ኤ)
  if (key === "e") {
    if (prev === "እ" || prev === "አ") {
      return { replaceLen: 1, insert: "ኤ" };
    }
    const firstRow = FIRST_ORDER_TO_ROW[prev];
    if (firstRow) {
      return { replaceLen: 1, insert: firstRow[4] };
    }
  }

  // Standalone 'አ' + 'a' -> 'ኣ', 'ኡ' + 'a' -> 'ዋ'? Keep simple: 'አ' + 'a' -> 'ኣ'
  if (key === "a" && prev === "አ") {
    return { replaceLen: 1, insert: "ኣ" };
  }

  // Labialized 8th order: 2nd order (u) + 'a' -> row[7] if available (e.g., lua -> ሏ, kua -> ኳ)
  if (key === "a" && prev) {
    const info = CHAR_TO_ROW_AND_ORDER[prev];
    if (info && info.order === 1 && info.row[7]) {
      return { replaceLen: 1, insert: info.row[7] };
    }
  }

  // Vowel modifying preceding 6th-order consonant
  const vowelOrderMap: Record<string, number> = {
    e: 0,
    u: 1,
    i: 2,
    a: 3,
    E: 4,
    I: 5,
    o: 6,
  };

  if (key in vowelOrderMap && prev && prev in SIXTH_ORDER_TO_KEY) {
    const baseKey = SIXTH_ORDER_TO_KEY[prev];
    const row = CONSONANT_ROWS[baseKey];
    const mapped = row?.[vowelOrderMap[key]];
    if (mapped) {
      return { replaceLen: 1, insert: mapped };
    }
  }

  // Pending 'c' awaits 'h' (ch -> ች, chh -> ጭ) or vowel (c + e -> ቸ)
  if (prev === "c" || prev === "C") {
    const lowerKey = key.toLowerCase();
    if (lowerKey === "h") {
      return { replaceLen: 1, insert: CONSONANT_ROWS.ch[5] };
    }
    if (key in vowelOrderMap) {
      const mapped = CONSONANT_ROWS.ch[vowelOrderMap[key]];
      if (mapped) {
        return { replaceLen: 1, insert: mapped };
      }
    }
  }

  // Digraph extensions when a 6th-order consonant precedes specific letter
  const lower = key.toLowerCase();
  if (prev && prev in SIXTH_ORDER_TO_KEY) {
    const baseKey = SIXTH_ORDER_TO_KEY[prev];
    const combinedKey =
      baseKey === "s" && lower === "h"
        ? "sh"
        : baseKey === "ch" && lower === "h"
        ? "chh"
        : baseKey === "n" && lower === "y"
        ? "ny"
        : baseKey === "g" && lower === "n"
        ? "gn"
        : baseKey === "z" && lower === "h"
        ? "zh"
        : baseKey === "t" && lower === "s"
        ? "ts"
        : baseKey === "t" && lower === "t"
        ? "tt"
        : baseKey === "p" && lower === "h"
        ? "ph"
        : baseKey === "k" && lower === "h"
        ? "kh"
        : baseKey === "h" && lower === "h"
        ? "hh"
        : null;

    if (combinedKey && CONSONANT_ROWS[combinedKey]) {
      return { replaceLen: 1, insert: CONSONANT_ROWS[combinedKey][5] };
    }
  }

  // Standalone vowel at word/character boundary
  if (key in VOWEL_ONLY) {
    return { replaceLen: 0, insert: VOWEL_ONLY[key] };
  }

  // New consonant -> start in 6th order (ready for vowel or next consonant)
  if (lower in CONSONANT_ROWS) {
    return { replaceLen: 0, insert: CONSONANT_ROWS[lower][5] };
  }

  return null;
}

const SKIP_INPUT_TYPES = new Set([
  "email",
  "password",
  "url",
  "number",
  "tel",
  "date",
  "time",
  "datetime-local",
  "month",
  "week",
  "hidden",
  "file",
  "color",
  "range",
  "checkbox",
  "radio",
  "submit",
  "button",
  "reset",
]);

/**
 * Checks whether an input/textarea element is eligible for language-specific keyboard input.
 */
export function isEligibleTextInput(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.dataset.keyboardMode === "latin" || el.dataset.keyboardMode === "off") return false;

  if (el instanceof HTMLTextAreaElement) {
    return !el.readOnly && !el.disabled;
  }
  if (el instanceof HTMLInputElement) {
    if (el.readOnly || el.disabled) return false;
    const type = (el.type || "text").toLowerCase();
    return !SKIP_INPUT_TYPES.has(type);
  }
  return false;
}

/**
 * Updates a React-controlled input/textarea value using native prototype setter + synthetic input event.
 */
export function applyInputReplacement(
  el: HTMLInputElement | HTMLTextAreaElement,
  replaceLen: number,
  insert: string
): void {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const replaceStart = Math.max(0, start - replaceLen);
  const nextVal = el.value.slice(0, replaceStart) + insert + el.value.slice(end);
  const nextCursor = replaceStart + insert.length;

  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) {
    setter.call(el, nextVal);
  } else {
    el.value = nextVal;
  }

  try {
    el.setSelectionRange(nextCursor, nextCursor);
  } catch {
    // Some browsers disallow setSelectionRange on certain input subtypes
  }

  el.dispatchEvent(new Event("input", { bubbles: true }));
}
