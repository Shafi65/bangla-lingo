import { describe, expect, it } from "vitest";
import { ICS_FILENAME, ICS_MIME, buildIcs, escapeText, firstPracticeDay, foldLine, rruleFor } from "@/lib/plan/ics";
import type { PracticePlan } from "@/lib/plan/model";

const plan = (over: Partial<PracticePlan> = {}): PracticePlan => ({
  id: "abc-123",
  preset: "tea",
  time: "07:30",
  days: "everyday",
  customDays: [],
  anchor: "",
  ...over,
});
// Wednesday 2 Dec 2026, local time.
const NOW = new Date(2026, 11, 2, 10, 15, 0);
const ORIGIN = "https://learn.example.org";

/** Unfold: remove each CRLF followed by one space. */
const unfold = (s: string) => s.replace(/\r\n /g, "");
const linesOf = (ics: string) => unfold(ics).split("\r\n").filter(Boolean);
const octets = (s: string) => new TextEncoder().encode(s).length;

describe("rruleFor", () => {
  it("every day is DAILY", () => expect(rruleFor(plan())).toBe("FREQ=DAILY"));
  it("weekdays is WEEKLY on Monday to Friday", () =>
    expect(rruleFor(plan({ days: "weekdays" }))).toBe("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"));
  it("custom days are listed Monday first, deduplicated", () => {
    expect(rruleFor(plan({ days: "custom", customDays: [0, 3, 1, 3] }))).toBe("FREQ=WEEKLY;BYDAY=MO,WE,SU");
    expect(rruleFor(plan({ days: "custom", customDays: [6] }))).toBe("FREQ=WEEKLY;BYDAY=SA");
  });
  it("custom with all seven days, or none, is every day", () => {
    expect(rruleFor(plan({ days: "custom", customDays: [0, 1, 2, 3, 4, 5, 6] }))).toBe("FREQ=DAILY");
    expect(rruleFor(plan({ days: "custom", customDays: [] }))).toBe("FREQ=DAILY");
  });
});

describe("buildIcs", () => {
  it("makes a recurring 10-minute event with an alarm at the start and a link home", () => {
    const ics = buildIcs(plan({ days: "weekdays", anchor: "have my tea" }), { origin: ORIGIN, now: NOW });
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/); // CRLF only
    const l = linesOf(ics);
    expect(l[0]).toBe("BEGIN:VCALENDAR");
    expect(l).toContain("VERSION:2.0");
    expect(l.some((x) => x.startsWith("PRODID:"))).toBe(true);
    expect(l).toContain("UID:abc-123@banglalingo");
    expect(l).toContain("DTSTART:20261202T073000"); // floating local time, today (a weekday)
    expect(l).toContain("DTEND:20261202T074000");
    expect(l).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR");
    expect(l).toContain("URL:https://learn.example.org/");
    expect(l).toContain("TRIGGER:PT0S");
    expect(l).toContain("ACTION:DISPLAY");
    expect(l.some((x) => /^DTSTAMP:\d{8}T\d{6}Z$/.test(x))).toBe(true);
    expect(l.filter((x) => x.startsWith("BEGIN:")).map((x) => x.slice(6))).toEqual(["VCALENDAR", "VEVENT", "VALARM"]);
    expect(l.at(-1)).toBe("END:VCALENDAR");
    expect(l.some((x) => x.includes("TZID") || x.includes("VTIMEZONE"))).toBe(false);
    const desc = l.find((x) => x.startsWith("DESCRIPTION:If it"))!;
    expect(desc).toContain("after I have my tea");
    expect(desc).toContain("https://learn.example.org/");
  });

  it("starts on the first practice day and rolls past midnight", () => {
    // Wednesday now, plan on Mondays only: first event is Monday 7 Dec.
    const ics = buildIcs(plan({ days: "custom", customDays: [1], time: "23:55" }), { origin: ORIGIN, now: NOW });
    const l = linesOf(ics);
    expect(l).toContain("DTSTART:20261207T235500");
    expect(l).toContain("DTEND:20261208T000500");
    expect(firstPracticeDay(plan({ days: "custom", customDays: [3] }), NOW).getUTCDate()).toBe(2);
  });

  it("escapes commas, semicolons, backslashes and newlines in text", () => {
    expect(escapeText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    const ics = buildIcs(plan({ anchor: "have tea, toast; and a bun" }), { origin: ORIGIN, now: NOW });
    const desc = linesOf(ics).find((x) => x.startsWith("DESCRIPTION:If it"))!;
    expect(desc).toContain("after I have tea\\, toast\\; and a bun");
    expect(desc).toContain("\\n"); // the link is on its own line
    expect(desc).not.toMatch(/[^\\][,;]/);
  });

  it("folds every physical line at 75 octets, including multibyte Bengali, and unfolds losslessly", () => {
    const anchor = "চা খাই, তারপর বাংলা শিখি; আমি প্রতিদিন সকালে এক কাপ চা খেয়ে একটি পাঠ করি";
    const ics = buildIcs(plan({ anchor }), { origin: ORIGIN, now: NOW });
    const physical = ics.split("\r\n");
    for (const line of physical) expect(octets(line)).toBeLessThanOrEqual(75);
    expect(physical.some((x) => x.startsWith(" "))).toBe(true); // something was folded
    // No fold splits a character: every line is valid UTF-8 text (no replacement characters) ...
    expect(ics).not.toContain("�");
    // ... and unfolding restores the escaped text.
    const desc = linesOf(ics).find((x) => x.startsWith("DESCRIPTION:If it"))!;
    expect(desc).toContain(escapeText(anchor));
  });

  it("foldLine leaves short lines alone and never splits a code point", () => {
    expect(foldLine("SUMMARY:short")).toBe("SUMMARY:short");
    const long = "X:" + "আ".repeat(60); // 3 octets each
    const folded = foldLine(long);
    for (const part of folded.split("\r\n")) expect(octets(part)).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(long);
  });

  it("keeps the UID stable across edits and re-downloads, and uses the id it was given", () => {
    const a = buildIcs(plan(), { origin: ORIGIN, now: NOW });
    const b = buildIcs(plan({ time: "20:00", days: "weekdays", anchor: "x" }), { origin: ORIGIN, now: new Date(2027, 0, 9) });
    const uid = (s: string) => linesOf(s).find((x) => x.startsWith("UID:"));
    expect(uid(a)).toBe("UID:abc-123@banglalingo");
    expect(uid(b)).toBe(uid(a));
    expect(uid(buildIcs(plan({ id: "other" }), { origin: ORIGIN, now: NOW }))).toBe("UID:other@banglalingo");
  });

  it("tolerates a trailing slash on the origin", () => {
    expect(linesOf(buildIcs(plan(), { origin: ORIGIN + "/", now: NOW }))).toContain("URL:https://learn.example.org/");
  });

  it("serves as text/calendar with an .ics name", () => {
    expect(ICS_MIME).toBe("text/calendar;charset=utf-8");
    expect(ICS_FILENAME).toMatch(/^[\w-]+\.ics$/);
  });
});
