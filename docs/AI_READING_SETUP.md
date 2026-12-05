# AI reading for 单元测试生成器 (members only)

`POST /api/unit-test/reading` writes a reading passage and questions from a unit's
words. Code: `src/teachingTools/services/aiReading.js` (providers, prompt, checks) and
`src/teachingTools/routes/unitTestReading.js` (member check, daily limits).

## Turning it on

Add one or more keys to the App Service settings. Without any key the page tells
members that AI reading is not set up yet.

| Setting | Where to get it | Notes |
|---|---|---|
| `CF_API_TOKEN` + `CF_ACCOUNT_ID` | Cloudflare → Build → AI → Workers AI → Use REST API | Qwen (`@cf/qwen/qwen3.8-27b`), free 10,000 Neurons a day (resets 00:00 UTC). Most natural Chinese, so it is tried first. Thinking is turned off. |
| `GEMINI_API_KEY` | aistudio.google.com → Get API key | Free tier: Google may use free-tier prompts to improve its products and reviewers may read them. Prompts hold only the unit's words and settings. |
| `GROQ_API_KEY` | console.groq.com → API keys | Free plan, limits per organization (check the Limits page). |
| `OPENROUTER_API_KEY` | openrouter.ai → Keys | `:free` models: 50 requests a day (1,000 after buying $10 of credits once). Set `AI_OPENROUTER_MODEL` to a current free model. |
| `DEEPSEEK_API_KEY` | platform.deepseek.com | Paid, about $0.0004 a passage. Last by default as the paid backstop; when membership pays for it, make it first with `AI_PROVIDER_ORDER=deepseek,cloudflare,groq`. |

Optional:

- `AI_PROVIDER_ORDER` — e.g. `groq,gemini,openrouter`. Default `cloudflare,gemini,groq,openrouter,deepseek`. The first provider that returns a usable passage wins; the others are fallbacks.
- `AI_CF_MODEL` (default `@cf/qwen/qwen3.8-27b`), `AI_DEEPSEEK_MODEL` (default `deepseek-chat`), `AI_GEMINI_MODEL` (default `gemini-flash-lite-latest`), `AI_GROQ_MODEL` (default `openai/gpt-oss-120b`), `AI_OPENROUTER_MODEL` (default `openrouter/free`). Free model lists change often; change the model here without a deploy.
- `AI_READING_TEACHER_DAILY` — passages per member per day (default 20). Failed attempts don't count.
- `AI_READING_SITE_DAILY` — passages for the whole site per day (default 300).
- `AI_READING_DEV_MEMBER=true` — local testing only: localhost acts as a member. Ignored on Azure.

## Who can use it

Signed-in teachers with active access (trial or activation code) and site admins
(`ADMIN_USER_IDS`). This does not depend on `MEMBERSHIP_LIMITS_ENABLED`.

## Known-character check

The page sends the characters the class knows: the unit's words, the teacher's
extra list, and every character up to the chosen HSK 3.0 level (the 5th field of
`char-info.json.gz`). If a passage uses more than 3 other characters, the same
provider is asked once to rewrite it; the same happens when it skips more than a
third of the unit's words. The prompt also asks for spoken Chinese, sentences of at
most 15 characters, and no 成语 / 书面语 / 比喻. The page then marks any characters still
outside the list, for pasted passages too.
