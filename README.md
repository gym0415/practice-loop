# Practice Loop

Practice Loop is a small math practice app for kindergarten through 5th grade. A parent or teacher picks a grade and topics, makes a sheet, grades the work, and gets a new sheet that spends more problems on the skills that were missed.

## Run

```bash
node server.js
```

Open http://localhost:8780. Node 18 or newer is enough. There is nothing to install.

## Grok

When `XAI_API_KEY` is set, the server calls Grok at `POST https://api.x.ai/v1/chat/completions` using model `grok-4.7`. Set `GROK_MODEL` to use a different model. The key stays on the server. Demo mode runs the full loop on this computer when no key is set.

## Sample session

1. Click **Load sample session**. That builds the Grade 2 addition and word-problem sheet.
2. Click **Load sample misses**, or upload a text file that contains `2. 70`.
3. Click **Grade this work**.
4. The grade note is: Missed 3 of 8. Problem 2 — Addition within 100 with regrouping. Problem 5 — Addition within 100. Problem 8 — Word problems within 100.
5. Click **Make next sheet**. The next sheet repeats the missed skills and adds a smaller set of new problems.

## Topics

Kindergarten: Counting, Comparing numbers, Shapes, Addition, Subtraction

Grade 1: Addition, Subtraction, Place value, Comparing numbers, Word problems, Measurement

Grade 2: Addition, Subtraction, Place value, Skip counting, Word problems, Measurement

Grade 3: Multiplication, Division, Place value, Fractions, Measurement, Word problems

Grade 4: Multiplication, Division, Fractions, Decimals, Place value, Word problems, Measurement

Grade 5: Multiplication, Division, Fractions, Decimals, Place value, Measurement, Word problems, Order of operations

## The sample sheet

Seed `readme-sample`, Grade 2, Addition and Word problems:

1. 15 + 6 = → 21
2. 64 + 16 = → 80, and the sample miss is 70
3. 87 + 4 = → 91
4. 30 + 46 = → 76
5. 84 + 2 = → 86, and the sample miss is 87
6. 21 + 17 = → 38
7. A store has 97 apples. It sells 14. How many apples are left? → 83
8. The class reads 48 pages on Monday and 46 pages on Tuesday. How many pages is that? → 94, and the sample miss is 84

Problems 2, 5, and 8 are the misses (every problem whose position mod 3 is 2). The next sheet gives two new problems on each missed skill, plus 2 new problems on the topics you picked. A skill leaves the retry set when the last two answers for it are both correct, so an all-correct next sheet clears these three.

## Answer files

A text file can look like this:

```
1. 21
2. 70
5. 87
8. 84
```

`2) 70` and `Problem 2: 70` work too. CSV uses `2,70`. JSON can be `{"2":"70"}` or `[{"number":2,"answer":"70"}]`. Photos of handwritten pages are sent to Grok only when `XAI_API_KEY` is set. In demo mode, type the answers or upload a text file.

## How the next sheet is chosen

A missed skill stays in the retry set until the last two answers on that skill are both correct. One correct answer is not enough. If the latest sheet missed a skill, it stays even when another problem of the same skill was correct. Later sheets put more problems on those skills and a smaller set on the topics you picked.

## Privacy

Sheets and grades stay in this browser under `practice-loop.v1`. The server does not save uploads. Do not put a child's name, a school name, or any other private detail on a sheet or in a file name. Sample content only.

`npm test` checks the demo loop on this computer. It does not call Grok.

## Project files

- `server.js` serves the page and the API
- `lib/catalog.js` lists grades, topics, and skills
- `lib/generate.js` writes problems and checks each answer key
- `lib/session.js` grades work and writes the parent note
- `lib/mastery.js` decides which skills to retry
- `lib/grok.js` calls Grok when a key is set
- `public/` is the browser app
- `test/loop.test.js` covers the loop
