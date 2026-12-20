# Deploy NeedX

For the combined staff workspace, email verification, WebSockets, PostgreSQL and backups, use the [Phase 6 deployment guide](deploy/README.md). The static options below serve the browser demo.

## Upload a prebuilt site

1. Sign in at [Netlify Drop](https://app.netlify.com/drop).
2. Drag the site folder into the upload area. If using NeedX-deploy.zip, extract it first and drag the folder containing index.html.
3. Open the HTTPS address Netlify provides. Reload /dashboard and /simulator directly, then run both scenarios.
4. After editing the source, run npm.cmd run build and upload the refreshed site folder to the same project’s Deploys page.

Only upload the contents of site for manual deployment. The site uses root paths, so use a domain root. No credentials or environment variables are required. [Netlify deployment documentation](https://docs.netlify.com/deploy/create-deploys/)

## Deploy from Git

Extract NeedX-source.zip and commit the extracted contents to a repository. Import the repository into Netlify or Vercel. Choose the folder containing package.json and netlify.toml as the project root. Use Node.js 24.

| Host | Install | Build | Output |
| --- | --- | --- | --- |
| Netlify | Included in build | npm --prefix frontend ci && npm run build | site |
| Vercel, Other preset | npm --prefix frontend ci | npm run build | site |

The included netlify.toml and vercel.json supply these settings. See [Netlify build settings](https://docs.netlify.com/build/configure-builds/overview/) and [Vercel configuration](https://vercel.com/docs/project-configuration/vercel-json).

After publication, test a transfer, reload to confirm it persisted, then check a private window for a fresh inventory. Sample balances are local to each browser and domain. Shared stock across users would require a database service and authenticated API.
