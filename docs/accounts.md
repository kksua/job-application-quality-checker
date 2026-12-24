# Optional Joblyst accounts

Visitors can analyse, edit and export without signing in. Configuring Supabase enables **Sign in** and **Sign up** in the header. Guests then get two AI requests a day and verified users get five, subject to shared limits. Without configuration the header shows only the logo and the guest limit is five.

## Connect a Supabase project

1. Create a Supabase project or use a dedicated existing project. Under Connect or Project Settings,
   copy the project URL and **publishable key**. Do not use a secret or service role key.
2. Add these values to backend/.env locally and the backend environment in Vercel.

```dotenv
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY
```

3. In Authentication → URL Configuration, set Site URL to the deployed Joblyst
   origin. Allow the following [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
   using the actual production host. Match the local hostname you open in your browser.

```text
http://localhost:5173/
http://localhost:5173/?flow=reset
https://joblyst-ai.vercel.app/
https://joblyst-ai.vercel.app/?flow=reset
```

4. Enable email/password sign-up, require email confirmation and set the
   minimum password length to at least eight characters. For a public demo,
   configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp).
   Supabase's default sender is restricted to project team addresses.
5. For [Google login](https://supabase.com/docs/guides/auth/social-login/auth-google),
   create a Web application OAuth client in Google Cloud. Add
   `http://localhost:5173` and your production origin without a trailing slash
   to Authorized JavaScript origins. Set the authorized
   redirect URI to the callback shown by Supabase, usually
   `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`. In Supabase enable
   Google and paste the client ID and secret there. Add test users if the
   Google consent app is in testing. Keep the Google secret out of Joblyst.
6. Restart FastAPI, refresh Vite, and redeploy after changing production settings.
   GET /api/auth/config returns only the public URL and publishable key, or
   an empty object when authentication is unavailable.

## Verify the integration

1. Visit `http://localhost:5173/api/auth/config` through Vite. Expect JSON with
   `url` and `publishableKey`. An empty object means the server did not find valid
   settings. A 404 indicates a routing or deployment problem.
2. Paste a synthetic CV. Create an account and open the email confirmation in
   a new tab in the same browser profile. [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow)
   requires the browser that started the request. Check Authentication → Users
   in Supabase for the confirmed account. The original tab should show
   **My account** and keep the CV.
3. With AI enabled, check the allowance in Joblyst. A fresh account gets five
   requests. Opening `/api/ai/usage` directly tests only the guest allowance
   because the browser address bar does not supply the bearer token.
4. Sign out and check that the CV clears. Try email login, password recovery
   and Google. Allow the Google pop-up and leave the original tab open.
   The Supabase SDK shares the session across tabs. Cancelling must leave the
   guest workspace usable.
5. Refresh after signing in. Expect the session to persist and the editor to
   start empty. Repeat on the production origin after redeploying.

## Set up My CVs

Use the same Supabase project as authentication. No extra API keys are needed.

1. Open **SQL Editor → New query** in the project dashboard. Paste the entire
   [saved CVs migration](../supabase/migrations/202612210001_saved_cvs.sql)
   and run it once. It creates the table, private bucket, write trigger and
   access policies in a single transaction. Do not pre-create the resources.
2. In **Table Editor**, select **public.saved_cvs**. Verify that Row Level Security
   is enabled with four policies for the authenticated role. Keep the public
   schema available through the Supabase Data API.
3. In **Storage**, check that **cv-files** is private, allows only PDF files
   up to 5 MiB and has the three Joblyst policies for reading, uploading and
   deleting. Check that no existing broad Storage policies grant other users
   access to this bucket. Keep anonymous Supabase sign-ins disabled. Joblyst
   guests do not need a Supabase identity.
4. Sign in, analyse a synthetic PDF, select **Save CV** and enter a name.
   Edit a block, apply it and wait for **Saved**. Reload, open **My CVs** and
   select its preview. Check the content, design, score and job description.
   Repeat with pasted text. Restoring should consume no AI allowance.
5. Check from a second account that the first account's documents are absent.
   Duplicate a PDF, delete the original and make sure the copy still opens.
   Test simultaneous tabs by editing an older revision and checking that it
   offers to save a copy. Check that a sixth document is refused.

### Data model

Each row belongs to one Auth user through `user_id`. The table stores the
input text and job description, analysis, original and edited structured CVs,
layout, PDF block edits, a compressed thumbnail, scores and timestamps.
`schema_version` identifies the saved format. `revision` increases on every
write to detect stale edits. Original files live in the private bucket at
`<user-id>/<cv-id>/original.pdf`. Copies have independent files.

A PDF save reserves an uploading row before storing the file. Ready rows can
be opened. Deleting a CV marks it for deletion, removes its file through the
Storage API and then removes the row. Interrupted operations count towards
the five-document limit. After confirming no other tab is uploading the CV,
use **Remove** or **Retry deletion** on its card. Delete files before removing
an account administratively. Monitor project database size, file storage and
egress in Supabase Usage. The per-user cap does not limit total project usage.

## Privacy

The first save is manual. After that, applied changes sync after two seconds
of inactivity. Wait for **Saved** before closing the tab. Changing the source
inputs starts a separate analysis. Save that result separately. Guests and
users who have not chosen Save CV should export before leaving. Old browser
libraries remain untouched. Unapplied suggestions, chat and undo history are
temporary. The Supabase client stores session credentials in the browser.
FastAPI verifies bearer tokens with Supabase before granting account AI limits.
Redis receives a keyed digest of the verified account ID.
