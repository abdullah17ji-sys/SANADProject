# SANAD — Courses & Course Materials QA Test Plan

Manual test plan for **Courses CRUD** and **Course Material CRUD** on the
instructor side (Week 2 sprint), together with the **authorization matrix** that
the authentication plan explicitly deferred to "the academy/course test plan".

Scope covers the `courses` and `course_materials` tables, the `course-materials`
Storage bucket, and the RLS policies that guard them. It covers enrollment
behaviour only where it affects who can see a course or its materials.

> **State of the feature when this plan was written (2026-09-23):** the Courses
> UI has **not been built yet**. The sidebar entry `/dashboard/courses` exists but
> is disabled. UI cases therefore describe the behaviour the page is expected to
> have, and every UI case is `Not run`. The database and RLS layer **does** exist,
> and the cases for that layer were executed against the live project (see
> "Status" below).

## How to read this document

- **Priority**: P0 blocks release, P1 must pass before launch, P2 is polish.
- **Status**: one of:
  - `Not run`: nobody has executed it.
  - `Verified in dev`: the stated result was **actually observed** during
    development. For this plan that means it was run directly against the
    live Supabase database. Each run impersonated a signed-in user
    (`set role authenticated` plus a JWT `sub` claim, so `auth.uid()` and RLS
    behave exactly as they would for a real session) inside a transaction
    that was **rolled back**, so no test data remained. This is not a QA
    sign-off, and it does not exercise the UI.
  - `Verified in dev — FAILS (D-n)`: the case was run and the database
    **does not** behave as expected. The linked defect is in
    "Defects found while writing this plan".
  - `Pass` / `Fail`: reserved for a real QA run by a human.

  Nothing is marked `Pass` that has not been executed as written.
- **Auto**: no automated tests exist for courses yet. When they are added
  under `tests/`, mark the matching cases `(Auto)` the same way the
  auth plan does.

## Actors and fixtures

| Name | Who |
|---|---|
| `INS-A` | Owns academy **A** (visible) and academy **A-H** (hidden, `visibility = false`) |
| `INS-B` | Owns academy **B**. A second, unrelated instructor |
| `STU` | Enrolled in course `C1` (in academy A) |
| `STU-2` | Signed in, **not** enrolled in anything |
| `ANON` | Signed out (anon key only) |

`C1` is a course in academy A with at least two materials. `C-H` is a course
in hidden academy A-H. `C-PAID` is a course in academy A with `price > 0`.

## Preconditions that apply to every case

1. All accounts above exist and have completed onboarding (see the auth plan).
2. `.env.local` points at the project under test. For destructive runs use the
   **local** Supabase (`supabase start`), not the cloud project.
3. The local schema is current (`supabase db pull` done after the last cloud
   change).
4. RLS-level cases are run with the **publishable (anon) key plus the actor's
   session**, never the service-role key, which bypasses RLS and makes
   every authorization case pass falsely.
5. Test accounts are disposable; never use a real student or instructor.

## Data model under test (for reference)

- `courses`: `academy_id` (required), `instructor_id` (required), `title`
  (required), `description`, `category`, `price` (default `0`; display only, SANAD has no payments), `status` ∈ {`draft`, `published`,
  `archived`} (default `draft`), `created_at`.
- `course_materials`: `course_id` (required), `type` ∈ {`pdf`, `video`,
  `image`}, `file_url` (required), `order` (default `0`),
  `extracted_content` (AI-filled), `created_at`.
- Storage bucket `course-materials` is **private**. Files live under
  `<course_id>/…`. RLS on the bucket keys off that first folder name.
- A course with enrolled students **cannot be deleted**, only archived. When a
  course with no students is deleted, the delete cascades to: materials, enrollments, quizzes, progress,
  chat messages, study plans, flashcards, live sessions, surveys, certificate
  templates, **and issued certificates**. Deleting a material cascades to its
  RAG embeddings.

---

## 1. Create course

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-001 | Create a course with all fields | `INS-A` signed in | 1. `/dashboard/courses` 2. New course 3. Fill title, description, category, price 4. Save | Course appears in the list; one `courses` row with `academy_id` = A and `instructor_id` = `INS-A` | P0 | Not run |
| CRS-002 | Create with required fields only | `INS-A` | Enter title only; save | Saved; `price` = 0; description/category empty | P0 | Not run |
| CRS-003 | Title is required | `INS-A` | Leave title empty; save | Inline error; no request sent; no row created | P0 | Not run |
| CRS-004 | Whitespace-only title rejected | `INS-A` | Title = `"   "` | Rejected like an empty title | P1 | Not run |
| CRS-005 | Database rejects an empty title | `INS-A` session, bypass the UI | Insert `title = ''` directly via the client | Rejected by the database | P1 | Verified in dev |
| CRS-006 | Negative price rejected in UI | `INS-A` | Price = `-50` | Inline error; not saved | P1 | Not run |
| CRS-007 | Database rejects a negative price | `INS-A` session, bypass the UI | Insert `price = -50` directly | Rejected by the database | P1 | Verified in dev |
| CRS-008 | Non-numeric price | `INS-A` | Price = `abc` | Inline error; not saved | P1 | Not run |
| CRS-009 | Decimal price | `INS-A` | Price = `99.50` | Saved and displayed as `99.50` (SAR) | P2 | Not run |
| CRS-010 | Arabic title and description | Locale = ar | Create with Arabic text | Stored and displayed correctly, RTL | P1 | Not run |
| CRS-011 | Very long title | `INS-A` | Paste 500 characters | Either a clear max-length error or safe truncation; no server error; layout not broken | P2 | Not run |
| CRS-012 | Double-click Save | `INS-A` | Click Save twice rapidly | Exactly one course created | P0 | Not run |
| CRS-013 | Instructor with several academies picks the right one | `INS-A` with A and A-H | Create a course while working in A-H | Row's `academy_id` = A-H, not A | P0 | Not run |
| CRS-014 | Account with no academy cannot reach course creation | `STU-2` | Visit `/dashboard/courses` | Prompted to create an academy first; no course form | P1 | Not run |
| CRS-015 | New course starts as a draft | `INS-A` | Create course in A; view as `ANON` and as `INS-B` | Row has `status = draft`; nobody but `INS-A` can see it until it is published (see section 13) | P0 | Verified in dev |

## 2. Read / list courses (instructor view)

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-016 | Instructor sees their own courses | `INS-A` with ≥2 courses | Open `/dashboard/courses` | All of A's courses are listed | P0 | Not run |
| CRS-017 | Instructor does not see another instructor's courses in their dashboard | `INS-A`, `INS-B` both have courses | Open dashboard as `INS-A` | Only A's courses. The page must filter on `instructor_id`/academy and not rely on RLS here, because RLS **also** returns public courses from other visible academies | P0 | Not run |
| CRS-018 | Empty state | New instructor, zero courses | Open the page | Friendly empty state with a "Create course" action | P2 | Not run |
| CRS-019 | Course detail page | `INS-A` | Open `C1` | Title, description, category, price and material list shown | P1 | Not run |
| CRS-020 | Instructor sees enrollments of their own course | `STU` enrolled in `C1` | As `INS-A`, query enrollments of `C1` | `STU`'s enrollment is returned | P1 | Verified in dev |
| CRS-021 | Owner sees own course in a hidden academy | `C-H` exists | As `INS-A`, select `C-H` | Returned | P0 | Not run |
| CRS-022 | Sort order is stable | `INS-A` with many courses | Reload several times | Same order every time (e.g. newest first) | P2 | Not run |

## 3. Update course

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-023 | Edit title and description | `INS-A`, `C1` | Edit; save | Changes persist after reload | P0 | Not run |
| CRS-024 | Edit price | `INS-A`, `C1` | Change price; save | New price shown to students on next view | P1 | Not run |
| CRS-025 | Clearing the title is rejected | `INS-A`, `C1` | Delete the title; save | Inline error; old title kept | P0 | Not run |
| CRS-026 | Cancel discards changes | `INS-A`, `C1` | Edit, then Cancel | No change saved | P2 | Not run |
| CRS-027 | Two tabs editing the same course | `INS-A`, two tabs | Save in tab 1, then in tab 2 | Last write wins or a conflict warning appears; no crash; no corrupted row | P2 | Not run |
| CRS-028 | Course cannot be moved into another instructor's academy | `INS-A`, `C1` | Update `C1.academy_id` to B via the client | Rejected by RLS | P0 | Verified in dev |
| CRS-029 | Ownership cannot be reassigned by another instructor | `INS-B` session | `update courses set instructor_id = INS-B where id = C1` | 0 rows affected | P0 | Verified in dev |

## 4. Delete course

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-030 | Delete requires confirmation | `INS-A`, `C1` | Click Delete | Confirmation dialog naming the course; nothing deleted until confirmed | P0 | Not run |
| CRS-031 | Delete an empty course | `INS-A`, course with no materials or students | Delete; confirm | Row removed; disappears from the list | P0 | Not run |
| CRS-032 | Delete cascades to materials and embeddings | `C1` with materials and RAG embeddings | Delete `C1` | No `course_materials` or `document_embeddings` rows remain for it | P0 | Not run |
| CRS-033 | Delete removes the files in Storage | `C1` with uploaded files | Delete `C1`; inspect bucket folder `<C1.id>/` | Folder is empty. **Database cascade does not touch Storage**: the app must delete files itself | P1 | Not run (expected to FAIL until D-2 is fixed) |
| CRS-034 | Delete a course that has enrolled students | `STU` enrolled in `C1` | Attempt delete | Delete is refused (0 rows); the UI offers **Archive** instead and explains why | P0 | Verified in dev |
| CRS-035 | Delete a course that has issued certificates | A certificate issued for `C1` | Attempt delete | Certificates remain verifiable (see D-7) | P0 | Not run |
| CRS-036 | Delete a course containing a material published from AI Studio | Studio project with `published_material_id` pointing at a `C1` material | Delete `C1` | Course is deleted; the studio project survives with the link cleared | P0 | Verified in dev |
| CRS-037 | Another instructor cannot delete | `INS-B` session | `delete from courses where id = C1` | 0 rows affected | P0 | Verified in dev |
| CRS-038 | Deleted course's URL | Course deleted | Open its old URL | Clean 404 / "not found" page, not a crash | P1 | Not run |

## 5. Upload course material (create)

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-039 | Upload a PDF | `INS-A`, `C1` | Upload a small PDF | File stored under `<C1.id>/…`; `course_materials` row with `type = pdf` and matching `file_url` | P0 | Not run |
| CRS-040 | Upload a video | `INS-A`, `C1` | Upload an MP4 | Stored; `type = video` | P0 | Not run |
| CRS-041 | Upload an image | `INS-A`, `C1` | Upload a PNG/JPG | Stored; `type = image` | P1 | Not run |
| CRS-042 | Unsupported file type rejected | `INS-A` | Upload `.exe` / `.zip` | Rejected before upload with a clear message (bucket has **no** MIME restriction, so the app must enforce it; see Open decisions) | P0 | Not run |
| CRS-043 | Type is detected from content, not only from the extension | `INS-A` | Rename `evil.exe` to `notes.pdf`; upload | Rejected, or stored but never served as executable | P1 | Not run |
| CRS-044 | Large file | `INS-A` | Upload a file above the size limit | Clear size error; no partial row. (Bucket has no own limit; project-wide limit applies) | P1 | Not run |
| CRS-045 | Upload progress and cancel | `INS-A`, large video | Start upload, then cancel | Progress visible; cancel leaves no row and no orphan file | P2 | Not run |
| CRS-046 | Network drops mid-upload | Throttle then go offline | Upload | Clear failure; no `course_materials` row pointing at a missing file | P1 | Not run |
| CRS-047 | Row is only created after the upload succeeds | Force the Storage upload to fail | Upload | No `course_materials` row is created | P0 | Not run |
| CRS-048 | Arabic file name | `INS-A` | Upload `ملخص.pdf` | Upload succeeds; name displays correctly | P1 | Not run |
| CRS-049 | Same file uploaded twice | `INS-A` | Upload the same PDF twice | Two separate materials, or a clear duplicate warning; the second upload must not silently overwrite the first file | P2 | Not run |
| CRS-050 | New material gets the next order position | `C1` has 2 materials | Upload a third | Appears last (`order` = 2 or max + 1) | P1 | Not run |
| CRS-051 | AI content extraction runs | `INS-A`, PDF uploaded | Wait for processing | `extracted_content` populated and embeddings created (only once the AI pipeline exists) | P1 | Not run |
| CRS-052 | Another instructor cannot add materials | `INS-B` session | Insert a `course_materials` row with `course_id = C1` | Rejected by RLS | P0 | Verified in dev |
| CRS-053 | Another instructor cannot upload files into the course's folder | `INS-B` session | Upload to `course-materials/<C1.id>/x.pdf` | Rejected by Storage RLS | P0 | Not run |

## 6. View / list materials

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-054 | Owner sees all materials in order | `INS-A`, `C1` | Open `C1` | All materials listed by `order` | P0 | Not run |
| CRS-055 | Enrolled student sees materials | `STU` | Select materials of `C1` | Returned | P0 | Verified in dev |
| CRS-056 | Non-enrolled student cannot see materials | `STU-2` | Select materials of `C1` | 0 rows | P0 | Verified in dev |
| CRS-057 | Signed-out visitor cannot see materials | `ANON` | Select any `course_materials` | 0 rows | P0 | Verified in dev |
| CRS-058 | Other instructor cannot see materials | `INS-B` | Select materials of `C1` | 0 rows | P0 | Verified in dev |
| CRS-059 | Enrolled student can open the file | `STU` | Open a PDF from `C1` | File loads via a signed URL | P0 | Not run |
| CRS-060 | Non-enrolled student cannot open the file even with its path | `STU-2` | Request `course-materials/<C1.id>/file.pdf` directly | Denied | P0 | Not run |
| CRS-061 | Signed URLs expire | `STU` | Copy a signed URL; open it after its expiry | Denied | P1 | Not run |
| CRS-062 | Video streams without full download | `STU`, video material | Play and seek | Seeking works | P2 | Not run |

## 7. Update / reorder / replace materials

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-063 | Reorder materials | `INS-A`, `C1` with 3 materials | Drag item 3 to top; save | New order persists after reload and is what students see | P1 | Not run |
| CRS-064 | Replace a material's file | `INS-A` | Replace the PDF of one material | New file served; old file removed from Storage; `extracted_content` and embeddings refreshed | P1 | Not run (expected to FAIL until D-2 is fixed) |
| CRS-065 | Student cannot edit materials | `STU` session | `update course_materials set file_url = …` | 0 rows affected | P0 | Verified in dev |
| CRS-066 | Material cannot be moved to a course the instructor doesn't own | `INS-A` session | Set a material's `course_id` to a course not owned by `INS-A` | Rejected by RLS | P0 | Verified in dev |

## 8. Delete materials

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-067 | Delete requires confirmation | `INS-A` | Click delete on a material | Confirmation dialog; nothing deleted until confirmed | P1 | Not run |
| CRS-068 | Delete removes row, embeddings and file | `INS-A`, material with embeddings | Delete; confirm | Row gone; `document_embeddings` gone (cascade); file removed from bucket | P0 | Not run (expected to FAIL until D-2 is fixed) |
| CRS-069 | Orphan file is not readable after deletion | Material deleted, file left behind | As `STU`, request the old path | Denied or 404 | P1 | Not run |
| CRS-070 | Delete a material published from AI Studio | Studio project links to the material | Delete it | Deleted; the studio project keeps working with its link cleared | P0 | Verified in dev |
| CRS-071 | Delete a material published from a live session recording | Live session links to the material | Delete it | Same as CRS-070 | P0 | Verified in dev |
| CRS-072 | Remaining materials keep a sensible order | 3 materials; delete the middle one | Reload | Order has no visual gap or duplicate positions | P2 | Not run |
| CRS-073 | Student progress referencing a deleted material | `STU` completed the material | Delete it | Progress/completion % recalculates; no crash on the student dashboard | P1 | Not run |

## 9. Authorization matrix: instructor vs instructor

This is the matrix the auth plan deferred here. Authority comes from **owning
the academy / course row**, never from `profiles.role`.

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-074 | Create a course inside someone else's academy | `INS-B` session | Insert course with `academy_id = A`, `instructor_id = INS-B` | **Rejected**: B does not own academy A | P0 | Verified in dev |
| CRS-075 | Create a course impersonating another instructor | `INS-B` session | Insert course with `instructor_id = INS-A` | Rejected | P0 | Verified in dev |
| CRS-076 | Update another instructor's course | `INS-B` session | Update `C1.title` | 0 rows affected | P0 | Verified in dev |
| CRS-077 | Delete another instructor's course | `INS-B` session | Delete `C1` | 0 rows affected | P0 | Verified in dev |
| CRS-078 | See another instructor's hidden-academy course | `INS-B` session | Select `C-H` | 0 rows | P0 | Verified in dev |
| CRS-079 | `profiles.role` grants nothing | Set `STU-2`'s `profiles.role = 'instructor'` | Try to edit `C1` | Still rejected: role is not an authority | P0 | Not run |
| CRS-080 | Same account is instructor and student | `INS-B` enrolled in `C1` | As `INS-B`: view `C1` materials, try to edit them | Can view (enrolled); cannot edit | P0 | Not run |
| CRS-081 | URL tampering in the dashboard | `INS-B` signed in | Open `/dashboard/courses/<C1.id>/edit` | "Not found" or "No access"; no edit form with A's data | P0 | Not run |
| CRS-082 | Server Actions re-check ownership | `INS-B` | POST the update-course Server Action directly with `C1`'s id | Rejected. The action must not trust the course id from the client | P0 | Not run |

## 10. Authorization: students and public visibility

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-083 | Public sees courses of visible academies | `ANON` | Select courses | `C1` returned; `C-H` not returned | P0 | Verified in dev |
| CRS-084 | Student cannot create a course without owning an academy | `STU-2` session | Insert a course with some academy's id | Rejected | P0 | Not run |
| CRS-085 | ~~Student cannot self-enroll into a paid course without paying~~ | — | — | **Withdrawn**: the team decided SANAD has no payments; every course is free to enroll (D-3) | — | Withdrawn |
| CRS-086 | Student cannot enroll into a course in a hidden academy | `STU-2` session | Insert enrollment for `C-H` | Rejected | P1 | Verified in dev |
| CRS-087 | Student cannot mark their own enrollment as done | `STU` session | `update enrollments set status = 'done'` | Rejected. Status should be set by the system | P1 | Verified in dev — FAILS (D-5) |
| CRS-088 | Duplicate enrollment prevented | `STU` already in `C1` | Enroll again | Rejected by `UNIQUE(student_id, course_id)` | P1 | Verified in dev |
| CRS-089 | Academy made hidden after students enrolled | `STU` in `C1`; set A to hidden | As `STU`, open `C1` and its materials | `STU` keeps access to the course and its materials; new students can't find or enroll in it | P1 | Not run |
| CRS-090 | Academy in maintenance mode | Set `maintenance_mode = true` on A | Browse and enroll as `STU-2` | Behaviour undefined; see Open decisions | P1 | Not run |

## 11. Arabic, mobile, accessibility

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-091 | Arabic UI end-to-end | Locale = ar | Create, edit, upload, delete | All strings Arabic; RTL layout; no untranslated keys | P1 | Not run |
| CRS-092 | Price and numbers in RTL | Locale = ar | View a priced course | Price and currency render correctly, not mirrored | P1 | Not run |
| CRS-093 | Mobile layout | 375px viewport | Walk the full course flow | No horizontal scroll; tables/cards usable; tap targets ≥44px | P1 | Not run |
| CRS-094 | Mobile file upload | iOS/Android | Upload from camera roll / files | Works | P1 | Not run |
| CRS-095 | Keyboard-only | — | Create, edit, delete with Tab/Enter only | Fully operable, including the delete dialog | P1 | Not run |
| CRS-096 | Reorder without a mouse | Keyboard / screen reader | Reorder materials | Possible with keyboard (move up/down buttons or equivalent) | P2 | Not run |
| CRS-097 | Errors announced | Screen reader | Trigger a validation error | Announced via `role="alert"` / `aria-live` | P1 | Not run |
| CRS-098 | Dark mode | Toggle dark | Walk the flow | All text and dialogs readable | P2 | Not run |

## 12. Edge cases

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-099 | Session expires mid-edit | Signed in; let the session expire | Save | Redirected to sign in; edits not silently lost | P1 | Not run |
| CRS-100 | Course deleted in another tab | Two tabs | Delete in tab 1; save edit in tab 2 | Clear "course no longer exists" message | P2 | Not run |
| CRS-101 | Academy deleted | `INS-A` deletes academy A | Check courses | All A's courses gone (cascade); consider D-7 first | P1 | Not run |
| CRS-102 | Instructor account deleted | Delete `INS-A` | Check academies/courses | Cascaded away; students see a clean state, not errors | P2 | Not run |
| CRS-103 | HTML / script in text fields | `INS-A` | Title = `<script>alert(1)</script>` | Rendered as text, never executed | P0 | Not run |
| CRS-104 | Emoji in title | `INS-A` | Title with emoji | Stored and shown correctly | P2 | Not run |

## 13. Course status: draft, published, archived

| ID | Scenario | Preconditions | Steps | Expected Result | Priority | Status |
|---|---|---|---|---|---|---|
| CRS-105 | New course defaults to draft | `INS-A` | Create a course without choosing a status | `status = draft` | P0 | Verified in dev |
| CRS-106 | Owner sees drafts | `INS-A`, a draft course | List own courses | Draft is listed, clearly labelled "Draft" | P0 | Verified in dev |
| CRS-107 | Draft is invisible to others | Draft course in visible academy A | Select it as `INS-B`, `STU-2` and `ANON` | 0 rows for all three | P0 | Verified in dev |
| CRS-108 | Cannot enroll in a draft | `STU-2` | Insert enrollment for the draft | Rejected by RLS | P0 | Verified in dev |
| CRS-109 | Publish makes it visible | `INS-A` | Set `status = published` | Visible to other users; enrollment allowed | P0 | Verified in dev |
| CRS-110 | Published course in a hidden academy stays hidden | Published course in A-H | Select / enroll as `STU-2` | Not visible; enrollment rejected | P0 | Verified in dev |
| CRS-111 | Archive a course with students | `STU` enrolled | `INS-A` sets `status = archived` | Succeeds | P0 | Verified in dev |
| CRS-112 | Enrolled student keeps access after archive | CRS-111 done | As `STU`, open the course and its materials | Both still visible | P0 | Verified in dev |
| CRS-113 | Archived course hidden from new students | CRS-111 done | As `STU-2`, list courses; try to enroll | Not listed; enrollment rejected | P0 | Verified in dev |
| CRS-114 | Delete blocked once students exist | `STU` enrolled | `INS-A` deletes the course | 0 rows affected; course intact | P0 | Verified in dev |
| CRS-115 | Delete still works for a course with no students | Course with no enrollments | `INS-A` deletes it | Deleted | P1 | Verified in dev |
| CRS-116 | Only the owner can change status | `INS-B` session | Update status of A's course | 0 rows affected | P0 | Verified in dev |
| CRS-117 | Publish / Archive buttons in the UI | `INS-A` | Use the course page controls | Status changes; label updates; confirmation before archive | P1 | Not run |
| CRS-118 | Delete button explains archive | `INS-A`, course with students | Click Delete | Explains that courses with students can only be archived and offers Archive | P1 | Not run |
| CRS-119 | Publishing an empty course | Draft with no materials | Click Publish | Warns that the course has no materials (allowed or blocked per team choice) | P2 | Not run |

---

## Defects found while writing this plan

**Fixed / closed:** D-1 and D-8 (migration `fix_course_academy_ownership_and_material_fks`),
then D-4, D-6 and D-7 (migration `course_status_draft_published_archived` plus two
follow-ups that fixed a policy recursion it introduced). D-3 was closed by team decision (no payments),
all on 2026-09-23. The affected cases (CRS-028, 036, 070, 071, 074) were re-run
afterwards and now behave as expected, and an instructor can still create and
edit courses in their own academy. The remaining defects are open.

Each was reproduced against the live database in a rolled-back transaction as
described under "Status". Defects D-1 to D-6 and D-8 were observed directly.
D-2 was confirmed by reading the bucket's policies, and D-7 by reading the
foreign keys.

| ID | Defect | Impact | Suggested fix | Severity |
|---|---|---|---|---|
| D-1 ✅ **Fixed 2026-09-23** | The `courses` insert/update policy only checks `instructor_id = auth.uid()`. It never checks that the caller **owns the academy**. Any signed-in user can create a course inside another instructor's academy, and an instructor can move their own course into someone else's academy. | Anyone can inject courses into someone else's public academy. This is exactly what the comment in `academy-repository.js` warns about, and the database does not enforce it. | Add `AND EXISTS (select 1 from academies a where a.id = academy_id and a.instructor_id = auth.uid())` to the policy's `WITH CHECK`. | **P0** |
| D-2 | The `course-materials` bucket has SELECT and INSERT policies but **no UPDATE or DELETE policy**. | Instructors cannot delete or replace files. Deleting a material or course leaves orphan files, and enrolled students can still read them. | Add owner-only UPDATE and DELETE policies mirroring the INSERT one. | P1 |
| D-3 ✅ **Closed by decision 2026-09-23** | Students can enroll in a course with `price > 0` without paying. | None. The team decided SANAD has **no payments**; every course is free. | No change needed. Note: the landing page (`hero.js`) still shows sample prices, so remove them if the UI shouldn't mention prices. | — |
| D-4 ✅ **Fixed 2026-09-23** | Students can enroll into courses of **hidden** academies, and then read their materials. | Hidden academies aren't private. | Require the course's academy to be visible in the enrollment `WITH CHECK`. | P1 |
| D-5 | The enrollment UPDATE policy lets a student change their own row freely (e.g. `status = 'done'`). | If anything (certificates, progress) trusts `status`, students can fake completion. | Remove student UPDATE, or limit it to what the spec allows (e.g. drop the course). | P1 |
| D-6 ✅ **Fixed 2026-09-23** | No database constraints on `courses`: negative `price` and empty `title` are accepted. | Bad data if any client skips UI validation. | `CHECK (price >= 0)` and `CHECK (length(trim(title)) > 0)`. | P2 |
| D-7 ✅ **Fixed 2026-09-23** | Deleting a course cascaded to issued certificates and all student history. | — | The team chose **archive over delete**. Courses now have a `status` (`draft`/`published`/`archived`). A course with enrolled students can't be deleted; archiving hides it from new students while enrolled students keep access. | P1 |
| D-8 ✅ **Fixed 2026-09-23** | `studio_projects.published_material_id` and `live_sessions.published_material_id` reference `course_materials` **without an ON DELETE rule**. | A material published from AI Studio or a live recording cannot be deleted. **Worse, the whole course cannot be deleted**: the error is `violates foreign key constraint "studio_projects_published_material_id_fkey"`. | Change both FKs to `ON DELETE SET NULL`. (These link columns were added during the earlier FR56/57/69 review; the missing ON DELETE rule is our own omission.) | **P0** |

## Open decisions (not defects, need a team answer)

Decided on 2026-09-23: **no payments** (D-3), **draft → published** status for
courses, and **archive instead of delete** once a course has students (D-7).

Still open:

1. **Allowed material types.** The `material_type` enum is `pdf`, `video`,
   `image`. Are slides (`.pptx`) or other documents expected? The bucket has
   no MIME or size restriction, so the app is currently the only gate.
2. **`maintenance_mode`.** Added from a WhatsApp request, not from the written
   spec. What it should do (block enrollment? hide the academy? show a banner?)
   is still undefined (CRS-090).
3. **Un-archive.** Can an instructor move an archived course back to
   `published`? The database allows it today.
4. **`price` column.** With no payments it is display-only. Keep it, or drop it
   along with the prices on the landing page?

## Coverage summary

| | Count |
|---|---|
| Active cases | 118 (+1 withdrawn: CRS-085) |
| `Verified in dev` (passes) | 38 |
| `Verified in dev — FAILS` | 1 (CRS-087, D-5) |
| Still `Not run` | 79 |
| Automated tests in `tests/` | 0 for courses |
| Defects logged | 8: 5 fixed (D-1, D-4, D-6, D-7, D-8), 1 closed by decision (D-3), 2 open (D-2 storage delete, D-5 enrollment status) |

## Authorization model, as tested here

Instructor authority is **ownership of the `academies` row**, and through it of
that academy's courses and materials. It is never taken from `profiles.role`.
Section 9 is the full instructor-vs-instructor matrix. D-1, the one gap where the database did
not enforce this model, was fixed on 2026-09-23.
