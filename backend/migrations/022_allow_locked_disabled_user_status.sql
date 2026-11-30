-- Extend only the known 018 constraint. No account data is updated or unlocked.
-- Unknown/missing definitions require catalog review, not an automatic replacement.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

LOCK TABLE public.users IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
    status_expression TEXT;
    normalized_expression TEXT;
BEGIN
    SELECT pg_get_expr(conbin, conrelid)
    INTO status_expression
    FROM pg_constraint
    WHERE conrelid = 'public.users'::regclass
      AND conname = 'chk_users_status'
      AND contype = 'c';

    IF status_expression IS NULL THEN
        RAISE EXCEPTION '022: expected public.users.chk_users_status CHECK is missing; inspect baseline';
    END IF;

    -- Accept only PostgreSQL's known text/varchar rendering of 018 or this migration.
    -- Do not collapse whitespace inside string literals or infer equivalent predicates.
    normalized_expression := replace(status_expression, '::text', '');
    normalized_expression := replace(replace(normalized_expression, '(', ''), ')', '');
    IF normalized_expression NOT IN (
        'upperstatus = ANY ARRAY[''PENDING'', ''ACTIVE'', ''SUSPENDED'', ''INACTIVE'']',
        'upperstatus = ANY ARRAY[''PENDING'', ''ACTIVE'', ''SUSPENDED'', ''INACTIVE'', ''LOCKED'', ''DISABLED'']'
    ) THEN
        RAISE EXCEPTION '022: unrecognized public.users.chk_users_status; inspect definition before changing it';
    END IF;

    IF normalized_expression = 'upperstatus = ANY ARRAY[''PENDING'', ''ACTIVE'', ''SUSPENDED'', ''INACTIVE'', ''LOCKED'', ''DISABLED'']' THEN
        ALTER TABLE public.users VALIDATE CONSTRAINT chk_users_status;
        RETURN;
    END IF;

    ALTER TABLE public.users DROP CONSTRAINT chk_users_status;
    ALTER TABLE public.users ADD CONSTRAINT chk_users_status
        CHECK (UPPER(status) IN ('PENDING', 'ACTIVE', 'SUSPENDED', 'INACTIVE', 'LOCKED', 'DISABLED'));
END
$$;

COMMIT;
