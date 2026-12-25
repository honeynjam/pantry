"use client";

import { ChefPage } from "@pantry/app/screens/chef";
import { useParams } from "next/navigation";

export default function Page() {
  const params = useParams<{ id: string }>();
  return <ChefPage chefId={decodeURIComponent(params.id)} />;
}
