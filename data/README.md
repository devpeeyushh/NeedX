# Sample database

`sample.json` is the canonical, synthetic database used by the app. No Python, SQL server, credentials, or external service is required.

- `facilities`: 74 facility objects with ID, name, type, latitude and longitude.
- `medicines`: 50 supply definitions with ID, name and unit.
- `samples`: 3,700 tuples of `[facilityId, medicineId, initialStock, day1Usage, ..., day7Usage]`.

The dataset was compacted from the supplied `backend/seed_data.json`. The standalone build uses sample.json. The PostgreSQL importer also reads history.csv, with 90 synthetic daily observations per facility and supply. See [the import notes](../backend/README.md).

The browser derives weighted demand, forecasts and donor recommendations. Changes to stock are stored under `needx:stock:v1` in localStorage. Reset inventory restores the bundled stock. Simulations never update inventory. Each browser/origin has independent demo state; this is not a shared multi-user database. Use one active tab when applying transfers.

To replace the data, keep the documented schema, IDs and record counts, then run `npm run build` and `npm test`. Real shared inventory would require a server API, authentication and transactional storage.
