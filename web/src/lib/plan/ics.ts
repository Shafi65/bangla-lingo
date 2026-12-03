// A calendar reminder as an iCalendar (RFC 5545) file, built on the device. No server involved.
//
// Time zone: the event uses FLOATING local time (DTSTART:20261203T073000, no Z, no TZID).
//   - Apple Calendar, Google Calendar and Outlook all read a floating time as "that wall-clock time in
//     my calendar's zone" and keep a recurring series there across daylight saving changes.
//   - A TZID needs a matching VTIMEZONE with correct DST rules, which a browser cannot read from Intl.
//     A hand-made one breaks on zone changes, and Outlook and Google handle odd TZID/VTIMEZONE pairs
//     inconsistently. Floating avoids all of that.
//   - It is also the right meaning for a habit cue: "7:30 with my tea" stays 7:30 when you travel.
//
// Lines are CRLF-terminated, folded at 75 octets (never inside a multi-byte character), TEXT is escaped.

import { DAY_ICS, minutesOf, planDays, planSentence, type PracticePlan } from "./model";

export const ICS_MIME = "text/calendar;charset=utf-8";
export const ICS_FILENAME = "banglalingo-practice.ics";
export const EVENT_MINUTES = 10;
export const EVENT_SUMMARY = "BanglaLingo: one lesson";

const enc = new TextEncoder();

/** Escape a TEXT value: backslash, semicolon, comma and newlines. */
export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");
}

/** Fold one content line to at most 75 octets per physical line (continuations start with a space). */
export function foldLine(line: string): string {
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let curBytes = 0;
  let limit = 75; // continuation lines carry a leading space, so they get 74 octets of content
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (curBytes + n > limit) {
      out.push(cur);
      cur = "";
      curBytes = 0;
      limit = 74;
    }
    cur += ch;
    curBytes += n;
  }
  if (cur) out.push(cur);
  return out.join("\r\n ");
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** UTC timestamp "YYYYMMDDTHHMMSSZ". */
export function icsUtc(d: Date): string {
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}Z`;
}

/** RRULE value for a plan: DAILY when it runs every day, otherwise WEEKLY with BYDAY. */
export function rruleFor(plan: Pick<PracticePlan, "days" | "customDays">): string {
  const days = planDays(plan);
  if (days.length === 7) return "FREQ=DAILY";
  const order = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d));
  return `FREQ=WEEKLY;BYDAY=${order.map((d) => DAY_ICS[d]).join(",")}`;
}

/** Civil date helpers on UTC dates so the device's DST never shifts a calendar day. */
function civil(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m, d));
}
function civilStamp(d: Date): string {
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`;
}

/** The first practice day on or after `from`'s local date. */
export function firstPracticeDay(plan: Pick<PracticePlan, "days" | "customDays">, from: Date): Date {
  const days = planDays(plan);
  const start = civil(from.getFullYear(), from.getMonth(), from.getDate());
  for (let i = 0; i < 7; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    if (days.includes(d.getUTCDay())) return d;
  }
  return start;
}

export interface IcsOptions {
  /** The app's origin, e.g. window.location.origin. The event links to its home page. */
  origin: string;
  /** The device's local clock; decides the first day and DTSTAMP. */
  now: Date;
}

export function buildIcs(plan: PracticePlan, { origin, now }: IcsOptions): string {
  const day = firstPracticeDay(plan, now);
  const startMin = minutesOf(plan.time);
  const endMin = startMin + EVENT_MINUTES;
  const endDay = endMin >= 1440 ? new Date(day.getTime() + 86_400_000) : day;
  const stamp = (d: Date, min: number) => `${civilStamp(d)}T${p2(Math.floor(min / 60) % 24)}${p2(min % 60)}00`;
  const link = `${origin.replace(/\/+$/, "")}/`;
  const description = `${planSentence(plan)}\nOpen BanglaLingo: ${link}`;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BanglaLingo//Practice plan//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${plan.id}@banglalingo`,
    `DTSTAMP:${icsUtc(now)}`,
    // A re-import with the same UID replaces the event; SEQUENCE tells Apple Calendar it is newer.
    `SEQUENCE:${Math.floor(now.getTime() / 1000) % 2_000_000_000}`,
    `DTSTART:${stamp(day, startMin)}`,
    `DTEND:${stamp(endDay, endMin)}`,
    `RRULE:${rruleFor(plan)}`,
    `SUMMARY:${escapeText(EVENT_SUMMARY)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `URL:${link}`,
    "TRANSP:TRANSPARENT",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText("Time for one BanglaLingo lesson")}`,
    "TRIGGER:PT0S",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

/** Hand the .ics to the browser as a download (iOS Safari opens its add-event sheet). Browser only. */
export function downloadPlanCalendar(plan: PracticePlan): void {
  const ics = buildIcs(plan, { origin: window.location.origin, now: new Date() });
  const url = URL.createObjectURL(new Blob([ics], { type: ICS_MIME }));
  const a = document.createElement("a");
  a.href = url;
  a.download = ICS_FILENAME;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
