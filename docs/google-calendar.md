# Google Calendar

Yolo mirrors your Google Calendars **read-only**. It shows what your day already
owes other people, next to the work you planned for yourself — and it never
writes anything back.

That direction is deliberate. A calendar is where commitments to other people
live, and it already has an editor. What Yolo adds is the other half of the
picture: the hours a meeting actually costs you, and a one-click way to turn one
into a tracked focus session so those hours land in your time record instead of
disappearing.

---

## Setting it up

Google requires every desktop app to bring its own OAuth client, and a client id
compiled into a distributed binary is public by construction — so there is no
"hidden" shared client Yolo could honestly ship. If your build doesn't come with
one baked in, you create one once. It takes about two minutes.

1. Open the [Google Cloud Console credentials page](https://console.cloud.google.com/apis/credentials)
   and pick (or create) a project.
2. Enable the **Google Calendar API** for that project
   (APIs & Services → Library → Google Calendar API → Enable).
3. Configure the OAuth consent screen if you haven't:
   - User type **External** is fine for personal use.
   - Add the scope `https://www.googleapis.com/auth/calendar.readonly`.
   - While the app is in *Testing*, add your own address under **Test users** —
     otherwise Google refuses the sign-in.
4. Create credentials → **OAuth client ID** → application type **Desktop app**.
5. Copy the client id (and the client secret Google shows next to it) into
   **Settings → Calendar → Google OAuth client**.
6. Click **Connect Google Calendar**. Your browser opens Google's own sign-in
   page; approve, and the tab tells you to come back.

Nothing about your Google password ever passes through Yolo — the sign-in
happens in your system browser, and Yolo only ever sees the resulting token.

### For maintainers: shipping a client with a build

Set these when building and the setup section above disappears for users:

```bash
VITE_GOOGLE_CLIENT_ID=…apps.googleusercontent.com \
VITE_GOOGLE_CLIENT_SECRET=GOCSPX-… \
yarn build
```

A client id the user pastes in settings always wins over the bundled one.

---

## What you get

| Surface | What the calendar adds |
| --- | --- |
| **Today** | Meetings interleaved with your tasks in the order the day arrives, with a separate *Anytime* band below for work with no fixed time. |
| **Today's day line** | Committed hours washed in behind your tracked sessions — planned and actual on one axis. |
| **The hero strip** | One chip for the meeting happening now, or the next one to start. It disappears when nothing is close. |
| **Calendar page** | Day and week grids, with your time-boxed tasks in a rail beside the events rather than on top of them. |
| **The assistant** | Reads the day's commitments (and the minutes they cost, overlaps merged) so it plans around them instead of into them. It cannot change them. |

**Focus on this** turns an event into a task — its title, its slot, its length as
the estimate — and starts the clock. The task is a *copy*, not a link: the
meeting can move afterwards, and your record of what you actually did stays true.

---

## How it works

```
googleAuth.ts    OAuth 2.0 + PKCE, loopback redirect, token refresh, revoke
      │          (shares the Rust listener with the AI provider sign-ins)
googleApi.ts     two read-only calls: calendarList, events
      │
normalize.ts     Google's wire shapes → Yolo's rows (pure, total)
      │
syncService.ts   fetch a window around today, replace it, record the outcome
      │
calendarRepository.ts   SQLite: calendar_accounts, calendars, calendar_events
      │
calendarStore.ts  connect / disconnect / sync / pick calendars
      │
agenda.ts        pure layout: the merged day, overlap lanes, "up next"
```

A few decisions worth knowing about:

- **The mirror is disposable.** Every row can be rebuilt by syncing again, which
  is why a sync replaces a whole time window rather than reconciling events one
  by one. Google's incremental `syncToken` is invalidated by exactly the thing
  this app does daily — moving the window as dates roll over — and the fallback
  path is a full fetch anyway. An event cancelled or moved in Google is simply
  absent from the next fetch, and therefore gone from Yolo.
- **The window is −14 to +45 days.** Enough for "what did I do last week?" and
  for planning a couple of months, small enough to fetch in a handful of
  requests.
- **Recurrence is Google's problem.** `singleEvents=true` means a weekly
  stand-up arrives already expanded, one row per occurrence, with overrides
  applied. Nothing in Yolo parses an RRULE.
- **All-day events are stored as instants too** — the local midnights they span
  — so day and week views lay every event out with one code path and branch only
  on presentation.
- **Sync is background maintenance.** Every five minutes, plus when you return
  to the window (rate-limited). Failures are recorded on the account and shown
  in Settings → Calendar rather than thrown as toasts at a heartbeat.

### Where credentials live

Access and refresh tokens are stored in the app's own SQLite database, the same
way the AI provider credentials are. Disconnecting an account revokes the grant
with Google *and* deletes the local rows, so Yolo stops appearing under
[your Google account's third-party access](https://myaccount.google.com/permissions).

---

## Troubleshooting

**"Google did not return a refresh token."** Google issues one only on first
consent for a client. Remove Yolo from
[myaccount.google.com/permissions](https://myaccount.google.com/permissions) and
connect again.

**"Access blocked: this app has not completed verification."** Your consent
screen is in *Testing* and your address isn't listed under Test users.

**Events stop appearing after a while.** Check Settings → Calendar for a "Needs
attention" badge — a revoked grant, a changed password, or an edited client id
all end the same way, and reconnecting fixes it.

**A calendar is missing.** Only calendars ticked under *Calendars to show* are
mirrored. New calendars start from whatever is ticked in Google Calendar's own
sidebar.
