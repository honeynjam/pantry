import { chefHealth, type ChefSigns } from "@pantry/backend/rules";
import { timeAgo } from "../lib/format";
import { looksAgain } from "./status";

const ONLY_WHILE = "It only runs while its terminal or schedule does, and the computer is awake.";

/** Whether a chef that has run before still does, and if not, what to look at. */
export function Health({ name, agent, now }: { name: string; agent: ChefSigns; now: number }) {
  const seen = agent.seenAt === null ? "" : `Last seen ${timeAgo(agent.seenAt, now)}.`;
  const [title, detail] = {
    new: ["", ""],
    running: [`${name} is running.`, looksAgain(agent, now) ?? seen],
    away: [`${name} hasn't been seen for a while.`, `${seen} ${ONLY_WHILE}`],
    stopped: [`${name} has stopped.`, `${seen} ${ONLY_WHILE}`],
    failing: [
      `${name} can't work.`,
      "Its agent starts but doesn't check in. Its terminal says why: often it's signed out or out of quota.",
    ],
  }[chefHealth(agent, now)];
  return (
    <>
      <span className="text-foreground">{title}</span> {detail}
    </>
  );
}
