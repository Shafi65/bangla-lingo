"use client";

import { useEffect, useRef, useState } from "react";
import { ScriptOnlyContext } from "@/components/CourseContext";
import { LessonEnvContext } from "@/components/lesson/LessonEnv";
import { Choices } from "@/components/lesson/exercises/Choices";
import type { Response } from "@/lib/answers";
import { answerReader, currentReaderStep, progressOf, stopSession } from "@/lib/placement/engine";
import type { ItemBank, PlacementConfig, ProbePassage, SessionState, VocabAnswer } from "@/lib/placement/types";
import { HStitch } from "./Thread";

const ENV = { translit: {}, scriptTrack: true };

/**
 * The reading check: two silent, timed reads (the text is hidden for the questions), then the
 * formal-word check and a short meaning check. Test mode: no right/wrong feedback.
 */
export function ReaderProbe({
  bank,
  config,
  session,
  onSession,
}: {
  bank: ItemBank;
  config: PlacementConfig;
  session: SessionState;
  onSession: (s: SessionState) => void;
}) {
  const probe = bank.reader;
  const step = currentReaderStep(session);
  const reader = session.reader;
  const [confirmStop, setConfirmStop] = useState(false);
  if (!probe || !step || !reader) return null;
  const { answered, expected } = progressOf(session, config);
  const send = (input: Parameters<typeof answerReader>[3]) => {
    setConfirmStop(false);
    onSession(answerReader(session, bank, config, input));
  };

  const passage = (id: string) => probe.passages.find((p) => p.id === id);
  const partOf = (s: (typeof reader.steps)[number]) =>
    s.kind === "vocab" || s.kind === "check" ? 2 : passage(s.passage)?.kind === "formal" ? 1 : 0;
  const part = partOf(step);
  const ofPart = (n: number) => {
    if (n !== part) return n < part ? 1 : 0;
    const done = reader.steps.slice(0, reader.index).filter((s) => partOf(s) === n).length;
    const pending = n === 2 && !reader.checksAdded ? config.readerProbe?.vocab.meaningCheckSample ?? 0 : 0;
    return done / Math.max(1, reader.steps.filter((s) => partOf(s) === n).length + pending);
  };
  const key = `${reader.index}-${step.kind}`;
  const itemId =
    step.kind === "question" ? passage(step.passage)?.questions[step.question]?.id : step.kind === "read" ? step.passage : step.item;
  const firstVocab = step.kind === "vocab" && reader.steps.findIndex((s) => s.kind === "vocab") === reader.index;
  const firstCheck = step.kind === "check" && reader.steps.findIndex((s) => s.kind === "check") === reader.index;

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-3 pb-4">
        <div
          role="progressbar"
          aria-label="Reading check progress"
          aria-valuemin={0}
          aria-valuemax={expected}
          aria-valuenow={answered}
          aria-valuetext={`Step ${answered + 1} of about ${expected}`}
          className="flex-1"
        >
          <HStitch segments={[0, 1, 2].map((n) => ({ fill: ofPart(n), current: n === part }))} />
        </div>
        {confirmStop ? (
          <span className="flex items-center gap-1">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onSession(stopSession(session))}>
              Stop now
            </button>
            <button type="button" className="btn btn-sm px-3 text-muted" onClick={() => setConfirmStop(false)}>
              Keep going
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="h-11 rounded-xl px-2 text-sm font-extrabold text-muted hover:bg-sunk hover:text-ink"
            onClick={() => setConfirmStop(true)}
          >
            Stop test
          </button>
        )}
      </div>

      <LessonEnvContext.Provider value={ENV}>
        <ScriptOnlyContext.Provider value>
          <div key={key} data-reader-step={step.kind} data-reader-item={itemId} className="animate-enter flex flex-1 flex-col">
            {step.kind === "read" && passage(step.passage) && (
              <ReadStep passage={passage(step.passage)!} first={reader.index === 0} onDone={(ms) => send({ kind: "read", ms })} />
            )}
            {step.kind === "question" && passage(step.passage) && (
              <ChoiceStep
                label={`${passage(step.passage)!.kind === "formal" ? "The notice" : "The message"}: question ${step.question + 1} of ${passage(step.passage)!.questions.length}`}
                heading={passage(step.passage)!.questions[step.question].question}
                options={passage(step.passage)!.questions[step.question].options}
                answer={passage(step.passage)!.questions[step.question].answer}
                onAnswer={(correct) => send({ kind: "choice", correct })}
              />
            )}
            {step.kind === "vocab" && (
              <VocabStep
                word={probe.vocab.find((v) => v.id === step.item)?.bn ?? ""}
                first={firstVocab}
                onAnswer={(answer) => send({ kind: "vocab", answer })}
              />
            )}
            {step.kind === "check" && (() => {
              const v = probe.vocab.find((x) => x.id === step.item);
              if (!v?.check) return null;
              return (
                <ChoiceStep
                  label={firstCheck ? "A quick check on some words you know" : "Words you know"}
                  heading="What does this mean?"
                  word={v.bn}
                  options={v.check.options}
                  answer={v.check.answer}
                  onAnswer={(correct) => send({ kind: "choice", correct })}
                />
              );
            })()}
          </div>
        </ScriptOnlyContext.Provider>
      </LessonEnvContext.Provider>
    </div>
  );
}

/** Focus a step's heading when it appears (screen readers and keyboards start there). */
function useFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}

function ReadStep({ passage, first, onDone }: { passage: ProbePassage; first: boolean; onDone: (ms: number) => void }) {
  const [started, setStarted] = useState(false);
  const t0 = useRef(0);
  const heading = useFocus<HTMLHeadingElement>();
  const notice = passage.kind === "formal";
  if (!started) {
    return (
      <div className="flex flex-1 flex-col gap-5">
        <p className="text-sm font-extrabold text-muted">Reading check</p>
        <h2 ref={heading} tabIndex={-1} className="text-2xl font-black text-balance outline-none">
          {first ? "Now a short reading check" : "One more text"}
        </h2>
        <p className="text-lg font-semibold text-pretty text-muted">
          {first
            ? "Read each text silently at your usual pace, then tap Done reading. The text then goes away and you answer three questions about it. "
            : ""}
          Next: {passage.context.charAt(0).toLowerCase() + passage.context.slice(1)}.
        </p>
        <div className="mt-auto">
          <button
            type="button"
            className="btn btn-primary w-full"
            onClick={() => {
              t0.current = performance.now();
              setStarted(true);
            }}
          >
            Start reading
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col gap-4">
      <h2 ref={heading} tabIndex={-1} className="text-lg font-black text-muted outline-none">
        {passage.context}
      </h2>
      <section aria-label={passage.context} data-passage={passage.kind}>
        {notice ? (
          <div className="card flex flex-col gap-2.5 p-4">
            {passage.lines.map((l, i) => (
              <p key={i} lang="bn" className={`text-xl font-bold text-pretty text-ink [overflow-wrap:anywhere] ${i === passage.lines.length - 1 ? "text-right" : ""}`}>
                {l.bn}
              </p>
            ))}
          </div>
        ) : (
          <div className="max-w-[94%] rounded-2xl rounded-bl-md border-2 border-line bg-surface px-3.5 py-3">
            {passage.sender && (
              <div lang="bn" className="mb-1 text-sm font-extrabold text-muted">
                {passage.sender.bn}
              </div>
            )}
            <p lang="bn" className="text-xl leading-relaxed font-bold text-pretty text-ink [overflow-wrap:anywhere]">
              {passage.lines.map((l) => l.bn).join(" ")}
            </p>
          </div>
        )}
      </section>
      <div className="sticky bottom-0 -mx-5 mt-auto border-t-2 border-line bg-paper/95 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
        <button type="button" className="btn btn-primary w-full" onClick={() => onDone(performance.now() - t0.current)}>
          Done reading
        </button>
      </div>
    </div>
  );
}

function ChoiceStep({
  label,
  heading,
  word,
  options,
  answer,
  onAnswer,
}: {
  label: string;
  heading: string;
  word?: string;
  options: string[];
  answer: number;
  onAnswer: (correct: boolean) => void;
}) {
  const [response, setResponse] = useState<Response | null>(null);
  const ref = useFocus<HTMLHeadingElement>();
  return (
    <div className="flex flex-1 flex-col gap-5">
      <p className="text-sm font-extrabold text-muted">{label}</p>
      <h2 ref={ref} tabIndex={-1} className="text-2xl font-black text-pretty outline-none">
        {heading}
      </h2>
      {word && (
        <p lang="bn" className="text-4xl font-bold text-ink">
          {word}
        </p>
      )}
      <Choices options={options} bengali={false} locked={false} onChange={setResponse} />
      <div className="sticky bottom-0 -mx-5 mt-auto flex gap-3 border-t-2 border-line bg-paper/95 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
        <button type="button" className="btn btn-ghost flex-1 px-3" onClick={() => onAnswer(false)}>
          I don&apos;t know
        </button>
        <button
          type="button"
          className="btn btn-primary flex-1"
          disabled={!response}
          onClick={() => onAnswer(response?.kind === "index" && response.value === answer)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

const VOCAB_CHOICES: { answer: VocabAnswer; label: string }[] = [
  { answer: "know", label: "I know this" },
  { answer: "unsure", label: "Not sure" },
  { answer: "no", label: "Don't know" },
];

function VocabStep({ word, first, onAnswer }: { word: string; first: boolean; onAnswer: (a: VocabAnswer) => void }) {
  const ref = useFocus<HTMLHeadingElement>();
  return (
    <div className="flex flex-1 flex-col gap-5">
      <p className="text-sm font-extrabold text-muted">Formal words</p>
      <h2 ref={ref} tabIndex={-1} className="text-2xl font-black text-pretty outline-none">
        Do you know this word?
      </h2>
      {first && (
        <p className="font-semibold text-pretty text-muted">
          A few of these are made up. Say you know a word only if you could tell someone what it means; we check some of them.
        </p>
      )}
      <p lang="bn" className="py-4 text-center text-5xl font-bold text-ink">
        {word}
      </p>
      <div role="group" aria-label="Do you know this word?" className="mt-auto flex flex-col gap-3">
        {VOCAB_CHOICES.map((c) => (
          <button key={c.answer} type="button" className={`btn w-full ${c.answer === "know" ? "btn-primary" : "btn-ghost"}`} onClick={() => onAnswer(c.answer)}>
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}
