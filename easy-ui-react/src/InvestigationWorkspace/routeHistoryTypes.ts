import type { InvestigationSelection } from "./selection";

/** Formatted display fields for a single observation or an explicitly grouped source record. */
export type RouteHistoryAnnotation = {
  dayLabel?: string;
  referenceLabel?: string;
  /** Number of original scans represented by this row. Defaults to one. */
  scanCount?: number;
  /** Carrier or source detail shown when this scan is selected. */
  inspectorDetailLabel?: string;
};

/** A caller-defined disclosure for contiguous events at the same place and on the same displayed day. */
export type RouteHistoryEventGroup = {
  id: string;
  eventIds: readonly string[];
};

export type RouteHistorySelection = Extract<
  InvestigationSelection,
  { type: "event" | "location" }
> | null;
