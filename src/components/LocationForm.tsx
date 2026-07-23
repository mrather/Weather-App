"use client";

import { useEffect, useState } from "react";
import { MapPin, LocateFixed, Pencil } from "lucide-react";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";

export type LocationInput = {
  postalCode?: string;
  countryCode: string;
  latitude?: number;
  longitude?: number;
  city?: string;
  region?: string;
  source: "ip" | "manual";
};

type Props = {
  onLocate: (input: LocationInput) => void;
  detectedLabel?: string | null;
  busy?: boolean;
};

export function LocationForm({ onLocate, detectedLabel, busy }: Props) {
  const [ipStatus, setIpStatus] = useState<"detecting" | "done" | "failed">(
    "detecting"
  );
  const [editing, setEditing] = useState(false);
  const [postalCode, setPostalCode] = useState("");
  const [countryCode, setCountryCode] = useState("US");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function detect() {
      try {
        const res = await fetch("https://ipapi.co/json/");
        if (!res.ok) throw new Error("IP lookup failed");
        const data = await res.json();
        if (cancelled) return;

        if (data?.error || data?.latitude == null || data?.longitude == null) {
          throw new Error(data?.reason || "IP lookup returned no location");
        }

        setIpStatus("done");
        onLocate({
          postalCode: data.postal || undefined,
          countryCode: data.country_code || "US",
          latitude: data.latitude,
          longitude: data.longitude,
          city: data.city,
          region: data.region,
          source: "ip",
        });
      } catch {
        if (!cancelled) {
          setIpStatus("failed");
          setEditing(true);
        }
      }
    }

    detect();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!postalCode.trim()) {
      setFormError("Enter a ZIP or postal code.");
      return;
    }
    setFormError(null);
    onLocate({
      postalCode: postalCode.trim(),
      countryCode,
      source: "manual",
    });
    setEditing(false);
  }

  return (
    <div className="card p-5 sm:p-6 animate-fade-up">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-full bg-accent-soft text-accent p-2 shrink-0">
            {ipStatus === "detecting" ? (
              <LocateFixed size={18} className="animate-pulse-soft" />
            ) : (
              <MapPin size={18} />
            )}
          </div>
          <div>
            <p className="text-sm font-medium text-foreground-muted">
              {ipStatus === "detecting" && "Detecting your location…"}
              {ipStatus === "done" && !editing && "Showing trend for"}
              {ipStatus === "failed" &&
                !editing &&
                "Couldn't auto-detect your location"}
              {editing && "Enter a ZIP or postal code"}
            </p>
            {detectedLabel && !editing && (
              <p className="font-display text-lg font-semibold">
                {detectedLabel}
              </p>
            )}
          </div>
        </div>

        {!editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={busy}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:opacity-80 transition disabled:opacity-40"
          >
            <Pencil size={14} />
            Change location
          </button>
        )}
      </div>

      {editing && (
        <form
          onSubmit={handleSubmit}
          className="mt-4 flex flex-col sm:flex-row gap-3 sm:items-end"
        >
          <div className="flex-1">
            <label className="block text-xs font-medium text-foreground-muted mb-1">
              ZIP / postal code
            </label>
            <input
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              placeholder="e.g. 47567 or SW1A 1AA"
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          <div className="sm:w-56">
            <label className="block text-xs font-medium text-foreground-muted mb-1">
              Country
            </label>
            <select
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-accent"
            >
              {SUPPORTED_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-accent text-white px-5 py-2.5 text-sm font-medium hover:opacity-90 transition disabled:opacity-50"
          >
            Get trend
          </button>
        </form>
      )}
      {formError && (
        <p className="mt-2 text-sm text-danger">{formError}</p>
      )}
      {ipStatus === "failed" && !editing && (
        <p className="mt-2 text-sm text-foreground-muted">
          Your browser blocked automatic location detection. Enter a ZIP or
          postal code above instead.
        </p>
      )}
    </div>
  );
}
