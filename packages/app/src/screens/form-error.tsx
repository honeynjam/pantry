import { CircleAlertIcon } from "lucide-react";

/** Form-level error: icon + text + colour, announced to screen readers. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="text-destructive flex items-start gap-2 rounded-md bg-[color-mix(in_oklab,var(--danger)_9%,transparent)] px-3 py-2.5 text-sm"
    >
      <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </div>
  );
}

/** A `fallback` for `describeError` where the message already says what failed. */
export const WENT_WRONG = "Something went wrong on the server. Try it again.";

/** Better Auth and Convex errors → a sentence a person can act on. */
export function describeError(error: unknown, fallback: string): string {
  if (error && typeof error === "object") {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === "object" && "message" in data && typeof data.message === "string")
      return data.message;
    if ("message" in error && typeof (error as { message?: unknown }).message === "string") {
      const message = (error as { message: string }).message;
      // Unexpected server errors ("[CONVEX M(issues:move)] [Request ID: …] Server Error …") mean
      // nothing to the reader: say what failed instead.
      if (message && !message.startsWith("[CONVEX")) return message;
    }
  }
  return fallback;
}
