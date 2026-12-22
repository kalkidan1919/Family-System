export const ETHIOPIAN_MONTHS_AM = [
  "",
  "መስከረም",
  "ጥቅምት",
  "ኅዳር",
  "ታኅሣሥ",
  "ጥር",
  "የካቲት",
  "መጋቢት",
  "ሚያዝያ",
  "ግንቦት",
  "ሰኔ",
  "ሐምሌ",
  "ነሐሴ",
  "ጳጉሜን",
];

export const ETHIOPIAN_MONTHS_EN = [
  "",
  "Meskerem",
  "Tikimt",
  "Hidar",
  "Tahsas",
  "Tir",
  "Yekatit",
  "Megabit",
  "Miyazya",
  "Ginbot",
  "Sene",
  "Hamle",
  "Nehase",
  "Pagume",
];

export interface EthiopianDateInfo {
  year: number;
  month: number;
  day: number;
  monthAmharic: string;
  monthEnglish: string;
  formattedAmharic: string;
  formattedEnglish: string;
}

function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/**
 * Converts a YYYY-MM-DD Gregorian date string (or Date object) to the Ethiopian calendar.
 */
export function gregorianToEthiopian(input: string | Date): EthiopianDateInfo | null {
  let year: number;
  let month: number;
  let day: number;

  if (typeof input === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
    if (!match) return null;
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    if (Number.isNaN(input.getTime())) return null;
    year = input.getFullYear();
    month = input.getMonth() + 1;
    day = input.getDate();
  }

  const jdn = gregorianToJdn(year, month, day);
  const jdOffset = 1723856;
  const r = (jdn - jdOffset) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const etYear =
    4 * Math.floor((jdn - jdOffset) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  const etMonth = Math.floor(n / 30) + 1;
  const etDay = (n % 30) + 1;

  const monthAmharic = ETHIOPIAN_MONTHS_AM[etMonth] || "";
  const monthEnglish = ETHIOPIAN_MONTHS_EN[etMonth] || "";

  return {
    year: etYear,
    month: etMonth,
    day: etDay,
    monthAmharic,
    monthEnglish,
    formattedAmharic: `${monthAmharic} ${etDay}, ${etYear} ዓ.ም`,
    formattedEnglish: `${monthEnglish} ${etDay}, ${etYear} E.C.`,
  };
}

/** Returns today's local date formatted as YYYY-MM-DD for <input type="date" min={...} />. */
export function getTodayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const ETHIOPIAN_CITIES = [
  { name: "Addis Ababa", latitude: 9.0192, longitude: 38.7525 },
  { name: "Debre Birhan", latitude: 9.6796, longitude: 39.5326 },
  { name: "Bahir Dar", latitude: 11.5742, longitude: 37.3614 },
  { name: "Gondar", latitude: 12.603, longitude: 37.4521 },
  { name: "Hawassa", latitude: 7.0504, longitude: 38.4955 },
  { name: "Adama", latitude: 8.54, longitude: 39.27 },
  { name: "Dire Dawa", latitude: 9.6009, longitude: 41.8501 },
  { name: "Mekelle", latitude: 13.4967, longitude: 39.4753 },
] as const;

export function findEthiopianCityFallback(hint?: string | null): {
  name: string;
  latitude: number;
  longitude: number;
} {
  const normalized = (hint || "").trim().toLowerCase();
  if (normalized) {
    const matched = ETHIOPIAN_CITIES.find((c) => normalized.includes(c.name.toLowerCase()));
    if (matched) return matched;
  }
  return ETHIOPIAN_CITIES[0];
}

export function buildOsmEmbedUrl(
  latitude: number,
  longitude: number,
  includeMarker = true,
  deltaLng = 0.015,
  deltaLat = 0.011
): string {
  const base = `https://www.openstreetmap.org/export/embed.html?bbox=${longitude - deltaLng},${latitude - deltaLat},${longitude + deltaLng},${latitude + deltaLat}&layer=mapnik`;
  return includeMarker ? `${base}&marker=${latitude},${longitude}` : base;
}

export function buildVenueNavigationUrl(opts: {
  latitude?: string | number | null;
  longitude?: string | number | null;
  venueName?: string;
  address?: string;
  city?: string;
}): string | null {
  const lat = opts.latitude !== null && opts.latitude !== undefined ? String(opts.latitude).trim() : "";
  const lng = opts.longitude !== null && opts.longitude !== undefined ? String(opts.longitude).trim() : "";
  if (lat && lng && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng))) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
  }
  const query = [opts.venueName, opts.address, opts.city].filter(Boolean).join(", ");
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
