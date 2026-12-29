import { Badge } from "@pantry/ui/components/badge";

export function BetaBadge() {
  return (
    <Badge
      variant="outline"
      className="h-4.5"
      title="Built from the source's documentation and sample exports, not yet from many real files. Check the review closely, and tell us what looks off."
    >
      Beta
    </Badge>
  );
}
