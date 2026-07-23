import { countryNameFor } from "./countries";

// A handful of countries expose only the outward/leading portion of their
// postal code via Zippopotam.us (e.g. UK "SW1A 1AA" -> "SW1A", Canada
// "K1A 0A6" -> "K1A"). Strip to the first whitespace-separated token for
// these so users can paste a full postcode and still get a match.
const OUTWARD_CODE_COUNTRIES = new Set(["GB", "CA", "IM", "JE", "GG"]);

function normalizePostalCode(postalCode: string, countryCode: string): string {
  if (OUTWARD_CODE_COUNTRIES.has(countryCode)) {
    return postalCode.split(/\s+/)[0];
  }
  return postalCode;
}

export type GeocodeResult = {
  latitude: number;
  longitude: number;
  city?: string;
  region?: string;
  countryCode: string;
  countryName: string;
};

/**
 * Resolves a postal/ZIP code + ISO country code to coordinates using the
 * free, keyless Zippopotam.us API. Works for US ZIP codes and postcodes in
 * ~60 other countries (see lib/countries.ts).
 */
export async function geocodePostalCode(
  postalCode: string,
  countryCode: string
): Promise<GeocodeResult> {
  const cc = countryCode.trim().toUpperCase();
  const pc = normalizePostalCode(postalCode.trim(), cc);

  const res = await fetch(
    `https://api.zippopotam.us/${encodeURIComponent(cc)}/${encodeURIComponent(pc)}`,
    { cache: "no-store" }
  );

  if (!res.ok) {
    throw new Error(
      `Could not find location for postal code "${pc}" in ${countryNameFor(cc)}. Double-check the code and country.`
    );
  }

  const data = await res.json();
  const place = data.places?.[0];
  if (!place) {
    throw new Error(`No location data returned for "${pc}".`);
  }

  return {
    latitude: parseFloat(place.latitude),
    longitude: parseFloat(place.longitude),
    city: place["place name"],
    region: place["state"] || place["state abbreviation"],
    countryCode: cc,
    countryName: data.country || countryNameFor(cc),
  };
}
