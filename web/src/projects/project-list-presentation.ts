import { formatClock } from "../shared/format.ts";
import type { ProjectListItem } from "./gateway.ts";

type Duration = { clock: string; words: string };
type Updated = { short: string; exact: string };

function describeDuration(ms: number): Duration | null {
  if (ms === 0) return null;
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const clock = hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : formatClock(ms);
  const words = [
    { value: hours, unit: "hour" },
    { value: minutes, unit: "minute" },
    { value: seconds, unit: "second" },
  ]
    .filter(({ value }) => value > 0)
    .map(({ value, unit }) => `${value} ${unit}${value === 1 ? "" : "s"}`)
    .join(", ");
  return { clock, words: words || "0 seconds" };
}

function localDay(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

const dateOnly = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const dateWithYear = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const dateWithTime = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
});
const dateWithYearAndTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});
const exactDateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "long" });

export function describeProjectList(projects: readonly ProjectListItem[], now = new Date()) {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const todayKey = localDay(now);
  const yesterdayKey = localDay(yesterday);
  const days = new Map<string, number>();
  const dates = projects.map((project) => {
    const date = new Date(project.updatedAt);
    if (Number.isNaN(date.getTime())) return null;
    const day = localDay(date);
    days.set(day, (days.get(day) ?? 0) + 1);
    return { day, date };
  });

  function describeUpdated(value: string, entry: (typeof dates)[number]): Updated {
    if (entry === null) return { short: value, exact: value };
    const { date, day } = entry;
    const showYear = date.getFullYear() !== now.getFullYear();
    const showTime = day === todayKey || day === yesterdayKey || (days.get(day) ?? 0) > 1;
    const formatter = showTime
      ? showYear
        ? dateWithYearAndTime
        : dateWithTime
      : showYear
        ? dateWithYear
        : dateOnly;
    return { short: formatter.format(date), exact: exactDateTime.format(date) };
  }

  return projects.map((project, index) => ({
    project,
    duration: describeDuration(project.observedDurationMs),
    updated: describeUpdated(project.updatedAt, dates[index]!),
  }));
}
