# Optional Joblyst accounts

The public V1 frontend runs in guest mode and skips authentication and the local library. The instructions below apply only to the retained account-enabled entry component, `AccountRoot`. Setting Supabase environment variables alone does not enable its UI.

## Connect a Supabase project

1. Create a Supabase project or use a dedicated existing project. No database
   tables or storage buckets are needed. Under Connect or Project Settings,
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
   create a Web application OAuth client in Google Cloud. Set the authorized
   redirect URI to the callback shown by Supabase, usually
   `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`. In Supabase enable
   Google and paste the client ID and secret there. Add test users if the
   Google consent app is in testing. Keep the Google secret out of Joblyst.
6. Restart FastAPI, refresh Vite, and redeploy after changing production settings.
   GET /api/auth/config returns only the public URL and publishable key, or
   an empty object when authentication is unavailable.

## Check the live flows

- Save an example guest version before signing in. The open workspace resets
  when identity changes. Existing guest versions stay available after sign-out.
- Register, verify your email, reload, change the password and sign out.
  Test Forgot password while signed out. Open each email in the same browser
  profile and device used to request it because of [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow).
- Sign in with Google. Verify the new session and that the AI allowance shown in
  the app uses the account limit. A direct browser visit to /api/ai/usage has
  no Authorization header and reports the guest limit.
- Test another account and check the library is separate. Clearing saved data
  affects only the active library. Sign-out clears the editor and session,
  leaving local saved versions intact.

## Data handling

The Supabase client stores the current session on this device. FastAPI checks
bearer tokens against the configured project's user endpoint before granting
account AI limits. Redis receives a keyed digest of the verified account ID.
The existing CV processing endpoints remain public. No CVs, PDFs or application
records are synced to Supabase. Each account gets a separate IndexedDB database
on this browser profile. These are local files accessible to anyone with browser
profile access. Use separate OS/browser profiles on shared machines.
