import React, {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { EventTimelineEvent } from "../EventTimeline";
import { ConnectionGraph } from "../EventTimeline/ConnectionRail";
import { getConnectionGraphLayout } from "../EventTimeline/connectionGraph";
import type { InvestigationRecords } from "./selection";
import type {
  RouteHistoryAnnotation,
  RouteHistoryEventGroup,
  RouteHistorySelection,
} from "./routeHistoryTypes";
import { dashedRoute, sameRouteMembership } from "./routeHistoryStyle";
import styles from "./RouteHistoryLedger.module.scss";

type Props = {
  records: Required<InvestigationRecords>;
  eventAnnotations?: Readonly<
    Record<string, RouteHistoryAnnotation | undefined>
  >;
  eventGroups?: readonly RouteHistoryEventGroup[];
  timeZoneLabel?: string;
  selectedEventId?: string;
  selection?: RouteHistorySelection;
  selectedLocationId?: string;
  focusedPathId?: string;
  inspectorId: string;
  inspectedLocationId?: string;
  onInspectEvent(id: string): void;
  onInspectLocation(id: string): void;
};

type Group = {
  dayLabel?: string;
  events: EventTimelineEvent[];
};

/** Share a heading only across consecutive records with the same known location and memberships. */
function groupEvents(
  events: readonly EventTimelineEvent[],
  annotations: Props["eventAnnotations"],
  disclosures: ReadonlyMap<string, RouteHistoryEventGroup>,
) {
  const groups: Group[] = [];
  for (const event of events) {
    const group = groups[groups.length - 1];
    const first = group?.events[0];
    const dayLabel = annotations?.[event.id]?.dayLabel;
    const paths = event.pathIds ?? [];
    const previous = group?.events[group.events.length - 1];
    if (
      first &&
      group.dayLabel === dayLabel &&
      ((disclosures.has(event.id) &&
        disclosures.get(event.id) === disclosures.get(previous?.id ?? "")) ||
        (event.locationId &&
          event.locationId === first.locationId &&
          sameRouteMembership(paths, first.pathIds)))
    ) {
      group.events.push(event);
    } else {
      groups.push({ dayLabel, events: [event] });
    }
  }
  return groups;
}

function resolveDisclosures(
  events: readonly EventTimelineEvent[],
  annotations: Props["eventAnnotations"],
  groups: Props["eventGroups"],
) {
  const result = new Map<string, RouteHistoryEventGroup>();
  if (!groups?.length) return result;
  const positions = new Map(events.map(({ id }, index) => [id, index]));
  const groupIds = new Set<string>();
  for (const group of groups) {
    const start = positions.get(group.eventIds[0]);
    if (
      start === undefined ||
      group.eventIds.length < 2 ||
      groupIds.has(group.id)
    )
      continue;
    const first = events[start];
    const matches = group.eventIds.every((id, offset) => {
      const event = events[start + offset];
      return (
        event?.id === id &&
        !result.has(id) &&
        event.locationId === first.locationId &&
        (first.locationId || event.locationLabel === first.locationLabel) &&
        annotations?.[id]?.dayLabel === annotations?.[first.id]?.dayLabel
      );
    });
    if (!matches) continue;
    groupIds.add(group.id);
    for (const id of group.eventIds) result.set(id, group);
  }
  return result;
}

function ScanDisclosure({
  children,
  events,
  expanded,
  onToggle,
  rowRef,
}: {
  children: React.ReactNode;
  events: readonly EventTimelineEvent[];
  expanded: boolean;
  onToggle(): void;
  rowRef?: React.Ref<HTMLButtonElement>;
}) {
  const id = useId();
  const first = events[0];
  const last = events[events.length - 1];
  const time =
    first.timeLabel && last.timeLabel && first.timeLabel !== last.timeLabel
      ? `${first.timeLabel}–${last.timeLabel}`
      : (first.timeLabel ?? last.timeLabel);
  const firstLabel = first.label || first.statusLabel;
  const label = events.every(
    (event) => (event.label || event.statusLabel) === firstLabel,
  )
    ? firstLabel
    : "Recorded scans";
  return (
    <li data-route-scan-group>
      <button
        ref={rowRef}
        data-route-scan-disclosure
        type="button"
        className={`${styles.scan} ${styles.disclosure}`}
        aria-expanded={expanded}
        aria-controls={id}
        onClick={onToggle}
      >
        {!expanded && <span className={styles.time}>{time}</span>}
        <span className={styles.disclosureLabel}>
          {expanded ? `${events.length} scans` : label}
        </span>
        {!expanded && (
          <span className={styles.annotation}>{events.length} scans</span>
        )}
      </button>
      <ol id={id} className={styles.scans} hidden={!expanded}>
        {children}
      </ol>
    </li>
  );
}

type ScanRowProps = {
  event: EventTimelineEvent;
  annotation?: RouteHistoryAnnotation;
  selected: boolean;
  showStatus: boolean;
  onInspect(): void;
  color?: string;
  ariaLabel?: string;
  membershipLabel?: React.ReactNode;
  rowRef?: React.Ref<HTMLButtonElement>;
  ledger?: { related: boolean; muted: boolean; inspectorId: string };
};

/** The timeline and inspector refer to the same source record and expose the same annotations. */
export function RouteHistoryScanRow({
  event,
  annotation,
  selected,
  showStatus,
  onInspect,
  color,
  ariaLabel,
  membershipLabel,
  rowRef,
  ledger,
}: ScanRowProps) {
  const reference = annotation?.referenceLabel ?? event.id;
  return (
    <button
      className={styles.scan}
      type="button"
      data-route-event={ledger ? event.id : undefined}
      data-inspector-event={ledger ? undefined : event.id}
      data-related={ledger?.related || undefined}
      data-muted={ledger?.muted || undefined}
      aria-label={ariaLabel}
      aria-pressed={selected}
      aria-controls={ledger?.inspectorId}
      style={
        color ? ({ "--route-color": color } as React.CSSProperties) : undefined
      }
      ref={rowRef}
      onClick={onInspect}
    >
      <span className={styles.time}>{event.timeLabel ?? "—"}</span>
      <span>
        {event.label}
        {membershipLabel && (
          <span className={styles.annotation}>{membershipLabel}</span>
        )}
        {event.detailLabel && (
          <span className={styles.annotation}>{event.detailLabel}</span>
        )}
        {showStatus && event.statusLabel && (
          <span className={styles.annotation}>{event.statusLabel}</span>
        )}
      </span>
      <span className={styles.reference}>{reference}</span>
    </button>
  );
}

export function RouteHistoryLedger({
  records,
  eventAnnotations,
  eventGroups,
  timeZoneLabel,
  selectedEventId,
  selection,
  selectedLocationId,
  focusedPathId,
  inspectorId,
  inspectedLocationId,
  onInspectEvent,
  onInspectLocation,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const disclosures = useMemo(
    () => resolveDisclosures(records.events, eventAnnotations, eventGroups),
    [records.events, eventAnnotations, eventGroups],
  );
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const selectedGroupId = selectedEventId
    ? disclosures.get(selectedEventId)?.id
    : undefined;
  useLayoutEffect(() => {
    if (selectedGroupId === undefined) return;
    setExpandedIds((previous) =>
      previous.has(selectedGroupId)
        ? previous
        : new Set(previous).add(selectedGroupId),
    );
  }, [selectedEventId, selectedGroupId, selection]);
  const groups = useMemo(
    () => groupEvents(records.events, eventAnnotations, disclosures),
    [records.events, eventAnnotations, disclosures],
  );

  function toggleGroup(id: string) {
    setExpandedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const facilities = useMemo(
    () => new Map(records.locations.map((location) => [location.id, location])),
    [records.locations],
  );
  const pathColors = useMemo(
    () =>
      Object.fromEntries(
        records.paths.flatMap((path) =>
          path.color ? [[path.id, path.color]] : [],
        ),
      ),
    [records.paths],
  );
  const pathLabels = useMemo(
    () => new Map(records.paths.map((path) => [path.id, path.label])),
    [records.paths],
  );
  const dashedPathIds = useMemo(
    () =>
      new Set(
        records.paths.filter((_, i) => dashedRoute(i)).map((path) => path.id),
      ),
    [records.paths],
  );
  const graph = useMemo(
    () => getConnectionGraphLayout(records.events, records.connections),
    [records.events, records.connections],
  );
  return (
    <section className={styles.ledger} aria-label="Scan timeline">
      <header className={styles.header}>
        <h3>Scan timeline</h3>
        {timeZoneLabel && <span>{timeZoneLabel}</span>}
      </header>
      <div
        ref={root}
        className={styles.content}
        style={
          { "--route-gutter": `${graph.width + 6}px` } as React.CSSProperties
        }
      >
        {groups.length === 0 && <p className={styles.empty}>No scans</p>}
        <ol className={styles.groups}>
          {groups.map(({ dayLabel, events }, i) => {
            const first = events[0];
            const facility = first.locationId
              ? facilities.get(first.locationId)
              : undefined;
            const place =
              facility?.label ?? first.locationLabel ?? "Location unavailable";
            const status = events.every(
              (e) => e.statusLabel === first.statusLabel,
            )
              ? first.statusLabel
              : undefined;

            return (
              <li key={first.id} className={styles.group}>
                {dayLabel && dayLabel !== groups[i - 1]?.dayLabel && (
                  <div className={styles.day}>{dayLabel}</div>
                )}
                <div
                  className={styles.place}
                  data-muted={
                    Boolean(
                      focusedPathId &&
                      !events.some((event) =>
                        event.pathIds?.includes(focusedPathId),
                      ),
                    ) || undefined
                  }
                >
                  {facility ? (
                    <button
                      type="button"
                      data-route-location={facility.id}
                      aria-label={`Inspect ${place}`}
                      aria-controls={inspectorId}
                      aria-expanded={inspectedLocationId === facility.id}
                      onClick={() => onInspectLocation(facility.id)}
                    >
                      {place}
                    </button>
                  ) : (
                    <strong>{place}</strong>
                  )}
                  {status && (
                    <span className={styles.annotation}>{status}</span>
                  )}
                </div>
                <ol className={styles.scans} aria-label={`Scans at ${place}`}>
                  {events.flatMap((event, eventIndex) => {
                    const disclosure = disclosures.get(event.id);
                    if (disclosure && disclosure.eventIds[0] !== event.id)
                      return [];
                    const expanded = disclosure
                      ? expandedIds.has(disclosure.id)
                      : true;
                    const setAnchor = (
                      id: string,
                      node: HTMLButtonElement | null,
                    ) => {
                      if (node) buttons.current.set(id, node);
                      else buttons.current.delete(id);
                    };
                    const renderScan = (event: EventTimelineEvent) => {
                      const scanPaths = event.pathIds ?? [];
                      const memberships = scanPaths.map(
                        (id) => pathLabels.get(id) ?? id,
                      );
                      const reference =
                        eventAnnotations?.[event.id]?.referenceLabel ??
                        event.id;
                      const selected = event.id === selectedEventId;
                      const related = Boolean(
                        selectedLocationId &&
                        event.locationId === selectedLocationId &&
                        !selectedEventId,
                      );
                      const color =
                        scanPaths.length === 1
                          ? pathColors[scanPaths[0]]
                          : undefined;
                      const description = [
                        dayLabel,
                        event.timeLabel ?? "Time unknown",
                        timeZoneLabel,
                        place,
                        event.label,
                        event.detailLabel,
                        event.statusLabel,
                        reference,
                        ...memberships,
                      ]
                        .filter(Boolean)
                        .join(", ");
                      return (
                        <li key={event.id}>
                          <RouteHistoryScanRow
                            event={event}
                            annotation={eventAnnotations?.[event.id]}
                            selected={selected}
                            showStatus={!status}
                            color={color}
                            ariaLabel={description}
                            ledger={{
                              related,
                              muted: Boolean(
                                focusedPathId &&
                                !scanPaths.includes(focusedPathId),
                              ),
                              inspectorId,
                            }}
                            rowRef={
                              expanded
                                ? (node) => setAnchor(event.id, node)
                                : undefined
                            }
                            onInspect={() => onInspectEvent(event.id)}
                          />
                        </li>
                      );
                    };
                    if (!disclosure) return renderScan(event);
                    const scans = events.slice(
                      eventIndex,
                      eventIndex + disclosure.eventIds.length,
                    );
                    return (
                      <ScanDisclosure
                        key={event.id}
                        events={scans}
                        expanded={expanded}
                        rowRef={
                          expanded
                            ? undefined
                            : (node) => {
                                for (const id of disclosure.eventIds)
                                  setAnchor(id, node);
                              }
                        }
                        onToggle={() => toggleGroup(disclosure.id)}
                      >
                        {scans.map(renderScan)}
                      </ScanDisclosure>
                    );
                  })}
                </ol>
              </li>
            );
          })}
        </ol>
        <ConnectionGraph
          events={records.events}
          connections={records.connections}
          pathColors={pathColors}
          routeAppearance={{ dashedPathIds, focusedPathId, selectedEventId }}
          rowElements={buttons.current}
          rootRef={root}
        />
      </div>
    </section>
  );
}
