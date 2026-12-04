import { useEffect, useMemo, useState } from "react";
import zonePlaces from "../data/zone-places.json";
import { DateTime, zenithFor } from "../place/celestial-coordinates";
import { BEARINGS, skyOver } from "../place/orient";
import { findTimeZones, formatOffset, resolveLocalTime, validLocalTime } from "../place/time-zone-helper";
import { Matrix } from "../sky/rotation";
import { SkySource } from "../state";
import PlaceSearch from "./PlaceSearch";

/*
 * The sky over a place at a moment, as the hat site chooses one: a place
 * (found by name, typed in, or where the browser says you are), a clock
 * time there, and the way you faced. The place gives its time zone, from
 * boundaries fetched only once they are asked for; the zone's rules turn
 * the clock into an instant; the instant and the place give what was
 * overhead. Then the jumper takes it the way round you were: standing, the
 * sky overhead at the neck and the horizon you faced on the chest; lying on
 * your back, overhead on the chest and your head towards the horizon.
 *
 * Turning the sky by hand, or picking a preset, lets go of the place.
 */

interface Props {
  source?: SkySource;
  rotation: Matrix;
  onSource: (source: SkySource | undefined) => void;
  onRotation: (rotation: Matrix) => void;
}

type ZonePlace = [name: string, region: string, latitude: number, longitude: number];

const two = (n: number) => String(n).padStart(2, "0");
const clockNow = () => {
  const d = new Date();
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
};
const momentOf = (when: string): Required<DateTime> => {
  const [date, time] = when.split("T");
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  return { year, month, day, hour, minute };
};

/** Tonight - this minute - over the biggest town in the browser's own time zone: as near "here" as can be known without asking. */
const startingSource = (): SkySource => {
  let zone: string | undefined;
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { zone = undefined; }
  const places = zonePlaces as unknown as Record<string, ZonePlace>;
  const known = zone && places[zone] ? zone : "Europe/London";
  const [name, region, latitude, longitude] = places[known];
  return { latitude, longitude, when: clockNow(), zone: known, bearing: latitude >= 0 ? 180 : 0, pose: "standing", label: `${name}, ${region}` };
};

const close = (a: Matrix, b: Matrix) => a.every((v, k) => Math.abs(v - b[k]) < 1e-4);

const hm = (hours: number) => {
  const h = Math.floor(hours), m = Math.floor((hours - h) * 60);
  return `${h}h ${two(m)}m`;
};

export function SkyFromPlace({ source, rotation, onSource, onRotation }: Props) {
  const [locating, setLocating] = useState<string>();
  const placeKey = source ? `${source.latitude},${source.longitude}` : "";
  const [lookup, setLookup] = useState<{ key: string; zones: string[]; error?: string }>();

  useEffect(() => {
    if (!source) return;
    let live = true;
    const timer = window.setTimeout(() => {
      findTimeZones(source)
        .then((zones) => { if (live) setLookup({ key: placeKey, zones }); })
        .catch((error: Error) => { if (live) setLookup({ key: placeKey, zones: [], error: error.message }); });
    }, 250);
    return () => { live = false; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeKey]);

  const zones = lookup?.key === placeKey ? lookup.zones : [];
  const zone = source?.zone && zones.includes(source.zone) ? source.zone : zones[0];
  const moment = source ? momentOf(source.when) : undefined;
  const valid = !!moment && validLocalTime(moment);
  const resolved = useMemo(() => {
    if (!source || !moment || !valid || !zone) return undefined;
    try {
      return resolveLocalTime(moment, zone);
    } catch {
      return undefined;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source?.when, valid, zone]);

  // The sky overhead, once known, turns the jumper's sky.
  const target = useMemo(
    () => (source && resolved ? skyOver(resolved.instant.utc as Required<DateTime>, source, source.bearing, source.pose) : undefined),
    [source, resolved],
  );
  useEffect(() => {
    if (target && !close(target, rotation)) onRotation(target);
  }, [target, rotation, onRotation]);

  if (!source) {
    return (
      <div className="from-place">
        <button className="button ghost" onClick={() => onSource(startingSource())}>The sky over a place, at a time</button>
      </div>
    );
  }

  const change = (patch: Partial<SkySource>) => onSource({ ...source, ...patch });
  const locate = () => {
    setLocating("Finding where you are…");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        change({
          latitude: Math.round(position.coords.latitude * 100) / 100,
          longitude: Math.round(position.coords.longitude * 100) / 100,
          zone: undefined,
          label: "where you are now",
        });
        setLocating(undefined);
      },
      () => setLocating("Your location is not available. Search for a place, or type its coordinates."),
    );
  };
  const overhead = resolved ? zenithFor(resolved.instant.utc, source) : undefined;

  return (
    <div className="from-place">
      <div className="from-place-head">
        <strong>The sky over a place</strong>
        <button className="link" onClick={() => onSource(undefined)}>Let go</button>
      </div>
      <PlaceSearch onPick={(c, place) => change({ ...c, zone: undefined, label: `${place.name}, ${place.region}` })} />
      <div className="from-place-row">
        <label>
          <span>Latitude</span>
          <input type="number" min={-90} max={90} step={0.01} value={source.latitude}
            onChange={(e) => Number.isFinite(e.target.valueAsNumber) && Math.abs(e.target.valueAsNumber) <= 90 && change({ latitude: e.target.valueAsNumber, zone: undefined, label: undefined })} />
        </label>
        <label>
          <span>Longitude</span>
          <input type="number" min={-180} max={180} step={0.01} value={source.longitude}
            onChange={(e) => Number.isFinite(e.target.valueAsNumber) && Math.abs(e.target.valueAsNumber) <= 180 && change({ longitude: e.target.valueAsNumber, zone: undefined, label: undefined })} />
        </label>
        <button className="button ghost small" onClick={locate}>Where I am</button>
      </div>
      {(locating || source.label) && <p className="note">{locating ?? `Standing at ${source.label}.`}</p>}
      <div className="from-place-row">
        <label className="grow">
          <span>Date and time there</span>
          <input type="datetime-local" value={source.when} min="1900-01-01T00:00" max="2100-12-31T23:59"
            onChange={(e) => e.target.value && change({ when: e.target.value.slice(0, 16) })} />
        </label>
        <button className="button ghost small" onClick={() => change({ when: clockNow() })}>Now</button>
      </div>
      {zones.length > 1 && (
        <label className="from-place-field">
          <span>Whose clock</span>
          <select value={zone} onChange={(e) => change({ zone: e.target.value })}>
            {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
          </select>
        </label>
      )}
      <div className="segmented wide small" role="group" aria-label="How you were">
        <button aria-pressed={source.pose === "standing"} onClick={() => change({ pose: "standing" })}>Standing</button>
        <button aria-pressed={source.pose === "lying"} onClick={() => change({ pose: "lying" })}>Lying on your back</button>
      </div>
      <label className="from-place-field">
        <span>{source.pose === "standing" ? "Facing" : "Head towards"}</span>
        <select value={source.bearing} onChange={(e) => change({ bearing: Number(e.target.value) })}>
          {BEARINGS.map((b) => <option key={b.degrees} value={b.degrees}>{b.name}</option>)}
        </select>
      </label>
      <p className="note">
        {lookup?.key === placeKey && lookup.error
          ? lookup.error
          : !valid
            ? "That is not a date and time on the calendar."
            : !resolved || !overhead
              ? "Finding the time zone…"
              : <>
                Overhead: {hm(overhead.ra)}, {overhead.dec >= 0 ? "+" : "−"}{Math.abs(Math.round(overhead.dec))}°, at {formatOffset(resolved.instant.offset)}.{" "}
                {source.pose === "standing" ? "Overhead at the neck; the horizon you faced on the chest." : "Overhead on the chest; the horizon behind your head at the neck."}
                {resolved.note && ` ${resolved.note}`}
              </>}
      </p>
      <p className="note credit">Time zones from the OpenStreetMap boundaries, © OpenStreetMap contributors; places from Wikidata.</p>
    </div>
  );
}
