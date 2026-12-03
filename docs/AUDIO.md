# Audio

Every Bengali word and sentence in the course can be played as a recorded clip. Clips are generated with Microsoft Azure's neural text-to-speech using two **Bangladeshi Bengali voices** and committed to the repo:

| Name | Azure voice | |
|---|---|---|
| `nabanita` | `bn-BD-NabanitaNeural` | female, the **default voice** |
| `pradeep` | `bn-BD-PradeepNeural` | male |

```
web/public/audio/<sha1>.mp3          one clip per unique Bengali string and voice
content/audio/manifest.json          text → clip file for each voice
content/audio/cast.json              which voice says each character's lines
```

The app plays a clip whenever the manifest has one, and otherwise falls back to a Bengali voice installed on the device (Settings → Audio shows which; a small "Device voice" note appears for a few seconds next to a play button that used it).

## Two voices

### Manifest format

```json
{
  "voice": "bn-BD-NabanitaNeural",
  "items": { "<NFC text>": "<sha1(text)>.mp3", "letter:ক": "…" },
  "voices": { "bn-BD-PradeepNeural": { "items": { "<NFC text>": "<sha1 of voice, newline, text>.mp3" } } }
}
```

- The top-level `voice` and `items` are the **default voice** (Nabanita), exactly as before: existing manifests and clips keep working untouched, and `voices` is left out of the file until a second voice has clips.
- Every other voice lives under `voices`, keyed by its Azure name. Its file names hash the voice name in, so two voices never share a file.
- Letter-name clips (`letter:<glyph>`) exist in the default voice only; the male voice has words and sentences.

### Who says what

- **Dialogue, reading and story lines** are said in their speaker's voice, from `content/audio/cast.json`. The app plays the speaker's clip if there is one, otherwise the default voice's clip, otherwise the device voice. A line with no speaker (story narration) follows Settings → Voice.
- **Single words and sentences** follow **Settings → Voice**: *Female* (Nabanita), *Male* (Pradeep) or *Mix*. Mix picks the voice from a fixed hash of the text, so alternating between items stays the same each time for the same word or sentence. Where the chosen voice has no clip, the default voice's clip plays, then the device voice. The setting syncs with the account like the other settings.

`cast.json`:

```json
{ "default": "nabanita",
  "voices": { "nabanita": "bn-BD-NabanitaNeural", "pradeep": "bn-BD-PradeepNeural" },
  "speakers": { "Rafi": "pradeep", "Nadia": "nabanita" },
  "unassigned": { "Doctor": "why this label has no gender" } }
```

Labels are the English `speaker` names used in lessons and stories. Matching ignores case and a trailing `(note)`. A speaker listed under neither `speakers` nor `unassigned` gets the default voice; `gen-audio` prints a warning for each, and a test fails, so a new character cannot slip through unreviewed. Add new characters to `speakers` (by gender) when you write them. `unassigned` is for labels whose gender the lines do not say (Doctor, Patient, Friend, Boss, Customer, Passenger); they use the default voice.

## Where clips are served from

All clip URLs come from `web/src/lib/audio-url.ts`. By default they are same-site, `/audio/<file>`. Setting `NEXT_PUBLIC_AUDIO_BASE` (at build time) to another origin or path serves them from there instead. The offline service worker (`web/public/sw.js`) currently recognises only same-site `/audio/` requests, so keep the default until it is taught another origin; a host also needs CORS headers for the offline downloader.

## Generate the clips (on your own computer)

You need a free Azure Speech resource. One voice for the whole course is about 92,000 characters, so both voices come to roughly 184,000 characters; the free tier allows 500,000 per month. `npm run gen:audio -- --dry --voice all` prints the exact numbers per voice.

1. **Create the resource** — in the [Azure portal](https://portal.azure.com): *Create a resource* → search **Speech** → *Create*. Pick a region such as **East US** and the **Free F0** pricing tier.
2. **Copy the key** — open the resource → *Keys and Endpoint*. Copy **KEY 1** and the **Location/Region** (e.g. `eastus`).
3. **Save them in a `.env` file** at the repo root (it's git-ignored, so the key is never pushed):
   ```
   AZURE_SPEECH_KEY=paste-key-1-here
   AZURE_SPEECH_REGION=eastus
   ```
4. **Check the key** (makes one test clip, changes nothing in the repo):
   ```bash
   npm run gen:audio -- --test
   ```
5. **Pick the voices by ear** (optional; 10 short clips, changes nothing in the repo):
   ```bash
   npm run gen:audio -- --voices-audition
   open audio-audition/voices/index.html
   ```
6. **Generate the missing default-voice clips** (a few minutes; safe to re-run — existing clips are skipped). This also makes the male voice's clips for the male characters' dialogue and story lines, so the characters sound right from the start:
   ```bash
   npm run gen:audio
   ```
7. **Generate the male voice for every word and sentence** (needed for Settings → Voice → Male and Mix):
   ```bash
   npm run gen:audio -- --voice pradeep
   ```
8. **Commit and push** the clips:
   ```bash
   git add web/public/audio content/audio/manifest.json
   git commit -m "Generate audio"
   git push
   ```
9. Restart `npm run dev` — the manifest is read at startup.

Re-run step 6 (and 7) whenever lessons change; only new text is synthesized. A clip is removed only once its text is no longer in the course, and a run only touches the voices it was asked for: `--voice nabanita` never deletes a Pradeep clip, and the reverse.

## Options

| Command / variable | Effect |
|---|---|
| `npm run gen:audio -- --voice nabanita\|pradeep\|all` | which voice's clips to make (below) |
| `npm run gen:audio -- --dry` | count strings and characters only, no API calls; missing counts per voice |
| `npm run gen:audio -- --test` | synthesize one sample clip per voice in the run to a temp file |
| `npm run gen:audio -- --voices-audition` | five course sentences in both voices to `audio-audition/voices/` (add `--dry` to only list them) |
| `npm run gen:audio:audition` | render candidate letter names to `audio-audition/` (see below) |

`--voice` values:

| Value | Makes |
|---|---|
| *(none)* | the default voice for every string (as before), plus the male voice for the lines said by male-cast characters |
| `nabanita` | the default voice only |
| `pradeep` | the male voice for every word and sentence (no letter names) |
| `all` | both voices, every string |

`AZURE_VOICE` is no longer read (the script stops if it is set to anything else); use `--voice`.

Two marks can't be spoken on their own — ং and ঃ. The script synthesizes a stand-in instead (অং and আঃ, falling back to the marks' names) and stores it under the original mark; see `SPEAK_AS` in `content/scripts/gen-audio.mjs`.

## Letter names

Said on its own, a Bengali letter is called by its **name**, not its bare sound: ক is *ko* (kɔ, with the open vowel of *cauliflower*), ঙ is *ungo*, শ is *talobbo sho*, ি is *i-kar*. A plain clip of "ক" comes out as a bare *k*, so letters get their own clips:

- `content/script/letter-names.json` lists every vowel, consonant, vowel sign (কার) and mark with its name in Bengali script (`name`), romanized per `content/TRANSLITERATION.md` (`tr`), an IPA note (`ipa`), sources and Kolkata notes.
- `gen:audio` makes one clip per entry under the manifest key **`letter:<glyph>`** (e.g. `letter:ক`). One-letter words such as ও (*and*) keep their plain key and clip.
- The app plays `letter:<glyph>` wherever a letter is shown by itself: script-lesson intros and exercises (letter recognition, listening, matching), `/write`, the letter sky and the guide's script units. With no letter clip it falls back to the plain clip, then to the device voice saying the name. The name is shown under the glyph there too ("ক · ko").

How a name is spoken is a **strategy** per letter:

| | Sent to Azure | Example |
|---|---|---|
| a | the glyph alone (old behaviour) | ক |
| b | the vowel spelled out | কঅ; vowels as they are; ি → ই; ং → অং |
| c | with ো / on ক | কো; ি → কি |
| d | the full name (`say`, else `name`) | উঙ, তালব্য শ, ই-কার, অনুস্বার |
| e | SSML IPA phoneme (experimental) | `<phoneme alphabet="ipa" ph="kɔ">ক</phoneme>` |

`"defaults"` in the file sets the strategy per kind (now: vowels and consonants **b**, signs and marks **d**); an entry's own `"strategy"` overrides it (the letters with distinguishing names, such as শ ষ স, ণ ন, জ য, ঙ ঞ, use **d**). If a strategy fails, the script falls back to d, b, then a. A letter clip's file name includes what is spoken, so after changing a strategy the next `gen:audio` run makes the new clip and removes the old one.

Azure documents no phone set for Bengali, so (e) may be rejected or ignored; it is only there to try.

### Audition: pick a strategy by ear

```bash
npm run gen:audio:audition            # ক থ ঙ ঞ শ ং ি অ, every candidate
npm run gen:audio:audition -- ড় ঢ় ৎ   # the same plus more letters
npm run gen:audio:audition -- --dry   # only list the candidate texts (no API calls)
open audio-audition/index.html        # macOS; or open the file in any browser
```

It needs the same `.env` as `gen:audio`, writes only to `audio-audition/` (git-ignored; never commit it) and changes nothing else. Then apply the pick in `content/script/letter-names.json`: change a kind in `"defaults"` (e.g. `"consonant": "c"`), or set `"strategy"` on one entry (or `"say"` for a hand-written text), and run `npm run gen:audio`.

The GitHub workflow **Generate audio** (Actions tab → *Run workflow*) does the same job in the cloud if the repository secrets `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION` are set.

The clips are computer-generated; the app says so in Settings → Audio and on the privacy page, which names both voices.

## Testing without Azure

The tests run the whole generate/merge/stale flow offline with `GEN_AUDIO_FAKE=1` (placeholder bytes instead of Azure), writing to `GEN_AUDIO_DIR` and `GEN_AUDIO_MANIFEST` instead of the repo. These three variables are for tests only; never set them for a real run.
