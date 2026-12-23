from typing import Any, Callable, Dict, List, Optional, Tuple
import requests

ETHIOPIAN_CITY_COORDS: List[Dict[str, str]] = [
    {"name": "Addis Ababa", "city": "Addis Ababa", "lat": "9.0192", "lon": "38.7525", "display_name": "Addis Ababa, Ethiopia"},
    {"name": "Debre Birhan", "city": "Debre Birhan", "lat": "9.6796", "lon": "39.5326", "display_name": "Debre Birhan, North Shewa, Amhara, Ethiopia"},
    {"name": "Bahir Dar", "city": "Bahir Dar", "lat": "11.5742", "lon": "37.3614", "display_name": "Bahir Dar, Amhara, Ethiopia"},
    {"name": "Gondar", "city": "Gondar", "lat": "12.6030", "lon": "37.4521", "display_name": "Gondar, Amhara, Ethiopia"},
    {"name": "Hawassa", "city": "Hawassa", "lat": "7.0504", "lon": "38.4955", "display_name": "Hawassa, Sidama, Ethiopia"},
    {"name": "Adama", "city": "Adama", "lat": "8.5400", "lon": "39.2700", "display_name": "Adama (Nazret), Oromia, Ethiopia"},
    {"name": "Mekelle", "city": "Mekelle", "lat": "13.4967", "lon": "39.4753", "display_name": "Mekelle, Tigray, Ethiopia"},
    {"name": "Dire Dawa", "city": "Dire Dawa", "lat": "9.6009", "lon": "41.8501", "display_name": "Dire Dawa, Ethiopia"},
    {"name": "Jimma", "city": "Jimma", "lat": "7.6734", "lon": "36.8344", "display_name": "Jimma, Oromia, Ethiopia"},
    {"name": "Bishoftu", "city": "Bishoftu", "lat": "8.7523", "lon": "38.9785", "display_name": "Bishoftu (Debre Zeit), Oromia, Ethiopia"},
    {"name": "Lalibela", "city": "Lalibela", "lat": "12.0319", "lon": "39.0476", "display_name": "Lalibela, Amhara, Ethiopia"},
    {"name": "Axum", "city": "Axum", "lat": "14.1211", "lon": "38.7234", "display_name": "Axum, Tigray, Ethiopia"},
    {"name": "Arba Minch", "city": "Arba Minch", "lat": "6.0206", "lon": "37.5641", "display_name": "Arba Minch, South Ethiopia, Ethiopia"},
    {"name": "Harar", "city": "Harar", "lat": "9.3139", "lon": "42.1182", "display_name": "Harar, Harari, Ethiopia"},
]


def format_nominatim_results(raw_results: List[Dict[str, Any]], query: str) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    for item in raw_results:
        addr = item.get('address') or {}
        city = (
            addr.get('city')
            or addr.get('town')
            or addr.get('village')
            or addr.get('state_district')
            or addr.get('state')
            or ''
        )
        country = addr.get('country') or ''
        display_name = item.get('display_name') or ''
        name = item.get('name') or (display_name.split(',')[0].strip() if display_name else query)
        results.append({
            "place_id": str(item.get('place_id', '')),
            "name": name,
            "display_name": display_name,
            "address": display_name,
            "city": city,
            "country": country,
            "latitude": item.get('lat'),
            "longitude": item.get('lon'),
        })
    return results


def search_nominatim_places(
    query: str,
    *,
    ethiopia_only: bool = False,
    http_get: Optional[Callable[..., Any]] = None,
) -> Tuple[List[Dict[str, Any]], Optional[Exception]]:
    """
    Searches real places via OpenStreetMap Nominatim prioritizing Ethiopia,
    with built-in Ethiopian city coordinate fallback if unreachable.
    """
    clean_query = (query or '').strip()
    if len(clean_query) < 2:
        return [], None

    fetcher = http_get or requests.get
    headers = {
        "User-Agent": "KinKeep-Family-Platform/1.0 (https://github.com/kalkidan1919/Family-System)",
        "Accept-Language": "en",
    }
    et_params = {
        "q": clean_query,
        "format": "jsonv2",
        "addressdetails": 1,
        "limit": 6,
        "countrycodes": "et",
        "viewbox": "32.997,3.397,47.986,14.894",
    }

    combined: List[Dict[str, Any]] = []
    seen_ids = set()
    nominatim_ok = False
    last_exc: Optional[Exception] = None

    try:
        resp = fetcher(
            "https://nominatim.openstreetmap.org/search",
            params=et_params,
            headers=headers,
            timeout=8,
        )
        resp.raise_for_status()
        nominatim_ok = True
        raw_et = resp.json() if isinstance(resp.json(), list) else []
        for item in format_nominatim_results(raw_et, clean_query):
            if item['place_id'] not in seen_ids:
                seen_ids.add(item['place_id'])
                combined.append(item)

        if not ethiopia_only and len(combined) < 2:
            global_resp = fetcher(
                "https://nominatim.openstreetmap.org/search",
                params={
                    "q": clean_query,
                    "format": "jsonv2",
                    "addressdetails": 1,
                    "limit": 6,
                    "viewbox": "32.997,3.397,47.986,14.894",
                },
                headers=headers,
                timeout=8,
            )
            global_resp.raise_for_status()
            raw_global = global_resp.json() if isinstance(global_resp.json(), list) else []
            for item in format_nominatim_results(raw_global, clean_query):
                if item['place_id'] not in seen_ids:
                    seen_ids.add(item['place_id'])
                    combined.append(item)
    except requests.RequestException as exc:
        last_exc = exc

    if not combined:
        q_lower = clean_query.lower()
        city_matches = [
            {
                "place_id": f"et-city-{idx}",
                "name": c["name"],
                "display_name": c["display_name"],
                "address": c["display_name"],
                "city": c["city"],
                "country": "Ethiopia",
                "latitude": c["lat"],
                "longitude": c["lon"],
            }
            for idx, c in enumerate(ETHIOPIAN_CITY_COORDS)
            if q_lower in c["name"].lower() or q_lower in c["display_name"].lower()
        ]
        if city_matches:
            return city_matches, None
        if not nominatim_ok and last_exc is not None:
            return [], last_exc

    return combined[:6], None
