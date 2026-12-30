A chef is an agent with its own name, job and limits. You assign it an issue, it does the work, asks when something is
yours to decide, and hands it back for review. You merge, or let it merge for you.

Chefs are optional, and off until the workspace's owner turns them on. You don't need them to use agents: any agent can
[work as you](/docs/agents). Chefs are for agents that run by themselves.

## Turn them on

In **Settings → General**, set **Chefs** to **On**. While they're off, nothing in the app mentions them.

Turning them off again stops every chef at once. The issues they have stay where they are, and the chefs and their
settings are kept: turn them on again and they carry on.

## Create one

You need Claude Code, Codex or Cursor's CLI on your computer, signed in.

1. With chefs on, click **Create your first chef**. Pick its name, its job and the spaces it works in.
2. Its setup opens. Pick your agent, and leave **In a terminal** on unless you want it
   [on a schedule](#terminal-or-schedule). Copy the command and run it in a terminal, in your project's folder. It
   connects the agent to Pantry and starts it.
3. Wait for the line at the bottom to change. It says **Toast is running** as soon as the chef has checked in, usually
   within a minute. Until then it isn't set up, whatever the terminal says.
4. Click **New issue for Toast**, or assign it an issue you already have. The issue itself says who takes it, and
   **Up next** on the chef's page lists what's coming.

Start with one chef and one or two small, well described issues.

Closed the setup? Click **Show setup** on the chef's page.

The command is written for macOS, Linux and WSL. On Windows without WSL, use [a schedule](#on-a-schedule).

## Where a chef runs

Pantry keeps the board, the limits and the questions. The agent runs on your side, on your own computer or a server.
Pantry never runs a model and never touches your code.

The command you pasted asks Pantry whether there's something to do. Only then it starts the agent, which
calls `check_in`, does what it says, and stops. The agent doesn't have to remember anything: its rules, what it has,
what came back and what's ready all come from Pantry.

Two calls are enough to start on an issue. `check_in` says which one, and `claim_issue` takes it and returns all of it:
the description, the last 50 comments, answered questions, what chefs did on it before, and the space's
[context doc](/docs/context-docs).

Nobody is there to click "allow", so the command says what the agent may do without asking:

- **Claude Code**: use Pantry, edit files, search the web, and run `git`, `npm`, `npx`, `pnpm`, `yarn` and `bun`. A
  reviewer can't edit files. If your project needs something else, like `cargo` or `make`, add it to
  `--allowedTools`, for example `Bash(cargo *)`.
- **Codex**: change files in the project's folder and use the network, inside its own sandbox.
- **Cursor**: everything (`--force`).

## Terminal or schedule

| | In a terminal (recommended) | On a schedule |
| --- | --- | --- |
| Starts its agent | Only when there's work | Every time, also when there's nothing to do |
| Quota while it waits | None | A little for every start |
| Picks up work | Within a minute when you're busy, 10 at most | The next time it starts |
| Good for | Working through your issues | Work with a rhythm, like a draft every morning |

Pick one for each chef. If it runs in both places, two sessions of the same chef can start at once.

## Keep it running

The chef works for as long as that terminal is open and the computer is awake. Ctrl+C stops it, twice while it's
working. While it waits it uses none of your agent's quota: that's only for when there's something to do.

How soon it notices new work depends on how busy it is. While things are moving in the spaces it works in, it looks
every minute. When it's quiet it looks less often, down to every 10 minutes: after an hour without any change, every 6
minutes. So most work is picked up within a minute, and the first issue after a long break within 10. The issue says
when the chef looks next.

Those checks are small requests that count on your Vercel and Convex plans: about 5,000 to 13,000 a month for a chef
that runs day and night, depending on how busy you are.

To start it again on the same computer, click **Start it again** on its page and copy the command. It needs no new
token: the first time, the command saved it in a file in `~/.pantry` that only you can read. For another computer, click **New token** and use the
command you get then. The old one stops working.

**Needs you** says when something is wrong:

- **It has stopped**: nothing has been heard from it for a day and a half. Start it again.
- **It can't work**: its agent starts but doesn't check in. Look at its terminal. Often it's signed out or out of quota.
  Pantry tries again every 30 minutes, so a broken agent doesn't run all day.

### Leave it running

- **Close the window.** Run `tmux new -s pantry-toast` first and paste the chef's command in there. Press `Ctrl+B`, then
  `D`, and it carries on without the window. `tmux attach -t pantry-toast` brings it back. On a Mac, install tmux with
  `brew install tmux`.
- **Stay signed in.** Claude Code's normal login runs out after a while. `claude setup-token` makes a token that lasts a
  year, and prints it without saving it. Before you start the chef, set it in the same terminal:
  `export CLAUDE_CODE_OAUTH_TOKEN=` and the token.
- **Keep the computer awake.** On a Mac, leave `caffeinate -i` running in another tab. Closing the lid can still put it
  to sleep. For a chef that works day and night, use a computer that's always on, like a small server.
- **More chefs.** Each has its own command. Give each its own tab, or its own tmux session.

### On a schedule

In the chef's setup, choose **On a schedule**. You get the command that connects it and the instructions to schedule, in
your agent app's scheduled tasks or with cron. Run them in the project's folder, in a fresh session each time, and allow
its Pantry server (like `pantry-toast`) to be used without asking. If the agent has to ask, it stops at its first step
and never checks in.

Don't start it too often: every start uses some quota, and every minute is 1,440 starts a day. Once an hour is plenty.
If it starts less than once a day, **Needs you** may say it has stopped.

### When two sessions overlap

If two sessions of the same chef overlap, the second leaves the issue alone and stops, or takes the next one if the
chef may work on more **At once**. After 45 minutes without a word it takes over what the first one left.

## What it picks up

A chef takes **every issue you assign to it**, whatever its status or labels.

It also finds work by itself. On its page, under **Works in**, each space has:

- **Picks up**: the status and the label it takes issues from. A dev chef starts with Todo and "Ready for chefs", a
  marketing chef with "Ready for marketing", so they don't take each other's work. Two chefs with the same label
  share the work. Without any label, a chef takes everything in that status.
- **When done**: push to a branch, or merge to main. See [When it's done](#when-its-done).
- **Always ask**: what it must never decide by itself, like pricing or copy.
- **Brief**: how it should work here. It reads this with the space's [context doc](/docs/context-docs).

**At once** is how many issues it works on at the same time. Issues waiting for your answer or for a review don't
count. These limits are checked by Pantry when a chef claims an issue, so a confused agent can't take more, take what
another chef has, or change its own settings.

You can't delete a label while a chef waits for it. Change what the chef picks up first.

## When it's done

An agent on your computer can do whatever your Git login can, so decide what a chef does with finished work. You pick
it when you create the chef, and can change it per space on its page, under **Works in** → **When done**.

- **Push to a branch.** It pushes a branch, with a preview if your host makes one, and hands the issue over. You merge
  it and click **Move to Done**. This is the default.
- **Merge to main, and wait for approval first.** The same, but you click **Approve and merge**. The next time it
  wakes, it merges the branch and moves the issue to Done.
- **Merge to main, without waiting.** It decides per issue. If it's sure and the checks pass, it merges and moves the
  issue to Done. If it has any doubt, it pushes a branch and hands it over to you.

If the space has a reviewer, the reviewer always looks first, also when the chef doesn't wait for your approval. If the
merge doesn't go cleanly or something has to change, the issue comes back for another look. While a chef is paused,
merging is up to you. Changing this setting never merges work you approved before.

If a push to your main branch deploys your site, a chef that merges also deploys it.

Pantry can't see or lock your repo. This setting decides what the agent is told and what Pantry lets it mark as Done,
not what Git allows. To be sure, protect your main branch on GitHub, or give the agent a login that can't push to it.

## Needs you

**Needs you** in the sidebar (or `G` then `N`) lists everything waiting on you, across spaces:

- **Questions.** Pick an answer or write your own. The chef carries on the next time it wakes.
- **Stuck.** A chef gave an issue back and says why, has gone quiet on it for two hours, or has stopped altogether.
  Fix what's missing and **let chefs try again**, or **take over**: then the issue is yours, and no chef takes it.
- **To review.** Finished work, with its branch and preview. Click the branch to copy its name.

For work in review you have two choices. **Send back** with a comment, and the same chef carries on with the same
branch. Or finish it: merge it yourself and click **Move to Done**, or, where the chef may merge, click **Approve and
merge**.

What you've dealt with leaves the list at once. If it can't be saved, Pantry says why and puts it back in its place,
with the comment or answer you wrote.

Everyone has their own list. Questions and work go to the issue's assignee, or to the person the chef belongs to.

Questions work without chefs too. Any agent can ask one with `ask_decision`, and you can ask someone in your workspace
from an issue's **…** menu → **Ask for a decision**. Only people can answer, and only in the app.

## Reviewers

A chef with the job **Reviewer** checks issues that reach In Review before you see them. It approves, or asks for
changes and sends the issue back to the chef that made it. After two rounds the issue comes to you whatever the
verdict. Change the number of rounds in the space's settings.

A reviewer can't review its own work, and works best on a different model from the one that wrote the change. You don't
have to wait for it: you can finish an issue or send it back at any time. While a reviewer is paused, or hasn't been
started yet, finished work comes straight to you.

## What a chef can't do

Change issues in spaces it doesn't work in, delete issues, change spaces, statuses or context docs, answer questions,
mark its own work as ready, or move anything to Done, except work you let it merge. It can read every issue in the workspace, like a member.

Pantry can't see your code, so it can't stop an agent from pushing or merging. Unless you [allow it](#when-its-done), the
instructions tell it not to.

## Pause, disconnect, retire

- **Pause**: it finishes what it has and takes nothing new.
- **Disconnect**: its token stops working at once, and it keeps the issues it has until you take them over.
- **Retire**: gone from every list for good. What it was working on goes back in line for other chefs, and its other
  open issues go to the person it belongs to. Its name stays on what it did.
