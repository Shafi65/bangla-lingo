# Course Lexicon Analysis (for Coverage Scoring)

Analyzed all lexicon files in `content/lexicon/*.json` (`23` files, `1,185` total entries) and the course tokenization rules in `content/scripts/lib.mjs` and `content/scripts/validate-stories.mjs`.

## Key Findings

- **Files:** 23 JSON files (`s01`–`s04`, `u01`–`u15`, `i01`–`i02`, `r01`, `family-extra.json`).
- **Entries by POS:** `noun` (408), `verb` (294), `adj` (98), `letter` (90), `adv` (83), `phrase` (62), `pronoun` (50), `number` (47), `postposition` (21), `particle` (17), `name` (12), `classifier` (3).
- **Non-letter vocabulary:** Excluding `pos === "letter"` (matching `validate-stories.mjs`), there are **1,066 unique NFC-normalized Bengali word tokens** across single-word and multi-word lexicon entries.
- **Unicode normalization (critical):**
  - All 1,185 entries in `content/lexicon/*.json` are stored in **NFC** (`0` non-NFC entries).
  - External sources (such as StoryWeaver titles like `আমার বাড়ি` and some Bengali keyboards) often emit decomposed **NFD** nukta sequences (e.g. `ড + ়` instead of precomposed `ড়` `U+09DC`).
  - `filter_and_score.py` mirrors `content/scripts/lib.mjs`'s `tokenize()` by applying `unicodedata.normalize("NFC", ...)` before punctuation stripping and lexicon lookup.
- **Bangladesh vs. Kolkata variants:** 78 lexicon entries carry regional notes/variants (e.g., `আম্মু`/`আব্বু` vs. Kolkata `মা`/`বাবা`; `ভাইয়া`/`আপু` vs. `দাদা`/`দিদি`; `দাদা` = paternal grandfather in BD vs. elder brother in Kolkata; `জি` vs. `নমস্কার`; `একসাথে` vs. `একসঙ্গে`). `filter_and_score.py` counts sentences containing Kolkata/India-specific markers (`জল`, `দিদা`, `দাদু`, `ঠাকুরমা`, `পিসি`, `মাসি`, `দিদি`, `ওনার`, `সঙ্গে`, `করতুম`, `রুপি`, etc.) for `summary.md`.
