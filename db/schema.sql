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

-- Where a site's contact form sends to. The id is in the page for anyone to see:
-- it only lets you put a message in, never read one.
create table if not exists inboxes (
  id text primary key,
  user_id text not null references "user" (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
create index if not exists inboxes_user_idx on inboxes (user_id);
-- Nobody's yet, when stars went on a site before anybody signed in. Whoever made it has
-- its key, and signing in with that makes it theirs. Who made it is a daily hash, to ration them.
alter table inboxes alter column user_id drop not null;
alter table inboxes add column if not exists maker text;

create table if not exists messages (
  id bigint generated always as identity primary key,
  inbox_id text not null references inboxes (id) on delete cascade,
  name text not null,
  email text not null,
  phone text not null default '',
  body text not null,
  -- A hash that changes daily: enough to stop a flood, no use for anything else.
  sender text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists messages_inbox_idx on messages (inbox_id, created_at desc);

-- How many people opened a page at /site/<id>, a row a day. No owner here: a page
-- can be put online without an account, and its key is what shows whose it is.
create table if not exists visits (
  site_id text not null,
  day date not null,
  visitors integer not null default 0,
  views integer not null default 0,
  primary key (site_id, day)
);

-- Who has been already today, so nobody is counted twice. The hash is different for
-- every site and every day, and yesterday's are thrown away.
create table if not exists visits_seen (
  day date not null,
  site_id text not null,
  visitor text not null,
  primary key (day, site_id, visitor)
);

-- Where the day's visitors came from, what they used and their country: totals, with
-- nothing to say which was whose. Kept as long as they're shown.
create table if not exists visit_sources (
  site_id text not null,
  day date not null,
  kind text not null,
  name text not null,
  visitors integer not null default 0,
  primary key (site_id, day, kind, name)
);

-- Guesses at the password of a page, so that nobody gets to try them all. Gone in
-- a couple of hours, and at once for whoever gets it right.
create table if not exists unlock_tries (
  site_id text not null,
  visitor text not null,
  hour timestamptz not null,
  tries integer not null default 0,
  primary key (site_id, visitor, hour)
);

-- People who work on somebody else's site. It stays in its owner's account.
create table if not exists project_members (
  owner_id text not null,
  project_id text not null,
  user_id text not null references "user" (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, project_id),
  foreign key (owner_id, project_id) references projects (user_id, id) on delete cascade
);
create index if not exists project_members_project_idx on project_members (owner_id, project_id);

-- Links that let somebody in ('join') or give the site away ('hand'). Only a hash
-- of each: whoever reads this table can't use them.
create table if not exists project_links (
  token text primary key,
  owner_id text not null,
  project_id text not null,
  kind text not null,
  expires_at timestamptz not null,
  unique (owner_id, project_id, kind),
  foreign key (owner_id, project_id) references projects (user_id, id) on delete cascade
);

-- Sites somebody gave away, so their other computers know it wasn't just deleted.
create table if not exists handed_over (
  user_id text not null references "user" (id) on delete cascade,
  project_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

-- How many times a page's key has been changed, for the ones where it has.
create table if not exists live_keys (
  id text primary key,
  turn integer not null
);
