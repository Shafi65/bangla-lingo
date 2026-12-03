# BPCC-H-Daily License & Citation Note (DRAFT — Pending HF Dataset Card Verification)

> **Status:** Drafted from AI4Bharat's official repository (`AI4Bharat/IndicTrans2/README.md`). Because `https://huggingface.co/datasets/ai4bharat/BPCC` is gated (`HTTP 401` without Hugging Face login), the exact Hugging Face dataset card text must still be copied into `LICENSE_NOTE.md` once authenticated.

## Confirmed from `AI4Bharat/IndicTrans2` (`README.md`)

In the official `AI4Bharat/IndicTrans2` README license table:

| Artifact | License |
|---|---|
| Newly Added Seed Corpora (`BPCC-H-Wiki` & `BPCC-H-Daily`) | **CC-BY-4.0** (https://creativecommons.org/licenses/by/4.0/) |
| Newly Created IN-22 test set (`IN22-Gen` & `IN22-Conv`) | **CC-BY-4.0** (https://creativecommons.org/licenses/by/4.0/) |
| Existing / Mined / BT Corpora | CC0 |

- Subset in `ai4bharat/BPCC`: `daily/ben_Beng.tsv` (`eng_Latn` / `ben_Beng`, ~139K total sentences across Indic languages).
- Exclusions per task rules: Do NOT use `BPCC-Mined` (`samanantar*`, `nllb*`, `comparable`), `BPCC-BT`, `BPCC-H-Wiki`, or `IndicCorp`.

## Official BibTeX Citation (from `AI4Bharat/IndicTrans2/README.md`)

```bibtex
@article{gala2023indictrans,
title={IndicTrans2: Towards High-Quality and Accessible Machine Translation Models for all 22 Scheduled Indian Languages},
author={Jay Gala and Pranjal A Chitale and A K Raghavan and Varun Gumma and Sumanth Doddapaneni and Aswanth Kumar M and Janki Atul Nawale and Anupama Sujatha and Ratish Puduppully and Vivek Raghavan and Pratyush Kumar and Mitesh M Khapra and Raj Dabre and Anoop Kunchukuttan},
journal={Transactions on Machine Learning Research},
issn={2835-8856},
year={2023},
url={https://openreview.net/forum?id=vfT4YuzAYA},
note={}
}
```
