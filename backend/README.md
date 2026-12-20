# Shared inventory

Run from backend with Python 3.12 and an empty PostgreSQL 17 database. Supply DATABASE_URL through your environment. Use a dedicated test database for tests.

    python -m pip install -r requirements-test.txt
    python -m alembic upgrade head
    python -m app.seed
    python -m pytest

The import is transactional. Repeating the same import leaves balances alone. Conflicting data fails the import.

data/history.csv has no header. Each row contains a facility ID, medicine ID and 90 daily usage counts from oldest to newest. January 1, 2025 is an artificial starting date. The importer compares the latest seven observations of every pair to data/sample.json. All data is synthetic.

## Read-only API

    python -m app.readers issue analyst
    python -m uvicorn app.main --host 127.0.0.1 --port 8000

Open /docs and use Authorize with the issued key. Keys expire in seven days. Reissuing for the same username invalidates the previous key. Revoke with python -m app.readers revoke analyst. Each reader sees the entire synthetic network. Store keys privately and use HTTPS outside loopback.

The /api/v1 routes provide network, alerts, recommendations/{facility_id} and history/{facility_id}/{medicine_id}. The forecast still uses the most recent seven days with weights 1,1,2,2,4,4,6. The 90-day history is available for analysis. No stock write endpoints exist.

## Shared Command Center

Build the frontend from the project root with npm run setup and npm run build before starting FastAPI. Open http://127.0.0.1:8000/dashboard?shared=1 and paste the reader key into the form. The key stays in memory until a reload or disconnect. Revocation takes effect on the next request. Refresh fetches the latest balances. The regular /dashboard route, Simulator, network story and offline file still use browser-local demo data.

For the integration test, start Uvicorn on port 8017 against a seeded test database. With the Python environment active and DATABASE_URL set, run node shared.test.js from frontend. The test creates and revokes an isolated reader.

## Hospital accounts

Run python -m app.staff 1 to issue a single-use administrator invitation for hospital 1, or python -m app.staff new to authorize a new synthetic hospital. Share the invitation privately. Invitations expire after 24 hours. Administrators can invite managers and viewers for their own hospital. Sessions expire after eight hours. Use only synthetic data and local test credentials. Serve over HTTPS beyond loopback.

New facilities start with zero balances for the catalog. They are excluded from the forecast network until consumption history is available. Run the fixture tests on a fresh test database before onboarding new facilities or changing balances.

## Phase 2 hospital workspace

Use /staff on the FastAPI server. The static Vercel demo has no staff authentication. Register with an invitation and a unique test password of 12 to 128 characters. Select New hospital only with a new hospital code. Use a separate browser profile to test another hospital at the same time.

| Role | Access |
| --- | --- |
| Viewer | Own hospital inventory, movements and participating transfers |
| Inventory manager | Viewer access plus receipts, usage, losses, requests, cancellation, dispatch and receipt confirmation |
| Hospital administrator | Manager access plus approval, rejection and staff invitations |

Staff actions operate on one hospital per account. Balances update automatically. Refresh is also available. Stock adjustments require a reason. Each movement records the actor, date, quantity and resulting balance. The shared forecast uses available stock after reservations and the historical sample demand. New usage entries stay in the movement ledger and do not change historical training data.

A recipient requests whole units from a donor. Only a donor administrator can approve or reject. Approval reserves stock, dispatch removes it from the donor, and receipt credits the recipient. The recipient may cancel before dispatch. Cancellation releases any reservation. Manual approvals check availability. The demo recommendation reserve is advisory for this manual workflow.

For end-to-end tests use a separate fresh database and the same server as the shared dashboard test. Set NEEDX_TEST_DB=1 and run node staff.test.js from frontend. This test creates synthetic accounts and changes stock. Never use it with a database you want to keep unchanged.

## Phase 3 live updates

Open /staff?view=network or select **3D network** in /dashboard?shared=1. Both use the existing terrain, with a flat map fallback. The public story remains a simulation. Test by recording usage in another staff tab or by dispatching and receiving a transfer across two profiles. The sender and recipient see the route from dispatch until receipt. Routes illustrate endpoints and have no GPS data.

The staff map shares facility names, locations, types and aggregate risk for hospitals with forecast history. Only the current hospital includes its lowest-cover medicine and days remaining. Staff only see shipments involving their hospital. Readers see all mapped shipments and risk details. A new facility needs usage history for inclusion. Each session keeps up to 12 recent alerts in memory. Movement and transfer histories provide the durable record.

Serve the UI and API together over HTTPS outside loopback. Forward WebSocket upgrades for /api/v1/staff/live, preserve Host and Origin, and configure trusted proxy headers so Uvicorn sees the external scheme. Allow idle timeouts longer than 35 seconds. Use a direct PostgreSQL connection or session pooling for LISTEN. Each worker uses one persistent listener connection. No additional migration is required after Phase 2.

Application transactions publish through PostgreSQL on commit. Direct SQL edits bypass notifications. The browser fetches authenticated snapshots on subscription and reconnection, and polls every 15 seconds during outages. Missed notifications are not replayed. Integration tests exercise a dropped socket, a risk change and the shipment lifecycle on a disposable database.

## Phase 5 predictive intelligence

Use **Forecast** in the staff workspace or shared Command Center. Readers can rank hospitals by risk and select one to inspect. Staff see their own hospital. The authenticated reader endpoint `GET /api/v1/priorities` returns scores by facility ID. Both forecast endpoints retain the baseline fields and include a hospital risk and per-supply adaptive estimates. No additional migration is required after 007.

**Baseline** remains the default for transfer planning. **Adaptive** fits a constrained ridge regression for each supply. After 28 days, non-overlapping weekly training examples compare the previous week's deviation from the expanding mean with the following week's deviation. A quadratic penalty shrinks the coefficient toward zero, bounded between zero and one. The model blends the final seven-day and 90-day means with that weight. All windows assume a constant daily rate. Recorded stock edits change availability and alerts, while the synthetic training history stays fixed.

Run `python -m app.backtest` with DATABASE_URL configured. The four rolling weekly tests refit at each forecast origin. Across 14,800 predictions, aggregate absolute error divided by total observed usage was 3.7402% for adaptive and 3.7287% for baseline. The baseline performed slightly better overall. The UI reports each supply's mean absolute weekly error in units. These results only describe the synthetic weekly task. Neither 14-day nor 30-day performance has been validated.

**Priority** is an illustrative 0–100 index. The supply score starts at 100 with zero cover and falls linearly to zero at 30 days of adaptive cover. Zero demand creates no pressure. Any anomaly adds ten points once, capped at 100. A ledger mismatch raises the minimum to 80. The highest supply score determines hospital risk. Facilities without complete histories have no score. Map colors continue to use the seven-day baseline from the network story.

**Anomalies** use the first 83 days as a reference. A weekly spike exceeds the reference mean by more than the largest of one unit, 35% of the mean or three standard deviations divided by √7. Recorded usage in the last 24 hours is flagged above the mean plus the largest of one unit, 50% of the mean or three standard deviations. The ledger check compares stock with the latest recorded balance where present, and reservations with approved outbound transfers. These checks run on forecast refresh, including live stock updates. They cannot establish the physical count.

**Early review** opens projected adaptive gaps within 14 days. Switch models to compare and use **Find donors** to deduct open requests before reviewing a transfer. Review anomalies with staff before acting. No automated transfer or approval occurs. All examples are for synthetic inventory only.

## Phase 4 donor matching and transfer planning

Upgrade an existing database with `python -m alembic upgrade head` before starting the updated API. Migration 007 adds a nullable plan ID to transfers. Manual requests keep their existing approval workflow.

Managers and administrators can use **Transfers** to select a supply and enter the total shortage in the planner. **Forecast** prefills the selected supply's gap. Enter the full shortfall before open transfers. The planner subtracts pending requests, approved quantities and in-transit stock once. Pending requests can still be rejected. Readers can preview from **Forecast** in the shared Command Center.

- **Fewest donors** takes a nearby full match first. If no single hospital can supply the remainder, it takes the largest eligible surplus, breaking ties by straight-line distance.
- **Shortest distance first** takes nearby surplus first. Both strategies stop at three donors and show any unmatched units. Distances use coordinates, with no traffic or travel-time data.
- Donors need 90 consecutive days of usage. Their eligible surplus excludes reserved stock and retains 30 days at the higher of the weighted seven-day rate, the 90-day average and one unit per day.
- **Find donors** creates a preview. Refresh matches after changes. Sending rechecks the allocation under inventory locks and writes all pending requests together. Changed allocations require another review. Transfer history shows the shared plan reference. Each donor approves independently with a second reserve check. Plans are not guarantees of delivery. Cancel individual pending requests from Transfers if needed.

## Supply forecast supporting the planner

Select **Forecast** in /staff or open /dashboard?shared=1 as a reader, select **Forecast** and choose a hospital. Select a supply to see its 90 daily observations. **Review gaps** opens the staff list filtered to projected 7-day shortfalls. The alert updates with inventory and clears once available stock covers projected usage.

GET /api/v1/staff/forecast uses the staff session's facility. GET /api/v1/forecast/{facility_id} requires a reader key. Both accept horizon=7, 14 (default) or 30. Each estimate needs 90 consecutive days. Multiply mean daily usage by the horizon, round up and subtract stock net of reservations. Positive shortfalls are rounded up to whole units. Incoming shipments count after receipt. Current stock is live but the synthetic usage series is fixed. The existing map still uses the 7-day weighted mean, so risk labels can differ.

Run `python -m app.backtest` from backend with DATABASE_URL configured. For each series, predict the final four weeks one at a time using only earlier observations (62, 69, 76 and 83 days). The panel reports mean absolute weekly error in supply units. Across 14,800 synthetic predictions the sum of absolute errors divided by total recorded usage was 3.73% for the expanding mean and 5.42% for the weighted 7-day baseline. This aggregate weights high-volume supplies heavily and combines different units. It does not establish performance for individual hospitals, longer horizons or real data.

## Phase 7 batches, suppliers and purchasing

Run `python -m alembic upgrade head` before starting the combined API. Migration 009 adds batch data and 010 adds purchasing. Existing balances and quick receipts without dates stay undated. The synthetic seed has no batch identifiers, prices or suppliers. Use /staff with a hospital administrator account to try all three new tabs.

- **Batches** records dated receipts, manufacturing dates, expiry dates and optional INR unit costs. The register sorts by expiry. Stock is usable through its expiry date in India. Warnings cover the next 30 days. Expired units remain on hand until disposal but are unavailable to forecasts, consumption and transfers. Record disposal only after removing the entire expired lot. If reserved stock prevents disposal, resolve the affected reservations first.
- Usage, ordinary loss and dispatch allocate the earliest nonexpired batches first, then undated balances. Reservations remain at supply level. Dispatch records each batch, and receiving preserves its dates and unit cost. A shipment that expires in transit arrives blocked. Stock history shows batch allocations. The register lists separate receipt lots even when a batch code repeats.
- The waste summary covers all recorded history for the hospital. Expired stock on hand, expired disposals, all priced losses, losses with missing costs and consumption in the last 30 days of shelf life are separate measures. The latter is an indicator of timely usage, not proof of avoided waste. Unit totals combine different supply units.
- **Scan QR or barcode** uses the browser's native BarcodeDetector with camera permission on HTTPS or localhost. A keyboard scanner or manual entry works in Label code. Use an internal ID such as MED_01 or a QR value such as `MED_01|A21|2026-01-01|2028-01-01`. Review the supplied fields, enter quantity and save. Arbitrary manufacturer product codes are not mapped. No images are uploaded.
- **Suppliers** lets administrators add contacts, edit lead times and deactivate suppliers. **Orders** lets managers and administrators request purchases directly or draft the unmatched remainder from Find donors. The planner deducts requested and ordered units. Each purchase covers one supply and one full delivery. An administrator approves it and the lead time sets the due date. Record the delivered batch to receive it once. An administrator can cancel approved orders. Nothing is sent to a supplier.
- All three tabs are scoped to the signed-in hospital. Viewers have read-only access. The static site and shared reader dashboard do not manage purchases. The generated sample.json uses catalog order to avoid repeating supply and hospital IDs. The original fixture in data/ stays unchanged.

For the browser purchasing test, run `node supply.test.js` from frontend with the same isolated server and variables as staff.test.js. The test uses a simulated camera and detector, creates synthetic records and checks the real API.

## Phase 11 hospital digital twin

Rebuild the combined service using the existing deployment configuration. The schema stays at revision 012. Open **Digital twin** in the staff network at `/staff?view=network` or the authenticated reader dashboard at `/dashboard?shared=1`. For a specific hospital, focus it before opening the twin or change it under **Adjust scenario**. The default example uses Basrur, oxygen, 300% demand and an illustrative 9,000-unit delivery on day four.

- A run uses one query for current available balances and the latest 90 consecutive observations per hospital for the selected supply. Opening quantities are rounded down to whole units. Sites without complete history are grey. Run again to refresh the frozen snapshot.
- **Normal** projects the fitted daily demand model with current inventory. **Emergency** scales the selected hospital's opening stock and daily demand. **Intervention** applies those same settings and adds a one-time external delivery before local demand on the selected day. No other arrivals, expiry changes or orders are modelled.
- A local gap occurs when a hospital cannot meet its own demand. After all local needs are served, the largest gaps redirect demand first to the two closest peers with remaining stock. Those peers carry depleted balances into later days. Orange routes illustrate redirected demand. All movements, service capacity and travel are simplified. This synthetic exercise cannot predict actual patient outcomes.
- The chart counts hospitals with local gaps each day. The slider and timeline show cumulative unmet and redirected units. Gap days saved compares the selected path against emergency hospital-days with local gaps. Recovery is the first day after the target's final local gap, provided that day falls within the projection. A simulated delivery cannot undo earlier unmet demand.
- Save replay keeps the five most recent saved simulations per hospital or reader view in this browser's local storage. People sharing the browser profile can access them. Only use synthetic data. Loading a replay restores its captured frames at day zero. **Remove** deletes a stored replay. Nothing is submitted to the transfer or purchasing workflows.
- Run `NEEDX_TEST_DB=1 node twin.test.js` in frontend with the staff test environment on a disposable database. The test uses facility 8. The shared test covers reader access. The API accepts 7, 14 or 30 days, 100–1,000% demand, 0–300% opening stock and a single delivery of 0–10,000,000 units.

## Phase 10 supply intelligence

Rebuild the combined service or install the updated requirements and run `python -m alembic upgrade head` (revision 012) before restarting. Open `/staff?view=network` or `/dashboard?shared=1` and select **3D network → Supply intelligence**.

- Use the question box for one catalog supply and a 7, 14 or 30 day horizon. Try “Where is oxygen available in 14 days?” or “Which hospitals are at risk?” A duration in the question overrides the dropdown. Reset restores the seven-day overview. The local keyword parser filters forecasts and cannot execute commands or answer general questions.
- The existing model learns from 90 consecutive synthetic daily observations. The score is the percentage of assessed hospitals with no projected gap across the selected supplies. Missing histories are excluded. The map compares available inventory with rounded projected demand. Green means covered, amber means a gap, red means at least half of demand is uncovered and grey means no forecast. The largest uncovered fraction determines priority. Availability means coverage for the horizon, not an offer to donate.
- Regional readers can preview proposals. Staff see item details and submitted decision history for their own hospital only. Managers and administrators can compare nearest and fewest-donor strategies. Preview subtracts open transfer requests and purchases from the projected gap, then shows up to three donor legs with the existing 30-day reserve. The projected outcome assumes every commitment arrives. The live score still reflects available stock.
- Sending a proposal rechecks the forecast and donor plan. Each donor must approve its request. Decision history lists the 30 most recent submitted recommendations and current transfer outcomes. Browsing and comparing plans do not create records.
- A background worker checks every 30 seconds and stores the first regional snapshot per India inventory day. Downloading today's brief can also trigger capture. The PDF and CSV use that same fixed seven-day snapshot across all supplies. Days offline are not backfilled. No files are emailed. All results are for synthetic demonstrations.
- Run `NEEDX_TEST_DB=1 node intelligence.test.js` from frontend against a freshly seeded disposable service with the same environment as staff.test.js. It creates and submits a synthetic request at hospital 67. The shared reader test covers preview-only access.

## Phase 9 emergency drills

Use the shared server at `/staff?view=network` or `/dashboard?shared=1`. Select **Emergency drill**, a scenario, an epicentre, a radius and a demand multiplier. The centre defaults to the focused hospital, the staff hospital or the first available location. Switch between **Before relief** and **With relief**. Select a list entry to focus on a hospital. Recalculate refreshes the plan, including any newly opened requests. No additional migration or external API is needed.

- The simulation uses one illustrative supply per scenario. Flood uses ORS, epidemic uses oxygen and mass casualty uses saline. These are synthetic stress tests. They do not detect real events or provide clinical guidance.
- Each site needs 90 consecutive days of observations. The existing adaptive model fits a daily estimate, then the drill applies the selected multiplier to seven days of demand inside the radius. Additional demand is the difference from the rounded baseline. Open transfers and purchases are assumed to arrive for planning purposes, including pending requests. This can overstate coverage.
- Sites with the largest unmet share are served first, with absolute shortages breaking ties. Each draws on the nearest available outside donors. Capacity is decremented after each leg and retains the existing conservative 30-day reserve. The model assumes concurrent trips without checking vehicle availability. First arrival is the shortest modelled travel time. Surplus used is the share of eligible donor capacity allocated. Gaps closed counts hospitals with a positive gap fully covered by proposed legs.
- Authenticated readers and staff can run the read-only simulation. Only managers and administrators at the proposed destination can open a prefilled transfer draft for that site. Review quantities, open commitments and availability before choosing **Send request**. Existing approvals and dispatch rules still apply. The scenario itself has no persistent incident record.
- Run `NEEDX_TEST_DB=1 node emergency.test.js` from frontend with the isolated server used by staff.test.js. The test uses synthetic facility 22. Reader coverage runs in shared.test.js.

## Phase 8 deliveries

Apply migration 011 with `python -m alembic upgrade head` before starting the new service. Use synthetic records only. Quick dispatch keeps the existing Receive action. Transfers already in transit before migration have no timing data and retain manual receipt.

1. As a sending administrator, register a vehicle and a driver in **Logistics**. Use demo IDs. Mark the vehicle refrigerated to support the cold-chain simulation.
2. Request stock at the recipient hospital. At the sender, approve the request, then open **Fleet dispatch**. Standard selects the cheapest corridor. Urgent selects the fastest with cost as the tie-breaker. Dispatch reserves both resources until receipt.
3. In **Logistics**, choose **Track on map**. The staff network shows inbound and outbound trips. The shared reader map omits driver and vehicle labels. Only hospitals with forecast history appear. WebSocket events refresh the snapshot. The map interpolates motion between events and holds at the destination until receipt.
4. The sender can add a 15-minute stop or simulate a refrigerated temperature excursion. An excursion blocks receipt until a receiving administrator acknowledges it. This demo generates all readings and cannot establish product safety.
5. At the sender, issue a QR label and pass it to the receiving staff member privately. Each replacement invalidates the previous code. At the recipient, scan on a compatible HTTPS or localhost browser, or type the code and select **Look up**. Verify the supply and quantity before **Confirm delivery**. Codes expire after 24 hours. An authenticated receipt records the staff member and releases the fleet. A code alone cannot verify a physical delivery.

Distances use two illustrative legs based on hospital coordinates. Local assumes 30 km/h plus 5 minutes. Bypass assumes 56 km/h plus 9 minutes and ₹85 extra. Estimated cost starts at ₹50 plus ₹12/km or ₹16/km refrigerated. The log counts shipments with an added delay or elapsed time beyond the original estimate, including open trips. Mean duration covers confirmed deliveries. Estimated spend covers all outbound dispatches. There is no GPS, traffic, billing or sensor integration.

Run `node journey.test.js` and `NEEDX_TEST_DB=1 node logistics.test.js` from frontend against a freshly seeded disposable service with the same settings as staff.test.js. The browser test uses hospitals 4 and 5.

## Phase 6 account controls

Run `python -m alembic upgrade head` to install migration 008. Existing accounts start unverified. The localhost demo keeps invitation-based registration. Email verification and recovery controls appear when SMTP is configured. Production requires verification. See the [deployment and recovery guide](../deploy/README.md) for account limits, audit access and backups. Do not enter patient information.
