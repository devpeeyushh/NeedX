# NeedX on Render Free and Neon

Deploy the shared synthetic demo from [backend-development](https://github.com/devpeeyushh/NeedX/tree/backend-development). One Docker web service serves React, FastAPI and WebSockets on one Render URL. Neon holds the database. Resend delivers verification and recovery codes over HTTPS. Vercel stays separate. Use synthetic data only. This setup has no uptime guarantee or independent backup service.

## 1. Create an empty Neon project

1. Sign in to [Neon](https://console.neon.tech/). Create a Free project called `needx` in AWS Asia Pacific (Singapore). Choose PostgreSQL 17 if offered. Use a new empty database dedicated to NeedX.
2. In **Connect**, select the default database and owner role. Switch **Connection pooling** off. Copy the PostgreSQL connection string only. Exclude the `psql` command and surrounding quotes.
3. Keep the complete URL private. Its host must omit `-pooler`. Retain `sslmode=require` and the supplied channel binding setting. The listener needs a session-level connection. See [Neon connections](https://neon.com/docs/connect/connect-from-any-app) and [pooling limitations](https://neon.com/docs/connect/connection-pooling).

## 2. Set up email

1. Sign in to [Resend](https://resend.com/api-keys) and create a sending-only API key. Save it privately.
2. For a solo test, set the sender to `onboarding@resend.dev` and register using your Resend account email. [The test sender can only email your own address](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain).
3. To invite other addresses, [verify a sending domain](https://resend.com/domains) and use an address at that domain. Domain ownership may cost money. No SMTP settings are needed on Render.

## 3. Deploy the Blueprint

1. In the [Render Dashboard](https://dashboard.render.com/) choose **New → Blueprint**. Connect GitHub and grant access to `devpeeyushh/NeedX`.
2. Choose branch **backend-development** and Blueprint path **render.yaml** at the repository root. Name the Blueprint `needx`. No merge into main is needed.
3. Confirm the preview lists one Free web service in Singapore. If the service name is unavailable, choose an unused name in your Blueprint before applying. No Render Postgres database is required.
4. Enter the following three settings privately in Render. Never commit them, include them in screenshots or paste them into chat.

| Setting | Value |
| --- | --- |
| DATABASE_URL | Direct Neon URL from step 1 |
| RESEND_API_KEY | Resend sending key |
| RESEND_FROM | Test sender or verified sender address |

5. Apply the Blueprint. Watch **Events → Logs**. On a new database expect `Imported 3700 balances and 333000 observations`. Later starts should report `Already imported`. If startup fails, check the log before retrying. Never delete the database to fix a deployment.
6. Open the assigned HTTPS URL exactly as shown by Render. The service accepts that default hostname. A custom domain requires a corresponding change to the trusted host configuration. Future code deployments use the branch's passing checks. Review [Blueprint changes](https://render.com/docs/infrastructure-as-code) separately because configuration syncs can affect running services.

The [Blueprint](../../render.yaml) sets production mode, the Docker context, startup command and health check. It uses Render's PORT and RENDER_EXTERNAL_HOSTNAME. The startup step migrates and seeds the database before serving requests. Do not add a paid pre-deploy command. If using a manual Web Service instead, copy the exact settings from the Blueprint, leave Root Directory blank and include NEEDX_ENV=production.

## 4. Activate the first administrator

1. Visit `/health` and `/ready` on the generated URL. Expect status values `ok` and `ready`. The first checks the process. The second checks database access, required tables and dataset.
2. Open **Neon → SQL Editor** in the same database. Copy and run [invite.sql](invite.sql) once. Privately copy the returned `invitation_code`. This grants hospital 1 administrator access and expires after 24 hours or first use.
3. Open `/staff`, select **Register**, enter your email and click **Send verification code**. Use the emailed code within 15 minutes. Enter a unique password of 12–128 characters and the separate invitation code. Leave **New hospital** unchecked. Click **Create account**.
4. Visit `/staff?view=network`. Confirm **Live**, open **Digital twin** and play the timeline. Refresh and check that the session persists. Test both themes.
5. Optional read-only access. Run [reader.sql](reader.sql) privately in Neon and paste the returned key into `/dashboard?shared=1`. Each run replaces the previous presentation key. Keys expire in seven days. Revoke early with `DELETE FROM readers WHERE username='presentation';`. Avoid sharing admin credentials or keys in public demos.

## 5. Check the launch

- Test a sample stock change in one session and confirm the other session refreshes. Check the browser WebSocket request at `/api/v1/staff/live` for status 101. Confirm a redeploy preserves the new balance.
- Use a controlled mailbox for password recovery. Check Resend's delivery log for rejected messages. NeedX intentionally avoids logging codes or provider response bodies.
- Check Neon storage and compute usage, and arrange backups before relying on stored data. Keep a recoverable copy before schema upgrades. Render deployment rollback alone cannot reverse database changes.
- [Render Free](https://render.com/docs/free) can sleep after 15 minutes without inbound traffic. Expect a cold start after inactivity. Scheduled summaries run only while the process is awake. Open listeners and background database queries can consume Neon compute while the service runs.
- A 400 origin error usually means the wrong hostname or scheme. Use the assigned HTTPS domain. The Render entrypoint relies on Render's [managed TLS](https://render.com/docs/tls) and preserves the socket peer for rate limits. Visitors behind the same proxy can share a limit. Do not expose this entrypoint directly without the Render edge.
- If live updates reconnect repeatedly, verify the direct Neon URL and project availability. If email fails with HTTP 403, check the sender domain and test recipient restriction. Change secrets in **Render → Environment** and redeploy.
