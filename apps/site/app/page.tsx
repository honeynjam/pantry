import {
  Agents,
  Connect,
  FinalCta,
  Hero,
  Keyboard,
  LeftOut,
  Questions,
  SelfHost,
  SiteFooter,
  Spaces,
} from "@/components/sections";
import { SiteNav } from "@/components/site-nav";
import { getStarCount } from "@/lib/github";

export default async function Home() {
  return (
    <>
      <SiteNav stars={await getStarCount()} />
      <main>
        <Hero />
        <Agents />
        <Connect />
        <Spaces />
        <Keyboard />
        <SelfHost />
        <LeftOut />
        <Questions />
        <FinalCta />
      </main>
      <SiteFooter />
    </>
  );
}
