import type { Metadata } from "next";
import { WordRain } from "@/components/game/WordRain";
import { getReviewWords, getWordIndex } from "@/lib/review/catalog";

export const metadata: Metadata = { title: "Word rain · BanglaLingo" };

export default function RainPage() {
  return <WordRain words={getReviewWords()} index={getWordIndex()} />;
}
