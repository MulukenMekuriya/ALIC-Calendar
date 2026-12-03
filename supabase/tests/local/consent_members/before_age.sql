-- NEGATIVE CONTROL ONLY: the under-18 rule switched off (every child counts,
-- as before 20260322441750). See run-local.sh --negative-age.
CREATE OR REPLACE FUNCTION church.kids_consent_under_18(_birth_year INTEGER, _birth_month INTEGER)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$ SELECT true $$;
