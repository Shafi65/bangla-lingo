"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { speak, useCanSpeak } from "@/lib/speech";

const NO_VOICE = "No Bengali voice on this device";
const DEVICE_HINT = "Device voice";
/** How long the "device voice" hint stays after a tap. */
const HINT_MS = 4000;

export function SpeakButton({
  bn,
  size = "md",
  slow = false,
  letter = false,
  speaker,
  className = "",
}: {
  bn: string;
  size?: "sm" | "md" | "lg";
  slow?: boolean;
  /** `bn` is shown as a letter on its own: play its name (see SpeakOptions in lib/speech). */
  letter?: boolean;
  /** Who says the line (dialogue, reading, story): their voice plays (see SpeakOptions in lib/speech). */
  speaker?: string;
  className?: string;
}) {
  // Stays enabled while the device voice list is still loading, so a tap always tries.
  const hasVoice = useCanSpeak(bn, { letter, speaker }) !== "no";
  // A small note, for a few seconds after a tap, when a device voice (not a recorded clip) spoke.
  const [device, setDevice] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const showDeviceHint = () => {
    setDevice(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDevice(false), HINT_MS);
  };
  const dims =
    size === "lg" ? "h-24 w-24 rounded-[1.75rem]" : size === "sm" ? "relative h-8 w-8 rounded-xl after:absolute after:-inset-1.5 after:content-['']" : "h-11 w-11 rounded-2xl";
  const icon = size === "lg" ? 44 : size === "sm" ? 16 : 22;
  const lipH = size === "lg" ? "5px" : size === "sm" ? "3px" : "4px";
  const label = hasVoice ? `${slow ? "Play slowly" : "Play audio"}: ${bn}` : NO_VOICE;

  return (
    <span className="group relative inline-flex" title={hasVoice ? undefined : NO_VOICE}>
      <button
        type="button"
        data-enter-native
        aria-label={label}
        disabled={!hasVoice}
        onClick={(e) => {
          e.stopPropagation();
          setDevice(false);
          speak(bn, { slow, letter, speaker, onDevice: showDeviceHint });
        }}
        style={
          {
            "--lip": hasVoice ? "var(--color-brand-edge)" : "var(--color-line-strong)",
            "--lip-h": lipH,
          } as CSSProperties
        }
        className={`${dims} press inline-flex shrink-0 items-center justify-center ${
          hasVoice ? "bg-brand text-white hover:brightness-110" : "cursor-not-allowed bg-line text-muted"
        } ${className}`}
      >
        <svg width={icon} height={icon} viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
          {slow ? (
            <path d="M16 10.5a2.5 2.5 0 010 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          ) : (
            <path
              d="M16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          )}
        </svg>
      </button>
      {/* A polite live region (not role=status: a page has many play buttons). Always in the DOM so a screen reader announces the text when it appears. */}
      <span
        aria-live="polite"
        data-testid="device-voice-hint"
        className={
          device
            ? "pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 rounded-lg bg-ink px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white"
            : "sr-only"
        }
      >
        {device ? DEVICE_HINT : ""}
      </span>
      {!hasVoice && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 hidden -translate-x-1/2 rounded-lg bg-ink px-2 py-1 text-xs font-semibold whitespace-nowrap text-white group-hover:block group-focus-within:block"
        >
          {NO_VOICE}
        </span>
      )}
    </span>
  );
}
