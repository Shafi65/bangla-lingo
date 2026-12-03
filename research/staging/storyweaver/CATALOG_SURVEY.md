# StoryWeaver Bengali Level 1–2 Catalog Survey

- **Catalog queried:** `https://storyweaver.org.in/api/v1/books-search?languages[]=Bengali&levels[]=1&levels[]=2` (pages 1–12)
- **Total books found:** 458 (Level 1: 254, Level 2: 204)
- **Publisher breakdown:**
  - StoryWeaver Community: 280
  - Pratham Books: 87
  - Pratham Education Foundation: 38
  - Bhabook Foundation: 28
  - Room to Read: 15
  - StoryWeaver: 9
  - Suchana Uttorchandipur Community Society: 1

## Access & Licence Verification Status
- `robots.txt` checked: `/api/v1/books-search` and `/api/v1/stories/{slug}` are public; `/stories/*/versions`, `/illustrations/`, `/v0/editor/` are disallowed.
- **Blocker:** StoryWeaver's download endpoints (`/node/api/v1/download-story`, `/en/v0/stories/...`) return `HTTP 401` without login, and `/api/v1/stories/{slug}/read` enforces an anonymous cap of **3 story reads per session** before returning `HTTP 401: You are not authorized to read this story.`
- **Verified before hitting the 3-read cap (2 stories):**
  - `323-aamaar-baadi` (Pratham Books, L1): `BackInnerCoverPage` confirms **CC BY 4.0** for the translation, original Hindi story, and all 15 illustrations. Note: uses Kolkata kinship terms (`দাদু`, `দিদা`) and `সঙ্গে`.
  - `37362-putu-gutu` (Room to Read, L1): `BackInnerCoverPage` confirms **CC BY 4.0** for the Bengali original and all illustrations (by Amal Akash, © Room to Read).

## Shortlisted Candidates (35 stories metadata-verified via `/api/v1/stories/{slug}`)

### Tier 1 — Bangladesh-Original Stories (Room to Read, 15 books)
All 15 Room to Read books are original Bengali stories authored in Bangladesh (no translation needed from Hindi/English) and cover everyday topics with Bangladesh vocabulary (e.g., `পানি`, `বৈশাখি মেলা`, `নৌকা`).

| Level | Slug | Bengali Title | English Title | Pages | Author(s) | Illustrator(s) |
|---|---|---|---|---|---|---|
| L1 | `37362-putu-gutu` | পুটু ও গুটু | Putu and Gutu | 16 | Binoy Barman | Amal Akash |
| L1 | `37434-dana-chhara-orey-kara` | ডানা ছাড়া ওড়ে কারা | Who Can Fly Without Wings? | 15 | Drubha Esh | Sabyasachi Hazra |
| L1 | `38104-ankte-pari-kato-kichhu` | অাঁকতে পারি কত কিছু | I Can Draw Anything | 16 | Syeda Farzana Zaman Rumpa | Manobendro Golder |
| L2 | `37246-rebara-a-isakrima-kha-oya` | রেবার আইসক্রিম খাওয়া | Reba Wants Ice Cream! | 17 | Sultana Zakia | Dhiman  Sarkar |
| L2 | `37413-harano-ball` | হারানো বল | The Lost Ball | 19 | Nasrin Mustafa | ASM Tanvir Hassan Raju |
| L2 | `37445-khuku-o-boyal-mach` | খুকু ও বোয়াল মাছ | Khuku and the Catfish | 13 | Helal Arifeen | Mamun Hossain |
| L2 | `37446-brave-rima` | সাহসী রিমা | Brave Rima | 20 | Rakibul Islam | Shamim Ahmed |
| L2 | `37578-pahari-meye-girisha` | পাহাড়ি মেয়ে গিরিশা | Girisha from the Hills | 12 | Nazia Jabeen | Mamun Hossain |
| L2 | `37692-janmodiner-chocolate` | জন্মদিনের চকলেট | The Birthday Chocolate | 21 | Tariq Manzoor | Tawfiq Ahmed  Anwar |
| L2 | `37741-mojar-train` | মজার ট্রেন | Funny Train | 11 | Humayan Rashid | Mehedi Haque |
| L2 | `37745-rimir-lal-boi` | রিমির লাল বই | Rimi | 13 | Mozammel Haque Neogi | Yusuf Ali Noton |
| L2 | `37767-amar-achhe-kee-bhabe-jonaki` | আমার আছে কী ভাবে জোনাকি? | What Does the Firefly Have? | 12 | Syeda Farzana Zaman Rumpa | Mahbubur  Rahman |
| L2 | `38239-white-butterfly` | সাদা প্রজাপতি | White Butterfly | 19 | Khairul Babui | Tawfiq Ahmed  Anwar |
| L2 | `38514-nila-pari` | নীল পরি | The Blue Fairy | 16 | Uttam Kumar Dhar, Zahid Rahman | Mamun Hossain |
| L2 | `38525-kokila-gaibe-gana` | কোকিল গাইবে গান | Cuckoo Wants To Sing | 16 | Meheruba  Nisha | Biplob Chakroborty |

### Tier 2 — Neutral / High-Engagement Pratham Books & Bhabook Foundation Candidates
Selected from Level 1–2 stories without obvious West Bengal-only markers in title/description; full-text check still needed once downloaded.

| Level | Publisher | Slug | Bengali Title | Original / En Title | Pages | Author / Translator | Regional Note |
|---|---|---|---|---|---|---|---|
| L1 | Pratham Books | `13-mota-rajaar-kukur` | মোটা রাজার কুকুর | Fat King Thin Dog | 8 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `17870-eta-ki` | এটা কি? | What is it? | 12 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `17874-bonbhojan` | বনভোজন | सैर सपाटा | 9 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `17876-lobhi-indur` | লোভী ইঁদুর | The Greedy Mouse | 12 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `17888-tup-tap-tup` | টুপ্ টাপ্ টুপ্ | टप-टप-टपक | 12 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `281-aaloo-maaloo-kaaloo` | আলু মালু কালু | आलू-मालू-कालू | 8 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `300-chotpotey-shona` | চটপটে সোনা | सोना सयानी | 8 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `323-aamaar-baadi` | আমার বাড়ি | मेरा घर | 16 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `340-khelar-shomoy` | খেলার সময় | खेल-खेल में | 11 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `344-aamar-bondhura` | আমার বন্ধুরা | मेरे दोस्त | 12 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `349-jhik-jhik-jhik` | ঝিক্ ঝিক্ ঝিক্ | छुक-छुक-छक | 8 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Pratham Books | `445-shushilar-alpona` | সুশীলার আল্পনা | Susheela's Kolams | 10 | Jyothsna   Kavuturu | Neutral / needs full-text check |
| L1 | Pratham Books | `6-ektukhani-hashi` | একটুখানি হাসি | वह हँस दिया | 12 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L1 | Bhabook Foundation | `620427-shunte-pele` | শুনতে পেলে? | Did You Hear? | 8 | Tamali Dasgupta | Neutral / needs full-text check |
| L1 | Bhabook Foundation | `649624-talgol` | তালগোল | कुछ गड़बड़ है | 11 | Baidehi Sengupta | Neutral / needs full-text check |
| L1 | Bhabook Foundation | `649676-hello-surjo` | হ্যালো, সূর্য! | Hello, Sun! | 22 | Baidehi Sengupta | Neutral / needs full-text check |
| L1 | Bhabook Foundation | `665543-ranir-iskule-prothom-din` | রানির ইস্কুলে প্রথম দিন | Rani's First Day at School | 7 | Baidehi Sengupta | Neutral / needs full-text check |
| L1 | Pratham Books | `871-aamaar-bat-kothaye` | আমার ব্যাট কোথায়? | माझी बॅट हरवली, माझी बॅट सापडली | 9 | Kanika Bandopadhyay | Neutral / needs full-text check |
| L2 | Bhabook Foundation | `626534-faridar-bonbhojon` | ফরিদার বনভোজন | Farida Plans a Feast | 22 | RAJENDRANATH Paul | Neutral / needs full-text check |
| L2 | Bhabook Foundation | `628566-amma-kakhon-firbe` | আম্মা কখন ফিরবে? | When Will Amma Be Back? | 16 | RAJENDRANATH Paul | Neutral / needs full-text check |

### Flagged West Bengal / Kolkata Stories Observed in Catalog (Not Shortlisted or Needs Care)
- **All 38 `Pratham Education Foundation` titles:** authored by `Pratham Content Group (West Bengal)` — frequently use `জল` (e.g. `222545-chhotta-hati-jol-khete-shikhla`, `222544-ali`), `দিদা` (`222744-lukochuri`), `দিদি` (`222736-boiyer-sange-kotha`).
- **Bhabook Foundation Kolkata-specific / WB-marked titles:** `628693-chinatown-e-janice` (explicitly set in Kolkata with `দিদা`), `628743-pisi-ar-ami` (`পিসি`), `553401-gubli-nachte-pare-na` (`দিদি`), `628759-ragi-akku` (`জল`), `626860-uma-bonam-upma` (`জলখাবার`), `665524-afo-ar-ami` (`জল`, `দিদি`), `665411-khai-khai-rakkhosh` (`ভারতে`).
- **Pratham Books WB-marked titles:** `101470-moutushir-gaan` (`দিদিমার`), `248-babar-muchchu` (`ওনার`), `323-aamaar-baadi` (verified text uses `দাদু`, `দিদা`, `সঙ্গে`).
