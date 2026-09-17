# SANAD — Authentication QA Test Plan

Manual test plan for the passwordless authentication system: OTP over email and
WhatsApp via **Authentica**, plus **Google** social sign-in, with **Supabase**
as the identity and session authority.

Users enter through one of two doors — `/join/student` or `/join/instructor` —
which share the same flow but differ in branding and in the sign-up intent they
record. `/login` remains as a neutral, role-less entry point.

## How to read this document

- **Priority** — P0 blocks release, P1 must pass before launch, P2 is polish.
- **Status** — one of:
  - `Not run` — nobody has executed it.
  - `Verified in dev` — the stated result was **actually observed** during
    development (by HTTP probe against a running server, or reported directly
    by the developer). This is not a QA sign-off: it was a single observation,
    usually on one locale and one viewport.
  - `Pass` / `Fail` — reserved for a real QA run by a human.

  Nothing is marked `Pass` that has not been executed as written.
- **Auto** — marked cases also have automated coverage in `tests/`
  (`npm test`, currently **124 tests across 11 files**). Automated coverage is
  *not* a substitute for the manual run, because the automated suite mocks
  Authentica and never touches a real Supabase project.
- The automated suite covers **server-side logic only**. There are no browser
  / DOM tests, so anything describing rendering, focus, keyboard, offline
  browser behaviour, or multi-tab behaviour is manual-only by definition.

## Preconditions that apply to every case

1. `.env.local` contains `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `AUTHENTICA_API_KEY`, and
   `SUPABASE_SERVICE_ROLE_KEY`.
2. `supabase/migrations/0001_auth_support.sql` has been applied.
3. The Google provider is enabled in Supabase, with the Supabase callback
   (`https://<ref>.supabase.co/auth/v1/callback`) listed as an authorised
   redirect URI on the Google OAuth client, and `/auth/callback` whitelisted
   under Supabase → Authentication → URL Configuration for dev *and* production.
4. Authentica has credit balance and the email + WhatsApp channels are active.
5. Test accounts are disposable; never use a real student account.

Throughout, `NEW` = a contact never seen before, `EXISTING` = a contact that has
already completed sign-in at least once.

---

## 1. Email OTP

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-001 | First-time sign-up by email | NEW email | 1. Open `/join/student` 2. Email tab 3. Enter NEW email 4. Send code 5. Enter code | Code arrives; user is signed in; routed to `/onboarding`, then `/welcome` after naming; one row in `auth.users`; one row in `profiles` | P0 | Not run |
| AUTH-002 | Returning sign-in by email | EXISTING email, name already set | Repeat AUTH-001 with EXISTING email | Signed in; goes to `/welcome`, skipping `/onboarding`; **no** new `auth.users` row | P0 | Not run |
| AUTH-003 | Code delivery time | — | Request a code, start a timer | Email arrives within 60s | P1 | Not run |
| AUTH-004 | Code length matches the provider | — | Inspect the received email | Code is numeric and its length matches what Authentica is configured to send (**currently 4**). The UI must not state a digit count, and the field must accept 4–8 | P1 | Not run |
| AUTH-005 | Email case is ignored | EXISTING `user@x.com` | Sign in as `USER@X.COM` | Same account; no duplicate created | P0 | Not run (Auto) |
| AUTH-006 | Surrounding whitespace ignored | EXISTING email | Enter `"  user@x.com  "` | Accepted; same account | P1 | Not run (Auto) |
| AUTH-007 | Arabic UI end-to-end | Locale = ar | Complete AUTH-001 in Arabic | All strings Arabic; layout RTL; flow completes | P1 | Not run |
| AUTH-008 | Email content is Arabic-appropriate | Locale = ar | Read the OTP email | Message is intelligible for an Arabic-speaking user | P2 | Not run |
| AUTH-009 | Plus-addressing works | — | Sign in as `user+tag@x.com` | Accepted and treated as its own identity | P2 | Not run (Auto) |
| AUTH-010 | Sign-in with a long but valid address | — | Use a 60-char local part | Accepted | P2 | Not run (Auto) |

## 2. Phone / WhatsApp OTP

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-011 | First-time sign-up by WhatsApp | NEW Saudi number | 1. `/join/student` 2. WhatsApp tab 3. Enter `05XXXXXXXX` 4. Send 5. Enter code | WhatsApp message arrives; signed in; routed to `/onboarding` | P0 | Not run |
| AUTH-012 | Returning sign-in by WhatsApp | EXISTING number | Repeat AUTH-011 | Signed in; no duplicate account | P0 | Not run |
| AUTH-013 | Local format normalises | NEW number | Enter `0512345678` | Sent to Authentica as `+966512345678` | P0 | Not run (Auto) |
| AUTH-014 | International format accepted | EXISTING number | Enter `+966512345678` | Same account as the `05…` form — **no duplicate** | P0 | Not run (Auto) |
| AUTH-015 | Spaces and dashes accepted | — | Enter `05 12-345 678` | Normalised and accepted | P1 | Not run (Auto) |
| AUTH-016 | `00966` prefix accepted | — | Enter `00966512345678` | Normalised and accepted | P2 | Not run (Auto) |
| AUTH-017 | Arabic-Indic digits accepted | Locale = ar | Enter `٠٥١٢٣٤٥٦٧٨` | Normalised to `+966512345678`; accepted | P1 | Not run (Auto) |
| AUTH-018 | Non-Saudi number rejected | — | Enter `+15551234567` | Inline validation error; no message sent; no credit spent | P0 | Not run (Auto) |
| AUTH-019 | Saudi landline rejected | — | Enter `0112345678` | Rejected — mobile numbers only | P1 | Not run (Auto) |
| AUTH-020 | Phone session actually mints | Phone provider enabled in Supabase | Complete AUTH-011 | Session cookie is set. **If this fails with a phone-provider error, see "Known external dependencies" below** | P0 | Not run |

## 3. Input validation

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-021 | Malformed email rejected | — | Try `no-at`, `a@b`, `user@`, `@x.com` | Each rejected client- and server-side; no send | P0 | Not run (Auto) |
| AUTH-022 | Empty contact rejected | — | Submit with empty field | Submit button disabled / request rejected | P1 | Not run (Auto) |
| AUTH-023 | Over-long input rejected | — | Paste a 300-char address | Rejected without a server error | P1 | Not run (Auto) |
| AUTH-024 | Code field accepts digits only | Code step | Type letters and symbols | Non-digits are stripped as you type | P1 | Not run |
| AUTH-025 | Code field caps at 8 | Code step | Type 12 digits | Only 8 retained — the client must not be stricter than the server, which accepts 4–8 | P1 | Not run |
| AUTH-026 | Short code rejected | Code step | Enter 3 digits and submit | Submit disabled or rejected; no provider call | P1 | Not run (Auto) |
| AUTH-027 | Unknown channel rejected | — | POST `/api/auth/send-otp` with `channel:"sms"` | 400; no message sent | P0 | Not run (Auto) |
| AUTH-028 | Malformed JSON body | — | POST non-JSON to `/api/auth/send-otp` | 400, no stack trace leaked | P1 | Not run |
| AUTH-029 | Missing fields | — | POST `{}` to `/api/auth/verify` | 400 generic error | P1 | Not run |
| AUTH-030 | Switching channel clears input | — | Type an email, switch to WhatsApp | Field clears; stale value is not submitted | P2 | Not run |

## 4. Wrong code, expiry, resend

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-031 | Wrong code rejected | Code requested | Enter a wrong code of the correct length | Generic "code is not correct"; no session; stays on code step | P0 | Not run (Auto) |
| AUTH-032 | Correct code after a wrong one | Code requested | Enter wrong, then correct | Signs in successfully | P1 | Not run |
| AUTH-033 | Expired code rejected | Code requested | Wait past the 5-minute TTL, then submit | "Code expired"; returns to contact step; offers resend | P0 | Not run (Auto) |
| AUTH-034 | Old code dies after resend | Code requested | 1. Note code A 2. Wait cooldown 3. Resend → code B 4. Submit code A | Code A rejected | P0 | Not run (Auto) |
| AUTH-035 | Replay of a used code | Completed sign-in | Sign out, return, submit the same code again | Rejected; no second session | P0 | Not run (Auto) |
| AUTH-036 | Verify without ever requesting | No code requested | POST `/api/auth/verify` for an arbitrary contact | Rejected as expired; Authentica never called | P0 | Not run (Auto) |
| AUTH-037 | Resend cooldown enforced | Code requested | Press resend immediately | Button disabled with a live countdown | P1 | Not run (Auto) |
| AUTH-038 | Resend works after cooldown | Code requested | Wait 60s, press resend | New code sent; countdown restarts | P1 | Not run (Auto) |
| AUTH-039 | Attempt lockout | Code requested | Enter 5 wrong codes | Further attempts blocked even with the correct code | P0 | Not run (Auto) |
| AUTH-040 | Lockout clears on new code | After AUTH-039 | Request a fresh code and enter it | Sign-in succeeds; attempts reset | P1 | Not run (Auto) |
| AUTH-041 | "Use a different contact" | Code step | Press the back link | Returns to contact step; code cleared | P2 | Not run |
| AUTH-042 | Countdown survives re-render | Code step | Toggle theme/locale during cooldown | Countdown continues correctly | P2 | Not run |

## 5. OTP abuse and rate limiting

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-043 | Per-contact send cap | — | Request 6 codes for one contact (respecting cooldown) | 6th rejected with 429 + `Retry-After` | P0 | Not run (Auto) |
| AUTH-044 | Per-IP send cap | — | Request codes for 21 different contacts from one IP | Blocked after the cap — protects the credit balance | P0 | Not run (Auto) |
| AUTH-045 | Per-IP verify cap | — | Submit many verifies across contacts from one IP | Blocked after the cap | P0 | Not run (Auto) |
| AUTH-046 | Credit balance sanity | Before/after a test run | Check Authentica balance | Consumption matches the number of sends; no runaway | P1 | Not run |
| AUTH-047 | Failed send costs no quota | Provider erroring | Trigger a send failure, then a valid send | Second send is allowed — an outage does not burn the user's quota | P1 | Not run (Auto) |
| AUTH-048 | Enumeration by message | — | Request a code for NEW vs EXISTING email | Responses identical in text and status code | P0 | Not run (Auto) |
| AUTH-049 | Enumeration by timing | — | Time 20 requests each for NEW and EXISTING | No systematic timing gap that reveals existence | P1 | Not run |
| AUTH-050 | CAPTCHA backstop | CAPTCHA enabled (see external config) | Automate rapid requests | Challenged rather than served | P1 | Not run |

## 6. Google sign-in

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-051 | First-time Google sign-up | NEW Google account | `/join/student` → Continue with Google → consent | Signed in; `profiles.name` and `profile_photo` populated from Google; onboarding **skipped**; lands on `/welcome` | P0 | Verified in dev |
| AUTH-052 | Returning Google sign-in | EXISTING Google user | Repeat AUTH-051 | Signed in; no duplicate row | P0 | Not run |
| AUTH-053 | Cancel at consent screen | — | Start Google, press cancel | Returns to the door with a friendly "cancelled" message; no session | P1 | Not run |
| AUTH-054 | `next` is honoured | — | Visit `/dashboard` while signed out, sign in with Google | Returns to `/dashboard` after auth, not `/welcome` | P1 | Not run |
| AUTH-055 | Tampered `next` is ignored | — | Hit `/auth/callback?code=…&next=https://evil.com` | Redirects internally, never off-site | P0 | Not run (Auto) |
| AUTH-056 | Callback without a code | — | Visit `/auth/callback` directly | Redirects to `/login?error=oauth_failed`; no session | P0 | Not run |
| AUTH-057 | Callback with a bogus code | — | Visit `/auth/callback?code=garbage` | Redirect to login with error; no session | P0 | Not run |
| AUTH-058 | Missing production redirect URL | Production build | Sign in with Google on the deployed domain | Works. If it fails, the production callback URL is not whitelisted | P0 | Not run |
| AUTH-059 | Provider disabled in Supabase | Google toggled off | Press "Continue with Google" | Clean error on the page. Supabase returns `validation_failed / provider is not enabled`; this must not surface as a blank page or a hang | P1 | Verified in dev |

> **AUTH-060 … AUTH-064, AUTH-066, AUTH-067 are withdrawn.** They covered
> Microsoft (`azure`) sign-in, which has been removed from the product. The IDs
> are deliberately **not** reused, so any external reference to them resolves to
> "withdrawn" rather than silently pointing at unrelated behaviour.

## 7. Sign-up doors and role branding

> Both doors run the identical flow. The difference is artwork, heading, and the
> recorded intent. **Nothing here grants instructor access** — see section 8.

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-151 | Student door branding | Signed out | Open `/join/student` | Navy panel (`#101826`), "تعلّم من الأفضل", badge "دخول الطلاب", heading "ابدأ التعلّم في سند". **No** instructor copy anywhere | P0 | Verified in dev |
| AUTH-152 | Instructor door branding | Signed out | Open `/join/instructor` | Green panel (`#141f1b`), "ابنِ أكاديميتك", badge "دخول المعلّمين", heading "أنشئ أكاديميتك في سند". **No** student copy | P0 | Verified in dev |
| AUTH-153 | Unknown role rejected | — | Open `/join/teacher`, `/join/admin`, `/join/x` | 404 — only `student` and `instructor` are routable | P0 | Verified in dev |
| AUTH-154 | Signed-in user bounced off a door | Signed in | Navigate to `/join/student` and `/join/instructor` | Redirected to `/` — no second sign-in | P1 | Not run |
| AUTH-155 | Switch-role link | Signed out | On each door, press the link at the foot of the form | Lands on the *other* door, with that door's branding | P2 | Not run |
| AUTH-156 | Onboarding panel matches the door | NEW user via `/join/student` | Reach `/onboarding` | Panel is the **student** one. A student must never be shown "ابنِ أكاديميتك" — this was a real defect | P0 | Verified in dev |
| AUTH-157 | Neutral entry keeps the default panel | Signed out | Open `/login` | Default panel renders; no role badge; flow still completes | P1 | Not run |
| AUTH-158 | Hero CTAs lead to the right doors | Signed out | From `/`, press "جرّب كطالب" then "أنشئ أكاديميتك مجانًا!" | Student CTA → `/join/student`; instructor CTA → `/join/instructor` | P1 | Not run |
| AUTH-159 | Door branding in both themes | Signed out | Open each door in light and dark | Panel, badge and accent remain legible in both | P2 | Not run |
| AUTH-160 | Door layout on mobile | 375px viewport | Open each door | Decorative panel is dropped (not stacked); the form is immediately usable | P1 | Not run |

## 8. Sign-up intent

> `signup_intent` lives in auth metadata. It is a **label with no authority**: a
> user can edit their own metadata from the browser, so anything gated on it
> would be a privilege-escalation bug.

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-161 | Intent recorded from the door | NEW user | Sign up via `/join/instructor` | `user_metadata.signup_intent = "instructor"` | P1 | Not run (Auto) |
| AUTH-162 | Fabricated role discarded | — | POST `/api/auth/verify` with `role:"admin"` (also `"owner"`, `"INSTRUCTOR"`, `7`) | Sign-in proceeds; **no** `signup_intent` written | P0 | Not run (Auto) |
| AUTH-163 | No role supplied | — | Sign in via `/login` (role-less) | Signs in normally; no intent written | P1 | Not run (Auto) |
| AUTH-164 | Redundant write skipped | EXISTING user, intent already `student` | Sign in again via `/join/student` | No metadata write is issued | P2 | Not run (Auto) |
| AUTH-165 | Label write failure is non-fatal | Simulated metadata write failure | Complete a sign-in | Sign-in still succeeds — a cosmetic label must never fail auth | P1 | Not run (Auto) |
| AUTH-166 | Intent survives the OAuth round trip | — | `/join/instructor` → Continue with Google | After the callback, `signup_intent = "instructor"` | P1 | Not run |
| AUTH-167 | **Intent grants no authority** | Account with `signup_intent:"instructor"` and no academy | Attempt any instructor-only action; inspect RLS | Denied. Authority comes only from owning an `academies` row | P0 | Not run |
| AUTH-168 | Intent is not `profiles.role` | Any account | Inspect `profiles.role` after signing up via either door | Untouched — the door writes auth metadata, never the role column | P1 | Not run |

## 9. Welcome page

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-169 | Student greeting | `signup_intent:"student"`, owns no academy | Visit `/welcome` | "اهلا يالطالب البطل!" — instructor greeting absent | P1 | Verified in dev |
| AUTH-170 | Instructor greeting | `signup_intent:"instructor"` | Visit `/welcome` | "اهلا بمعلم الاجيال!" — student greeting absent | P1 | Verified in dev |
| AUTH-171 | Ownership outranks the label | Owns an academy but `signup_intent:"student"` | Visit `/welcome` | **Instructor** greeting — real data beats the self-declared label | P1 | Not run |
| AUTH-172 | Placeholder message shown | Signed in | Visit `/welcome` | "اهلا نعمل على تطوير باقي النظام!" is displayed | P1 | Verified in dev |
| AUTH-173 | Name is shown | Named user | Visit `/welcome` | The name from `profiles.name` appears | P2 | Verified in dev |
| AUTH-174 | Button returns to the homepage | Signed in on `/welcome` | Press the button | Lands on `/` | P1 | Not run |
| AUTH-175 | Welcome requires a session | Signed out | Visit `/welcome` | `307 → /login?next=%2Fwelcome` | P0 | Verified in dev |
| AUTH-176 | Welcome is never cached across users | Two accounts, same browser | Sign in as A, view `/welcome`, sign out, sign in as B | B sees B's name and greeting, never A's | P0 | Not run |

## 10. Post-authentication routing

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-177 | Email sign-in lands on welcome | EXISTING named user | Sign in by email OTP | Lands on `/welcome`, **not** `/` — this was a real defect | P0 | Not run |
| AUTH-178 | Naming lands on welcome | NEW user at `/onboarding` | Submit a name | Redirects to `/welcome`, **not** `/`. The redirect is issued server-side by the Server Action; a client-side `router.refresh()` here previously re-ran the page and its own redirect to `/` won the race | P0 | Not run (Auto) |
| AUTH-179 | Already-onboarded user on `/onboarding` | Named user | Visit `/onboarding` directly | `307 → /welcome` | P1 | Verified in dev |
| AUTH-180 | Google sign-in lands on welcome | — | Complete Google sign-in | Lands on `/welcome` | P0 | Verified in dev |
| AUTH-181 | Explicit `next` still wins | Signed out | Visit a protected route, sign in | Returns to that route rather than `/welcome` | P1 | Not run |
| AUTH-182 | A door is not a valid `next` | — | `/login?next=/join/student` then sign in | Falls back to a safe path — bouncing into a sign-in door would loop | P0 | Not run (Auto) |

## 11. Account linking and duplicate prevention

> The highest-risk area. Each of these must be run **before** real user data
> exists — a duplicate discovered later means a student silently loses their
> enrollments, quiz attempts, and certificates.

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-065 | Email OTP → Google, same address | Signed up by email OTP as `x@gmail.com` | Sign out, then sign in with Google as `x@gmail.com` | **One** `auth.users` row, **one** `profiles` row; prior data intact | P0 | Not run |
| AUTH-068 | Google → email OTP, same address | Signed up with Google | Sign in by email OTP on the same address | One account | P0 | Not run |
| AUTH-069 | `05…` then `+966…` | Signed up with `0512345678` | Sign in with `+966512345678` | One account (normalisation) | P0 | Not run (Auto) |
| AUTH-070 | Arabic digits then ASCII | Signed up with `٠٥١٢٣٤٥٦٧٨` | Sign in with `0512345678` | One account | P1 | Not run (Auto) |
| AUTH-071 | Repeated same-method sign-in | EXISTING | Sign in 5 times by the same method | Still exactly one account | P0 | Not run (Auto) |
| AUTH-072 | **Phone OTP → email OTP** | Signed up by phone only | Sign in by email | **Two separate accounts is the expected, documented behaviour** — there is no verified link between an unrelated phone and email. Confirm no data is lost or silently merged | P0 | Not run |
| AUTH-073 | Concurrent first sign-in | NEW contact | Submit the same valid code from two tabs simultaneously | Exactly one `auth.users` row; both tabs end signed in or one shows a clean error | P0 | Not run (Auto) |
| AUTH-074 | Count rows after the full matrix | After AUTH-065..071 | Query `auth.users` and `profiles` | Row counts match the number of distinct humans tested | P0 | Not run |
| AUTH-075 | Unverified provider email | A provider account with an unverified email | Attempt sign-in | Must **not** auto-link to an existing account (takeover vector) | P0 | Not run |
| AUTH-076 | Linked identities visible | After AUTH-065 | Inspect the user in the Supabase dashboard | Multiple identities attached to one user id | P1 | Not run |
| AUTH-183 | Door choice does not fork an account | EXISTING user who signed up via `/join/student` | Sign in again via `/join/instructor` | Same account; only `signup_intent` changes. **No** second `auth.users` row | P0 | Not run |

## 12. Profile creation and consistency

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-077 | Trigger creates the profile | NEW user | Complete any sign-up | `profiles` row exists immediately | P0 | Not run |
| AUTH-078 | OTP sign-up name is not user-chosen | NEW OTP user | Inspect `profiles.name` | Empty, or derived by the trigger from the email local-part. Either way the user is routed to onboarding to choose a real name | P0 | Not run (Auto) |
| AUTH-079 | Onboarding saves the name | After AUTH-078 | Enter a name and continue | `profiles.name` updated; redirected to `/welcome` | P0 | Not run (Auto) |
| AUTH-080 | Onboarding is not repeated | Named user | Sign in again | Goes straight past onboarding; `/onboarding` redirects to `/welcome` | P0 | Not run (Auto) |
| AUTH-081 | OAuth name is not overwritten | Google user who edited their name | Sign in with Google again | Edited name preserved, not reset to the Google value | P1 | Not run (Auto) |
| AUTH-082 | Profile repair is idempotent | — | Sign in repeatedly | Exactly one `profiles` row; no duplicate-key errors | P0 | Not run (Auto) |
| AUTH-083 | Name validation | Onboarding | Submit 1 character, then 80+ | Too-short rejected; long input truncated safely | P1 | Not run (Auto) |
| AUTH-184 | Name reaches auth metadata | NEW OTP user | Complete onboarding, then inspect the user in the Supabase dashboard | **Display name** shows the chosen name, not `–`. The name is mirrored into `user_metadata.name` and `.full_name`; `profiles.name` remains the source of truth. This was a real defect | P1 | Not run (Auto) |
| AUTH-185 | Arabic name mirrored unchanged | Onboarding | Enter an Arabic name | Stored and mirrored byte-for-byte | P2 | Not run (Auto) |
| AUTH-186 | Rejected name writes nothing | Onboarding | Submit a 1-character name | No metadata write at all — no half-applied state | P1 | Not run (Auto) |
| AUTH-187 | Both sign-up paths look alike | One OTP user, one Google user | Compare both in the dashboard | Both show a Display name; an OTP sign-up is not visibly degraded next to a Google one | P2 | Not run |

## 13. Sessions

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-084 | Session survives reload | Signed in | Hard-refresh | Still signed in | P0 | Not run |
| AUTH-085 | Session survives navigation | Signed in | Navigate across several pages | Session persists (proves `proxy.js` refresh) | P0 | Not run |
| AUTH-086 | Cookies are httpOnly | Signed in | Inspect cookies in devtools | Auth cookies are httpOnly, `Secure` in production, `SameSite=Lax` | P0 | Not run |
| AUTH-087 | Token is not in localStorage | Signed in | Inspect localStorage | No access/refresh token stored there | P1 | Not run |
| AUTH-088 | Session expiry | Signed in | Wait out the token lifetime, then act | Refreshed transparently, or bounced cleanly to `/login` | P1 | Not run |
| AUTH-089 | Expiry during a protected route | Signed in on `/onboarding` | Revoke the session server-side, then submit | Redirected to `/login`; no partial write | P0 | Not run |
| AUTH-090 | Signed-in user visits `/login` | Signed in | Navigate to `/login` | Redirected to `/` — no second sign-in | P1 | Not run |
| AUTH-091 | Signed-in user visits `/register` | Signed in | Navigate to `/register` | Redirected away | P1 | Not run |
| AUTH-092 | Tampered cookie rejected | Signed in | Edit the auth cookie value | Treated as signed out; **never** accepted (`getUser` revalidates) | P0 | Not run |

## 14. Logout

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-093 | Basic sign-out | Signed in | Sign out | Session cleared; protected routes bounce to `/login` | P0 | Not run |
| AUTH-094 | Back button after sign-out | Just signed out | Press browser Back | No authenticated content is shown from cache | P0 | Not run |
| AUTH-095 | Sign-out with multiple tabs | Signed in, 2 tabs | Sign out in tab A, act in tab B | Tab B recognises the signed-out state | P1 | Not run |
| AUTH-096 | Sign-out clears cookies | Signed in | Sign out, inspect cookies | Auth cookies removed | P1 | Not run |
| AUTH-097 | Cross-origin sign-out blocked | Signed in | POST to `/api/auth/signout` from another origin | 403 | P1 | Not run |

## 15. Multiple tabs and devices

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-098 | Sign in on tab A, refresh tab B | 2 tabs on `/` | Sign in on A, refresh B | B shows the signed-in state | P1 | Not run |
| AUTH-099 | Two tabs at the code step | Code requested in both | Submit the valid code in A, then in B | A succeeds; B fails cleanly as expired/used — no crash | P0 | Not run |
| AUTH-100 | Refresh during code entry | Code step | Reload the page mid-entry | Form resets to the contact step; the issued code still works if re-entered in time | P1 | Not run |
| AUTH-101 | Two devices, same account | — | Sign in on desktop and phone | Both sessions work independently | P1 | Not run |
| AUTH-102 | Sign out on one device | Signed in on two | Sign out on device A | Device B remains signed in (per-device sessions) | P1 | Not run |
| AUTH-103 | Request code on device A, enter on B | — | Request on desktop, type the code on mobile | Works — the code is bound to the contact, not the device | P2 | Not run |
| AUTH-104 | Server restart mid-flow | Dev server | Request a code, restart the server, submit | In-memory limits reset; behaviour is safe (worst case: asked to resend) | P1 | Not run |

## 16. Network and provider failures

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-105 | Offline send | Devtools offline | Press "Send code" | Friendly network error; no silent hang | P1 | Not run |
| AUTH-106 | Offline verify | Devtools offline | Submit a code | Friendly network error; no false success | P1 | Not run |
| AUTH-107 | Authentica timeout | Throttle/block the API | Request a code | Fails within ~10s with a clear message | P1 | Not run (Auto) |
| AUTH-108 | Authentica 5xx | Simulated | Request a code | "Try again shortly"; no account created | P1 | Not run (Auto) |
| AUTH-109 | Authentica rejects the key | Invalid `AUTHENTICA_API_KEY` | Request a code | Reported as configuration, **not** as a transient outage | P0 | Not run (Auto) |
| AUTH-110 | Authentica OK but Supabase down | Simulated | Verify a valid code | **No session**, clear error, code is consumed and must be re-requested | P0 | Not run (Auto) |
| AUTH-111 | Migration not applied | Drop the RPC | Verify a valid code | Reported as configuration error, not a generic failure | P0 | Not run (Auto) |
| AUTH-112 | Service-role key missing | Unset the key | Verify a valid code | Fails closed with a configuration error; no partial account | P0 | Not run (Auto) |
| AUTH-113 | Slow network | Throttle to 3G | Complete a full sign-in | Loading states visible; no double submission | P2 | Not run |
| AUTH-188 | Dev server worker exhaustion | Long-running dev server on a low-memory machine | Load `/join/student` | A 500 reading "Jest worker encountered … child process exceptions" is a **dev-server** failure, not an app defect. Restart `npm run dev`; confirm by serving the production build, where the same route returns 200 | P2 | Verified in dev |

## 17. Security, RLS, and unauthorized access

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-114 | No secrets in the client bundle | Production build | `grep` `.next` for the service-role and Authentica keys | Zero occurrences | P0 | Not run |
| AUTH-115 | Env naming | — | Inspect `.env.local` | Neither secret carries a `NEXT_PUBLIC_` prefix | P0 | Not run |
| AUTH-116 | `.env.local` is ignored | — | `git status` / `git check-ignore` | Not tracked, never committed | P0 | Not run |
| AUTH-117 | Forged verify request | — | POST `/api/auth/verify` with an arbitrary contact and no OTP | No session created | P0 | Not run (Auto) |
| AUTH-118 | Client cannot inject a user id | — | POST `/api/auth/verify` with an extra `userId` field | Ignored entirely | P0 | Not run (Auto) |
| AUTH-119 | Client cannot claim pre-verification | — | POST with `verified:true` | Ignored; Authentica is still consulted | P0 | Not run (Auto) |
| AUTH-120 | Cross-origin POST blocked | — | POST to the auth endpoints from another origin | 403 | P0 | Not run |
| AUTH-121 | Protected route while signed out | Signed out | Visit `/onboarding` and `/welcome` | Redirected to `/login?next=…` in both cases | P0 | Verified in dev |
| AUTH-122 | Read another user's profile | Two accounts | As user A, query user B's `profiles` row with the anon key | Blocked or filtered by RLS | P0 | Not run |
| AUTH-123 | Write another user's profile | Two accounts | As user A, update B's name | Rejected by RLS | P0 | Not run |
| AUTH-124 | Enumeration via the lookup RPC | — | Call `find_user_id_by_contact` with the anon key | Permission denied — it is service-role only | P0 | Not run |
| AUTH-125 | No sensitive logging | — | Review server logs after a full run | Contacts are masked; no OTPs, tokens, or keys logged | P0 | Not run |
| AUTH-126 | Open redirect via `next` | — | Try `/login?next=https://evil.com` then sign in | Lands internally, never off-site | P0 | Not run (Auto) |
| AUTH-189 | Server Action is treated as public | Signed out | POST the onboarding Server Action directly | Rejected — the action re-verifies the session itself rather than trusting the caller | P0 | Not run (Auto) |

## 18. Mobile and desktop UX

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-127 | Mobile layout | 375px viewport | Walk the whole flow | No horizontal scroll; nothing clipped; tap targets ≥44px | P1 | Not run |
| AUTH-128 | Numeric keypad on mobile | Mobile, code step | Focus the code field | Numeric keypad opens | P1 | Not run |
| AUTH-129 | SMS/WhatsApp autofill | iOS/Android | Receive a code | OS offers to autofill (`autocomplete="one-time-code"`) | P2 | Not run |
| AUTH-130 | Desktop layout | 1440px | Walk the flow | Two-pane split; panel left, form right | P2 | Not run |
| AUTH-131 | Dark mode | Toggle dark | Walk the flow | All text readable; error banner legible; the Google mark visible | P1 | Not run |
| AUTH-132 | RTL digit order | Locale = ar | Enter a code | Digits read left-to-right, not reversed | P0 | Not run |
| AUTH-133 | RTL phone prefix | Locale = ar | Enter a phone number | `+966` renders correctly, not mirrored | P1 | Not run |
| AUTH-190 | Brand panel stays physically left in RTL | Locale = ar | Open either door on desktop | Panel on the left, form on the right — the row is reversed for Arabic so the panel does not jump sides | P1 | Not run |

## 19. Accessibility

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-134 | Keyboard-only sign-in | — | Complete the flow using Tab/Enter only | Fully operable; logical order | P0 | Not run |
| AUTH-135 | Visible focus | — | Tab through the page | Focus is always visible | P1 | Not run |
| AUTH-136 | Labels announced | Screen reader | Focus each field | Correct label announced | P1 | Not run |
| AUTH-137 | Errors announced | Screen reader | Trigger an error | Announced via `role="alert"` / `aria-live` | P0 | Not run |
| AUTH-138 | Channel tabs announced | Screen reader | Move between tabs | Selected state announced (`aria-selected`) | P1 | Not run |
| AUTH-139 | Contrast | — | Run an audit | Text and error states meet WCAG AA in both themes, on **both** door palettes | P1 | Not run |
| AUTH-140 | Auto-focus on code step | — | Send a code | Focus moves to the code field | P2 | Not run |
| AUTH-141 | Provider icon not announced | Screen reader | Focus the Google button | Icon is `aria-hidden`; only the label is read | P2 | Not run |
| AUTH-191 | Role is not signalled by colour alone | Screen reader | Open each door | The heading and badge convey the role in text, not only through the panel palette | P2 | Not run |

## 20. Edge cases

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| AUTH-142 | Double-tap submit | Code step | Tap "Verify" twice rapidly | Only one request; no double account | P0 | Not run |
| AUTH-143 | Paste a code with spaces | Code step | Paste `12 34` | Spaces stripped; accepted | P2 | Not run |
| AUTH-144 | Browser Back during OAuth | Mid-OAuth | Press Back | Returns cleanly to the door; no broken state | P1 | Not run |
| AUTH-145 | Cookies disabled | Blocked cookies | Attempt sign-in | Clear failure message rather than an infinite loop | P1 | Not run |
| AUTH-146 | Private browsing | Incognito | Full sign-in | Works | P2 | Not run |
| AUTH-147 | Deleted user with a live cookie | Signed in | Delete the user in Supabase, then act | Treated as signed out | P1 | Not run |
| AUTH-148 | Very long name at onboarding | Onboarding | Paste 500 characters | Truncated safely; no server error | P2 | Not run (Auto) |
| AUTH-149 | Emoji / RTL text in name | Onboarding | Enter an Arabic name with emoji | Stored and displayed correctly | P2 | Not run |
| AUTH-150 | Locale switch mid-flow | Code step | Switch ar ⇄ en | Strings switch; flow state preserved | P2 | Not run |
| AUTH-192 | Locale switch on `/welcome` | Signed in | Switch ar ⇄ en | Greeting and placeholder message switch language; the role does not change | P2 | Not run |

---

## Coverage summary

| | Count |
|---|---|
| Active cases | 185 |
| Withdrawn (Microsoft) | 7 — AUTH-060..064, 066, 067 |
| Marked `(Auto)` | 63 |
| Marked `Verified in dev` | 15 |
| Still `Not run` | 170 |
| Automated tests in `tests/` | 124 across 11 files |

`(Auto)` marks a *case* that has automated coverage; one case may map to several
of the 124 tests, and several cases may share one test. The two counts are
therefore not expected to match.

## Known external dependencies

These are **not** code defects. They must be configured outside the repository,
and several test cases above will fail until they are:

1. **`SUPABASE_SERVICE_ROLE_KEY`** — required for every OTP sign-in. Without it
   the flow fails closed with a configuration error (AUTH-112).
2. **`supabase/migrations/0001_auth_support.sql`** — must be applied, or user
   lookup fails (AUTH-111).
3. **Supabase Phone provider** — must be enabled for WhatsApp/phone sign-in to
   mint a session (AUTH-020). Enabling it does not make Supabase send SMS;
   Authentica still does that.
4. **Google provider** — client ID/secret in Supabase, the Supabase callback
   listed on the Google OAuth client, and `/auth/callback` whitelisted for dev
   *and* production (AUTH-058, AUTH-059).
5. **CAPTCHA** — must be enabled in Supabase/Authentica for AUTH-050.
6. **Authentica OTP length** — configured on Authentica's side, currently 4
   digits. SANAD accepts 4–8 and states no digit count in the UI, so a change on
   their side needs no code change (AUTH-004, AUTH-025).

## Protections owned by providers, not by SANAD

Documented rather than re-implemented:

- **OTP generation and storage** — Authentica issues and holds the codes. SANAD
  never sees them.
- **Provider-side OTP expiry and attempt caps** — Authentica's limits are not
  publicly documented. SANAD therefore enforces its **own** stricter ceiling
  (5-minute TTL, 5 attempts, single-use challenge) so the effective policy is
  the tighter of the two. AUTH-033/039 test the SANAD ceiling.
- **JWT issuance, signature, and refresh** — Supabase.
- **OAuth consent, provider-side MFA, and email verification** — Google.
- **Identity linking on verified email** — Supabase. AUTH-065/068 verify the
  behaviour rather than duplicating the logic.

## Authorization model — what this plan does *not* cover

Instructor authority is **ownership of an `academies` row**, enforced by RLS. It
is deliberately not derived from `profiles.role`, from `signup_intent`, or from
which door a user entered through. AUTH-167 and AUTH-168 assert that separation
from the auth side, but the full authorization matrix belongs to the
academy/course test plan, not to this one.

## Rate limiting caveat for production

Rate limits are held in process memory. That is correct for a single server, but
on serverless or multi-instance hosting each instance keeps its own counters,
which weakens the caps (AUTH-043..045 may pass locally yet be looser in
production). Before scaling horizontally, move the limiter in
`src/lib/auth/rate-limit.js` to shared storage (Redis/Upstash or a Postgres
table). The module is written behind a small interface to make that swap
contained.
