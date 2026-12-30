An issue has a title, a Markdown description, a status, a priority, an assignee, labels, a due date and comments.
Each one keeps a timeline of every change, and changes made by agents are tagged "via MCP". Issues brought in
by an [import](/docs/import-export) start with one entry tagged "via import".

## Create an issue

Press `C` anywhere, or click **New issue**. `Cmd+Enter` (`Ctrl+Enter` on Windows and Linux) creates it: the dialog closes
right away, and a note shows the issue's key a moment later. To add several in a row, tick **Create more**. The dialog
then stays open and starts empty again.

What you typed doesn't get lost. If an issue can't be created, the dialog opens again with everything in it and says
why. Without a connection, the issue is created once you're back online, as long as you keep the page open. If you
reload before that, the dialog comes back with your text.

## Statuses

Every workspace has six statuses: **Backlog, Todo, In Progress, In Review, Done** and **Canceled**. Rename,
recolour and reorder them in Settings; they can't be added or removed. Nothing changes status automatically:
you (or your agent) move an issue when work starts and when it's done.

## Priority and labels

Priorities are Urgent, High, Medium, Low or none. Urgent is the only one shown in colour, so it stands out in a
list. Labels belong to the workspace: add, rename, recolour and delete them in Settings.

## Sub-issues

Split work with sub-issues. They go one level deep, and always stay in their parent's space and project.

## Views

- **List** groups a space's issues by status or by project.
- **Board** shows a column per status, or a row of columns per project when grouped by project.
- **My issues** shows everything assigned to you, across spaces.
- **Home** starts with what's on your plate: how many issues you have open, due in the next seven days and overdue,
  then the ones to look at first (dated ones by date, then the furthest along and the most urgent).

Lists filter by status, assignee, priority and label. Filters live in the URL, so you can bookmark or share them.

An issue's header shows its space and project: click either one to go there. `Esc` takes you back to the list or board
you opened the issue from, with its filters. If you opened it some other way, like a link, `Esc` goes to its project,
or to its space when it has no project.

Going back, with `Esc` or your browser's back button, puts you where you were in the list, with the issue you opened
marked, so `J` goes on to the next one. If it moved or is gone, the issue that took its place is marked instead. Opened
from the sidebar, a list starts at its top.

### The board

Columns are a quiet header (status, name and count) over the cards; point at a header for **+** (new issue in
that column) and **…** (hide the column). A card shows its key, project and assignee, the title, then one line of
metadata: priority, sub-issue progress, due date and labels. Labels that don't fit show as a count ("+2"); open the
issue to see everything.

Empty columns start hidden, in **Hidden columns** at the end of the board. Hide any column from its **…** menu;
click a hidden column to show it again. Pantry remembers which columns you hid, per space, on that device. You can
drop a card on a hidden column to move it there.

### Drag and drop

Drag issues to reorder them or move them on:

- **On the board**, drag a card within its column to reorder it, or to another column to change its status. When
  the board is grouped by project, dragging to another project's row changes the project too.
- **In a list grouped by status**, drag a row up or down to reorder it, or into another group to change its status.
  The list and the board share one order, so a reorder in one shows in the other.
- **In a list grouped by project**, drag a row into another project's group to move it there. The status stays the
  same, and the drop line stays among the issues with that status.
- **In My issues**, which is sorted by last update, drag a row to another status group to change its status. There
  is no reordering there; the group you can drop into lights up and says "Drop to move here".

The whole row or card is the handle: it lifts after a few pixels of movement, so a click still opens the issue. A
line shows where it will land. **Esc** cancels. If you selected issues with `X`, dragging one of them moves them
all, in their order. From the keyboard, focus an issue, press **Space** to pick it up, the arrow keys to move it, and
**Space** or **Enter** to drop it. Sub-issues always stay in their parent's project: drop one on another project and it
stays put, with a note saying why.

## When you come back

Home, My issues, Needs you, the lists and boards of the last five spaces and the last ten issues you opened show at
once, as they were on your last visit, and catch up a moment later. Until then you can read, filter, copy and
start a comment or a new issue, but not change what's there, so what you see from last time never overwrites something
newer. If your server can't be reached, Pantry says so and keeps showing them.

Your browser keeps that copy for up to seven days, with the descriptions and comments of those ten issues. It isn't
encrypted: sign out on a computer you share, and it's gone.

## Right-click menus

Right-click an issue (in a list, on the board, in My issues or in an issue's sub-issues) for its menu:

- **Status, Priority, Assignee, Labels, Project** and **Due date**, each a submenu with the current value ticked;
- **Select**, in a list or on the board, to change several issues at once;
- **Open in new tab** and **Add sub-issue**;
- **Copy link**, **Copy key** and **Copy title**;
- **Delete issue…**, after the same confirmation as on the issue page.

If you right-click an issue you've selected, the menu acts on the whole selection and says how many issues
("3 issues"). Right-click any other issue and it acts on that issue only. With the menu open, the letter keys
work as they do in a list: `S` opens the status picker, `P` priority, `A` assignee, `L` labels, `D` due date,
`I` assigns to you and `X` selects the issue.

From the keyboard, press `Shift+F10` (or the menu key) on the focused issue. Text fields and selected text keep
your browser's own menu.

## Editing fast

Changes show at once and sync in the background, and everyone else sees them without a reload. In lists and on
the board, select issues with `X` or their checkboxes and change status, assignee, priority, labels, project or due
date for all of them at once. While something is selected, a bar at the bottom says how many and has buttons for the
status, assignee, labels and priority; `Esc` clears the selection. See
[Keyboard shortcuts](/docs/keyboard-shortcuts).

Descriptions and comments use a Markdown editor that keeps your agents' Markdown as written: tables, HTML, task
lists and links survive a round trip, and blocks you don't edit are saved exactly as they were.
