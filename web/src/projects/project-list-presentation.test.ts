import { describe, expect, it } from "vitest";
import type { ProjectListItem } from "./gateway.ts";
import { describeProjectList } from "./project-list-presentation.ts";

function item(id: string, updatedAt: Date, observedDurationMs = 0): ProjectListItem {
  return {
    id,
    title: "Canonical title",
    createdAt: updatedAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
    observedDurationMs,
  };
}

describe("Project list presentation", () => {
  it("distinguishes no accepted audio from a subsecond duration", () => {
    const now = new Date();
    const rows = describeProjectList(
      [
        item("empty", now),
        item("subsecond", now, 999),
        item("short", now, 125_999),
        item("long", now, 3_661_999),
      ],
      now,
    );

    expect(rows.map((row) => row.duration)).toEqual([
      null,
      { clock: "0:00", words: "0 seconds" },
      { clock: "2:05", words: "2 minutes, 5 seconds" },
      { clock: "1:01:01", words: "1 hour, 1 minute, 1 second" },
    ]);
  });

  it("uses local days for recent and shared dates and keeps the backend order", () => {
    const now = new Date(2026, 0, 1, 0, 30);
    const current = new Date(2026, 0, 1, 0, 15);
    const yesterday = new Date(2025, 11, 31, 23, 55);
    const earlier = new Date(2025, 11, 21, 0, 1);
    const sameDay = new Date(2025, 11, 21, 23, 59);
    const single = new Date(2025, 11, 20, 17, 15);
    const projects = [
      item("current", current),
      item("yesterday", yesterday),
      item("sameDay", sameDay),
      item("earlier", earlier),
      item("single", single),
    ];
    const rows = describeProjectList(projects, now);
    const oldWithTime = new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });
    const thisYearWithTime = new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    });
    const oldDateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
    const exact = new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "long" });

    expect(rows.map((row) => row.project)).toEqual(projects);
    expect(rows.map((row) => row.updated.short)).toEqual([
      thisYearWithTime.format(current),
      oldWithTime.format(yesterday),
      oldWithTime.format(sameDay),
      oldWithTime.format(earlier),
      oldDateOnly.format(single),
    ]);
    expect(rows.map((row) => row.updated.exact)).toEqual(
      [current, yesterday, sameDay, earlier, single].map((date) => exact.format(date)),
    );
    const later = new Date(2026, 11, 31, 0, 15);
    expect(describeProjectList([item("current", current)], later)[0]?.updated.short).toBe(
      new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(current),
    );
  });
});
