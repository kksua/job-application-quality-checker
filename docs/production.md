# Joblyst public demo

## Enable AI

1. Create a dedicated **Joblyst Production** project in the [OpenAI dashboard](https://platform.openai.com/settings/organization/projects). Configure a $5 monthly budget, turn on **Enforce a hard limit** and set notifications at 50%, 80% and 100%. Verify them before enabling traffic. Enforcement can lag. See [OpenAI project limits](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform).
2. Create a project service account and restrict its secret key to the Responses API operations needed by the backend. Allow the configured model. Keep personal development credentials separate.
3. Create a dedicated persistent [Upstash Redis](https://upstash.com/docs/redis/features/restapi) database with eviction disabled. Use its HTTPS REST URL and write-capable REST token. Separate preview, local and production databases so tests cannot consume or reset production counters.
4. Configure the following backend variables for **Production** in Vercel. For a local test use a separate backend/.env copied from backend/.env.example. Never expose secrets as VITE_ variables or commit them.

| Name | Value |
|---|---|
| OPENAI_API_KEY | Dedicated service account secret |
| OPENAI_MODEL | gpt-6-luna |
| AI_SIGNING_SECRET | Stable random secret generated with `openssl rand -hex 32` |
| UPSTASH_REDIS_REST_URL | HTTPS REST endpoint |
| UPSTASH_REDIS_REST_TOKEN | REST token |
| AI_ENABLED | false until the safeguards are configured, then true |

5. Deploy through Vercel after updating variables. Git deployment is disabled in vercel.json. Keep VITE_API_BASE_URL unset to use same-origin /api routes. Check that [environment changes reach a new deployment](https://vercel.com/docs/environment-variables).
6. Check GET /api/health and GET /api/ai/usage in the deployed browser. A fresh visitor should have two requests with Supabase configured on the backend, or five on a guest-only deployment. Test one synthetic CV on each AI action, verify the remaining allowance decreases and confirm usage in the dedicated OpenAI project. Review dates, qualifications and employer names manually. Tests use simulated model replies.
7. Once verified, retire the former production key in OpenAI after checking whether any other services depend on it. If exposure is suspected, rotate immediately.

## Cost and failure behaviour

- With [Supabase configured on the backend](accounts.md), FastAPI shares two requests per guest cookie or five per verified account per UTC day across all AI routes. Guest-only deployments keep five requests per browser. A second ceiling allows 25 requests per IP address each UTC day. Shared networks can hit this early. Redis stores random identifiers, keyed IP digests and counters. Check that the host provides a trusted client address.
- A Lua script reserves $0.01 atomically before a model request. It rejects reservations above $4.50 in a UTC calendar month. Actual reported usage replaces the hold, rounded up to whole microdollars. Missing usage, timeouts and failed settlement can consume a full hold. Failed attempts can consume a daily request.
- Costs assume [GPT-6 Luna standard pricing](https://developers.openai.com/api/docs/models/gpt-6-luna) of $0.10 per million input tokens and $0.50 per million output tokens. Unknown models fail closed. Review the allowlist, pricing and reservation size together before changing models. Monitor provider invoices separately. The app cannot cap use from other services, taxes, price changes or Redis data loss.
- Missing configuration or Redis outages pause paid requests. HTTP 429 indicates a daily limit. HTTP 503 means live AI is unavailable. Use AI_ENABLED=false and redeploy to stop paid calls, or disable the dedicated key immediately at the provider. Keep Redis counters intact.
- The frontend asks for permission before the first AI request per page load. CV text and job details may contain personal data. Chat excludes the structured personal information block and uses only the last eight messages. Requests set store=false. [Provider abuse monitoring](https://developers.openai.com/api/docs/guides/your-data) may still apply.
- For optional email and Google sign-in, follow the [Supabase setup](accounts.md) and add both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to Production. Run the [My CVs migration](accounts.md#set-up-my-cvs) once per project before releasing the dashboard. Verify access with two accounts. Guest edits remain temporary. The app leaves previous IndexedDB libraries untouched.


## Original PDF processing

Install the backend dependencies from pyproject.toml for the target runtime, including
the platform-specific PDFium wheel. POST /api/cv/original accepts multipart cv_file,
edits (JSON keyed by block ID), page (zero-based) and export. The endpoint processes
the original upload with its applied changes in memory for previews and downloads.
A preview returns the page PNG, block coordinates, fitted sizes and overflow IDs.
Export returns a PDF and rejects unresolved overflow. The editor sends the original
file again on uncached previews and downloads. Check hosting request and response
size limits with representative PDFs before release.
