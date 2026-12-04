import React from "react";
import userEvent from "@testing-library/user-event";
import { fireEvent, screen, within } from "@testing-library/react";
import { render } from "../utilities/test";
import { RouteHistory } from "./RouteHistory";
import type { InvestigationGraph } from "./workbenchModel";

vi.mock("./RouteHistoryMap", () => ({
  RouteHistoryMap: ({
    selectedLocationId,
    selectedAnnotation,
    onInspectLocation,
  }: {
    selectedLocationId?: string;
    selectedAnnotation?: string;
    onInspectLocation(id: string): void;
  }) => (
    <section aria-label="Map">
      <button onClick={() => onInspectLocation("katy")}>Katy marker</button>
      <span>
        {[selectedLocationId, selectedAnnotation].filter(Boolean).join(" / ")}
      </span>
    </section>
  ),
}));

const graph: InvestigationGraph = {
  locations: [
    { id: "katy", label: "Katy, TX", kind: "hub", coordinates: [-95.8, 29.8] },
  ],
  events: [
    { id: "2", label: "Arrived", locationId: "katy", timeLabel: "21:36" },
    { id: "3", label: "Notification" },
    {
      id: "4",
      label: "Departed",
      locationId: "katy",
      timeLabel: "22:37",
      statusLabel: "In transit",
      detailLabel: "SF",
    },
  ],
  connections: [{ id: "c", fromEventId: "2", toEventId: "4" }],
  paths: [
    { id: "a", label: "Route A", color: "#3388aa", connectionIds: ["c"] },
  ],
};
const common = {
  graph,
  map: {
    workerUrl: "/worker.js",
    mapStyle: { version: 8 as const, sources: {}, layers: [] },
  },
};

describe("RouteHistory", () => {
  it("opens a group for the exact controlled scan and preserves per-scan details and relationships", async () => {
    const user = userEvent.setup();
    const change = vi.fn();
    const grouped = {
      ...common,
      graph: {
        ...graph,
        events: [
          graph.events[0],
          { ...graph.events[0], id: "follow-up", timeLabel: "21:37" },
          graph.events[2],
        ],
        connections: [
          ...graph.connections,
          { id: "repeat", fromEventId: "2", toEventId: "follow-up" },
        ],
      },
      eventGroups: [{ id: "arrivals", eventIds: ["2", "follow-up"] }],
      eventAnnotations: {
        "2": { referenceLabel: "#2" },
        "follow-up": {
          referenceLabel: "#3",
          inspectorDetailLabel: "Carrier arrival code A1",
        },
      },
      onSelectionChange: change,
    };
    const { rerender } = render(<RouteHistory {...grouped} selection={null} />);
    const ledger = within(
      screen.getByRole("region", { name: "Scan timeline" }),
    );
    const disclosure = ledger.getByRole("button", {
      name: /21:36–21:37.*2 scans/,
    });
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    expect(ledger.queryByRole("button", { name: /21:37.*#3/ })).toBeNull();
    expect(ledger.getByText("2 candidate relationships")).toBeInTheDocument();
    disclosure.focus();
    await user.keyboard("{Enter}");
    const followUpScan = ledger.getByRole("button", { name: /21:37.*#3/ });
    followUpScan.focus();
    await user.keyboard(" ");
    expect(change).toHaveBeenLastCalledWith({
      type: "event",
      eventId: "follow-up",
    });
    expect(screen.queryByText("Carrier arrival code A1")).toBeNull();
    await user.click(disclosure);
    rerender(
      <RouteHistory
        {...grouped}
        selection={{ type: "event", eventId: "follow-up" }}
      />,
    );
    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    expect(ledger.getByRole("button", { name: /21:37.*#3/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Carrier arrival code A1")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Close details" }));
    expect(screen.queryByText("Carrier arrival code A1")).toBeNull();
    await user.click(disclosure);
    expect(disclosure).toHaveAttribute("aria-expanded", "false");
    rerender(
      <RouteHistory
        {...grouped}
        selection={{ type: "event", eventId: "follow-up" }}
      />,
    );
    expect(disclosure).toHaveAttribute("aria-expanded", "true");
    expect(ledger.getByRole("button", { name: /21:37.*#3/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Carrier arrival code A1")).toBeVisible();
  });

  it("leaves the source rows visible when a group omits an intervening scan", () => {
    render(
      <RouteHistory
        {...common}
        eventGroups={[{ id: "invalid", eventIds: ["2", "4"] }]}
      />,
    );
    const ledger = within(
      screen.getByRole("region", { name: "Scan timeline" }),
    );
    expect(ledger.getByRole("button", { name: /Arrived/ })).toBeVisible();
    expect(ledger.getByRole("button", { name: /Notification/ })).toBeVisible();
    expect(ledger.getByRole("button", { name: /Departed/ })).toBeVisible();
  });

  it("collects nonconsecutive observations at one location and preserves the inspected scan when dismissed", () => {
    const change = vi.fn();
    render(
      <RouteHistory
        {...common}
        timeZoneLabel="UTC"
        onSelectionChange={change}
      />,
    );
    const map = screen.getByRole("region", { name: "Map" });
    const marker = within(map).getByRole("button", { name: "Katy marker" });
    marker.focus();
    fireEvent.click(marker);
    const details = screen.getByRole("region", { name: "Location details" });
    expect(within(details).queryByText("Location details")).toBeNull();
    expect(within(details).getByText("Route A")).toHaveStyle({
      color: "#3388aa",
    });
    expect(within(details).getByText(/2 scans/)).toBeVisible();
    expect(within(details).queryByText("Notification")).toBeNull();
    fireEvent.click(within(details).getByRole("button", { name: /Departed/ }));
    expect(change).toHaveBeenLastCalledWith({
      type: "location",
      locationId: "katy",
      eventId: "4",
    });
    expect(within(map).getByText("katy / In transit · SF")).toBeVisible();
    const timeline = screen.getByRole("region", { name: "Scan timeline" });
    const departure = within(timeline).getByRole("button", {
      name: /Departed/,
    });
    expect(departure).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(
      within(details).getByRole("button", { name: "Close details" }),
    );
    expect(
      screen.queryByRole("region", { name: "Location details" }),
    ).toBeNull();
    expect(departure).toHaveAttribute("aria-pressed", "true");
    expect(marker).toHaveFocus();
    fireEvent.click(departure);
    expect(
      screen.getByRole("region", { name: "Location details" }),
    ).toBeVisible();
  });

  it("colors each route name in shared summaries and mixed scan rows", () => {
    const routeB = {
      id: "b",
      label: "Route B",
      color: "#9966bb",
      connectionIds: ["c"],
    };
    const selection = { type: "location", locationId: "katy" } as const;
    const { rerender } = render(
      <RouteHistory
        {...common}
        graph={{ ...graph, paths: [...graph.paths, routeB] }}
        selection={selection}
      />,
    );
    const details = within(
      screen.getByRole("region", { name: "Location details" }),
    );
    expect(details.getByText("Route A")).toHaveStyle({ color: "#3388aa" });
    expect(details.getByText("Route B")).toHaveStyle({ color: "#9966bb" });
    expect(details.getByText(/2 scans/)).toHaveTextContent(
      "Route A + Route B · 2 scans",
    );

    rerender(
      <RouteHistory
        {...common}
        graph={{
          ...graph,
          events: graph.events.map((event) => ({
            ...event,
            locationId: "katy",
          })),
          paths: [
            ...graph.paths,
            { ...routeB, connectionIds: [], isolatedEventIds: ["2"] },
          ],
        }}
        selection={selection}
      />,
    );
    const arrived = within(details.getByRole("button", { name: /Arrived/ }));
    expect(arrived.getByText("Route A")).toHaveStyle({ color: "#3388aa" });
    expect(arrived.getByText("Route B")).toHaveStyle({ color: "#9966bb" });
    const notification = within(
      details.getByRole("button", { name: /Notification/ }),
    );
    expect(notification.getByText("Supporting evidence")).not.toHaveAttribute(
      "style",
    );
  });

  it("waits for controlled selection changes and isolates unlocated evidence", () => {
    const change = vi.fn();
    const { rerender } = render(
      <RouteHistory {...common} selection={null} onSelectionChange={change} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Katy marker" }));
    expect(change).toHaveBeenCalledWith({
      type: "location",
      locationId: "katy",
    });
    expect(
      screen.queryByRole("region", { name: "Location details" }),
    ).toBeNull();
    rerender(
      <RouteHistory {...common} selection={{ type: "event", eventId: "3" }} />,
    );
    const details = screen.getByRole("region", { name: "Observation details" });
    expect(
      within(details).getByRole("button", { name: /Notification/ }),
    ).toBeVisible();
    expect(within(details).queryByText("Arrived")).toBeNull();
  });
  it("keeps a dismissed controlled location closed while another request is pending", () => {
    const current = { type: "event", eventId: "2" } as const;
    const { rerender } = render(
      <RouteHistory {...common} selection={current} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    fireEvent.click(
      within(screen.getByRole("region", { name: "Scan timeline" })).getByRole(
        "button",
        { name: /Notification/ },
      ),
    );
    expect(
      screen.queryByRole("region", { name: "Location details" }),
    ).toBeNull();
    rerender(
      <RouteHistory {...common} selection={{ type: "event", eventId: "3" }} />,
    );
    expect(
      screen.getByRole("region", { name: "Observation details" }),
    ).toBeVisible();
  });
});
