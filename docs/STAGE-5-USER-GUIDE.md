# STAGE 5 USER GUIDE — Listening module

## For students

### Open the module
Sign in → **Listening** in the sidebar. You see every PUBLISHED test, any
attempt you have not finished ("Continue where you left off"), and your full
attempt history with scores.

### Start a session
Open a test → read the instructions (parts, number of questions, duration,
replay rules, review policy) → choose:
- **Practice** — audio may be paused/replayed per the test configuration.
- **Simulated examination** — strict rules: the server starts the timer
  immediately and replay follows the examination configuration (usually none).

### During the examination
- The header shows the test title, the part you are on, the mode and the
  **server-timed countdown** (refreshing never resets it).
- The audio player shows its real state: loading / ready / error, plus the
  replay budget for examination mode.
- Questions show their real IELTS numbering (a form completion with five
  blanks is Questions 1–5).
- Every answer **saves automatically** — the header confirms "all answers
  saved". If your connection drops the header says "offline — changes
  buffered" and everything syncs when you reconnect.
- Use **Mark for review** to flag a question; the navigator grid shows
  answered / marked / unanswered / current. Jumping around never clears
  answers.
- **Clear answer** (with confirmation) removes a saved response.
- **Submit** asks for confirmation and warns about unanswered questions.
  When the timer reaches zero the attempt is finalized automatically.

### Results
After submission you see the raw score out of the total, the percentage,
**part-wise performance**, and — only if the owner configured a conversion
table — your Listening band with the table version used. Below that, answer
review shows your answer vs the correct answer and an explanation, when the
test's review policy allows it. If review is restricted, you still see your
own answers.

## For owners/admins

### Build a test
**Listening tests** (under Workspace, owner/admin only) → *Create draft* →
open the builder:

1. **Settings**: title, description, duration (300–7200 s; 1800 = 30 min),
   review policy, examination replay limit, scoring normalization
   (case/punctuation sensitivity). Published tests lock these fields —
   unpublish to edit.
2. **Parts** (max 4): add a part per IELTS section, then **Upload audio**
   (MP3/M4A, up to 50 MiB — private storage, never public). Replace or
   preview anytime.
3. **Questions**: *Add questions* filters your published listening questions
   from the Stage 4 bank (DB-side search). Each question lands at the next
   free number; completions/matching expand automatically (5 blanks =
   Questions 1–5). Numbers stay contiguous — the validator checks it.
   For plan/map questions, attach a PNG/JPG/WebP/SVG map.
4. **Validate** runs the real publish gate (parts, audio, numbering, key
   presence/shape, published status, word limits) and lists every issue.
5. **Publish** — refused while any error remains; once green, students see
   the test instantly. **Unpublish** returns it to draft; **Archive** hides it
   while keeping all attempts/results; **Duplicate** clones a test as a new
   draft (audio assets are shared).

### Answer keys
Keys are edited in the Stage 4 question bank (per question), never in the
test builder — the builder only assembles published questions that already
have valid keys. Multiple-correct MCQs use the `{selected_indices}` key.

### Reading the numbers
All counts on the management list and dashboards come from the database
(`qb_bank_stats`, listening tables). Nothing is simulated.

## Known limitations
- No waveform/section-scrubbing player; standard controls only.
- No automatic replay-position memory across reloads in exam mode.
- Maps are rendered next to their answer fields (responsive, no distortion);
  click-to-place markers arrive in a later stage.
- Band shows only for 40-mark tests with a configured table.
