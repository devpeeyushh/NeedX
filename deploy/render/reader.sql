-- Optional. Replaces the previous seven-day presentation key immediately.
WITH secret AS MATERIALIZED (
    SELECT gen_random_uuid()::text AS code
), issued AS (
    INSERT INTO readers (username,token_hash,expires_at)
    SELECT 'presentation',encode(sha256(convert_to(code,'UTF8')),'hex'),now()+interval '7 days' FROM secret
    ON CONFLICT (username) DO UPDATE SET token_hash=excluded.token_hash, expires_at=excluded.expires_at
    RETURNING expires_at
)
SELECT code AS reader_key, expires_at FROM secret CROSS JOIN issued;
