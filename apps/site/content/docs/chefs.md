A chef is an agent with its own name, job and limits. It picks up issues you mark ready, asks when something is yours
to decide, and hands the work back for review. You approve and merge.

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

1. With chefs on, open **Settings → Chefs** and click **Create your first chef**. Pick its mascot, name and job, and the spaces it
   works in.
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
- **Brief**: how it should work here. It reads this with the space's [context doc](/docs/context-docs).

**At once** is how many issues it works on at the same time. Issues waiting for your answer or for a review don't
count. These limits are checked by Pantry when a chef claims an issue, so a confused agent can't take more, take what
another chef has, or change its own settings.

You can also assign an issue to a chef by hand. It takes that one first, whatever its labels.

## Needs you

**Needs you** in the sidebar (or `G` then `N`) lists everything waiting on you, across spaces:

- **Questions.** Pick an answer or write your own. The chef carries on the next time it wakes.
- **Stuck.** A chef gave an issue back and says why, or has gone quiet for two hours. Fix what's missing and **let
  chefs try again**, or **take it back**.
- **To review.** Finished work, with its preview link when there is one. **Approve** it, or **send it back** with a
  comment and the same chef picks it up again.

Approving records your OK. It doesn't merge, deploy or change the status: do that yourself, then move the issue to
Done.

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
mark its own work as ready, or move anything to Done. It can read every issue in the workspace, like a member.

Pantry can't see your code, so it can't stop an agent from pushing or merging. The instructions tell it not to. To be
sure, protect your main branch, or give the agent credentials that can't push to it.

## Pause, disconnect, retire

- **Pause**: it finishes what it has and takes nothing new.
- **Disconnect**: its token stops working at once.
- **Retire**: gone from every list for good. Its name stays on what it did.
