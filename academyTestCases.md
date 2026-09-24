# SANAD — Academy Create & Update QA Test Plan

Manual test plan for **FR03 Create Academy** and **FR04 Update Academy** on the
instructor side.

| FR | Requirement |
|---|---|
| FR03 | Sanad shall allow instructors to create an academy with a name, description, URL, branding, and visibility settings. |
| FR04 | Sanad shall allow instructors to update an academy's name, description, URL, branding, and visibility settings. |

Scope covers the `academies` table, the `academy-branding` Storage bucket, the
RLS policies that guard them, and the `/dashboard/academy` page. It covers
courses and enrollment only where academy visibility or maintenance mode
changes what students can do.

> **State of the feature (2026-09-24):** built. `/dashboard/academy` shows a
> create form when the account owns no academy, and the settings form once it
> does (sidebar → **Academy**). The public page is at `/a/<slug>`, with an
> optional cover banner. The database changes are in
> `supabase/migrations/20260924120000_academy_create_update.sql` and
> `supabase/migrations/20260924130000_academy_cover.sql`; both **must be
> applied** before the database-level and Storage cases can pass. No human QA
> run has happened yet, so every case is `Not run`.

## Decisions this plan tests against

| Topic | Decision |
|---|---|
| Academies per instructor | **One.** Enforced by a unique constraint on `academies.instructor_id`. |
| URL | A unique **slug** (`url_slug`), shown as `<host>/a/<slug>`. The public page lives at `/a/<slug>` (see 4b). |
| Branding | **Logo + brand color + optional cover banner.** Stored in `branding` jsonb as `{ "logo_path": "<academyId>/<file>", "cover_path": "<academyId>/<file>", "primary_color": "#rrggbb" }`. Without a cover, the public page uses the brand color. |
| Logo and cover files | PNG, JPEG or WebP, up to **2 MB**, in the **public** `academy-branding` bucket. **No SVG** (a public SVG can carry script). |
| Visibility settings | **Public / hidden** (`visibility`) and **maintenance mode** (`maintenance_mode`). |

## How to read this document

- **Priority**: P0 blocks release, P1 must pass before launch, P2 is polish.
- **Status**: one of:
  - `Not run`: nobody has executed it.
  - `Not run (Auto)`: also covered by the automated suite (see below), but
    not yet executed by a human.
  - `Pass` / `Fail`: reserved for a real QA run by a human.

  Nothing is marked `Pass` that has not been executed as written.
- **Auto**: automated coverage lives in `tests/academy-validation.test.js`
  (field rules, logo checks, storage paths), `tests/academy-settings.test.js`
  (repository: scoping to the owner, error mapping, logo and cover
  replace/remove), `tests/academy-logo-canvas.test.js` (logo and cover editor
  placement math) and `tests/academy-public-page.test.js` (public page slug
  and hidden/preview rules). Run
  with `npm test`. Like the other suites these **mock Supabase**, so they never
  replace the manual run or the RLS checks against a real database.

## Actors and fixtures

| Name | Who |
|---|---|
| `NEW` | Signed in, onboarding complete, owns **no** academy |
| `INS-A` | Owns academy **A** (`url_slug = 'academy-a'`, visible, with a logo) |
| `INS-B` | Owns academy **B** (`url_slug = 'academy-b'`). A second, unrelated instructor |
| `LEG` | Owns an academy created from the Courses page before this feature (`url_slug` and `branding` are `NULL`) |
| `STU` | Enrolled in a published course of academy A |
| `STU-2` | Signed in, not enrolled in anything |
| `ANON` | Signed out (anon key only) |

Test images: `logo.png` (~50 KB), `logo.jpg`, `logo.webp`, `logo.svg`,
`logo.gif`, `big.png` (> 2 MB), and a `.pdf` renamed to `fake.png`. For the
cover: `cover.jpg` (a landscape photo, e.g. 1920×1080) and `cover.svg`.

## Preconditions that apply to every case

1. The migrations `20260924120000_academy_create_update.sql` and
   `20260924130000_academy_cover.sql` are applied to the database under test.
2. All accounts above exist and have completed onboarding (see
   `authenticationTestCases.md`).
3. For destructive runs use the **local** Supabase (`supabase start`), not the
   cloud project.
4. RLS-level cases are run with the **publishable (anon) key plus the actor's
   session**, never the service-role key, which bypasses RLS and makes every
   authorization case pass falsely.
5. Test accounts are disposable; never use a real student or instructor.

## Data model under test (for reference)

- `academies`: `id`, `instructor_id` (required, **unique**), `name` (required,
  2–80 chars after trimming), `description` (≤ 1000 chars), `url_slug` (unique,
  3–40 chars of `a-z`, `0-9`, `-`, no leading/trailing/double hyphen),
  `branding` (jsonb, see above), `visibility` (default `false` = hidden),
  `maintenance_mode` (default `false`), `created_at`.
- RLS: "instructors manage their own academies" (`FOR ALL`, `instructor_id =
  auth.uid()`), "public can view visible academies" (`visibility = true` or
  owner).
- Storage `academy-branding` is **public** for reading. Insert, update and
  delete are allowed only inside the owner's `<academyId>/` folder.

---

## 1. Create academy (FR03)

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| ACD-001 | Instructor with no academy sees the create form | `NEW` | Sidebar → **Academy** | Page title "Create your academy"; empty form; button "Create academy" | P0 | Not run (Auto) |
| ACD-002 | Signed-out visitor cannot reach the page | `ANON` | Open `/dashboard/academy` | Redirected to `/login?next=%2Fdashboard`; nothing created | P0 | Not run (Auto) |
| ACD-003 | Create with every field | `NEW` | Fill name, description, URL `my-academy`, pick a logo (`logo.png`) and a color, tick **Public**, leave maintenance off; Create | "Academy created" shows; page switches to "Academy settings" with all values and the logo; one `academies` row with `instructor_id = NEW`, `url_slug = 'my-academy'`, `branding = {primary_color, logo_path}`, `visibility = true`, `maintenance_mode = false` | P0 | Not run (Auto) |
| ACD-004 | Create with required fields only | `NEW` | Name + URL only; Create | Created. Hidden (`visibility = false`), maintenance off, `branding.primary_color` = the default color, no logo | P0 | Not run |
| ACD-005 | A second academy is refused | `INS-A` | (a) Open the page (b) bypassing the UI, `insert into academies (instructor_id, name) values (INS-A, 'Second')` | (a) The settings form, never a create form (b) Rejected: unique violation on `academies_instructor_id_key`; the app shows "You already have an academy" | P0 | Not run (Auto) |
| ACD-006 | Double-click Create | `NEW` | Click Create twice quickly | Exactly one academy exists; no error page | P0 | Not run |
| ACD-007 | New academy is usable for courses right away | `NEW` after ACD-003 | Open **Manage courses** | No "Create your academy first" card; "New course" is available and uses the new academy | P1 | Not run |
| ACD-008 | Sidebar highlights Academy | Any instructor | Open `/dashboard/academy` | "Academy" nav item is active (`aria-current="page"`) and no longer shows "Soon" | P2 | Not run |
| ACD-009 | Cannot create an academy owned by someone else | `NEW` session, bypass the UI | `insert into academies (instructor_id, name, url_slug) values (INS-B, 'X', 'x-academy')` | Rejected by RLS (`WITH CHECK instructor_id = auth.uid()`). The app never takes the owner from the request, it always uses the session user | P0 | Not run (Auto) |

## 2. Field validation (create and update)

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| ACD-010 | Name is required | `NEW` | Leave name empty, or `"   "`; submit | Inline error "Enter a name between 2 and 80 characters."; nothing saved | P0 | Not run (Auto) |
| ACD-011 | Name length limits | `NEW` | Try 1, 2, 80 and 81 characters | 2 and 80 accepted; 1 and 81 rejected with the inline error | P1 | Not run (Auto) |
| ACD-012 | Arabic name | Locale = ar | Name `أكاديمية النور` | Saved and displayed correctly, right-to-left | P1 | Not run (Auto) |
| ACD-013 | Description is optional, max 1000 | `NEW` | Empty description; then 1000; then 1001 characters | Empty saved as `NULL`; 1000 accepted; 1001 rejected (the textarea also stops at 1000) | P1 | Not run (Auto) |
| ACD-014 | URL is lower-cased | `NEW` | URL `  My-Academy ` | Saved as `my-academy` | P1 | Not run (Auto) |
| ACD-015 | URL already taken | `INS-A` exists with `academy-a` | As `NEW`, URL `academy-a` (or `ACADEMY-A`) | Inline error on the URL field: "This URL is already taken"; nothing saved; other typed values kept | P0 | Not run (Auto) |
| ACD-016 | URL with invalid characters | `NEW` | Try `my academy`, `my_academy`, `أكاديمية`, `café`, `a/b`, `../x` | Each rejected with the URL rule message | P0 | Not run (Auto) |
| ACD-017 | URL length limits | `NEW` | Try 2, 3, 40 and 41 characters | 3 and 40 accepted; 2 and 41 rejected | P1 | Not run (Auto) |
| ACD-018 | URL hyphen rules | `NEW` | Try `-abc`, `abc-`, `ab--c`, `ab-c` | Only `ab-c` accepted | P1 | Not run (Auto) |
| ACD-019 | Brand color format | `NEW`, bypass the UI | Submit `primaryColor` = `red`, `#fff`, `url(x)` via a crafted POST | Rejected; only `#rrggbb` accepted, stored lower-case | P1 | Not run (Auto) |
| ACD-020 | Visibility checkboxes | `NEW` | Create with **Public** ticked and maintenance unticked; then the reverse | Stored exactly as ticked; unticked = `false` | P0 | Not run (Auto) |
| ACD-021 | Database rejects bad values when the UI is bypassed | `INS-A` session | Directly `update academies set …` with: `name = 'a'`; `url_slug = 'Bad Slug'`; `description` of 1001 chars; `branding = '{"primary_color":"red"}'`; `branding = '{"logo_path":"<B.id>/x.png"}'` | Each rejected by a CHECK constraint (`23514`) | P0 | Not run |
| ACD-022 | A validation error keeps what was typed | `NEW` | Fill every field, make only the URL invalid; submit | Only the URL shows an error; name, description, color and toggles keep their values | P1 | Not run |
| ACD-023 | A validation error with a logo chosen | `NEW` | Pick `logo.png` and an invalid URL; submit | Nothing saved; the logo field says the logo wasn't uploaded and asks to choose it again (the browser clears file inputs) | P1 | Not run |

## 3. Update academy (FR04)

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| ACD-030 | Update needs a valid academy id | `INS-A`, bypass the UI | POST the update action with `academyId` missing or `nope` | "Please fix the highlighted fields"; nothing changes | P1 | Not run (Auto) |
| ACD-031 | Settings page shows only the caller's academy | `INS-A`, `INS-B` | Open the page as each | Each sees only their own academy's values | P0 | Not run (Auto) |
| ACD-032 | Cannot update another instructor's academy | `INS-B` session | (a) POST the update action with `academyId = A` (b) direct `update academies set name = 'x' where id = A` | (a) "This academy doesn't exist or isn't yours"; A unchanged (b) 0 rows affected | P0 | Not run (Auto) |
| ACD-033 | Edit every field | `INS-A` | Change name, description, URL, color, visibility, maintenance; Save | "Saved" appears; all values persist after reload | P0 | Not run (Auto) |
| ACD-034 | Academy created before this feature (no URL yet) | `LEG` | Open the page; Save without a URL; then add one | First save is refused with the URL error; after adding a URL it saves | P1 | Not run |
| ACD-035 | Change URL to one that is taken | `INS-A`, `INS-B` | As `INS-A`, set URL to `academy-b` | "This URL is already taken"; A keeps `academy-a` | P0 | Not run (Auto) |
| ACD-036 | Changing the color keeps the logo | `INS-A` with a logo | Change only the color; Save | New color saved; the same logo still shows | P1 | Not run (Auto) |
| ACD-037 | Hide and show the academy | `INS-A`, published course `C1` | Untick **Public**; Save. As `ANON` and `STU-2` open Explore. Tick it again | Hidden: A's courses disappear from Explore for others and the Courses page shows "Your academy is hidden"; `INS-A` still sees everything. Public again: courses reappear | P0 | Not run |
| ACD-038 | Maintenance mode | `INS-A`, `STU` enrolled in `C1`, `STU-2` not enrolled | Tick **Maintenance mode**; Save | Courses page shows the maintenance notice; `STU` keeps access to `C1`; `STU-2` cannot join any A course. Turning it off allows joining again | P0 | Not run |
| ACD-039 | Ownership cannot be transferred | `INS-A` session | `update academies set instructor_id = INS-B where id = A` | Rejected by RLS `WITH CHECK`; the app's update never sends `instructor_id` | P0 | Not run (Auto) |

## 4. Branding: logo and color

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| ACD-040 | Upload a logo when creating | `NEW` | Create with `logo.png` | Logo shows on the settings page; object stored at `academy-branding/<A.id>/<random>.png`; `branding.logo_path` points at it | P0 | Not run |
| ACD-041 | JPEG and WebP accepted | `INS-A` | Upload `logo.jpg`, then `logo.webp` | Both accepted and displayed | P1 | Not run (Auto) |
| ACD-042 | Other file types refused | `INS-A` | Choose `logo.svg`, then `logo.gif`; then `fake.png` (a PDF renamed) | SVG and GIF: inline error "The logo must be a PNG, JPG or WebP image"; nothing is saved. `fake.png`: **accepted**, because the browser reports it as `image/png` and Storage trusts that type; it is served as `image/png`, so it cannot run, it just shows as a broken image (known limitation) | P0 | Not run (Auto) |
| ACD-043 | Large source image, 2 MB limit on the saved logo | `INS-A` | Choose `big.png` (a 6 MB, 4000×4000 photo); Use this logo; Save | The editor opens it; the saved logo is a 512×512 PNG well under 2 MB, so it is accepted. The 2 MB limit applies to the uploaded file: if the editor is bypassed, the form shows "The logo must be smaller than 2 MB" and the bucket refuses the upload | P1 | Not run (Auto) |
| ACD-044 | A logo path outside the academy's folder is refused | `INS-A`, bypass the UI | Call the set-logo action with `<B.id>/x.png`, `<A.id>/../x.png`, `<A.id>/x.svg` | Refused ("invalid"); `branding` unchanged | P0 | Not run (Auto) |
| ACD-045 | Replacing the logo deletes the old file | `INS-A` with a logo | Upload a new logo; Save | New logo shown; the previous object is **gone** from `academy-branding/<A.id>/` | P1 | Not run (Auto) |
| ACD-046 | Remove the logo | `INS-A` with a logo | Tick "Remove the current logo"; Save | No logo shown; `logo_path` removed from `branding` (color kept); the file is deleted from the bucket | P1 | Not run (Auto) |
| ACD-047 | Cannot upload into another academy's folder | `INS-B` session | `storage.from('academy-branding').upload('<A.id>/evil.png', file)` | Refused by Storage RLS | P0 | Not run |
| ACD-048 | Cannot overwrite or delete another academy's logo | `INS-B` session | Update, then remove, A's logo object | Both refused; A's logo still loads | P0 | Not run |
| ACD-049 | Logo upload fails after the academy saved | `INS-A`; block `*.supabase.co/storage` in DevTools | Change the name and pick a logo; Save | Name change is saved; a warning says the logo couldn't be uploaded; the old logo is still shown; no half-recorded logo | P1 | Not run |
| ACD-050 | Logos are publicly viewable | Logo uploaded for A | As `ANON`, open the logo's public URL | Image loads (bucket is public for reading only) | P2 | Not run |
| ACD-051 | Default brand color | `NEW` | Open the create form | Color picker starts at SANAD's primary green (`#12543e`) | P2 | Not run |

### 4a. Logo editor (canvas)

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| ACD-052 | Dropping a logo opens the editor | `INS-A` | Drag `logo.png` onto the drop zone | Drop zone highlights while dragging; the "Adjust your logo" editor opens with the whole logo fitted and centered on a checkered background | P0 | Not run |
| ACD-053 | Choosing a logo opens the editor | `INS-A` | Click the drop zone; pick `logo.jpg` | Same editor opens | P1 | Not run |
| ACD-054 | Resize the logo | Editor open | Move the slider; press the + / − buttons | Logo grows/shrinks around the center; percentage shows 20 %–300 %; buttons disable at the limits | P0 | Not run (Auto: math) |
| ACD-055 | Move the logo | Editor open | Drag the logo with mouse / finger; focus the canvas and press arrow keys | Logo follows the pointer (page does not scroll on touch); arrow keys move it | P1 | Not run (Auto: math) |
| ACD-056 | Result matches the preview | Editor open, zoom 150 %, moved to one corner | Use this logo; Save; open the logo's public URL | Saved file is a 512×512 PNG that looks exactly like the preview; transparent areas stay transparent | P0 | Not run |
| ACD-057 | Cancel the editor | Editor open | Press Cancel, then repeat with Esc | Editor closes; no new logo is selected; the current logo is unchanged; picking the same file again reopens the editor | P1 | Not run |
| ACD-058 | Adjust again / remove selection | A logo was applied but not saved | Press Adjust; change size; apply. Then press Remove selection | Adjust reopens the editor on the original image; Remove selection clears the new logo and shows the current one again | P2 | Not run |
| ACD-059 | Unsupported or broken image | `INS-A` | Drop `logo.svg`; then drop `broken.png` (a corrupted file) | SVG: inline error "The logo must be a PNG, JPG or WebP image" and the editor does not open. Broken: editor shows "This image couldn't be opened" and Use this logo is disabled | P1 | Not run |

### 4b. Public academy page (`/a/<slug>`)

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| ACD-080 | Visible academy, signed out | Academy A visible, has a logo, a color and 1 published + 1 draft course | `ANON` opens `/a/academy-a` | Page shows A's logo, name, description and a band in A's brand color; only the **published** course is listed; the draft is not | P0 | Not run |
| ACD-081 | Visible academy, signed in | Same as ACD-080 | `STU-2` opens `/a/academy-a` | Same page as ACD-080 | P1 | Not run |
| ACD-082 | Hidden academy is 404 for others | Academy A hidden | `ANON` and `INS-B` open `/a/academy-a` | "Academy not found" page (same as an unknown slug); no academy data in the page source | P0 | Not run (Auto: rule) |
| ACD-083 | Owner previews a hidden academy | Academy A hidden | `INS-A` opens `/a/academy-a` | Page renders with the banner "Only you can see this page" and a link to Academy settings; page has `noindex` | P0 | Not run (Auto: rule) |
| ACD-084 | Owner's drafts stay off the page | Academy A visible with a draft course | `INS-A` opens `/a/academy-a` | Draft course is **not** listed, even for the owner | P1 | Not run |
| ACD-085 | Maintenance mode | Academy A visible, maintenance on | `ANON` opens `/a/academy-a` | Maintenance banner shown; published courses still listed; opening a course and trying to join is blocked | P1 | Not run |
| ACD-086 | Unknown or malformed slug | — | Open `/a/does-not-exist`, `/a/Academy-A`, `/a/ab`, `/a/a--b` | "Academy not found" page with a Back to home button; no database query for malformed slugs | P1 | Not run (Auto: slug format) |
| ACD-087 | Course card link | ACD-080 | `ANON` clicks a course card | Sent to sign in, then back to the course page | P1 | Not run |
| ACD-088 | No logo / no color | `LEG`'s academy after a slug is set, no logo or color | Open its page | First letter of the name shown instead of a logo; band uses SANAD's green | P2 | Not run |
| ACD-089 | "View public page" link | `INS-A` on `/dashboard/academy` | Change the slug field without saving; click View public page. Save, click again | Before saving: opens the **old** (saved) address. After saving: opens the new one. Link opens in a new tab | P1 | Not run |
| ACD-090 | Arabic and mobile | Arabic UI, 375 px wide | Open `/a/academy-a` | Right-to-left layout; name and description wrap; cards stack in one column; no horizontal scroll | P1 | Not run |

### 4c. Cover banner

Requires migration `20260924130000_academy_cover.sql` (adds the `cover_path` rule to the branding CHECK).

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| ACD-091 | Upload a cover | `INS-A`, no cover yet | In Branding → Cover banner, drop `cover.jpg` (landscape photo); in the editor click Use this cover; Save | Editor opens with a wide 4:1 frame filled by the image; after saving, `/a/academy-a` shows the image across the top instead of the color band; `branding.cover_path` = `<academyId>/<file>.jpg` | P0 | Not run (Auto: repository) |
| ACD-092 | Position the cover | ACD-091 editor open | Drag the image up/down/sideways as far as possible; zoom in to 300% then back to 100%; use the arrow keys | The image always fills the frame (no empty edge at any point); the saved banner shows exactly the part that was in the frame | P0 | Not run (Auto: placement math) |
| ACD-093 | Replace the cover | ACD-091 done | Drop another image, Use this cover, Save | New cover shown; the old file is deleted from the bucket; the logo and color are unchanged | P1 | Not run (Auto: repository) |
| ACD-094 | Remove the cover | ACD-091 done | Tick "Remove the current cover", Save | Page shows the brand-color band again; `cover_path` removed; file deleted; logo unchanged | P1 | Not run (Auto: repository) |
| ACD-095 | Wrong type / too big | `INS-A` | Drop `cover.svg`; then submit a 3 MB image without the editor (e.g. via devtools) | SVG: "The cover must be a PNG, JPG or WebP image", editor does not open. 3 MB: "The cover must be smaller than 2 MB", nothing saved. If a valid logo was also chosen, the logo field says "Nothing was saved… choose it again" (it is not silently dropped) | P1 | Not run |
| ACD-096 | Path outside own folder | `INS-B` signed in | Call the set-cover action / update `branding.cover_path` directly with a path in academy A's folder | Rejected (`invalid` in the app; CHECK `academies_branding_shape` in the database) | P0 | Not run (Auto: app side) |
| ACD-097 | Cover + logo on the page | Academy with cover and logo | Open `/a/academy-a` at 1280 px and 375 px | Logo tile overlaps the bottom of the cover and is drawn **on top** of it; name and description are below the cover, never on it | P1 | Not run |

## 5. Arabic, mobile, accessibility

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| ACD-060 | Arabic page | Locale = ar | Open the page, trigger every error | Every label, hint, error and button is in Arabic; layout is RTL; the URL field and address preview stay LTR | P1 | Not run |
| ACD-061 | Mobile layout | 375 px wide | Open the page; fill and save | No horizontal scrolling; long URLs wrap; buttons reachable | P1 | Not run |
| ACD-062 | Keyboard and screen reader | Keyboard only / NVDA or VoiceOver | Tab through the form; submit with errors | Every field has a label; the page-level error is announced (`role="alert"`); invalid fields are `aria-invalid` and point to their message; "Saved" is announced (`role="status"`) | P1 | Not run |

## 6. Edge cases

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| ACD-070 | Session ends while editing | `INS-A`; sign out in another tab | Save in the first tab | "Your session has ended. Sign in again to continue."; nothing saved | P1 | Not run |
| ACD-071 | Two instructors claim the same URL at the same moment | `NEW` and another new account | Both submit URL `race-academy` together | One succeeds; the other gets "This URL is already taken" | P2 | Not run |
| ACD-072 | Script in text fields | `INS-A` | Name/description `<script>alert(1)</script>` | Shown as plain text everywhere; nothing executes | P0 | Not run |
| ACD-073 | Two tabs editing the academy | `INS-A`, two tabs | Save in tab 1, then different values in tab 2 | Last save wins; no crash; the logo and cover are not lost | P2 | Not run |

## Defects found while building this feature

| ID | Defect | Fix |
|---|---|---|
| D-A1 | The original Storage policy "instructors upload their own academy branding" compared `storage.foldername(a.name)`, the **academy's name**, instead of the object's path, so **no logo upload could ever succeed**. Seen in manual testing on 2026-09-24 before the migration was applied: "Your academy was saved, but the logo couldn't be uploaded." | Replaced in the migration with `storage.foldername(objects.name)[1] = academy id` for the owner. Covered by ACD-040 / ACD-047. |
| D-A2 | There were no update or delete policies on `academy-branding`, so an instructor could never replace or remove their logo. | Added in the migration, scoped to the owner's folder. Covered by ACD-045, ACD-046, ACD-048. |
| D-A3 | The `academy-branding` bucket had no size or type limit (any file, up to the 50 MB project limit, including SVG in a public bucket). | Bucket limited to PNG/JPEG/WebP and 2 MB. Covered by ACD-042, ACD-043. |
| D-A4 | Nothing stopped an instructor from owning several academies, or saving an empty/invalid name, slug or color directly. | Unique `instructor_id` + CHECK constraints in the migration. Covered by ACD-005, ACD-021. |

## Open decisions (not defects, need a team answer)

1. **Changing the URL.** The public page is now at `/a/<slug>`. Changing the
   slug breaks old links to it. Should old slugs redirect?
2. **Reserved URLs.** No words are reserved (e.g. `admin`, `sanad`). Needed
   now that the public page exists?
3. **Courses-page shortcut.** The "Create your academy first" card on
   **Manage courses** still creates an academy with just a name (no URL,
   branding). Keep it as a quick start, or send instructors to
   `/dashboard/academy` instead?
4. **Deleting an academy** is not part of FR03/FR04 and is not built.

## Coverage summary

| Area | Cases | Automated |
|---|---|---|
| Create (FR03) | ACD-001 – ACD-009 | 5 |
| Field validation | ACD-010 – ACD-023 | 11 |
| Update (FR04) | ACD-030 – ACD-039 | 7 |
| Branding / logo | ACD-040 – ACD-051 | 6 |
| Logo editor | ACD-052 – ACD-059 | 2 (placement math) |
| Public page | ACD-080 – ACD-090 | 3 (slug format, hidden/preview rule) |
| Cover banner | ACD-091 – ACD-097 | 10 (repository set/remove, placement math) |
| Arabic, mobile, a11y | ACD-060 – ACD-062 | 0 |
| Edge cases | ACD-070 – ACD-073 | 0 |
