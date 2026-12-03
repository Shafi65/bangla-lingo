#!/usr/bin/env python3
"""Filter AI4Bharat BPCC-H-Daily (eng_Latn -> ben_Beng) and score against BanglaLingo's lexicon.

Usage once raw/daily_ben_Beng.tsv (or raw/ben_Beng.tsv) is downloaded:
  python3 research/staging/bpcc-h-daily/filter_and_score.py research/staging/raw/ben_Beng.tsv
"""

from __future__ import annotations

import csv
import glob
import json
import random
import re
import sys
import unicodedata
from pathlib import Path

# Mirror punctuation stripping from content/scripts/lib.mjs & validate-stories.mjs
PUNCT_RE = re.compile(r"[।॥?!,.;:\"“”'‘’()\[\]{}—–…/\\|`~@#$%^&*_+=<>-]+")
URL_RE = re.compile(r"(?:https?://|www\.|\S+\.(?:com|org|net|in|bd|edu|gov|io|co)\b)", re.I)
LONG_NUM_RE = re.compile(r"[0-9০-৯]{3,}")
LATIN_RE = re.compile(r"[A-Za-z]")
# Allowed characters in Bengali-only text: Bengali block (U+0980-U+09FF), whitespace, common punctuation, ZWNJ/ZWJ
NON_BENGALI_LETTER_RE = re.compile(r"[^\u0980-\u09FF\s।॥?!,.;:\"“”'‘’()—–…/\-\u200c\u200d]")

# Conservative safety/topic filter for beginner language-learning sentences
BLOCKED_EN_RE = re.compile(
    r"\b(?:fuck|shit|bitch|asshole|bastard|porn|sex|sexual|nude|naked|rape|penis|vagina|"
    r"kill|murder|terrorist|terrorism|bomb|suicide|genocide|nazi|hitler|"
    r"election|parliament|prime minister|president|political|congress|bjp|awami|bnp|"
    r"muslim|hindu|christian|islam|bible|quran|mosque|temple|church|jihad|allah|god|"
    r"alcohol|beer|wine|vodka|cocaine|heroin|marijuana|drug)\b",
    re.I,
)
BLOCKED_BN_RE = re.compile(
    r"(?:যৌন|ধর্ষণ|নগ্ন|পর্ন|সন্ত্রাস|বোমা|আত্মহত্যা|হত্যা|খুন|গণহত্যা|"
    r"নির্বাচন|সংসদ|প্রধানমন্ত্রী|রাষ্ট্রপতি|রাজনীতি|রাজনৈতিক|আওয়ামী|বিএনপি|বিজেপি|"
    r"মুসলিম|হিন্দু|খ্রিস্টান|ইসলাম|কুরআন|বাইবেল|মসজিদ|মন্দির|গির্জা|জিহাদ|"
    r"মদ|বিয়ার|গাঁজা|হেরোইন|মাদক|শালা|হারামি|মাগি)"
)

KOLKATA_MARKERS = [
    "জল", "জলে", "জলের", "জলখাবার",
    "দিদা", "দাদু", "ঠাকুরমা", "ঠাকুমা", "ঠাকুরদা",
    "পিসি", "মাসি", "দিদি", "ওনার", "উনার",
    "সঙ্গে", "একসঙ্গে", "করতুম", "যেতুম", "খেতুম",
    "রুপি", "কলকাতা", "পশ্চিমবঙ্গ",
]


def load_lexicon_words(repo_root: Path) -> tuple[set[str], list[str]]:
    """Load NFC-normalized Bengali words from content/lexicon/*.json (excluding letter entries)."""
    lex_files = sorted(glob.glob(str(repo_root / "content" / "lexicon" / "*.json")))
    words: set[str] = set()
    for path in lex_files:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        for entry in data.get("entries", []):
            if entry.get("pos") == "letter":
                continue
            bn = entry.get("bn")
            if not isinstance(bn, str):
                continue
            for tok in tokenize_bn(bn):
                words.add(tok)
    return words, [str(Path(p).relative_to(repo_root)) for p in lex_files]


def tokenize_bn(text: str) -> list[str]:
    """Normalize to NFC and split into word tokens matching content/scripts/lib.mjs."""
    norm = unicodedata.normalize("NFC", text)
    cleaned = PUNCT_RE.sub(" ", norm)
    return [t for t in cleaned.split() if t]


def read_bpcc_tsv(tsv_path: Path) -> list[tuple[str, str]]:
    """Read (en, bn) pairs from BPCC-H-Daily TSV (supports 2-col or src_lang/tgt_lang/src/tgt)."""
    pairs: list[tuple[str, str]] = []
    with tsv_path.open("r", encoding="utf-8", newline="") as f:
        reader = csv.reader(f, delimiter="\t")
        for row in reader:
            if not row:
                continue
            if len(row) == 2:
                en, bn = row[0].strip(), row[1].strip()
            elif len(row) >= 4:
                en, bn = row[2].strip(), row[3].strip()
            else:
                continue
            if en.lower() in ("src", "en", "eng_latn", "english") and bn.lower() in ("tgt", "bn", "ben_beng", "bengali"):
                continue
            if en and bn:
                pairs.append((en, bn))
    return pairs


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: filter_and_score.py <path-to-daily-ben_Beng.tsv>", file=sys.stderr)
        return 2

    repo_root = Path(__file__).resolve().parents[3]
    tsv_path = Path(sys.argv[1]).resolve()
    out_dir = repo_root / "research" / "staging" / "bpcc-h-daily"

    lex_words, lex_files = load_lexicon_words(repo_root)
    pairs = read_bpcc_tsv(tsv_path)

    counts = {
        "total_pairs": len(pairs),
        "after_word_count_3_12": 0,
        "after_bengali_script_only": 0,
        "after_no_url_or_long_num": 0,
        "after_safety_topic_filter": 0,
        "after_dedup": 0,
        "output_top_n": 0,
    }

    seen_bn: set[str] = set()
    kept: list[dict] = []
    kolkata_flagged = 0

    for idx, (en, bn) in enumerate(pairs, start=1):
        bn_nfc = unicodedata.normalize("NFC", bn).strip()
        tokens = tokenize_bn(bn_nfc)
        if not (3 <= len(tokens) <= 12):
            continue
        counts["after_word_count_3_12"] += 1

        if LATIN_RE.search(bn_nfc) or NON_BENGALI_LETTER_RE.search(bn_nfc):
            continue
        counts["after_bengali_script_only"] += 1

        if URL_RE.search(bn_nfc) or URL_RE.search(en) or LONG_NUM_RE.search(bn_nfc) or LONG_NUM_RE.search(en):
            continue
        counts["after_no_url_or_long_num"] += 1

        if BLOCKED_EN_RE.search(en) or BLOCKED_BN_RE.search(bn_nfc):
            continue
        counts["after_safety_topic_filter"] += 1

        dedup_key = " ".join(tokens)
        if dedup_key in seen_bn:
            continue
        seen_bn.add(dedup_key)
        counts["after_dedup"] += 1

        unknown = [t for t in tokens if t not in lex_words]
        known_count = len(tokens) - len(unknown)
        coverage = round(known_count / len(tokens), 4)

        if any(m in tokens for m in KOLKATA_MARKERS):
            kolkata_flagged += 1

        kept.append({
            "id": f"bpcc-daily-{idx:06d}",
            "en": en,
            "bn": bn_nfc,
            "wordCount": len(tokens),
            "coverage": coverage,
            "unknownWords": unknown,
            "source": "BPCC-H-Daily",
            "licence": "CC BY 4.0",
        })

    kept.sort(key=lambda r: (-r["coverage"], r["wordCount"], r["id"]))
    top = kept[:5000]
    counts["output_top_n"] = len(top)

    jsonl_path = out_dir / "sentences.jsonl"
    with jsonl_path.open("w", encoding="utf-8") as f:
        for row in top:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    rng = random.Random(42)
    samples = rng.sample(top, min(30, len(top)))

    summary_lines = [
        "# BPCC-H-Daily Staging Summary",
        "",
        f"- **Lexicon source:** `content/lexicon/*.json` ({len(lex_files)} files, {len(lex_words)} unique non-letter NFC tokens)",
        f"- **Total raw pairs:** {counts['total_pairs']}",
        f"- **After 3–12 words filter:** {counts['after_word_count_3_12']}",
        f"- **After Bengali-script-only filter:** {counts['after_bengali_script_only']}",
        f"- **After URL / long-number filter:** {counts['after_no_url_or_long_num']}",
        f"- **After safety/topic filter:** {counts['after_safety_topic_filter']}",
        f"- **After deduplication:** {counts['after_dedup']}",
        f"- **Written to `sentences.jsonl` (top 5,000 by coverage):** {counts['output_top_n']}",
        f"- **Sentences containing Kolkata/India-specific lexical markers (across all survived pairs):** {kolkata_flagged}",
        "",
        "## 30 Random Samples (from top 5,000)",
        "",
    ]
    for s in samples:
        summary_lines.append(f"- `{s['id']}` (cov={s['coverage']:.2f}, words={s['wordCount']}): **{s['bn']}** — {s['en']}")

    (out_dir / "summary.md").write_text("\n".join(summary_lines) + "\n", encoding="utf-8")
    print(json.dumps(counts, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
