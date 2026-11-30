# ScoutEvent — Engineering Constitution

This project follows **spec-driven development (SDD)**. Code is a
consequence of an approved spec, never the other way around.

> **Amended for production.** The original version of this document was
> written for a proof of concept, and several of its constraints were
> explicitly justified as "acceptable for a free, frictionless MVP".
> Real events with real participants change what those tradeoffs cost.
> The process rules below survived that review unchanged; the
> constraints were rewritten, and the decisions that aren't ours to make
> unilaterally are listed at the end as open.

## Process

Every feature lives in `specs/<NNN>-<slug>/` and moves through three
documents, in order:

1. **`requirements.md`** — What the feature must do and why, from the
   user's point of view. User stories with acceptance criteria in EARS
   syntax (`WHEN <trigger>, THE SYSTEM SHALL <response>`). No mention of
   frameworks, tables, or libraries.
2. **`design.md`** — How the requirements will be satisfied:
   architecture, data model, API/interface contracts, third-party
   services, and the tradeoffs behind each decision. Every design
   decision must trace back to at least one requirement.
3. **`tasks.md`** — An ordered, checkbox-able implementation plan. Each
   task is small, independently verifiable, and references the
   requirement(s)/design section it implements.

Rules:

- Do not write implementation code for a feature until its
  `requirements.md` and `design.md` exist and are internally consistent.
- If implementation reveals the spec was wrong or incomplete, stop and
  fix the spec first, then resume coding. The spec is the source of
  truth, not a historical artifact.
- **A feature that changes an earlier feature's behavior must amend that
  earlier spec.** This is the rule this project has broken most often:
  a requirements review found an original acceptance criterion still
  claiming that rejecting a photo deleted it, two features after that
  stopped being true. When you change behavior, search the other specs
  for what you just invalidated.
- Each task in `tasks.md` is checked off `[x]` only when it is actually
  done — code written, and where applicable verified. "It compiled" is
  not verification; say plainly what was and wasn't checked.
- Cross-cutting decisions live in `specs/PROJECT.md`. A single feature's
  decisions stay in its own `design.md`.
- Who does which phase — planning, implementation, review — is in
  `CLAUDE.md`.

## What this project will not trade away

### 1. Guests never need an account

Anyone contributing or viewing photos at an event must not have to sign
up or install anything beyond a mobile browser. This is the point of the
product and is not up for negotiation.

Its consequence has to be stated alongside it: because uploads are
anonymous, there is no accountability at the upload itself. **Moderation
carries the entire safety burden.** Any change that weakens moderation,
or that widens who can upload, is a safety change and should be designed
as one.

### 2. Photographs of identifiable young people are the most sensitive
thing this system holds

This is the constraint the proof-of-concept version of this document
didn't have, and most of the review's findings trace back to its
absence. Feature 001's security notes describe the exposure accurately
— unguessable URLs, no per-file access control — but judged it
acceptable by weighing convenience against a generic "don't use for
sensitive photos" caveat. That weighing was done about a demo.

Therefore: any change that widens who can reach these images, how long
they persist, or how easily they can be enumerated requires an explicit
decision recorded in that feature's `design.md`. It may not be inherited
silently from an earlier feature's defaults.

**Where it goes when there is no feature.** Bug fixes and migrations
applied outside a feature are still covered by this rule, and the
sentence above left them nowhere to go — so the first one to come up,
on 2026-10-05, was argued in a SQL comment and a commit message, which
is where nobody designing the next feature will look. Amended: such a
decision is recorded in **`PROJECT.md`, "Reach changes made outside a
feature"** — one short entry giving what widened, what did not, and
what it was weighed against. A retroactive feature directory is not
wanted; the standard of argument is the same, only the file differs.
If the change needs more argument than an entry there can hold, that
is the signal it is a feature.

### 3. An event happens once

A failure between events is an inconvenience. A failure *during* one is
unrecoverable — the campfire, the ceremony, the moment is not coming
back, and the organizer is standing in a room full of people while it
happens.

So: anything on the live path — sign-in, guest upload, the screen —
needs either a fallback or a warning far enough ahead to act on. This is
why the Supabase idle-pause and the silently-failing auth email —
2 messages an hour, and only to project team members (decision 6) —
matter out of proportion to their size, and why the archive copy in Feature 006
is explicitly forbidden from delaying the display copy.

### 4. No new recurring cost without a recorded decision

The original rule was "zero recurring cost". The honest version for
production:

- Free tiers remain the default, and every third-party service must have
  one sufficient for a unit running a handful of events.
- **Resources the maintainer already owns — notably domains — are
  available at no new cost** and should not be avoided out of
  misplaced purity.
- Anything that would create a *new* bill requires an explicit decision
  recorded here, weighed against what it buys. It is not automatically
  forbidden; it is automatically deliberate.

The original document also required that the app "degrade gracefully
(or clearly warn) rather than silently incur charges" as limits are
approached. **That clause is currently aspirational, not met**: nothing
in the app warns about storage, egress, or the email rate limit today.
Feature 006 is the first work to implement any of it. Until it ships,
treat the clause as a commitment being honored, not a description of
how things are.

### 5. Nothing to operate

Prefer managed services so there is nothing for a volunteer maintainer
to patch, scale, or pay for. Refined by experience: **serverless route
handlers inside the existing Next.js deployment are fine** — they are
nothing to run. A separate service with its own lifecycle is not. The
signing endpoint Feature 006 introduces sits on the right side of that
line, but it is the first thing to approach it, and the line should be
held.

## Open decisions

These came out of the production readiness review. Each is a judgment
call for the project owner, not something to settle by default. None
block a demo; several block real events with youth in frame.

A row shown struck through has been **decided** and is kept here until
the work implementing it lands, because the exposure it describes is
live until then. A decision recorded but not built is not a mitigation.

| # | Decision | Why it's open |
|---|---|---|
| 1 | ~~Do display copies stay public-read?~~ **Decided: no.** Waiting on a feature to build it | Resolved in Feature 006 design §6 and §1a, which were re-argued rather than inherited. Display copies become a **private Supabase bucket read through signed URLs gated by the existing RLS predicate** — not a move to R2, because a display copy's access rule is live, per-photo and status-dependent, and belongs next to the rows that hold it; and because R2 on the read path would put a second vendor between the projector and its next frame. What remains is scheduling and one hard problem: an unattended slideshow must re-mint signatures for hours with nobody present, and a signature long enough to avoid that is a public URL with extra steps. **Until that feature ships, every display copy ever uploaded stays permanently fetchable by URL, including after rejection** — that is a known live exposure now, not an accepted tradeoff. **Two constraints were added after this row was written.** (a) The mirrored predicate's organizer branch must be Feature 009's membership check, not `organizer_id = auth.uid()` — otherwise every co-approver sees broken images for every pending and rejected photograph the day this ships (Feature 009 design §11). (b) **The flip breaks photo deletion and must fix it in the same change** (2026-10-05): deleting a photo now confirms the file is gone by probing the *public* endpoint, the one read path that ignores RLS, and that endpoint stops answering the moment the bucket is private — every probe returns "unknown", nothing errors, and deletion fails safe but never completes (Feature 006 design §6, `PROJECT.md` "Where the data lives"). Note what that does to the ordering: this row's whole purpose is making rejected photographs unfetchable, and shipping it with deletion broken would mean the one *permanent* removal in the app stops working on the day the temporary one starts |
| 2 | Abuse protection on guest upload | No rate limit, no cap, no accountability. Feature 005 put the join QR permanently on a screen in a public room, so everyone present can post to it; with moderation off it reaches the screen unreviewed. Those two features interact in a way neither spec considered |
| 3 | ~~Multiple organizers per event~~ **Decided: yes, as co-approvers.** Waiting on the feature to land | Resolved in Feature 009. An owner may hand out one **approver link** admitting a bounded number of people who can make moderation decisions — approve, reject, restore, add to and remove from the slideshow — and do nothing else: **no deleting photographs** (the only irreversible action in the app; Feature 009 §0a), no settings, no photo limit, no moderation toggle, no Stop uploads (that brake stays with the owner), no deleting the event. The two withheld powers are the two that cannot be undone or that end the event for everyone; the cost is that freeing storage and stopping uploads both need the owner, which Feature 008's run book has to account for. The link alone is the credential, because this project's own records show the sign-in email fails *silently* and "invite four staff on course morning" is therefore a plausible total failure (Feature 009 §1). Claiming a link creates an **anonymous session** so RLS keeps working — see Feature 009 §1d, and §1e for the one new exposure that creates and the guard that closes it. **Until that feature ships, one person is still the only reviewer**, which Feature 008 §5a shows is not a tractable amount of work for the February course. **Corrected 2026-11-30:** §5a's single-reviewer figures were an arithmetic error. "3 h 20 m a day" was the whole course's total, and for the course as it now is (two events of ~750) the load is 12-33 minutes a day. The volume is tractable. What one reviewer cannot provide is **availability**: the owner is also the only person who can stop uploads, raise a limit or delete, and is running the course. That, and the norms argument, are what this decision now rests on. Schedule and fallback: Feature 008 §15f (C4-C6) and §15i (Q3) |
| 4 | Retention, consent, deletion | Photos of minors kept indefinitely, no consent capture, no deletion path beyond clicking each photo |
| 5 | Supabase idle-pause | A paused project is a dead event link. A keep-alive ping is free; a paid tier is not. **For the Wood Badge course (2026-11-30):** the course has a 26-day gap between its sessions. Pro (row 7) removes the pause from the upgrade until the downgrade. On the free plan, Feature 008 §12a-i sets a keep-alive *and* named check dates, with the person who keeps them. Neither decides this row for the project |
| 6 | Custom SMTP | **Re-stated 2026-10-05 against verified documentation; the earlier deprioritization was decided against the wrong facts and does not carry.** **Corrected again 2026-10-05** after the maintainer showed the dashboard: editing templates **does** require custom SMTP (*"Set up custom SMTP to edit templates"*), contradicting the provider's own documentation, which lists template setup as a supported use of the default service. The product gates what the docs permit; the dashboard wins. So `supabase/templates/magic-link.html`, already written, cannot be installed without this. The *branding* case therefore reopens — but it is weaker than when it was raised in September, for a reason that has nothing to do with cost. The original complaint was that the sign-in email is unrecognizable to people waiting for it. **Nobody is waiting for it any more**: guests upload without authenticating, and Feature 009's co-approvers are admitted by a link and never receive an email. The only recipient the system will ever have is the owner, who knows exactly what they requested and when. Branding an email with an audience of one is close to worthless, so the branding case should not be what carries this. What it actually turns on is two things the specs did not record. (a) The default service delivers **only to addresses on the project's team** — so on the free tier a second organizer **cannot be given a login at all**; the message is refused, not delayed. (b) The limit on what it will send is **2 messages per hour**, and both failure modes are *silent* from the app's side. The provider calls the default service best-effort and urges custom SMTP for every other use. So the question is no longer "is the rate limit tolerable" but **"does anyone other than the owner need an account before the course?"** Feature 009 removes the obvious reason to need one — co-approvers are admitted by a link and never receive an email — which is why this is recorded rather than decided here. **Deadline, if the answer turns out to be yes: specced, deployed and tested by E−7 weeks (2026-12-18)**, with the decision itself taken no later than Feature 008's gate on 2026-11-20 so it does not land in the December window alone. **Re-dated 2026-11-30** (both dates passed): decided with row 7, by 2026-12-11, and deployed and tested by Feature 008's build cutoff, 2027-01-20. Feature 008 §15i's Q3 fallback signs the *owner's* account in on staff devices. That creates no second account, so it does not trigger this row, but it spends the 2/hour budget (Feature 008 §12b). Resend has been mentioned to the organizer as a likely provider — free at this volume, and the maintainer already owns suitable domains (principle 4) — but **no vendor is chosen**. Also still true and unfixed either way: the app reports "link sent" on a refusal, which is a lie it tells the one person who must be able to sign in |
| 6a | Retention window for a specific course | **Input received, decision unchanged.** The organizer of the February 2027 Wood Badge course will bulk-download to their own storage and says ~2 weeks of post-event retention is enough. **Restated 2026-11-30:** the course is two sessions run as two events (2027-02-05/07 and 03-05/07), and full-resolution originals are now kept too. Whether "two weeks after the event" means after each event or after the course is an open question to the organizer (Feature 008 §15i, Q1). Until it is answered, both are held to ~2027-03-21, so session 1's photographs and originals persist about six weeks. That materially relieves row 4's storage pressure *for that course* and makes bulk download a prerequisite rather than a nicety (Feature 008 §8). It is **not** row 4 being decided: what one organizer finds convenient is evidence about a policy question involving other people's photographs, not the policy |
| 7 | Supabase Pro ($25/mo) for the Wood Badge course, late January to late March 2027 | **Open, with a new deadline, presented as two branches.** *History, kept:* the decision was due **2026-11-20** and per Feature 008 US-24 a missed deadline resolves to the paid plan rather than to an extension. **It was missed with nothing measured, and the rule fired on 2026-11-21 and was not acted on.** On 2026-11-30 the organizer asked to see the plan with and without Pro before deciding. US-24 (as amended) records that as the owner's extension, and **the same rule applies at the new date**. **Deadline: recommended Fri 2026-12-04, latest Fri 2026-12-11** (Feature 008 §11c). After that, the free branch's work, chiefly keeping originals in R2, can no longer be built and tested at the dry run, so the answer is Pro. **What changed the question:** the course is two sessions run as two events (S1 2027-02-05/07, S2 2027-03-05/07), and **full-resolution originals are required** (~5.4-9 GB). The free plan cannot hold originals in its own storage at all. On the **free branch** they go to Cloudflare R2, which needs its own billing decision under principle 4 (Feature 006 T0.1). On **Pro**, Feature 006 §1a's own rule puts them in a private Supabase bucket and takes R2 off the critical path. That is why only the Pro branch fits before S1 with margin (Feature 008 §15g). **Months and cost, if taken:** from the day before the staff-weekend dry run (*assumed* 2027-01-22) to the downgrade (~2027-03-22). That spans S1, the 26-day gap (no idle pause), S2, and retention. About **$49 if prorated, up to $75** if each billing period touched is charged in full (unconfirmed). **Downgrade constraint:** refused while storage exceeds the free limit, and originals are most of the bytes, so the bill runs until the owner has deleted them. **What Pro does not fix** is most of the plan: multi-approver, originals capture itself, select-all, bulk download, the owner as sole holder of stop/delete/settings, the 2/hour team-only sign-in email, the venue network, and public display copies (row 1). Feature 008 §11e lists them all. Full branches, tiers and dates: Feature 008 §15. Planner's recommendation (not a decision): Pro (§15j) |
| 8 | A forwarded approver link, and no record of who approved what | **Bounded accepted risk, not a closed decision — revisit on a condition, not on a date.** Feature 009's approver link is a bearer credential: anyone holding it can take one of a fixed number of places and review photographs. It is also deliberately unattributed — nothing records which reviewer decided which photograph (Feature 009 US-39, §10), so a photograph that should not have reached the screen **cannot be traced to who let it through**. Both were decided by the organizer of an adult-staff Wood Badge course, where moderation exists to keep bad photographs off a screen rather than to defeat a determined insider. **The weighing changed materially once deletion was withheld from co-approvers (Feature 009 §0a): a leaked link now grants nothing irreversible.** The worst a stranger holding one can do is approve something that should not have been approved or reject something that should not have been rejected — both visible on screens the owner already watches, both undoable, and neither destroying a photograph. What bounds the rest is the place count and one-action rotation. **The condition to revisit is any event with youth present**, where a youth-serving organization may be required to answer "who put that on the screen" and where an unidentified link-holder with review powers is a different kind of problem. Revisiting means re-deciding both halves together — admission and attribution — not bolting an audit trail onto a link anyone can forward |
