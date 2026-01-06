🔒 AuthX Database Schema Invariants

This document defines non-negotiable invariants for the AuthX authentication & authorization system.
Any schema change that violates these rules is considered breaking and must be rejected.

1️⃣ Core Principles (Never Change)
1.1 Multi-Tenant First

The system is multi-tenant by design

Every auth object MUST belong to a tenant scope:

project_id (application scope)

organization_id (org scope)

❌ No global users

❌ No cross-project leakage

A user may exist in multiple projects, but never implicitly.

1.2 Users Are Identity Containers, Not Auth Methods

User is NOT coupled to:

passwords

OAuth

magic links

passkeys

Auth methods live in separate tables

A user may have zero or many auth methods

This guarantees:

passwordless support

future auth extensibility

safe auth-method rotation

2️⃣ Identity & Authentication Invariants
2.1 Authentication Methods

Each auth method:

belongs to exactly one user

belongs to exactly one project

No auth method may exist without:

a valid user

a valid project

Examples:

password

email OTP

magic link

WebAuthn / passkey

OAuth identity

2.2 Email & Phone Are NOT Unique Globally

❌ Email is NOT globally unique

❌ Phone number is NOT globally unique

Uniqueness is enforced per project

This allows:

same email in different apps

B2B SaaS isolation

white-label support

3️⃣ Sessions & Tokens Invariants
3.1 Sessions Are Explicit

Every session:

belongs to a user

belongs to a project

has a lifecycle state:

ACTIVE

REVOKED

EXPIRED

Sessions are never hard-deleted

Revocation is state-based, not deletion

3.2 Tokens Are Derivatives

Access tokens & refresh tokens:

are derived from sessions

never exist without a session

Token rotation must NOT create new users or sessions silently

4️⃣ MFA (Multi-Factor Authentication)
4.1 MFA Is Optional & Per User

MFA is:

optional

per-user

per-project

A user may have:

zero MFA methods

multiple MFA methods

4.2 MFA Verification Is Audited

Every MFA action must emit an audit event:

enabled

verified

disabled

failed attempt

5️⃣ Organizations & Memberships
5.1 Organizations Are First-Class

Organizations:

belong to a project

own users via membership

Users never belong directly to orgs

Membership is the join entity

5.2 Roles Are Scoped

Roles are scoped to:

organization

project

❌ No global roles

❌ No hard-coded role enums

6️⃣ API Keys & Service Access
6.1 API Keys Are Never Stored in Plaintext

API keys are:

generated once

stored as hashes only

Key prefixes may be stored for identification

6.2 Key Scope Is Explicit

Every API key has:

a scope (project, org, service)

explicit permissions

No wildcard or implicit permissions

7️⃣ Audit & Compliance (Immutable)
7.1 Audit Logs Are Append-Only

Audit records:

are never updated

are never deleted

All security-critical actions must emit audit events

Examples:

login

logout

MFA changes

password resets

session revocation

API key creation/revocation

8️⃣ Deletion Rules (Critical)
8.1 Soft Deletes Only

Users, orgs, projects:

are soft-deleted

retain historical integrity

Hard deletes allowed only for:

expired sessions

expired tokens (optional)

9️⃣ Migration Rules (Non-Negotiable)
9.1 Init Migration Is Sacred

The first migration (init_authx_schema) must:

contain the full base schema

never be squashed

never be rewritten

9.2 Breaking Changes Require Versioning

Breaking schema changes require:

new tables

dual-write period

data backfill

❌ No destructive column drops without migration strategy

🔐 Final Rule

If a proposed change violates ANY rule above, the schema change is rejected.

This document exists to ensure:

security

extensibility

long-term sanity