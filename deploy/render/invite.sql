-- Run privately in the Neon SQL Editor after /ready succeeds.
-- The result is a single-use hospital 1 admin invitation. It expires in 24 hours.
WITH secret AS MATERIALIZED (
    SELECT gen_random_uuid()::text AS code
), issued AS (
    INSERT INTO invitations (fingerprint,facility_id,role)
    SELECT encode(sha256(convert_to(code,'UTF8')),'hex'),1,'admin' FROM secret
    RETURNING expires_at
)
SELECT code AS invitation_code, expires_at FROM secret CROSS JOIN issued;
