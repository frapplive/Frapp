"use client";

import dynamic from "next/dynamic";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { searchPlaces, type PlaceResult } from "@repo/hooks/map-provider";
import {
  STUDY_ZONES_WORDS,
  STUDY_ZONE_RULES,
  ZONE_NAME_MAX,
  ZONE_RADIUS_FEET,
  studyZoneUnit,
  useStudyZoneEditor,
  zoneDraftHint,
  zoneRadiusFeet,
  zoneRadiusFromFeet,
  type StudyZoneModel,
} from "@repo/hooks/points-tools";
import { timing } from "@repo/theme/tokens";
import { CONTROL_WORDS, outlineCenter, type ZoneDraft } from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { Field, SearchField, TextField } from "../ui/field";
import { NumberField } from "../ui/number-field";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { S } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { DraftRestored, useUnsavedGuard } from "../ui/unsaved-guard";
import type { OtherZone, ZoneMapFocus } from "./zone-map";

/**
 * A study zone's map editor in the new Settings (#7713): where the zone is
 * (search for the place, then a circle or a traced outline on the map),
 * what it is called, and what studying in it earns. It opens from the
 * Study zones view, on a zone or on a new one, and from the view's address
 * with `item=<id|new>` (`studyZoneOutlineAddress`), where today's
 * `/settings?…&zone=` lands too.
 *
 * Rebuilt from today's `study-zone-editor.tsx` and `zone-picker.tsx` on the
 * new look. The model, the words and the save are
 * `@repo/hooks/points-tools`' `useStudyZoneEditor`; the shape is
 * `@repo/validation`'s `study-zone-draft`. The phone has no map, so it
 * keeps its name-and-Earns form.
 *
 * Back, closing the editor or leaving the page keeps its draft (#7841), and
 * it reopens on it with "Draft restored · Discard"; Cancel gives it up.
 */

/*
  MapLibre is about a megabyte and needs the browser (WebGL, workers), so it
  loads only when an officer opens a zone, never with Settings.
*/
const ZoneMap = dynamic(() => import("./zone-map").then((m) => m.ZoneMap), {
  ssr: false,
  loading: () => <MapFrame />,
});

function MapFrame({ children }: { children?: ReactNode }) {
  return (
    <div className="fr:flex fr:h-zone-map fr:w-full fr:items-center fr:justify-center fr:rounded-group fr:border fr:border-solid fr:border-line fr:bg-pane fr:p-6 fr:text-center fr:text-meta fr:text-text-muted">
      {children}
    </div>
  );
}

const tell = tellAs("zone-editor: line");

export function StudyZoneEditor({
  zone,
  zones,
  campus,
  onClose,
  onDelete,
  deleting,
}: {
  /** The zone being edited, or null for a new one. */
  zone: StudyZoneModel | null;
  /** Every zone the chapter has, drawn faintly behind the one being drawn. */
  zones: readonly StudyZoneModel[];
  /** The chapter's campus, searched once when there is nothing else to open on. */
  campus?: string | null;
  onClose: () => void;
  onDelete: (zone: StudyZoneModel) => Promise<boolean>;
  deleting: boolean;
}) {
  const editor = useStudyZoneEditor({ zone, tell });
  const guard = useUnsavedGuard({ changed: editor.changed });
  const { hold } = usePaidWriteHold();
  const [confirming, setConfirming] = useState(false);
  const unmet = hold ?? editor.unmet;
  const { draft } = editor;

  // Memoized: the map re-tiles the other zones whenever this changes.
  const zoneId = zone?.id;
  const others = useMemo<OtherZone[]>(
    () =>
      zones
        .filter((other) => other.id !== zoneId)
        .map((other) => ({ id: other.id, coordinates: other.coordinates })),
    [zones, zoneId],
  );

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <div className="fr:flex fr:flex-col fr:gap-1">
        <div>
          <LinkButton
            onClick={onClose}
            className="fr:inline-flex fr:items-center"
          >
            <S.back aria-hidden="true" className="fr:size-icon-small" />
            {STUDY_ZONES_WORDS.title}
          </LinkButton>
        </div>
        <SectionHeader
          title={
            zone
              ? STUDY_ZONES_WORDS.editTitle(zone.name)
              : STUDY_ZONES_WORDS.newTitle
          }
        />
      </div>
      <form
        aria-label={
          zone
            ? STUDY_ZONES_WORDS.editTitle(zone.name)
            : STUDY_ZONES_WORDS.newTitle
        }
        className="fr:flex fr:flex-col fr:gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          // Held, the save button says why on a press instead (`unmet`).
          if (unmet || editor.saving) return;
          void editor.save().then((done) => {
            if (done) onClose();
          });
        }}
      >
        {/* First in the form, as in every other one (FormPane, Edit profile). */}
        {editor.restored ? <DraftRestored onDiscard={editor.discard} /> : null}
        <Field label={STUDY_ZONES_WORDS.name}>
          <TextField
            value={draft.name}
            maxLength={ZONE_NAME_MAX}
            placeholder={STUDY_ZONES_WORDS.namePlaceholder}
            onChange={(event) => editor.setName(event.target.value)}
          />
        </Field>
        <ZonePlace
          shape={draft.shape}
          onChange={editor.setShape}
          onPlace={editor.pickPlace}
          otherZones={others}
          campus={campus}
        />
        <div className="fr:flex fr:flex-col fr:gap-1.5">
          <span className="fr:text-label fr:text-text-muted">
            {STUDY_ZONES_WORDS.earns}
          </span>
          <Group>
            {STUDY_ZONE_RULES.map((rule) => (
              <Row
                key={rule.key}
                title={rule.label}
                trailing={
                  <NumberField
                    label={rule.label}
                    value={draft.rules[rule.key]}
                    onChange={(next) => editor.setRule(rule.key, next)}
                    unit={studyZoneUnit(
                      rule.unit,
                      draft.rules[rule.key],
                      editor.words,
                    )}
                  />
                }
              />
            ))}
          </Group>
          <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
            {STUDY_ZONES_WORDS.earnsLine}
          </p>
        </div>
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
          {zone ? (
            <Button variant="quiet" onClick={() => setConfirming(true)}>
              {STUDY_ZONES_WORDS.delete}
            </Button>
          ) : null}
          <span className="fr:flex-1" />
          <Button
            variant="quiet"
            // Cancel asks before it throws work away; Back keeps it.
            onClick={() =>
              guard.attempt(() => {
                editor.forget();
                onClose();
              })
            }
          >
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            type="submit"
            variant="main"
            unmet={unmet ?? null}
            pending={editor.saving}
          >
            {zone ? STUDY_ZONES_WORDS.save : STUDY_ZONES_WORDS.create}
          </Button>
        </div>
      </form>
      {guard.dialog}
      {zone ? (
        <Dialog
          track="zone-editor: delete title"
          open={confirming}
          onOpenChange={setConfirming}
          title={STUDY_ZONES_WORDS.deleteTitle(zone.name)}
        >
          <div className="fr:flex fr:flex-col fr:gap-4">
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {STUDY_ZONES_WORDS.deleteLine}
            </p>
            <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
              <Button variant="quiet" onClick={() => setConfirming(false)}>
                {CONTROL_WORDS.cancel}
              </Button>
              <Button
                variant="danger"
                pending={deleting}
                unmet={hold ?? null}
                onClick={() =>
                  void onDelete(zone).then((done) => {
                    if (!done) return;
                    editor.forget();
                    setConfirming(false);
                    onClose();
                  })
                }
              >
                {STUDY_ZONES_WORDS.deleteConfirm}
              </Button>
            </div>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

type SearchState = "idle" | "loading" | "empty" | "error";

/**
 * Where the zone is: search for the place, then draw it as a circle (a pin
 * and a radius) or trace its outline, with the map under them and what to
 * do next under the map.
 */
function ZonePlace({
  shape,
  onChange,
  onPlace,
  otherZones,
  campus,
}: {
  shape: ZoneDraft;
  onChange: (next: ZoneDraft) => void;
  onPlace: (place: PlaceResult) => void;
  otherZones: readonly OtherZone[];
  campus?: string | null;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [searchState, setSearchState] = useState<SearchState>("idle");
  const [highlight, setHighlight] = useState(0);
  const [focus, setFocus] = useState<ZoneMapFocus | null>(null);
  const [mapDown, setMapDown] = useState(false);
  const focusKey = useRef(0);

  const flyTo = (center: { lat: number; lng: number }) => {
    focusKey.current += 1;
    setFocus({ center, key: focusKey.current });
  };

  // Search near what the chapter already has, so "library" means theirs.
  const near = useMemo(
    () =>
      shape.center ??
      outlineCenter(shape.points) ??
      outlineCenter(otherZones.flatMap((zone) => zone.coordinates ?? [])) ??
      undefined,
    [shape.center, shape.points, otherZones],
  );

  // A first zone with nothing to open on: find the campus and go there.
  const nothingToOpenOn =
    !shape.center &&
    shape.points.length === 0 &&
    !otherZones.some((zone) => (zone.coordinates?.length ?? 0) >= 3);
  useEffect(() => {
    if (!nothingToOpenOn || !campus?.trim()) return;
    const controller = new AbortController();
    searchPlaces(campus, { signal: controller.signal })
      .then((places) => {
        if (places[0]) flyTo(places[0]);
      })
      .catch(() => undefined);
    return () => controller.abort();
    // Once, on open: later edits are the officer's to steer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function changeQuery(next: string) {
    setQuery(next);
    if (next.trim().length < 2) {
      setResults([]);
      setSearchState("idle");
    } else {
      setSearchState("loading");
    }
  }

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchPlaces(q, { near, signal: controller.signal })
        .then((places) => {
          setResults(places);
          setHighlight(0);
          setSearchState(places.length ? "idle" : "empty");
        })
        .catch(() => {
          // Superseded by newer words: say nothing. A timeout is an error.
          if (controller.signal.aborted) return;
          setResults([]);
          setSearchState("error");
        });
    }, timing.searchDebounce);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
    // `near` moves as the officer draws; a new search waits for new words.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  function pick(place: PlaceResult) {
    flyTo(place);
    setQuery("");
    setResults([]);
    setSearchState("idle");
    // A circle centers on the place; an outline is traced by hand around it.
    onPlace(place);
  }

  // The radius box is in feet; the draft is in meters. A drag on the map
  // moves the radius, and the box follows it.
  const [radius, setRadius] = useState(() => zoneRadiusFeet(shape));
  const [radiusShown, setRadiusShown] = useState(shape.radius_m);
  if (radiusShown !== shape.radius_m) {
    setRadiusShown(shape.radius_m);
    setRadius(zoneRadiusFeet(shape));
  }
  function commitRadius() {
    const meters = zoneRadiusFromFeet(radius);
    if (meters === null) {
      setRadius(zoneRadiusFeet(shape));
      return;
    }
    setRadius(zoneRadiusFeet({ ...shape, radius_m: meters }));
    if (meters !== Math.round(shape.radius_m)) {
      onChange({ ...shape, radius_m: meters });
    }
  }

  const status =
    searchState === "loading" && results.length === 0
      ? STUDY_ZONES_WORDS.searching
      : searchState === "empty"
        ? STUDY_ZONES_WORDS.noPlaces
        : searchState === "error"
          ? STUDY_ZONES_WORDS.searchDown
          : null;

  return (
    <section
      aria-label={STUDY_ZONES_WORDS.where}
      className="fr:flex fr:flex-col fr:gap-3"
    >
      <span className="fr:text-label fr:text-text-muted">
        {STUDY_ZONES_WORDS.where}
      </span>
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-3">
        <SearchField
          size="base"
          className="fr:min-w-0 fr:flex-1"
          value={query}
          onChange={changeQuery}
          placeholder={STUDY_ZONES_WORDS.findPlace}
          label={STUDY_ZONES_WORDS.findPlace}
          controls={results.length > 0 ? listId : undefined}
          activeDescendant={
            results[highlight] ? `${listId}-${highlight}` : undefined
          }
          onKeyDown={(event) => {
            // Inside the zone's form: Enter picks or does nothing, it never
            // saves the zone.
            if (event.key === "Enter") event.preventDefault();
            if (!results.length) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setHighlight((i) => Math.min(results.length - 1, i + 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setHighlight((i) => Math.max(0, i - 1));
            } else if (event.key === "Enter") {
              const place = results[highlight];
              if (place) pick(place);
            }
          }}
        />
        <Choice<ZoneDraft["mode"]>
          size="base"
          label={STUDY_ZONES_WORDS.shape}
          value={shape.mode}
          onChange={(mode) => onChange({ ...shape, mode })}
          options={[
            { value: "circle", label: STUDY_ZONES_WORDS.circle },
            { value: "outline", label: STUDY_ZONES_WORDS.outline },
          ]}
        />
      </div>
      {status ? (
        <p
          role="status"
          className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted"
        >
          {status}
        </p>
      ) : null}
      {results.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={STUDY_ZONES_WORDS.places}
          className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:overflow-hidden fr:rounded-group fr:border fr:border-solid fr:border-line fr:bg-raised fr:p-1"
        >
          {results.map((place, index) => (
            <li
              key={place.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === highlight}
              onMouseDown={(event) => {
                // Before the field blurs, so the pick lands.
                event.preventDefault();
                pick(place);
              }}
              onMouseEnter={() => setHighlight(index)}
              className={cn(
                "fr:flex fr:cursor-pointer fr:flex-col fr:rounded-control fr:px-3 fr:py-1.5",
                index === highlight && "fr:bg-fill-hover",
              )}
            >
              <span className="fr:truncate fr:text-label fr:text-text">
                {place.name}
              </span>
              {place.detail ? (
                <span className="fr:truncate fr:text-meta fr:text-text-muted">
                  {place.detail}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {mapDown ? (
        <MapFrame>{STUDY_ZONES_WORDS.mapDown}</MapFrame>
      ) : (
        <ZoneMap
          draft={shape}
          onChange={onChange}
          otherZones={otherZones}
          focus={focus}
          onUnavailable={() => setMapDown(true)}
        />
      )}
      <div className="fr:flex fr:min-h-control fr:flex-wrap fr:items-center fr:gap-x-4 fr:gap-y-2">
        {shape.mode === "circle" ? (
          <NumberField
            label={STUDY_ZONES_WORDS.radius}
            value={radius}
            min={ZONE_RADIUS_FEET.min}
            max={ZONE_RADIUS_FEET.max}
            unit={STUDY_ZONES_WORDS.feet}
            onChange={setRadius}
            onCommit={commitRadius}
          />
        ) : (
          <div className="fr:flex fr:items-center fr:gap-1">
            <Button
              size="small"
              unmet={
                shape.points.length === 0 ? STUDY_ZONES_WORDS.noCorners : null
              }
              onClick={() =>
                onChange({ ...shape, points: shape.points.slice(0, -1) })
              }
            >
              <S.undo aria-hidden="true" className="fr:size-icon-small" />
              {STUDY_ZONES_WORDS.undoCorner}
            </Button>
            <Button
              size="small"
              unmet={
                shape.points.length === 0 ? STUDY_ZONES_WORDS.noCorners : null
              }
              onClick={() => onChange({ ...shape, points: [] })}
            >
              {STUDY_ZONES_WORDS.clearCorners}
            </Button>
          </div>
        )}
        <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-meta fr:text-text-muted">
          {zoneDraftHint(shape)}
        </p>
      </div>
      <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">
        {STUDY_ZONES_WORDS.roomLine}
      </p>
    </section>
  );
}
