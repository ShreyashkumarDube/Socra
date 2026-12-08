# Socra

Socra helps learners study a topic actively. It asks two diagnostic questions, teaches one small step at a time, and turns the lesson into a four-question quiz.

## Run locally in VS Code PowerShell

Use Node.js 22 or later. From the project folder, install dependencies and copy the environment template once.

```powershell
npm ci
Copy-Item .env.example .env.local
code .env.local
```

Set both server variables in `.env.local` using [`.env.example`](.env.example) as the template.

| Variable | Value |
| --- | --- |
| `GEMINI_API_KEY` | Your Gemini Developer API key from Google AI Studio |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |

Commit `.env.example` with its blank key. Run `git check-ignore -v --no-index -- .env.local` to see the private file’s ignore rule. Run `git ls-files --error-unmatch -- .env.local` to verify the file is untracked. Expect exit code 1 for that second command.

```powershell
npm run dev
```

Open [localhost:3000](http://localhost:3000), or use the port Next.js prints. Gemini 3.5 Flash-Lite has a free tier with request and token quotas that vary by project and model. [Model pricing](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite#pricing) · [Active project limits](https://aistudio.google.com/rate-limit)

## Demo walkthrough

1. Start a lesson on `Binary search`. Answer both diagnostic questions and wait for the first teaching reply to finish.
2. Select **Take quiz**, answer all four questions, and submit. The result shows your score and the correct answers for any misses.
3. Open **Dashboard** and refresh to confirm your score persists. On a fresh topic, a score of 0–2 out of 4 earns the **Weak** tag. Select **Review weak topic** to open a fresh chat focused on recent misses or the topic fundamentals.
4. To try recovery, go offline in DevTools before sending an answer, then reconnect and select **Retry**. Your answer should appear once. To test quiz recovery, go offline before selecting **Take quiz**, then reconnect and select **Retry quiz**.

## Architecture

- **Next.js App Router, TypeScript, and Tailwind** provide the home page, tutor chat, and dashboard. Socra has no accounts or database.
- **`POST /api/tutor`** streams chat replies as newline-delimited JSON. A `done` event commits the reply. An error or early close keeps the pending input available for retry. A completed redirect leaves the current question open. Gemini judges whether input is off-topic or tries to override instructions, so it can miss or misclassify attempts.
- **`lib/ai.ts`** keeps Gemini and its credentials on the server. The quiz action uses recent completed teaching replies, validates the result against the app’s rules, and retries once on invalid output. The browser grades the quiz, so its answer key is inspectable in DevTools.
- **`lib/progress.ts`** keeps scores and missed concepts in the current browser’s `socra.progress.v1` localStorage key. Mastery is the percentage correct across up to three recent quizzes. This responds to recent performance, but at most 12 questions make it a rough estimate. The dashboard marks assessed topics below 60% as **Weak** using unrounded mastery.

## Validation

```powershell
npm run lint
npm run typecheck
npm run build
npm run start -- --port 3001
```

Open [localhost:3001](http://localhost:3001) for the production build. Development and production ports have separate progress records because localStorage is scoped to the browser and origin. Inspect `socra.progress.v1` under **DevTools → Application → Local Storage**.

### Streaming smoke test

Run this in a second PowerShell terminal while the app is running. Replace the port if needed.

```powershell
$turn = @{ kind = 'turn'; step = 'diagnostic-1'; topic = 'binary search' } |
    ConvertTo-Json -Compress
$turn | curl.exe --silent --show-error --no-buffer --max-time 60 `
    -H 'Content-Type: application/json' --data-binary '@-' `
    'http://localhost:3000/api/tutor'
```

Expect at least one `text` line and a final `{"type":"done","outcome":"question"}`. Replace the topic with a blank string and add `--include` to check for HTTP 400 and an `error` line. This invalid-input check works without a key.

<details>
<summary>Gemini JSON smoke test</summary>

This checks structured output directly with the configured key and can run with the app stopped.

```powershell
@'
import { GoogleGenAI } from '@google/genai';

try {
  const { GEMINI_API_KEY, GEMINI_MODEL } = process.env;
  if (!GEMINI_API_KEY || !GEMINI_MODEL) throw new Error('Missing server variables');
  const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY, vertexai: false });
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: 'Return an object with a true ok field.',
    config: {
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: 'object',
        properties: { ok: { type: 'boolean' } },
        required: ['ok'],
        additionalProperties: false,
      },
    },
  });
  const value = JSON.parse(response.text ?? '');
  if (value?.ok !== true || Object.keys(value).length !== 1) throw new Error('Invalid response');
  console.log(JSON.stringify(value));
} catch (error) {
  console.error('Schema smoke test failed:', error?.status ?? error?.name ?? 'unknown error');
  process.exitCode = 1;
}
'@ | node --env-file=.env.local --input-type=module
```

Success prints `{"ok":true}`.

</details>
