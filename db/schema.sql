-- Everything the accounts need. Run it with `node --env-file=.env.local scripts/db.mjs`.

-- The first four belong to Better Auth, which chose the names. If an upgrade or
-- a plugin wants more, its getMigrations().compileMigrations() prints the SQL.
create table if not exists "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);
create table if not exists "session" ("id" text not null primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);
create table if not exists "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz not null);
create table if not exists "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default CURRENT_TIMESTAMP not null, "updatedAt" timestamptz default CURRENT_TIMESTAMP not null);
create index if not exists "session_userId_idx" on "session" ("userId");
create index if not exists "account_userId_idx" on "account" ("userId");
create index if not exists "verification_identifier_idx" on "verification" ("identifier");

-- A saved site. The id is made in the browser, so it's only unique per person.
create table if not exists projects (
  user_id text not null references "user" (id) on delete cascade,
  id text not null,
  name text not null,
  -- json rather than jsonb: it's never searched, and this keeps it exactly as sent.
  site json not null,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Which account a page at /site/<id> belongs to.
create table if not exists live_sites (
  id text primary key,
  user_id text not null references "user" (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists live_sites_user_idx on live_sites (user_id);
