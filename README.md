# NeedX

Open NeedX.html in Chrome for an offline demo, or follow [the deployment guide](DEPLOYMENT.md) to publish the site. No Python, database server or API key is required.

## Phase 12 · Deploy the shared demo

Follow the [Render Free, Neon and Resend guide](deploy/render/README.md) to launch from `backend-development`. The [Blueprint](render.yaml) builds the frontend and API together. The guide includes first administrator access and a live verification checklist. Use synthetic data only.

## Phase 11 · Hospital digital twin

On the shared service, choose **3D network → Digital twin** in Staff or the shared Command Center. Use **Adjust scenario** to simulate a supply surge and a delivery. Compare all three paths day by day or save a local replay. See [the simulation guide](backend/README.md#phase-11-hospital-digital-twin).

## Phase 10 · Supply intelligence

Open **3D network → Supply intelligence** on the shared service. Try “Which hospitals will run out of oxygen in seven days?” Compare projected gaps, preview a donor plan or download the daily regional brief. See [the intelligence guide](backend/README.md#phase-10-supply-intelligence) for access, calculations and deployment.

## Phase 9 · Emergency response

On the shared service, open **3D network → Emergency drill** in Staff or the read-only Command Center. Compare projected seven-day shortages before and after simulated relief. The [drill guide](backend/README.md#phase-9-emergency-drills) explains how the model works and how to review a proposed transfer.

## Phase 8 · Fleet and deliveries

In the shared service, open **Staff → Logistics** to register synthetic fleet IDs. Use **Transfers → Fleet dispatch** after approval, then **Track on map** to follow a shipment in the 3D network. See the [delivery walkthrough](backend/README.md#phase-8-deliveries) for simulated routing, alerts and QR receipt.

## Shared inventory preview

The [FastAPI service](backend/README.md) adds PostgreSQL inventory, staff transfers, a read-only Command Center and a live 3D network. The database contains 90 days of synthetic usage. The static deployment and offline HTML keep using the seven-day browser demo.

To run both services locally, create a private .env file in this directory with POSTGRES_PASSWORD set to a randomly generated hex string. Keep the same value when reusing the database volume. Then run these commands with Docker Compose.

    docker compose up --build -d
    docker compose logs api
    docker compose exec api python -m app.readers issue analyst

Open http://127.0.0.1:8000/dashboard?shared=1 and enter the key. Select **3D network** to follow stock risk and shipments. To edit inventory, issue an invitation with `docker compose exec api python -m app.staff 1` and register at http://127.0.0.1:8000/staff. Keep the reader dashboard open in another tab to see changes. Select **Forecast** to compare donors for projected gaps, or **Transfers** in the staff workspace to plan a custom quantity. [Matching and reserve rules](backend/README.md#phase-4-donor-matching-and-transfer-planning) explain the two strategies.

Use docker compose down to stop the services while retaining data.

In **Forecast**, compare baseline and adaptive demand, inspect supply anomalies and review transfer suggestions. Shared readers can rank hospitals by risk. See [model evaluation and alert rules](backend/README.md#phase-5-predictive-intelligence).

For dated inventory, expiry alerts and supplier purchasing, open **Batches**, **Suppliers** and **Orders** in the signed-in hospital workspace. [Phase 7 instructions](backend/README.md#phase-7-batches-suppliers-and-purchasing) include the label format and approval rules.

## Run locally

Use Node.js 24 and open PowerShell in the NeedX project folder. On a fresh checkout, run the setup command first.

    npm.cmd run setup
    npm.cmd run dev

Visit http://127.0.0.1:5173 or the address printed in the terminal. Refresh after edits. Restart after changing the HTML or sample database. Stop with Ctrl+C.

    npm.cmd run build
    npm.cmd run preview

The build produces site/ and NeedX.html. Production preview normally runs at http://127.0.0.1:4173. On macOS or Linux use npm in place of npm.cmd.

    npm.cmd test

With Google Chrome installed, this rebuilds production and starts a temporary test server. Screenshots and performance measurements go into artifacts/. See [QA.md](QA.md).

## Demo walkthrough

- Open `/` for the introduction, or replay it with `/?replay=1`. Move the pointer through the particles or pause motion in the footer. Enter NeedX and Skip introduction both open `/explore`. Skip introduction and reduced motion bypass the zoom.
- Choose a section in Explore NeedX. Click the NeedX wordmark to return, or use the three-dot menu to switch pages. On the FastAPI site, Staff login opens `/staff`. Static previews cannot authenticate staff. The standalone HTML lists only the four offline sections.
- Go straight to /home for the 3D network. Drag horizontally to orbit, use the zoom controls and select a building or choose a hospital by name. Explore network opens the most urgent facility. View inventory takes you to Command Center.
- Use Critical tour and the arrows to inspect the lowest reserves. The sun and moon switch terrain lighting. Rings identify at-risk and critical facilities. Trucks trace suggested or simulated supply movements. The ambulance in Cascade illustrates redirected demand. These are schematic paths, with no vehicle tracking.
- Scroll or use the numbered chapter buttons to follow the oxygen comparison with seed 42. The first view shows eligible donor routes for current sample balances. The later chapters show oxygen-only snapshots. Inspecting a hospital returns to current balances. Skip story leads to the scenario shortcuts.
- Three.js renders the hospital coordinates over a Natural Earth coastline. Elevation and building forms are illustrative. WebGL 2 is optional. The SVG fallback retains hospital selection, route display and the chapter controls.
- In Command Center, search or filter hospitals, inspect shortage alerts and inventory, then choose a donor and apply a demo transfer. Reload to confirm the saved balance. Reset inventory restores the sample.
- The Command Center ticker cycles through facilities with low reserves. Select a name for details. Heatmap emphasizes clusters of low reserves. Press Ctrl+K or Cmd+K to search hospitals or commands. Compare shows two facilities side by side with bars capped at 30 days. Export CSV saves the entire sample inventory. Export both saves every supply for the selected pair even when filtering.
- In Simulator, choose oxygen shortage, coastal flooding or disrupted deliveries. Flooding removes the selected share of each supply in the chosen latitude band, rounding remaining units down. The additional delay shifts supplier arrivals in that band or across the network for disrupted deliveries. These are illustrative stress tests. Neither setting changes saved stock.
- Open /simulator?scenario=flood&preview=12 to start paused on day 12. Compare both policies together or examine one map. The pink and lilac bars count demand shifts without transfers and stock movements with transfers respectively. Click a day to pause there. Present expands playback, and Escape exits. Reduced motion starts paused.
- How it works explains the forecasts, spillover, transfer rules and comparison metrics.

## Data

The [sample database](data/README.md) contains 74 synthetic facilities, 50 supplies and 3,700 records. Every visitor has an independent inventory saved in browser storage. Use one tab for transfers. Clearing site data resets balances. Simulations leave saved stock unchanged.

The JavaScript model uses seeded random draws. Results repeat within this app and can differ from the original Python model. Simulated donors retain more than 21 days of cover. Manual transfers keep at least 30 days. These assumptions are for demonstration only. The map uses bundled Natural Earth geometry.


