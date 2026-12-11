# Feature 008: Event Readiness — the Wood Badge Course

Builds on Features 001-007. This is the first feature whose subject is
an actual event rather than a capability.

> **Re-planned 2026-11-30.** First written 2026-10-04 for one three-day
> event on a placeholder date. Three things have changed since. The
> course is **two sessions a month apart**. The decision gate this
> feature set for 2026-11-20 passed with nothing measured. And the
> deploy pipeline, which was the real bottleneck, now works. The dates
> are below, under "The dates, and how the first one hardened". The
> gate is US-24, the second session is the new US-40, and design §15
> holds the plan itself.

## Problem

The Wood Badge course is the first use of this app by people who are
not its author, and it is larger than anything the app has ever
carried:

| Input (from the organizer; re-confirmed 2026-11-30) | Figure |
|---|---|
| Session 1 (**S1**) | Fri 2027-02-05 to Sun 2027-02-07 |
| Session 2 (**S2**) | Fri 2027-03-05 to Sun 2027-03-07, 26 days after S1 ends |
| People viewing the slideshow | 50-80. **The room's screen is the main slideshow** (organizer, 2026-11-30, design §15i Q2). The guest page keeps its link for anyone who wants it on their phone. Earlier revisions of this feature read the 50-80 as phone viewers (design §2b). That reading was never confirmed, and it is now superseded |
| Photos across the course | 1500+, both sessions together. **Plan for about 1,100 per event** (organizer, 2026-11-30, Q5) |
| People able to review photos | 2-4, working concurrently from their own devices, often during presentations they have already heard |
| Retention needed after the course | **Two weeks after the course, about 2027-03-21 (R), for both events** (organizer, 2026-11-30, Q1; "after each event" was rejected). The organizer bulk-downloads to their own storage first. S1's photographs are held about six weeks |
| Events in the app | **Two, one per session.** Decided by the organizer 2026-11-30 (US-40; design §15b) |
| Full-resolution originals | **Required.** The course director asked, and the organizer decided 2026-11-30 (US-30; design §15c). No photographs exist yet that would need one |
| Audience | Adult leaders. Photographs of minors are not the primary concern here |

Everything this project has shipped so far has been exercised at single
digits of photos and one viewer. Every allowance figure in
`specs/PROJECT.md` was either carried forward unverified or reasoned
about rather than measured, and two separate attempts to reason about
egress reached the wrong answer in opposite directions
(Feature 006 design §1b).

The decision this feature exists to serve is: **does this event run on
the platform's free allowances, or does it need a paid plan for the
event months?** The organizer's position is "free, but decide once we
have test numbers." So the job here is to **produce the numbers that
decide it** — not to assume an answer in either direction, and not to
discover the answer during the course. No test numbers existed by the
gate. On 2026-11-30 the organizer asked to see the plan both ways
before deciding (US-24, design §11 and §15). **Then, the same day, they
decided: Pro, upgrading on Fri 2027-01-22** (design §15j).

Two things make getting this wrong expensive rather than merely
annoying:

- An event happens once (`CONSTITUTION.md` principle 3). A screen that
  stops working at 8pm on a Saturday is unrecoverable.
- **What the platform does when a free allowance is exceeded is not
  documented and is not known.** The difference between "you get a
  bill" and "the project stops serving" is the difference between an
  irritation and a ruined course, and nothing in this project currently
  knows which it is.

### The dates, and how the first one hardened

On 2026-10-04 the brief said "February 2026, four months out". Both
could not be true, and four months out was February 2027. The planner
needed a day to count back from, **picked 2027-02-05 as a
placeholder**, called it E, and labelled it as a placeholder. A task
(T-0) required it to be confirmed before any date was acted on.

T-0 was ticked that same day. The organizer had confirmed
**"February 2027": the month, not the day.** The tick nonetheless
recorded "E = 2027-02-05, exactly as this file was anchored", and
Feature 009 repeated it as "confirmed". From then on, every date in
both features was derived from a day nobody had chosen. It turns out to
be the real first day of S1, which is luck, not confirmation. And the
confirmation missed something larger than the day: **the course is two
sessions.** That changes storage, retention, idle-pause exposure,
which billing months are involved, and the run book.

Confirmed by the organizer on 2026-11-30. These are the only dates this
feature now uses:

- **S1**: session 1, Fri 2027-02-05 to Sun 2027-02-07.
- **S2**: session 2, Fri 2027-03-05 to Sun 2027-03-07.
- **R**: end of retention, about 2027-03-21.

"E" survives in older text as S1's first day. The reusable lesson: a
confirmation covers exactly what the other person said. A tick should
quote their words, not repeat the planner's own number back as theirs.

### A note on EARS subjects

Most criteria below are ordinary runtime behaviour and read
`THE SYSTEM SHALL`. Some are obligations on the project rather than on
the running software — a measurement that must be taken, a decision
that must be recorded. Those read `THE PROJECT SHALL`. Pretending a
measurement plan is a system behaviour would make the criteria
unfalsifiable, which is the opposite of the point.

## User Stories

### US-24: The plan decision is made from measured numbers, in time to act on

As the project owner, I want to choose between the free allowances and a
paid plan on the basis of measurements, early enough that either answer
is still actionable.

- THE PROJECT SHALL define, in advance, the specific measurements that
  decide this and the threshold at which each one changes the answer.
  A measurement with no threshold attached cannot decide anything.
- THE PROJECT SHALL record the decision, its reasoning, and the numbers
  it rests on, per `CONSTITUTION.md` principle 4. A paid plan is not
  forbidden; it is required to be deliberate.
- THE PROJECT SHALL make the decision by a date that leaves time to
  design, build, review and deploy whatever the "stay free" answer
  depends on. WHEN that date passes without the measurements being
  complete, THE PROJECT SHALL take the paid-plan path rather than
  extend the deadline — an unmeasured free tier is a gamble on the live
  path, which principle 3 does not permit.

  **What actually happened (recorded 2026-11-30).** The date was
  2026-11-20, and it passed with **no measurement taken**: every task
  in Phases 0-4 is open. By this criterion the answer became the paid
  plan on 2026-11-21. Nobody acted on it. On 2026-11-30 the organizer
  asked to see the plan with and without the paid plan before deciding.
  That request is an extension, and it is recorded here as the owner's
  choice rather than inferred from silence. The rule is **not
  dropped**. It applies unchanged at the new date, which design §11c
  derives. **Amended:** IF the owner extends the date, THE PROJECT SHALL
  record the extension, the new date and its reason as the owner's
  decision, and SHALL apply this criterion at the new date.
  **Decided 2026-11-30, inside the extension:** the paid plan, from
  Fri 2027-01-22 until the deletion after R. The reasoning, what was
  rejected, and the risk accepted are in design §15j and
  `CONSTITUTION.md` row 7.
- THE PROJECT SHALL present the decision as two complete branches.
  Each branch states what must be built or done before each session
  and by when, what it costs, and **what the paid plan does not fix**,
  so that the owner is choosing between two plans and not between a
  plan and an unknown. A paid plan is easy to mistake for a cure-all,
  and the list of what it leaves untouched is part of its price.
- THE PROJECT SHALL arrange matters so that the decision can be
  reversed **upward during the course** within minutes, whichever way
  it goes. The cost of choosing wrong must not include being unable to
  change it on the night.
- IF the free path is chosen, THE PROJECT SHALL define a during-course
  monitoring step, the figure it reads, and the threshold at which the
  upgrade is taken without further discussion.

### US-25: What happens at each limit is known before the event, not discovered during it

As the project owner, I want to know what the platform actually does
when each allowance is exhausted, because the consequences differ
enormously and the mitigations differ with them.

- THE PROJECT SHALL establish, for each allowance the event could
  plausibly reach, whether exceeding it results in a charge, a
  throttle, a refusal of new work, or the service being stopped.
- THE PROJECT SHALL answer this from the provider's documentation or
  support where possible, and SHALL NOT answer it by driving the live
  project past a limit.
- WHERE a limit cannot be answered from documentation, THE PROJECT
  SHALL answer it against a disposable environment that no event
  depends on, and SHALL record the answer rather than re-deriving it
  later.
- WHEN the answer is "the service stops", THE PROJECT SHALL treat the
  corresponding allowance as a hard ceiling with a safety margin,
  rather than as a budget to be spent to the last byte.

### US-26: Capacity is measured against this event's real shape

As the project owner, I want the event's demand on storage, data
transfer, and live updates measured against 1500 photos and 50-80
viewers, rather than estimated.

- THE PROJECT SHALL measure the transfer cost of one viewer watching
  the slideshow for a realistic length of time, expressed as a cost per
  distinct photo displayed, and SHALL derive the aggregate for 50-80
  viewers from it.
- THE PROJECT SHALL take the platform's own usage accounting as the
  ground truth for transfer, and SHALL treat any figure computed from
  what the client thinks it fetched as a cross-check only.
- THE PROJECT SHALL account for every contributor to data transfer, not
  only photographs: the repeated background queries a slideshow left
  open performs, the images a reviewer loads while moderating, and the
  retrieval of the whole collection afterwards. A model that counts
  only the photos on screen has already been wrong here twice.
- THE PROJECT SHALL state plainly whether 1500+ photos fit in the
  available storage at all, with the arithmetic shown, and SHALL NOT
  design a test to discover something arithmetic already settles.
- THE PROJECT SHALL measure peak concurrent live-update subscribers and
  the volume of live-update messages the course generates against their
  respective ceilings.
- WHEN the live-update ceiling is reached and further subscriptions are
  refused, THE SYSTEM SHALL continue to display and advance the
  slideshow on every affected screen, and THE PROJECT SHALL record what
  a viewer actually experiences in that state — how stale their view
  becomes and whether anything visibly fails.
- THE PROJECT SHALL measure on a throttled, congested network as well
  as a fast one. The venue network is the stated reason the app
  compresses photos at all; a measurement taken on a good connection
  describes a different event.

### US-27: Inviting viewers is a deliberate choice, not a side effect

As the project owner, I want the number of people who become slideshow
viewers to be something we chose, because it is the single largest
multiplier on what the event costs.

- THE PROJECT SHALL decide, explicitly and with the measured per-viewer
  cost in hand, whether the guest upload page should continue to offer
  a path to the live slideshow at an event of this size.
- WHEN that decision is made, THE SYSTEM SHALL behave according to it
  by a stated date, and the behaviour SHALL be covered by a written
  requirement either way. Today this path exists in the product with no
  requirement behind it, which means it has never been decided at all.
- IF the path is kept, THE SYSTEM SHALL make the consequence visible to
  whoever is responsible for the event's cost, rather than leaving the
  multiplier implicit.
- THE PROJECT SHALL state the per-viewer figure in terms an organizer
  can apply to a future event of a different size, not only as a total
  for this one.

### US-28: The slideshow stays representative at this photo count

As a viewer at the course, I want the screen to show me the event I am
attending, not only its opening hours.

- WHEN a viewer opens the slideshow at an event holding 1500 photos,
  THE SYSTEM SHALL show them photographs representative of the event's
  recent activity within a few minutes, rather than beginning from the
  oldest photograph every time.
- WHEN a photograph is approved while a slideshow is running, THE
  SYSTEM SHALL display it within a bounded and stated time. Feature 001
  US-5 requires it to enter the rotation without a refresh; at 1500
  photographs "in the rotation" and "shown this century" have come
  apart, and the requirement no longer means what it was written to
  mean. **This amends Feature 001 US-5.**
  **Bound stated by Feature 011 (US-52), 2026-12-01:** a photograph
  approved while a screen runs is shown when the rotation reaches its
  place in upload order, **within one pass**: about 38 minutes at 450
  photographs and the default 5 s, ~62 at 750, ~92 at 1,100. Before
  that, the screen jumped to an unrelated photograph on every approval,
  which made the time random within the same bound. *Provisional
  (Feature 011 P1)*; the main alternative is about 90 seconds after
  approval, ahead of the rotation (Feature 011 design §3c).
- THE PROJECT SHALL state the bound it is choosing and the trade it
  implies, since showing recent photographs more often necessarily
  means showing older ones less.
  **Stated by Feature 011 (US-52), 2026-12-01:** under its default,
  nothing is pushed ahead of the rotation, so older photographs are not
  shown less and no photograph is shown twice in a pass; recency comes
  from keeping the pass short (day-3 curation, §7), not from
  reordering it.
- WHERE the set of photographs the screen actually plays differs from
  the set an organizer has placed in the slideshow, THE SYSTEM SHALL
  not present the two as identical to the organizer. **This touches
  Feature 004 US-15**, which requires the organizer's slideshow section
  to list photographs "in the same order the slideshow itself plays
  them."

### US-29: Moderation at this volume is achievable by the people who will do it

As an organizer running a course that will produce 1500+ photographs, I
want reviewing them to be work that 2-4 people can actually complete
alongside running the course.

- THE PROJECT SHALL measure how long reviewing a photograph actually
  takes, separately in the one-at-a-time flow and in the grid flow, on
  both a fast and a throttled network, and SHALL extrapolate to 1500
  with the extrapolation stated rather than hidden.
- THE PROJECT SHALL express the result as the **review rate per person
  per session** the course requires, given the number of reviewers
  expected to be working and the hours available to them, so that the
  requirement can be compared against what a person can sustain.
- WHEN several people review at once, THE SYSTEM SHALL NOT present the
  same photograph to two of them as undecided work, and SHALL NOT allow
  one reviewer's decision to be silently replaced by another's.
  Today's review flow takes a snapshot of the pending queue when it is
  entered, so two reviewers entering it together are handed the same
  photographs; what happens when they each decide one is untested and
  unspecified.
- THE PROJECT SHALL treat concurrent review as **new risk introduced by
  having more reviewers**, not as capacity that arrives for free, and
  SHALL state what must be tested once the capability to have several
  reviewers exists. This feature cannot verify it: there is no way
  today for a second person to review an event's photographs at all.
  **Satisfied in part by Feature 009**, which builds the capability and
  carries the test; the risk stays open until that test is actually
  run at the dry run (Feature 009 T6.3).
- WHEN the measured throughput shows that review at this volume cannot
  keep pace with uploads, THE PROJECT SHALL say so and name the change
  that follows, rather than recording a workaround. IF that change is
  to the rule tying the on-screen upload invitation to moderation being
  enabled, THE PROJECT SHALL amend Feature 007 US-21 rather than
  circumventing it, and SHALL treat the amendment as a safety change
  per `CONSTITUTION.md` principle 1.
- Having more reviewers SHALL NOT be recorded as resolving the coupling
  question. It makes it more survivable; whether it survives is what
  the measurement is for.

### US-30: The photos leave the system before they are deleted from it

As the organizer, I want the course's photographs on my own storage,
and I accept that they need only remain in the system for about two
weeks afterwards.

- THE PROJECT SHALL provide a way to retrieve the whole of an event's
  photographs in one operation before any retention window is relied
  upon. A retention window without a way out is deletion, not
  retention.
- THE SYSTEM SHALL make the retrieval affordable in data transfer, not
  only tolerable in time. Duration is not the constraint; **bytes
  are**, and a retrieval of full-resolution originals is large enough
  to exhaust a month's entire free transfer allowance by itself.
- WHEN an event's photographs are deleted at the end of the retention
  window, THE SYSTEM SHALL free the storage they occupied, and the
  deletion SHALL be achievable for 1500 photographs as an ordinary
  operation rather than 1500 individual actions.
- THE PROJECT SHALL record the two-week window as **an input from one
  organizer about one course**, not as the project's retention policy.
  Deleting photographs of identifiable people is a policy question
  (`CONSTITUTION.md` open decision 4), and what one organizer finds
  convenient is evidence for that decision, not the decision.
- IF the course expects full-resolution photographs rather than
  display-sized ones, THE PROJECT SHALL establish that before the
  course begins. Originals that were never kept cannot be recovered
  afterwards.
  **Established 2026-11-30: it does.** The course director asked for
  full-resolution originals and the organizer wants to meet that.
  Therefore:
- THE SYSTEM SHALL keep each guest's original photograph, alongside the
  display copy, for every upload to either session's event, from the
  first upload of session 1. Anything uploaded before this is in place
  exists only at display size, permanently.
- WHEN an original cannot be kept, because the guest's connection
  drops or they leave the page early, THE SYSTEM SHALL still keep the
  photograph and let it reach review and the screen exactly as it
  would otherwise (Feature 006 US-19). Originals are therefore kept
  **on a best-effort basis per photograph**. *(Accepted by the organizer
  2026-11-30, Q6.)* THE PROJECT SHALL measure
  how many photographs actually got an original at the dry run and at
  session 1, and SHALL report that figure to the organizer instead of
  implying every photograph has one.
- THE PROJECT SHALL be able to retrieve the originals, not only the
  display copies, before the retention window closes.
- WHEN the retention window closes, THE PROJECT SHALL delete the
  originals along with everything else. Originals are the largest part
  of what the course stores.

### US-31: Event-day operations are rehearsed, not assumed

As the organizer standing in the room, I want everything on the live
path to have been exercised on real devices and a real network before
the day.

- THE PROJECT SHALL hold a dry run on real phones over the venue's kind
  of network, far enough before the course that its findings can still
  be acted on.
- THE PROJECT SHALL hold the dry run at the in-person **staff weekend
  before session 1**, and that weekend SHALL **end no later than Sunday
  2027-01-24**. That is the latest date leaving one full fix cycle
  (change, cold review, rework, deploy, and a live check by the
  organizer) before the session-1 change freeze on Monday 2027-02-01
  (design §12c). The weekend's real date is not yet known, and
  2027-01-23/24 is an assumption until the organizer gives it. A staff
  weekend ending later is still worth holding, but it is a briefing,
  not a dry run, and SHALL NOT be recorded as one.
- THE PROJECT SHALL have everything the plan requires for session 1
  deployed and verified by **the Wednesday before that weekend**
  (2027-01-20 under the assumption above), so that the dry run
  exercises the build the course will run rather than a build still
  changing underneath it.
- THE PROJECT SHALL run the dry run on the equipment and in the way the
  course will run: the organizer's laptop driving a screen, staff on
  their own phones, and the participant announcement delivered as
  participants will hear it. It SHALL record what each check proved,
  and what could not be tested because it was not ready (design §12c).
- THE PROJECT SHALL provide the staff with a printed hand-out for the
  dry run. The hand-out covers the participant announcement, the test
  steps for each role, and how to report a problem, and it is final
  before the build cutoff (tasks T6.8).
- WHEN the system has been idle long enough to be suspended, THE
  PROJECT SHALL have a written, timed pre-event checklist that brings
  it back and confirms it is serving, performed before anybody depends
  on it.
- WHEN several staff attempt to sign in within a short period, THE
  SYSTEM SHALL either deliver every sign-in link or tell the person it
  did not. Today the app reports a link as sent when the provider has
  silently refused it, which on the morning of the course is a live
  failure with no visible cause. THE PROJECT SHALL test this at the
  number of people who will actually sign in.
  *Amended 2026-12-10 (the organizer's decision; CONSTITUTION row 6;
  design W7):* **deferred until after the course.** Only the owner
  signs in before or during it, and co-approvers join by link. The test
  "at the number of people who will actually sign in" is the owner's
  own timed sign-in (tasks T6.1). The false "link sent" stays a known
  issue until then, and the run book (T6.4) says so.
- THE PROJECT SHALL produce a run book covering the pre-event wake,
  the settings that must be set for an event of this size, the
  during-course monitoring step, and what to do when each foreseeable
  thing goes wrong.
- THE SYSTEM SHALL be left, at the end of the rehearsal, in the exact
  configuration it will run in on the day, with no step deferred to the
  morning that could have been done in advance.

### US-32: The outstanding functional verification is completed before any load testing

As the project owner, I want the features this event depends on to be
known to work at all before anyone measures how they work at scale.

- THE PROJECT SHALL complete the verification steps left open in
  Features 004 and 007 that have never been exercised against a
  signed-in organizer, before load testing begins. Load-testing
  behaviour that has never been confirmed to work produces numbers
  about nothing.
- WHEN uploads have been stopped and an unrelated setting is then
  saved, THE SYSTEM SHALL leave uploads stopped.
- WHEN an event has reached its photograph limit, THE SYSTEM SHALL
  refuse a guest's upload with an explanation, and SHALL offer no
  retry when the refusal is final; a guest whose page was already open
  MAY be offered a retry that checks again, so uploading can continue
  once the organizer raises the limit. *(Amended 2026-12-11: was "no
  retry affordance" for every refusal, which the shipped pre-upload
  check deliberately does not do. Feature 007 design §6; tasks T1.3.)*
- WHEN uploads stop being possible while a slideshow is running, THE
  SYSTEM SHALL stop displaying the join invitation on that screen
  without anybody reloading it.
- THE PROJECT SHALL complete the organizer-facing verification left
  open in Feature 004 (T5.2) against real data, since every moderation
  measurement in US-29 runs through those screens.

### US-40: The course is two sessions, and the gap between them is planned

*Added 2026-11-30.* As the organizer, I want session 2 to work as well
as session 1, without depending on anyone remembering, four weeks
later, what they did at the end of session 1.

- THE PROJECT SHALL run each session as **its own event**, each with
  its own upload period, photograph limit, slideshow, review queue and
  reviewer link. *Decided by the organizer 2026-11-30; design §15b
  records the reasoning and the rejected alternative.*
- THE PROJECT SHALL treat each session as an event day for every
  readiness step: the wake check, the configuration, the owner's
  sign-in the day before, the end-to-end pass and the morning check.
  The first session does not stand in for the second.
- WHEN a session ends, THE SYSTEM SHALL stop accepting uploads for that
  session's event without anyone having to take an action at the end of
  the session.
- WHEN session 2 begins, THE SYSTEM SHALL accept uploads, show the join
  invitation and admit reviewers without anyone having to undo
  something done at the end of session 1. A step that must be reversed
  a month later is a step that gets forgotten. The emergency stop is
  for emergencies, not for the gap.
- WHEN a viewer opens the slideshow during session 2, THE SYSTEM SHALL
  show session 2's photographs, not begin with session 1's.
- THE PROJECT SHALL hold every photograph from both sessions, display
  copies and originals, until its retention window closes. It SHALL
  size storage for whatever is held at once. **Both events are held until
  two weeks after the course, about 2027-03-21** (organizer, 2026-11-30,
  design §15i Q1).
- WHERE the service suspends a project that has been idle, THE PROJECT
  SHALL either prevent suspension across the 26-day gap or name the
  person and the dates on which the system is checked and, if needed,
  woken before anybody depends on it.
- THE PROJECT SHALL review what went wrong at session 1 and act on it
  before session 2. A change freeze applies before session 2 as before
  session 1.
- THE PROJECT SHALL record which of the provider's billing periods each
  session falls in, because allowances that reset monthly may reset
  between the two sessions, and the plan decision is made per billing
  period.

## Out of scope (this feature)

- **Building the capability for several people to review one event's
  photographs.** It is its own feature, **now specced as Feature 009**
  (`specs/009-multiple-approvers/`, 2026-10-04). This feature states
  the throughput it must deliver and the concurrency risk it
  introduces, and nothing more; Feature 009 takes that risk as design
  input and runs this feature's T4.3 as its own T6.3.
- **Building bulk retrieval.** US-30 establishes it as a prerequisite
  with a date; the design of it is not here. It now has to retrieve
  originals as well as display copies, and it is scheduled between the
  sessions (design §15f).
- **Designing originals capture.** US-30 now requires it before session
  1. It is Feature 006's to design, and Feature 006 §1a is amended to
  say where originals live on each branch of the plan decision.
- **Building whatever mitigations the measurements turn out to
  require.** Those are specced once there are numbers; designing them
  now would be assuming the answer this feature exists to find.
- Automated content classification, per-guest limits, and everything
  else Feature 007 ruled out. Nothing here reopens them.
- Any change to who may read a photograph's bytes
  (`CONSTITUTION.md` open decision 1). That exposure is live throughout
  this course and this feature does not close it.

## Residual risk, stated deliberately

**This feature makes the event's cost and capacity known. It does not
make the event safe.** Three exposures are live through both sessions
and until the photographs are deleted, regardless of how every
measurement here comes out:

1. Every display copy ever uploaded remains permanently fetchable by
   anyone holding its URL, including after rejection
   (`CONSTITUTION.md` open decision 1). Adult leaders rather than
   minors lowers the stakes; it does not remove them.
2. A single person can still fill the event's allowance, and uploads
   remain anonymous (Feature 007, residual risk).
3. The retention window in US-30 is an operational intention, not an
   enforced behaviour. Nothing in the system deletes anything on a
   schedule, and nothing will by February.
