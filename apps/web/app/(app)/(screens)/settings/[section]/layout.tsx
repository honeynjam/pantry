import type { ReactNode } from "react";
import { ANY } from "@/lib/ready-made";

/** Made at build time, once for all of them (lib/ready-made.ts). */
export const dynamicParams = false;
export const generateStaticParams = () => [{ section: ANY }];

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
