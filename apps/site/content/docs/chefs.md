A chef is an agent with its own name, job and limits. It picks up issues you mark ready, asks when something is yours
to decide, and hands the work back for review. You approve and merge, or let it merge for you.

Chefs are optional, and off until the workspace's owner turns them on. You don't need them to use agents: any agent can
[work as you](/docs/agents). Chefs are for agents that run by themselves, on a schedule.

## Turn them on

In **Settings → General**, set **Chefs** to **On**. While they're off, nothing in the app mentions them.

Turning them off again stops every chef at once: their tokens are refused, and the issues they have stay where they
are with nobody on them. The chefs and their settings are kept, so you can turn them back on later.

## Where a chef runs

Pantry keeps the board, the limits and the questions. The agent runs on your side: Claude Code, Codex, Cursor or
anything else that speaks MCP, on a machine and a schedule you choose. Pantry never runs a model and never touches
your code.

An agent wakes up, calls `check_in`, does what it says, and stops. It doesn't have to remember anything: what it has,
what came back and what's ready all come from Pantry.

## Create one

1. With chefs on, open **Settings → Chefs** and click **Create your first chef**. Pick its mascot,
   name and job, the spaces it works in, and whether it pushes to a branch or merges when it's done.
2. On its page, click **Create token**, then copy the command for Claude Code, Codex or Cursor and run it where the
   agent runs. Each chef gets its own MCP entry, like `pantry-toast`, so two chefs on one machine never mix.
3. Copy its **instructions** and put them on a schedule: every 15 to 30 minutes, in a fresh session each time. Use
   your agent app's scheduled tasks, or cron.
4. Add the label **Ready for chefs** to an issue in Todo. The chef takes it the next time it wakes.

Start with one chef and one or two small, well described issues.

## What it may pick up

On the chef's page, under **Works in**, each space has:

- **Picks up**: the status it takes issues from, Todo or Backlog.
- **With all of** and **And any of**: the labels an issue needs. "Ready for chefs" is there from the start. Without
  any label, the chef takes everything in that status.
- **Always ask**: what it must never decide by itself, like pricing or copy.
- **When done**: push to a branch, or merge to main. See [When it's done](#when-its-done).
- **Brief**: how it should work here. It reads this with the space's [context doc](/docs/context-docs).

**At once** is how many issues it works on at the same time. Issues waiting for your answer or for a review don't
count. These limits are checked by Pantry when a chef claims an issue, so a confused agent can't take more, take what
another chef has, or change its own settings.

You can also assign an issue to a chef by hand. It takes that one first, whatever its labels.

## When it's done

An agent on your computer can do whatever your Git login can, so decide what a chef does with finished work. You pick
it when you create the chef, and can change it per space on its page, under **Works in** → **When done**.

- **Push to a branch.** It pushes a branch, with a preview if your host makes one, and hands the issue over. You merge
  it and move the issue to Done. This is the default.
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
- **Stuck.** A chef gave an issue back and says why, or has gone quiet for two hours. Fix what's missing and **let
  chefs try again**, or **take it back**.
- **To review.** Finished work, with its preview link when there is one. **Approve** it, or **send it back** with a
  comment and the same chef picks it up again.

Approving records your OK. By default it doesn't merge, deploy or change the status: do that yourself, then move the
issue to Done. Where the chef may merge, the button says **Approve and merge**.

Everyone has their own list. Questions and work go to the issue's assignee, or to the person the chef belongs to.

Questions work without chefs too. Any agent can ask one with `ask_decision`, and you can ask someone in your workspace
from an issue's **…** menu → **Ask for a decision**. Only people can answer, and only in the app.

## Reviewers

A chef with the job **Reviewer** checks issues that reach In Review before you see them. It approves, or asks for
changes and sends the issue back to the chef that made it. After two rounds the issue comes to you whatever the
verdict. Change the number of rounds in the space's settings.

A reviewer can't review its own work, and works best on a different model from the one that wrote the change. While a
reviewer is paused, finished work comes straight to you.

## What a chef can't do

Change issues in spaces it doesn't work in, delete issues, change spaces, statuses or context docs, answer questions,
mark its own work as ready, or move anything to Done, except work you let it merge. It can read every issue in the workspace, like a member.

Pantry can't see your code, so it can't stop an agent from pushing or merging. Unless you [allow it](#when-its-done), the
instructions tell it not to.

## Pause, disconnect, retire

- **Pause**: it finishes what it has and takes nothing new.
- **Disconnect**: its token stops working at once.
- **Retire**: gone from every list for good. Its name stays on what it did.
