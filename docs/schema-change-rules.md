🧩 AuthX Schema Change Rules

This document defines what is allowed and how changes must be made to the AuthX database schema after the initial migration.
These rules exist to protect security, data integrity, and backward compatibility.

1️⃣ Golden Rule

The database schema is treated as a public API.

Once a table, column, or relationship is in use:

Clients may depend on it

SDKs may rely on it

Data may already exist

Therefore:

❌ Breaking changes are forbidden by default

✅ Additive changes are preferred

2️⃣ Allowed Changes (Safe by Default)

The following changes are always allowed:

2.1 Additive Columns

Adding a new column is allowed only if:

it is nullable OR

it has a safe default

Existing rows must remain valid

✅ Examples:

last_login_at TIMESTAMP NULL

status TEXT DEFAULT 'ACTIVE'

2.2 New Tables

New tables are allowed if they:

follow the schema invariants

are properly scoped (project/org/user)

do not introduce global state

This is the preferred way to add features.

2.3 New Indexes

Adding indexes is allowed

Indexes must be:

scoped correctly

reviewed for write amplification

Unique indexes must respect tenant boundaries

2.4 New Enum Values

Adding enum values is allowed

❌ Removing enum values is forbidden

❌ Renaming enum values is forbidden

Enums are treated as append-only.

3️⃣ Restricted Changes (Require Strategy)

The following changes are NOT allowed directly and require a migration plan.

3.1 Renaming Columns

❌ Direct rename is forbidden.

✅ Correct process:

Add new column

Dual-write (old + new)

Backfill existing data

Update application logic

Deprecate old column in a later release

3.2 Changing Column Types

❌ Direct type change is forbidden.

Examples of forbidden changes:

TEXT → UUID

INT → BIGINT

BOOLEAN → ENUM

Use the same dual-column migration strategy.

3.3 Changing Nullability

❌ Making a nullable column non-null directly is forbidden.

Allowed process:

Ensure all rows have values

Add constraint in a later migration

4️⃣ Forbidden Changes (Never Allowed)

The following changes are explicitly forbidden:

❌ Dropping Columns

Columns must never be dropped

Deprecated columns may remain unused

Cleanup requires a major version reset

❌ Dropping Tables

Tables must never be dropped

Even unused tables preserve:

audit history

data lineage

rollback safety

❌ Changing Primary Keys

Primary keys are immutable

UUIDs must never be replaced

Composite keys must never be altered

❌ Removing Tenant Scope

Removing project_id / organization_id is forbidden

Any schema that enables cross-tenant access is rejected

5️⃣ Migration Workflow (Mandatory)

Every schema change must follow this workflow:

1️⃣ Update Prisma schema
2️⃣ Run prisma migrate dev locally
3️⃣ Inspect generated SQL manually
4️⃣ Verify:

no destructive statements

no implicit data loss
5️⃣ Commit migration with schema version notes

6️⃣ Init Migration Rules (Special)
6.1 One-Time Only

init_authx_schema:

must include the entire base schema

must never be squashed

must never be edited

All future changes build on top of it.

7️⃣ Backward Compatibility Promise

AuthX guarantees:

Old tokens remain valid until expiry

Old sessions are not invalidated by schema changes

Existing users are never locked out due to migrations

Any change that violates this promise is rejected.

8️⃣ Emergency Fixes

In extreme cases (security vulnerabilities):

Additive emergency columns are allowed

Hotfix migrations must still:

respect invariants

avoid destructive SQL

Follow-up cleanup must be documented

🔐 Final Enforcement Rule

If a schema change cannot be explained safely to a future maintainer, it must not be merged.

This document exists to ensure:

long-term stability

predictable migrations

trust in the auth system