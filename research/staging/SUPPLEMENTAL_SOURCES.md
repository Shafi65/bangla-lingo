# Supplemental Openly Licensed Bengali Sources Survey

Researched alongside `BPCC-H-Daily` and `storyweaver.org.in` while waiting on upstream authentication. Per project rules, sources with **NC**, **ND**, **SA**, or unclear licensing are excluded.

| Source | Content Type | Licence | Eligibility | Notes |
|---|---|---|---|---|
| `global-asp/pb-source` (`bn/`) + `global-asp/pb-imagebank` (GitHub) | ~47 Pratham Books StoryWeaver Bengali stories (Markdown + images) | **CC BY 4.0** (a few Public Domain; listed per-story in `bn/README.md`) | **Usable with verification** | Third-party extraction of StoryWeaver EPUBs; cross-checked against StoryWeaver's catalog, many titles are Level 1–2 Pratham Books stories (mostly Kolkata Bengali translators like Kanika Bandopadhyay). Still verify per-illustration licences on StoryWeaver before importing. |
| **Bloom Library** (`bloomlibrary.org`, `lang=bn`) | Children's books including *Storybooks Bangladesh* & Dhaka Ahsania Mission collections | Mix of **CC BY 4.0**, CC BY-NC, etc. (per-book metadata) | **Potentially usable (per-book filter)** | Bulk OPDS API (`api.bloomlibrary.org/v1/opds`) requires requesting a free API key from `admin@bloomlibrary.org`. |
| **Storybooks Bangladesh** (Global Storybooks) | Graded illustrated Bengali + English + audio children's stories | Mix of **CC BY** and **CC BY-NC** (inherited from African Storybook / contributors) | **Partial (per-story filter required)** | Must skip every story marked CC BY-NC; audio (`global-asp/gsn-audio`) would also need per-track licence check. |
| **AI4Bharat `IN22-Conv`** (`ai4bharat/IN22-Conv`) | 1,503 multi-way conversational sentences across 22 Indic languages including Bengali | **CC BY 4.0** (per `AI4Bharat/IndicTrans2/README.md`) | **Eligible as supplement** | Conversational domain; not part of `BPCC-H-Daily`, so kept separate. |
| **Let's Read Asia** (`letsreadasia.org`) | Illustrated Asian children's books in Bengali | Mostly **CC BY-NC 4.0** | **Excluded (NC)** | Most books carry NonCommercial terms; skip unless filtered strictly to any CC BY 4.0 partner titles. |
