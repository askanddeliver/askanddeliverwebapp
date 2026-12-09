# Project Hub — Unified Project Detail View

**Status:** v1 shipped (PH-1–5) · **v2 tabbed hub is the current page layout** (see below)
**Parent:** [PLATFORM_EXPANSION_BUILD_PLAN.md](./PLATFORM_EXPANSION_BUILD_PLAN.md)  
**Related:** [CLIENT_PORTAL_DASHBOARD_BUILD_PLAN.md](./CLIENT_PORTAL_DASHBOARD_BUILD_PLAN.md) · [PROJECT_BILLING_MODES_BUILD_PLAN.md](./PROJECT_BILLING_MODES_BUILD_PLAN.md) · [RESEND_NOTIFICATIONS_BUILD_PLAN.md](./RESEND_NOTIFICATIONS_BUILD_PLAN.md) · [PROJECT_COMMUNICATION_AND_ASSETS.md](./PROJECT_COMMUNICATION_AND_ASSETS.md) · [ONBOARDING_UX_EXPANSIONS_BUILD_PLAN.md](./ONBOARDING_UX_EXPANSIONS_BUILD_PLAN.md)

This document defines a **dedicated project detail page** for **admin and member** roles — a single screen where everything about one project is visible in isolation: brief, tasks, time entries, budget (admin), messages, team, and project metadata.

The **client** equivalent already exists at `/portal/projects/:id` (see [CLIENT_PORTAL_DASHBOARD_BUILD_PLAN.md](./CLIENT_PORTAL_DASHBOARD_BUILD_PLAN.md)).

---

## Hub v2 — tabbed project screen (current)

The v1 single scroll is replaced by four tabs on `/projects/:id` and `/member/projects/:id`. The same sections and components stay; only the grouping changes. Chat and files stay one click away on every tab.

| Tab | Who | Contents |
|-----|-----|----------|
| **Dashboard** | Admin and member | Open tasks, timer, recent time entries |
| **Details** | Admin and member | Team, Brief |
| **Insights** | Admin only | Budget & billing, Insights. Hidden for members; `#budget` / `#insights` fall back to Dashboard |
| **Workspace** | Admin and member | Client requests, Tasks, Time, Files, Documents |

**Quick tray** (sticky with the tab bar, overlays the page):

- **Messages** — full thread. `#messages` opens the tray and does not change the current tab. A cold load with only `#messages` opens Dashboard with the tray open. Unread badge uses `project.unreadMessageCount`.
- **Files** — same library as Workspace. `#files` still opens the Workspace files section (the full library). The tray is the shortcut from any tab.

**Hash map** (existing list, email, and report links keep working):

| Hash | Result |
|------|--------|
| *(none)*, `#dashboard` | Dashboard |
| `#details`, `#team`, `#brief` | Details, then scroll to the section when it has an anchor |
| `#insights`, `#budget` | Insights (members: Dashboard) |
| `#workspace`, `#requests`, `#tasks`, `#entries`, `#files`, `#documents` | Workspace, then scroll |
| `#messages` | Open the messages tray. Tab comes from `?tab=` when present, otherwise Dashboard |

Shareable tab while the tray is open: `?tab=workspace#messages`.

In-tab jump chips (Team/Brief, Budget/Insights, Requests/Tasks/Time/Files/Documents) still scroll within the active tab.

### v2 check

- [ ] Admin: four tabs; member: no Insights tab and no budget figures
- [ ] Dashboard play on an open task starts the timer flow; recent entries continue or edit
- [ ] `#tasks`, `#entries`, `#team`, `#budget` open the right tab and scroll
- [ ] `#messages` and the project-list unread badge open the chat tray
- [ ] Message-from-task opens the tray with the task chip
- [ ] Files tray and Workspace files both upload and list
- [ ] Tray stays available after switching tabs until it is closed

---

## Table of Contents

1. [Overview](#overview)
2. [Current State](#current-state)
3. [Target State](#target-state)
4. [Information Architecture](#information-architecture)
5. [Page Sections](#page-sections)
6. [API & Server](#api--server)
7. [Frontend](#frontend)
8. [Permissions (admin vs member)](#permissions-admin-vs-member)
9. [Navigation & Deep Links](#navigation--deep-links)
10. [Phased Delivery](#phased-delivery)
11. [Testing Checklist](#testing-checklist)
12. [Key Files Reference](#key-files-reference)

---

## Overview

### Problem

Today, project context is spread across the **Projects list** (`ProjectCard` per row), **Time Entries** (filter by project manually), **Reports**, and modals. Admins and members must mentally stitch together brief, tasks, burn, entries, messages, and team from separate surfaces.

### Proposed outcome

A **Project Hub** route that opens one project in full context — the operational home for day-to-day work on an engagement.

| Persona | Route |
|---------|-------|
| Admin | `/projects/:id` |
| Member | `/member/projects/:id` |

The Projects **list page remains** for browse/filter/archive; cards are **slim summaries** that link into the hub.

---

## Current State

| Area | Behavior |
|------|----------|
| **Projects page** | `Projects.tsx` — filtered list of `ProjectCard` components |
| **ProjectCard (pre-hub)** | Inline: status, billing summary, budget burn bar (admin), `ProjectTaskList`, `ProjectMessagesPanel` |
| **Brief editing** | `ProjectModal` — brief field in create/edit modal, not on card |
| **Time entries** | Separate `/time-entries` page; optional project filter |
| **Budget burn** | `GET /api/projects/budget-burn` — batch on list page; HOURLY only |
| **Team** | `Project.assignedMemberIds` on model; no dedicated UI on card |
| **Messages** | `ProjectMessagesPanel` embedded in card |
| **Single-project GET** | Missing — list is `GET /api/projects` only; `projectsApi` has no `get(id)` |
| **Admin/member hub routes** | Missing — only portal has `/projects/:id` |
| **Client portal** | Full detail at `/portal/projects/:id` — reference UX for brief/tasks/messages layout |

**Gap:** No admin/member route that consolidates entries + budget + team + brief in one scrollable view.

---

## Target State

1. **List → Hub navigation** — Click project title or **Open project** → hub.
2. **Tabbed page** (Hub v2) — Dashboard, Details, Insights, Workspace. Section hashes still deep-link. The v1 single scroll is retired.
3. **Reuse existing components** — `ProjectTaskList`, `ProjectMessagesPanel`, `SanitizedBrief`, `EntryList` subset, budget burn widget.
4. **Role-aware financials** — Budget, rates, and dollar amounts **admin only**; members see hours and tasks without billing totals.
5. **Billing-mode aware budget panel** — HOURLY burn bar, FIXED_PRICE agreed fee summary, HOUR_RETAINER utilization (align with [PROJECT_BILLING_MODES_BUILD_PLAN.md](./PROJECT_BILLING_MODES_BUILD_PLAN.md)).
6. **Projects list slimmed in v1** — Cards show summary + link to hub. Tasks and messages live only on the hub.

---

## Information Architecture

```
Admin                          Member
────────                       ────────
/projects                      /member/projects
/projects/:id   ← HUB          /member/projects/:id   ← HUB
```

**Breadcrumb:** Dashboard → Projects → {Project title}

**Client (unchanged):** `/portal/projects/:id` — separate spec, no budget/entries.

---

## Page Sections

Layout order (desktop — single column, max-width ~960px):

```
┌──────────────────────────────────────────────────────────────┐
│  ← Projects    {Title} · {Client name}    [Status] [Edit*]   │
│  Excerpt / billing mode badge (admin)                        │
├──────────────────────────────────────────────────────────────┤
│  TEAM                                                        │
│  Assigned members (avatars + names) · link to assign in edit │
├──────────────────────────────────────────────────────────────┤
│  BRIEF                                                       │
│  SanitizedBrief · admin: "Edit brief" → ProjectModal         │
├──────────────────────────────────────────────────────────────┤
│  BUDGET & BILLING (admin only)                               │
│  Mode-specific: burn bar | agreed fee | retainer utilization │
│  Period selector: all · month · 30d (reuse Projects page)    │
├──────────────────────────────────────────────────────────────┤
│  CLIENT REQUESTS (#requests)                                 │
│  ProjectTaskSuggestionsPanel — admin approve/decline         │
├──────────────────────────────────────────────────────────────┤
│  TASKS                                                       │
│  ProjectTaskList — CRUD, reorder (admin), Play on open tasks │
├──────────────────────────────────────────────────────────────┤
│  TIME ENTRIES                                                │
│  EntryList filtered to projectId · admin: amounts/rates      │
│  Play on row · Start timer in modal · Add entry (Assigned)    │
├──────────────────────────────────────────────────────────────┤
│  FILES (#files)                                              │
│  ProjectAssetsPanel — Cloudinary library, Internal/Client    │
├──────────────────────────────────────────────────────────────┤
│  DOCUMENTS (#documents)                                      │
│  ProjectDocumentsPanel — Google Docs in the Shared Drive     │
├──────────────────────────────────────────────────────────────┤
│  MESSAGES                                                    │
│  ProjectMessagesPanel — clientVisible + Notify None/@/Team   │
│  Compose-from-task chip; PATCH existing visibility           │
└──────────────────────────────────────────────────────────────┘
* Edit / Archive / Delete — admin only, header actions
```

### Section details

#### Header

| Field | Source |
|-------|--------|
| Title, status, excerpt | `Project` |
| Client name | Populated `clientId` |
| Billing summary | `projectBillingSummary()` (shared helper) |
| Actions | Edit (modal), Archive (if COMPLETED), Delete — admin only |

Back link returns to the list (`/projects` or `/member/projects`). Optional `location.state` preserves list filters.

#### Team

**Query:** `GET /api/projects/:id` includes `assignedMembers` resolved from `assignedMemberIds` (name, picture, role).

**Optional enrichment (v1.1):** Contributors from distinct `TimeEntry.userId` on this project not in assign list — label "Also tracked time".

**Admin:** Edit assignments via Project modal (existing `assignedMemberIds` multi-select).

#### Brief

- Display: `SanitizedBrief` with `Project.brief` / fallbacks (same as portal).
- Admin edit: opens `ProjectModal` focused on the brief tab.

#### Budget & billing (admin only)

| `billingMode` | Widget |
|---------------|--------|
| `HOURLY` | Budget burn bar + `billed / budget` + period label — `GET /api/projects/budget-burn?projectIds[]=:id` |
| `FIXED_PRICE` | Agreed amount (invoiced-to-date deferred) |
| `HOUR_RETAINER` | Pool hours, used hours (from project time entries), adjustment |

Members: **section hidden entirely**.

#### Client requests

Admin/member hub `#requests` above Tasks. Pending client suggestions; admin **Add as task** / **Decline**. Members read-only. See [ONBOARDING_UX_EXPANSIONS_BUILD_PLAN.md](./ONBOARDING_UX_EXPANSIONS_BUILD_PLAN.md) slice C.

#### Tasks

Reuse `ProjectTaskList` with existing props:

- Admin: reorder, delete, `clientVisible` checkbox
- Member: create/update/status toggle, no delete/reorder unless extended
- Admin and member: **Play** on each open task opens `StartTaskTimerModal` (project and task fixed). Starting a `TODO` task sets status to `IN_PROGRESS`. Play is disabled while a timer is already running.

#### Time entries

- Fetch: `GET /api/time-entries?projectIds[]=:id` (existing array param pattern; members filtered to own `userId` **and** the project)
- Reuse `EntryList` with `showRate={isAdmin}` / `showAmount={isAdmin}`
- Header actions: **Start timer** (project prefilled), **Add entry** (`EntryModal`)
- Row **Play**: continue your own entry, or start a new timer for you from someone else's work on this project
- Entry modal: **Start timer** (project + task type; hours not required). Admins see **Assigned** (`TimeEntry.userId`). The live timer always belongs to the logged-in user.
- Sort: newest first; "load more" if >50 entries

#### Messages

Reuse `ProjectMessagesPanel` — expanded by default on the hub; full thread including internal messages; compose with `clientVisible` toggle **and Notify None / @ / Team** for **admin and assigned members**. Existing posts can be flipped anytime (`PATCH`). Task-row message action scrolls here with a project + task chip (`projectTaskId` + `taskTitle` snapshot) and pre-fills @ with the task assignee.

**Shipped follow-ons:** files, unread badges, client task requests, message notify routing — [PROJECT_COMMUNICATION_AND_ASSETS.md](./PROJECT_COMMUNICATION_AND_ASSETS.md).

---

## API & Server

### Option A — Compose existing endpoints (v1)

Hub page parallel-fetches:

| Call | Purpose |
|------|---------|
| `GET /api/projects/:id` | Project + populated client + `assignedMembers` + `mentionableMembers` + `unreadMessageCount` |
| `GET /api/project-tasks?projectId=:id` | Tasks |
| `GET /api/time-entries?projectIds[]=:id` | Entries |
| `GET /api/projects/budget-burn?projectIds[]=:id&startDate&endDate` | Burn (admin) |
| `GET /api/projects/:id/messages` | Messages |

**`GET /api/projects/:id` rules:**

- Workspace-scoped via `getWorkspaceOwnerId`.
- Admin: full project (including billing fields).
- Member: `memberHasProjectAccess`; `stripProjectFinancials`; client populate limited to `name company`.
- Invalid id, other workspace, or member without access → **404** (not 403).

**Pros:** Minimal server diff, reuses auth/scoping already on each route.  
**Cons:** Multiple round-trips — acceptable for v1.

### Option B — Aggregate hub endpoint (follow-up)

`GET /api/projects/:id/hub` — not in v1.

---

## Frontend

### New files

| File | Purpose |
|------|---------|
| `client/src/pages/ProjectHub.tsx` | Shared hub page (role-aware) |
| `client/src/components/projects/ProjectHubHeader.tsx` | Title, client, status, actions |
| `client/src/components/projects/ProjectTeamStrip.tsx` | Assigned member avatars |
| `client/src/components/projects/ProjectBudgetPanel.tsx` | Billing-mode aware budget section |
| `client/src/components/projects/ProjectEntriesSection.tsx` | Filtered EntryList + timer actions |
| `client/src/utils/projectBilling.ts` | Shared billing summary + burn period helpers |

### Routing (`App.tsx`)

```tsx
// Admin layout
<Route path="/projects/:id" element={<ProjectHub />} />

// Member layout
<Route path="projects/:id" element={<ProjectHub />} />
```

Shared `ProjectHub` infers list path from `/member` vs `/projects`.

### Projects list changes (v1 + follow-ons)

- Client-grouped cards (`ClientProjectsCard`): title, status, billing chip, HOURLY burn (admin), **Open project** link.
- Admin **pins** a client; pinned cards first, then A–Z. Members see the same order.
- Unread message badge on the project title (deep-link `#messages`).
- Open-task list under each project starts **collapsed**; expand via “N open tasks”.
- No inline full `ProjectTaskList` or `ProjectMessagesPanel` on the list.

### Design tokens

Use admin redesign panels (`AdminPanel`, `AdminPageHeader`) where the hub lives under admin layout; member layout uses the same tokens via `AdminThemeProvider`.

---

## Permissions (admin vs member)

| Section | Admin | Member |
|---------|-------|--------|
| Brief | Read + edit | Read only |
| Budget & billing | Full | Hidden |
| Tasks | Full CRUD + reorder + clientVisible | Create/update/status |
| Time entries | All workspace entries on project | Own entries only |
| Files | All + upload + visibility toggle; admin may delete any | All on assigned projects + upload + toggle; delete own |
| Documents | List, create, open; admin sees folder access | List, create, open; no access list |
| Messages | All + compose + clientVisible + Notify None/@/Team | Same (no financial leakage) |
| Client requests | Approve / decline | Read-only queue |
| Team | View + edit assignments | View names only |
| Project edit/archive/delete | Yes | No |

Existing middleware on routes enforces this — hub is primarily a **composition layer**.

---

## Navigation & Deep Links

| Source | Target |
|--------|--------|
| Dashboard To-Do project title | `/projects/:id#tasks` (member: `/member/projects/:id#tasks`) |
| Lead conversion | `/projects/:id` after create |
| Resend email (client message) | `/projects/:id#messages` |
| Reports invoice line | `/projects/:id#entries` |
| Client portal (admin view) | Admin opens same project at `/projects/:id` — not portal route |

Use URL hash for tab + section (Hub v2). In-tab chips (`ProjectJumpNav`) cover the sections inside Details, Insights, and Workspace. Messages open the tray (`#messages`), not a page section.

---

## Phased Delivery

| Phase | Name | Outcome | v1 |
|-------|------|---------|----|
| **PH-1** | Hub page | Route + header + brief + tasks + messages | Yes |
| **PH-2** | Entries + timer | Project-scoped EntryList + start timer prefill | Yes |
| **PH-3** | Budget panel | Admin billing-mode widgets + period selector | Yes |
| **PH-4** | Team strip | Assignee display + edit via modal | Yes |
| **PH-5** | List page UX | Slim cards + Open project | Yes (same ship) |
| **PH-6** | Hub API aggregate | Optional `GET /api/projects/:id/hub` | Follow-up |

**v1 ships PH-1–5 together.** Follow-up: aggregate endpoint, contributor enrichment, invoiced-to-date for fixed-price.

---

## Testing Checklist

- [ ] Admin hub loads all sections for HOURLY, FIXED_PRICE, and HOUR_RETAINER projects
- [ ] Member hub hides budget section; entries scoped to own `userId`
- [ ] Invalid / other-workspace project ID → 404
- [ ] Start timer from hub prefills project (and optional task)
- [ ] Play on an entry continues your own hours, or starts a new timer for you from someone else's row
- [ ] Admin entry modal shows Assigned; Start timer does not impersonate the assigned person
- [ ] Messages clientVisible toggle still controls portal visibility
- [ ] Budget burn matches Projects list card for same period filters
- [ ] Deep link `#messages` scrolls to messages section
- [ ] Breadcrumb and back link return to Projects / My projects
- [ ] Slim list cards: tasks collapsed until expanded; no inline message thread
- [ ] `#requests` scrolls to client request queue
- [ ] Notify None does not email teammates who only have Team/@ prefs on

---

## Key Files Reference

| Layer | Location |
|-------|----------|
| Projects list | `client/src/pages/Projects.tsx` |
| Project hub | `client/src/pages/ProjectHub.tsx` |
| Entry modal | `client/src/components/entries/EntryModal.tsx` |
| Client cards | `client/src/components/projects/ClientProjectsCard.tsx` |
| Unread badge | `client/src/components/projects/UnreadCountBadge.tsx` |
| Notify picker | `client/src/components/projects/MessageNotifyPicker.tsx` |
| Client requests | `client/src/components/projects/ProjectTaskSuggestionsPanel.tsx` |
| Project modal | `client/src/components/projects/ProjectModal.tsx` |
| Task list | `client/src/components/projectTasks/ProjectTaskList.tsx` |
| Messages | `client/src/components/projects/ProjectMessagesPanel.tsx` |
| Files | `client/src/components/projects/ProjectAssetsPanel.tsx` |
| Documents | `client/src/components/projects/ProjectDocumentsPanel.tsx` |
| Jump nav | `client/src/components/projects/ProjectJumpNav.tsx` |
| Brief render | `client/src/components/portal/SanitizedBrief.tsx` |
| Budget burn API | `server/src/routes/projects.ts` (`/budget-burn`, `GET /:id`) |
| Project model | `server/src/models/Project.ts` |
| Member projects | `client/src/pages/member/MemberProjects.tsx` |
| Client portal detail (reference) | `client/src/pages/portal/PortalProjectDetail.tsx` |

---

## Changelog

| Date | Change |
|------|--------|
| 2026-10-25 | Entry modal Assigned (admin) and Start timer; row Play continues own entries or starts a timer for you |
| 2026-10-19 | Google Docs tray on hub and portal. Drive layout is client folder, then project folder — [PROJECT_COMMUNICATION_AND_ASSETS.md](./PROJECT_COMMUNICATION_AND_ASSETS.md) |
| 2026-10-16 | Unread badges, workspace pins, client requests, collapsed list tasks, Notify None/@/Team |
| 2026-09-25 | Sticky Jump to chips on hub (and stronger portal chips) |
| 2026-09-25 | Files library + member/anytime message visibility + compose-from-task — [PROJECT_COMMUNICATION_AND_ASSETS.md](./PROJECT_COMMUNICATION_AND_ASSETS.md) |
| 2026-07-17 | Initial build plan — admin/member unified project hub |
| 2026-08-26 | v1 locked: scrollable sections (not tabs); slim list cards in same ship; `GET /api/projects/:id` required; PH-1–5 together |
