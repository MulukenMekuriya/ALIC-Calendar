-- APPROVED by Mulu, 2 Dec 2026 ("create the Pastoral care grant now").
-- NOT APPLIED yet: ships with 20260322441900. Nobody holds it at first;
-- pastors are added later in Manage access.
--
-- A "Pastoral care" module grant, set from Administration > Users & roles >
-- Manage access like every other grant. There is no pastor role today:
-- app_role is admin/contributor/treasury/finance/board/member, and nothing in
-- church.module_permission means "pastor".
--
-- A grant rather than a new app_role because app_role is EXCLUSIVE (one per
-- user per branch): a pastor is usually also an admin or a board member, and
-- would otherwise have to give that up. Grants are additive.
--
-- Its own file because Postgres will not let a new enum value be used in the
-- same transaction that added it, and 20260322441900 uses it in functions.

ALTER TYPE church.module_permission ADD VALUE IF NOT EXISTS 'pastoral_care';
