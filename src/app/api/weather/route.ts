import { NextRequest, NextResponse } from "next/server";
import { geocodePostalCode } from "@/lib/geocode";
import { fetchNwsForecast } from "@/lib/weather-nws";
import { fetchOpenMeteoTrend } from "@/lib/weather-openmeteo";
import { countryNameFor } from "@/lib/countries";
import type { WeatherResponse } from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const postalCode: string | undefined = body?.postalCode;
    const countryCode: string | undefined = body?.countryCode;
    const latitudeIn: number | undefined = body?.latitude;
    const longitudeIn: number | undefined = body?.longitude;
    const cityIn: string | undefined = body?.city;
    const regionIn: string | undefined = body?.region;

    if (!countryCode) {
      return NextResponse.json(
        { error: "countryCode is required." },
        { status: 400 }
      );
    }

    let latitude = latitudeIn;
    let longitude = longitudeIn;
    let city = cityIn;
    let region = regionIn;

    // If we don't already have coordinates (manual postal code entry), geocode it.
    if ((latitude == null || longitude == null) && postalCode) {
      const geo = await geocodePostalCode(postalCode, countryCode);
      latitude = geo.latitude;
      longitude = geo.longitude;
      city = city ?? geo.city;
      region = region ?? geo.region;
    }

    if (latitude == null || longitude == null) {
      return NextResponse.json(
        { error: "Could not determine coordinates for this location." },
        { status: 400 }
      );
    }

    const cc = countryCode.toUpperCase();
    const isUS = cc === "US";

    let days;
    let resolvedCity = city;
    let resolvedRegion = region;

    if (isUS) {
      const nws = await fetchNwsForecast(latitude, longitude);
      days = nws.days;
      resolvedCity = resolvedCity ?? nws.city;
      resolvedRegion = resolvedRegion ?? nws.region;
    } else {
      days = await fetchOpenMeteoTrend(latitude, longitude);
    }

    const response: WeatherResponse = {
      location: {
        city: resolvedCity,
        region: resolvedRegion,
        countryCode: cc,
        countryName: countryNameFor(cc),
        latitude,
        longitude,
      },
      source: isUS ? "NWS" : "Open-Meteo",
      days,
    };

    return NextResponse.json(response);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
