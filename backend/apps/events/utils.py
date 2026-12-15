from datetime import date, datetime


ETHIOPIAN_MONTHS_AM = [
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
]

ETHIOPIAN_MONTHS_EN = [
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
]


def _gregorian_to_jdn(year: int, month: int, day: int) -> int:
    a = (14 - month) // 12
    y = year + 4800 - a
    m = month + 12 * a - 3
    return day + ((153 * m + 2) // 5) + 365 * y + (y // 4) - (y // 100) + (y // 400) - 32045


def gregorian_to_ethiopian(value: date | datetime) -> dict:
    """Convert a Gregorian date/datetime to Ethiopian calendar components and formatted strings."""
    d = value.date() if isinstance(value, datetime) else value
    jdn = _gregorian_to_jdn(d.year, d.month, d.day)

    jd_offset = 1723856
    r = (jdn - jd_offset) % 1461
    n = (r % 365) + 365 * (r // 1460)
    et_year = 4 * ((jdn - jd_offset) // 1461) + (r // 365) - (r // 1460)
    et_month = (n // 30) + 1
    et_day = (n % 30) + 1

    am_month = ETHIOPIAN_MONTHS_AM[et_month] if 1 <= et_month <= 13 else ""
    en_month = ETHIOPIAN_MONTHS_EN[et_month] if 1 <= et_month <= 13 else ""
    return {
        "year": et_year,
        "month": et_month,
        "day": et_day,
        "month_amharic": am_month,
        "month_english": en_month,
        "formatted_amharic": f"{am_month} {et_day}, {et_year} ዓ.ም",
        "formatted_english": f"{en_month} {et_day}, {et_year} E.C.",
    }
