You need a GitHub account. Vercel and Convex accounts are created along the way. Both are free for personal use,
but Vercel's Hobby plan is for non-commercial use only.

## Deploy

1. **Click "Deploy with Vercel"** on the [Pantry repo](https://github.com/honeynjam/pantry) and sign in to Vercel
   with GitHub.
2. **Repository:** Vercel copies the repo into your GitHub account (a clone, not a fork). Keep the name or change it.
3. **Root Directory** is already set to `apps/web` by the button. Leave it, and leave the build and install
   settings alone. If the form shows the repo root instead, click **Edit** next to Root Directory and pick
   `apps/web`.
4. **Add the Convex integration** when Vercel asks (it's pre-selected): accept the terms and create a new Convex
   project. Under **Deployment Region**, choose the one nearest to you: it
   [can't be changed later](#pick-your-regions). Keep both **Production** and **Preview** enabled and leave **Custom
   Prefix** empty.
5. **Deploy.** The build deploys your Convex functions, creates the auth secret on your Convex deployment (once;
   it survives redeploys), points Convex at your production URL and builds the web app.
6. **Open your production URL** (`https://<project>.vercel.app`). The setup screen creates your account and
   workspace. You become the owner, and from then on sign-up is invite-only.

Then [onboarding](/docs/onboarding) starts.

> If the setup screen says **"One more step"**, the deploy key wasn't allowed to set environment variables. Copy
> the one-line command it shows (run it from `packages/backend` in a clone, with `--prod`), or add
> `BETTER_AUTH_SECRET` in the Convex dashboard → Settings → Environment Variables, then reload.

## What runs where

- **Vercel** serves the web app and the MCP endpoint (`/api/mcp`), and passes sign-in requests (`/api/auth`) straight
  on to Convex.
- **Convex** holds your data and runs every change, so all screens update live.
- Only production deploys run. Preview builds are skipped, so they never touch your Convex data. Every push to your
  repo's production branch redeploys the web app and Convex together, and runs any data migrations.

## Pick your regions

Your data stays in the region you choose for Convex, and moving it means starting a new deployment and importing
everything there. So choose it before the first deploy. Convex charges 30% more outside the US.

Vercel runs the web functions in Washington, D.C. unless you change that. That's right for Convex in US East. If yours
is somewhere else, put them next to it, or every call your agents make crosses that distance:

1. In Vercel, open the project → Settings → Functions → **Function Regions**.
2. Pick the region closest to your Convex deployment, for example Dublin (`dub1`) for Convex in Ireland. The Convex
   dashboard shows yours under Settings → General.
3. Redeploy. The setting only counts for new deployments.

If you run the web app somewhere else, run it close to Convex too.

## A CDN of your own

Vercel serves Pantry's pages from close to the visitor and clears them on every deploy: there's nothing to set up. If
you run the web app elsewhere with a CDN in front, the pages ask it to check with your server each time, so nobody gets
a page from before an update. To have the CDN serve them itself, which is quicker for people far from your server:

- Let it keep pages, but never `/api/*`, `/sign-in`, `/sign-up` or `/oauth/*`. The whole address counts, with what's
  after the `?`: the same page has a second form that only the app asks for.
- Clear it after every update. A page from before one points to files that are gone.

Files under `/_next/static/` never change, so any cache can keep them for good.

## Check it's healthy

`GET https://<your-app>/api/instance` returns your instance's name, its Convex URLs, the server version and whether
the auth secret is still missing (`"needsSecret": false` when it's fine). If something's off, see
[Troubleshooting](/docs/troubleshooting).

## Your own domain

In Vercel, open the project → Settings → Domains and add it. Then redeploy, so sign-in uses the new address.
