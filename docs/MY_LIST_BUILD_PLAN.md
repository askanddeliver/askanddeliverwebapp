# Dashboard To-do and Tab Layout — Build Plan

**Status:** Shipped. Phases 1–5 are in the app. To-do can be filled from Today, the project list, the project hub, and open-task rows. Client and server typecheck passed, and the pin-control files lint clean. A signed-in click-through of the checklist below is still open: the browser session stops at Auth0.

The dashboard already lists every open task, grouped by client and project. That view is the right inventory. It is a poor place to decide what to do next: tasks stay collapsed inside each project, and the only order is `ProjectTask.order` inside one project. Setting priority there means opening project after project.

This plan does two things:

1. **Reshape both dashboards** the way the project hub was reshaped: a stable header, then tabs. The screen you land on is for starting work. Scanning every open task, and studio operations, move to their own tabs.
2. **Add a personal To-do** on that landing screen. It is a short ordered list of active projects and open tasks the person pinned. Play on a row starts the timer.

The full open-task inventory stays in the app. It moves to an **Open work** tab and stops being the priority editor. Shared task order stays on the project hub, where that project’s tasks already live.

---

## What each screen is for

| Surface | Job | Order |
|---------|-----|--------|
| **Today** (dashboard default) | Stat strip, timer, quick entry, recent entries, and **To-do** | To-do order belongs to that person |
| **Open work** | Every open task on active projects, grouped by client, plus the internal-workspace card for admins | Display only. Pin onto To-do from a row. Do not drag `ProjectTask.order` here |
| **Operations** (admin only) | Lead pipeline and member capacity | Unchanged widgets, off the landing screen |
| **Project hub** | One project’s tasks | `ProjectTask.order` drag stays here |

---

## Decisions (locked for v1)

1. **Tabs match the project hub.** Underline tabs, `role="tablist"`, selection stored in `?tab=` the same way `ProjectHubTabs` uses `tab`. Default is `today`. Unknown values fall back to `today`. A member who opens `operations` lands on `today`.
2. **The stat strip stays above the tabs** on every tab. Admin: Today, This week, Active projects, Outstanding. Member: Today, This week, My projects, Open tasks. Members do not gain an Outstanding figure.
3. **Today holds the start-work tools.** Timer, quick entry, recent entries, and (once built) To-do. Setup prompts for missing task types or projects stay on Today.
4. **Lead pipeline and capacity leave the landing screen.** They render on Operations and load when that tab is opened. The landing screen does not wait on them.
5. **Open work is the inventory.** Same `DashboardTaskList` and, for admins, `InternalWorkspaceTodoCard`. Status cycling and Play stay. Dashboard drag-reorder of project tasks comes off this tab. Reordering a project’s tasks remains on the project hub.
6. **To-do is one list per person**, keyed by `extractUserId`. Admin and member lists are independent. No shared team list. Client portal users do not get one.
7. **Two pin kinds.** `PROJECT` starts time on the project with no task. `TASK` starts time on that task. Pinning a project does not add its tasks. Both may exist for the same project.
8. **Add from the work, and from To-do.** Pin controls sit on Open work, the project list, the project hub, and task rows. To-do also has an Add control so an empty Today tab is usable.
9. **Eligible targets.** Active projects the caller can see. Tasks in `TODO` or `IN_PROGRESS` on those projects. Internal work is allowed on the same list, with an Internal label.
10. **Ineligible pins stay stored and stay hidden.** Pausing, completing, or archiving hides the row. Reopening shows it again in its previous place. Deleted projects or tasks drop the pin on the next read. A member who loses access stops seeing the row; the pin remains if access returns.
11. **Cap: 30 pins** per person, including hidden ones. The 31st add returns 400.
12. **Play reuses the start-timer modal.** Task type stays an explicit choice. A project row sends no `projectTaskId`. A task row does. Starting a `TODO` task still sets it to `IN_PROGRESS`. A project row does not change task status.
13. **To-do order never writes `ProjectTask.order`.**

---

## Dashboard shell

Shared component `client/src/components/dashboard/DashboardTabs.tsx`, used by `Dashboard.tsx` and `MemberHub.tsx`. Visual pattern copies `ProjectHubTabs`: icon, label, primary underline, horizontal scroll on narrow screens.

| Tab id | Label | Who | Panel |
|--------|-------|-----|--------|
| `today` | Today | Admin and member | Timer, quick entry, To-do (Phase 3), recent entries |
| `work` | Open work | Admin and member | Grouped open tasks. Admin also gets the collapsed internal card |
| `operations` | Operations | Admin only | `LeadPipelineSnippet` and `CapacityWidget`, same two-column grid they use now |

Today layout, top to bottom:

- Two columns from the `xl` breakpoint, same 7 / 5 split the dashboard uses now. To-do is the wide column. Timer and quick entry are the narrow column. On a phone, timer and quick entry come first, then To-do.
- Recent entries span the full width under both columns, capped at 10, with the existing link to the entries page.

Until Phase 3, the wide column on Today is empty aside from a one-line note that the to-do lands there. Do not leave the full open-task list on Today as a stand-in.

Open work is full width. It is no longer squeezed beside the timer.

Operations keeps the current pipeline and capacity cards. Fetch `dashboardApi.getPipeline()` and `dashboardApi.getCapacity()` on the first visit to the tab, then keep the result in state. Today’s load no longer requests them. Lead stats used only for an “Open leads” fallback on the stat strip can stay out of the landing fetch as well. The admin strip already prefers `adminSummary`.

Header, subtitle, and error banner stay above the tabs.

---

## To-do data model

New model `TodoItem` in `server/src/models/TodoItem.ts`, exported from `server/src/models/index.ts`.

`ProjectTask.status === 'TODO'` is the task’s own state. `TodoItem` is the personal pin. They are different records.

```ts
interface ITodoItem {
  userId: string;              // extractUserId
  workspaceOwnerId: string;
  kind: 'PROJECT' | 'TASK';
  projectId: ObjectId;
  projectTaskId?: ObjectId;    // required for TASK; omit for PROJECT
  order: number;
  createdAt: Date;
  updatedAt: Date;
}
```

Indexes:

- `{ userId: 1, order: 1 }`
- Unique `{ userId: 1, projectId: 1, projectTaskId: 1 }`

Omit `projectTaskId` on project pins so the unique index allows one project pin per person. On a task pin, set `projectId` from the task document. Ignore a client `projectId` that disagrees with the task.

Scoping matches `TimeBlock`: `userId` is the person. `workspaceOwnerId` is how every write proves the target belongs to this workspace.

---

## API

Mount `/api/todo` in `server/src/index.ts`.

Middleware: `checkJwt`, then `requireMemberOrAdmin`.

Handlers use `asyncHandler` and `createError`. Every write loads the project and, for a task pin, the task:

- `project.userId === workspaceOwnerId`
- caller is admin, or `memberHasProjectAccess(...)`
- project `status === 'ACTIVE'`
- task pin: task is in the workspace, `task.projectId` matches, status is `TODO` or `IN_PROGRESS`

| Method | Path | Behavior |
|--------|------|----------|
| `GET` | `/api/todo` | `{ items, hiddenCount }`, items sorted by `order`. `items` are eligible rows only. `hiddenCount` counts stored pins that are hidden. Drop pins whose project or task document is gone. |
| `POST` | `/api/todo` | `{ kind: 'PROJECT', projectId }` or `{ kind: 'TASK', projectTaskId }`. Existing pin returns 200. New pin appends (`order = max + 1`) and returns 201. Cap returns 400. |
| `DELETE` | `/api/todo/:id` | Owner only. 404 otherwise. |
| `PUT` | `/api/todo/reorder` | `{ ids: string[] }` is the visible items in the new order. Hidden pins stay in their current slots. 400 when the set does not match the visible items. |

### Response item

```ts
{
  _id: string;
  kind: 'PROJECT' | 'TASK';
  order: number;
  project: {
    _id: string;
    title: string;
    status: 'ACTIVE';
    clientName: string;
    isInternal: boolean;
  };
  task?: {
    _id: string;
    title: string;
    status: 'TODO' | 'IN_PROGRESS';
  };
}
```

No rates, amounts, budgets, or earned rates.

### Backup

Full workspace backup (`POST /api/export/backup`, `scope: 'full'`) includes `todoItems` for that `workspaceOwnerId`. Preset-scoped backups omit them. Do not add a restore path unless backup restore already writes every collection.

---

## To-do panel

`client/src/components/dashboard/TodoPanel.tsx` on the Today tab of both dashboards.

Client types: `TodoItem` in `client/src/types/index.ts`. Client methods: `todoApi.getAll`, `add`, `remove`, `reorder` in `client/src/services/api.ts`.

**Row:** drag handle, kind label (`Project` or `Task`), primary title (task title or project title), secondary line (client, plus project title on task rows), Internal pill when needed, Play, Remove.

Flat list. The person’s order is the sort. Do not group by client.

**Empty state:** “Add a project or an open task to decide what is next.” Phase 5’s Add control sits in the header. Before that phase, the sentence is enough, and Open work plus the project screens are how rows get on the list.

**Reorder:** dnd-kit, same sensors as the task lists. Optimistic order, then `todoApi.reorder`. On failure, reload and surface the page error.

**Play:** `StartTaskTimerModal`. Task rows pass the task. Project rows pass `projectTask={null}`.

Modal changes:

- Open when `project` is set, with or without a task.
- Context line shows client and project, and the task title only when a task is present.
- `onStart` takes `projectTaskId` as `string | undefined`.
- A started task in `TODO` is patched to `IN_PROGRESS`. Project rows skip that patch.
- Admin dashboard uses `showRate={isAdmin}`. Member hub uses `showRate={false}`.
- A running timer still blocks Start inside the modal.

**Remove** calls `DELETE` and drops the row.

If `hiddenCount > 0`, one line under the list: “N to-do items are hidden because the project or task is no longer open.” No second list in v1.

---

## Pin controls

`client/src/components/dashboard/TodoToggle.tsx`: pin icon, `aria-pressed`, “Add to to-do” / “On to-do”.

| Place | Target |
|-------|--------|
| Active project row in `ClientProjectsCard` | `PROJECT` |
| Project hub header when the project is `ACTIVE` (`/projects/:id` and `/member/projects/:id`) | `PROJECT` |
| Open task rows in `ProjectTaskList` | `TASK` |
| Open task rows in `DashboardTaskList`, including the internal card | `TASK` |

Paused, completed, and archived projects, and completed tasks, do not show the control. The toggle adds or removes. It does not reorder other rows.

Each of those screens loads the caller’s to-do once so the icon is correct without a request per row.

---

## Add from To-do

Header action **Add** on `TodoPanel`:

1. Searchable list of `ACTIVE` projects already loaded on the dashboard.
2. A chosen project offers “Add project” and that project’s open tasks from memory.
3. Targets already pinned are marked and do not post again.
4. New rows append at the bottom.

No new search endpoint.

---

## Phases

One PR per phase.

| Phase | Outcome | Done when |
|-------|---------|-----------|
| **1** | Tab shell on admin and member dashboards | Stat strip stays on top. Today has timer, quick entry, and recent entries. Open work has the grouped task list and no task-order drag. Operations has pipeline and capacity, fetched on first open. Member has no Operations tab. |
| **2** | `TodoItem` API and backup field | Get, add, remove, and reorder enforce visibility, eligibility, the cap, and idempotent add. Full backup includes `todoItems`. |
| **3** | To-do on Today | Both dashboards reorder, remove, and Play project rows and task rows. |
| **4** | Pin from the work | Toggles on the project list, project hub, task list, and Open work rows. State matches after refresh. |
| **5** | Add from To-do | The Add control pins an active project or an open task already loaded on the dashboard. |

Phase 1 ships on its own and is the usability change. Phases 2–3 put the priority list on the screen Phase 1 cleared. If an empty To-do is awkward to try out, fold Phase 5 into the Phase 3 PR and leave Phase 4 as the pin-from-context pass.

---

## Permissions

| Action | Admin | Member | Client |
|--------|-------|--------|--------|
| Today and Open work | Yes | Yes | No |
| Operations | Yes | No | No |
| Read and edit own to-do | Yes | Yes | No |
| Pin a project | Any active workspace project | `memberHasProjectAccess` and active | No |
| Pin a task | Open task on a workspace project | Open task on a project they can access | No |
| See another person’s to-do | No | No | No |
| Change `ProjectTask.order` from the dashboard | No. Project hub only | No | No |

Member timer and to-do payloads stay free of rates and budgets.

---

## Edge cases

| Case | Behavior |
|------|----------|
| `?tab=` missing or unknown | Today |
| Member opens `?tab=operations` | Today |
| Same target pinned twice | Second `POST` returns the existing row |
| Task completed, or project paused / completed / archived | Hidden, counted in `hiddenCount`, shown again if it becomes eligible |
| Project or task deleted | Pin removed on the next `GET` |
| Member loses access | Row hidden. Pin kept |
| Internal project | Same list, Internal pill |
| Timer already running | Play opens the modal. Start stays disabled |
| 31st pin | 400 and a visible message that the list holds 30 items |
| Reorder id set does not match | 400. Client reloads |
| Drag on Open work | No drag handle. Project hub still reorders that project’s tasks |

---

## Testing checklist

Phase 1

- [ ] Admin landing screen shows the stat strip, timer, quick entry, and recent entries. Pipeline and capacity are not on it.
- [ ] Operations shows pipeline and capacity. Refresh on `?tab=operations` stays there. Those requests are absent from the first Today load.
- [ ] Open work shows client-grouped open tasks. Admin still has the internal card. Tasks cannot be dragged. The project hub still reorders tasks.
- [ ] Play and status cycling still work on Open work.
- [ ] Member hub has Today and Open work, the member stat strip, and no Operations tab. No rates.
- [ ] Narrow viewport: timer stack before the rest of Today. Tabs scroll instead of wrapping into an unreadable row.

Phase 2

- [ ] Member cannot pin a project they cannot access.
- [ ] Admin can pin any active project and an open task on it.
- [ ] A task pin stores the task’s project when the body disagrees.
- [ ] A second add does not duplicate.
- [ ] Paused projects and completed tasks are absent from `items` and included in `hiddenCount`.
- [ ] Deleting the project removes the pin on the next read.
- [ ] The 31st create returns 400.
- [ ] Reorder rejects a partial id list.
- [ ] Client role receives 403.
- [ ] Full backup JSON contains `todoItems` and no rates on those rows.

Phase 3

- [ ] To-do is on Today for admin and member. Open work is unchanged.
- [ ] Dragging To-do changes only that user’s order.
- [ ] Play on a task sends `projectId`, `taskTypeId`, and `projectTaskId`, and moves `TODO` to `IN_PROGRESS`.
- [ ] Play on a project sends `projectId` and `taskTypeId` and no `projectTaskId`. No task status changes.
- [ ] Member start modal shows no rates.
- [ ] Start is blocked while a timer is running.
- [ ] Remove stays gone after refresh.

Phase 4

- [ ] Active projects and open tasks can be pinned and unpinned from the project list, hub, task rows, and Open work.
- [ ] Paused projects and completed tasks show no pin control.
- [ ] Icon state survives refresh.
- [ ] A member only sees pin controls on projects they can open.

Phase 5

- [ ] Add offers only active projects and their open tasks.
- [ ] Already-pinned targets are not posted again.
- [ ] New rows land at the bottom.

---

## Out of scope

- Shared lists, due dates, notes, reminders
- Client portal
- Auto-pin from assignment or from the running timer
- Completing work from the To-do panel (Open work and the project hub already cycle status)
- Writing To-do order back onto `ProjectTask.order`
- A hidden-items manager beyond the count line
- New operations widgets beyond the pipeline and capacity cards that already exist

---

## Files

| Phase | Files |
|-------|--------|
| 1 | `client/src/components/dashboard/DashboardTabs.tsx`, `client/src/pages/Dashboard.tsx`, `client/src/pages/member/MemberHub.tsx`, `client/src/components/dashboard/DashboardTaskList.tsx` (dashboard callers stop passing reorder) |
| 2 | `server/src/models/TodoItem.ts`, `server/src/models/index.ts`, `server/src/routes/todo.ts`, `server/src/index.ts`, `server/src/routes/export.ts` |
| 3 | `client/src/types/index.ts`, `client/src/services/api.ts`, `client/src/components/dashboard/TodoPanel.tsx`, `client/src/components/timer/StartTaskTimerModal.tsx`, both dashboard pages |
| 4 | `TodoToggle.tsx`, `ClientProjectsCard.tsx`, `ProjectHub.tsx`, `ProjectTaskList.tsx`, `DashboardTaskList.tsx` |
| 5 | `TodoPanel.tsx` Add popover |

When Phase 1 ships, note the tabs in `ARCHITECTURE.md` on the dashboard row. When Phase 3 ships, note that To-do is a per-user pin list and Open work is the full inventory.

---

## Related docs

- [DASHBOARD_TODO_BUILD_PLAN.md](./DASHBOARD_TODO_BUILD_PLAN.md) — shipped open-task panel and Play modal. That panel becomes the Open work tab.
- [BLOCK_TIME_AND_INTERNAL_WORKSPACE_BUILD_PLAN.md](./BLOCK_TIME_AND_INTERNAL_WORKSPACE_BUILD_PLAN.md) — internal card stays on Open work. Internal items can still be pinned onto To-do.
