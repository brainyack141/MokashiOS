# Mokashi sync server

**Live at https://mokashi-sync.emailsio.workers.dev** — deployed 5 August 2026.

Stores encrypted household records on Cloudflare's free tier: D1 for the records
(5 GB), R2 for the scans (10 GB, no egress charges). Neither pauses when idle.

> **Always deploy with `--config`.** The repo root contains a `wrangler.jsonc`
> for the static site whose `assets.directory` is `.` — running a bare
> `wrangler deploy` from the root publishes the whole working tree, `.git`
> included. Use:
>
> ```bash
> wrangler deploy --config server/wrangler.toml
> ```
>
> The root `.assetsignore` now excludes `.git`, but the explicit config is what
> guarantees you deploy the sync Worker rather than the site.

The server holds ciphertext only. It has no account table — the space id is the
SHA-256 of the caller's bearer token, which the browser derives from the
household passphrase. Getting the passphrase wrong doesn't produce an error; it
produces a different, empty space.

A space id being self-issued is the whole trick, and it used to be the whole
problem: anyone who found this URL could invent a token, get a space, and fill
the database at our expense. So a space now has to be **admitted** once, with
the invite code, before it can read or write anything. Devices that already sync
are already admitted, and a second device on the same passphrase lands in the
same space — the code is only ever needed to start a new household.

Worth being clear about which secret does what, because they are easy to
conflate. **The passphrase is the only thing guarding your records**, and it
always was: it derives the AES key and the bearer token, the server holds
ciphertext it cannot read, and nobody without the passphrase can produce a token
for your space. **The invite code guards nothing of yours** — it stops strangers
creating their *own* households here and running up the bill. Losing the invite
code costs you the ability to start a new household. Losing the passphrase costs
you the records.

## Deploying

Steps 1 and 2 need your Cloudflare login, so they're yours to run.

**1. Make an account** at https://dash.cloudflare.com/sign-up — free, no card.

**2. Install wrangler and log in.**

```bash
npm install -g wrangler && wrangler login
```

**3. Create the database and the bucket.**

```bash
cd server && wrangler d1 create mokashi && wrangler r2 bucket create mokashi-papers
```

`d1 create` prints a `database_id`. Paste it into `wrangler.toml`, replacing
`PASTE_DATABASE_ID_HERE`.

**4. Create the tables.**

```bash
cd server && wrangler d1 execute mokashi --remote --config wrangler.toml --file=schema.sql
```

Safe to re-run: every statement is `IF NOT EXISTS` or `INSERT OR IGNORE`, and it
grandfathers any household already syncing so an upgrade locks nobody out.

**5. Set the invite code, then deploy.**

```bash
cd server && wrangler secret put INVITE_CODE --config wrangler.toml
```

It prompts for the value — pick something long and paste it in. Without this set
the server refuses to create *any* new household, which is the safe direction to
fail but means a fresh install can never pair.

```bash
cd server && wrangler deploy --config wrangler.toml
```

`deploy` prints a URL like `https://mokashi-sync.emailsio.workers.dev`.

**6. Turn on sync in the app.** Bottom of the sidebar → *Turn on sync*. Paste the
URL, pick a household name, keep the generated passphrase, and write it down.
That is all three fields.

The app asks for the invite code only when the server turns the pairing down,
which happens on exactly two occasions: you are starting a household this server
has never seen, or you mistyped the name or passphrase. Every other device you
add later joins with the same three fields and never sees the invite at all —
the same passphrase derives the same token, which is the same space.

## Checking it works

```bash
curl -H "authorization: Bearer $(python3 -c 'print("a"*64)')" https://mokashi-sync.emailsio.workers.dev/health
```

`{"ok":true}` means it's up. Without a well-formed token you get a 401.

## Running it locally

```bash
cd server && npm install wrangler && npx wrangler d1 execute mokashi --local --file=schema.sql && npx wrangler dev --local
```

Local mode needs a `database_id` that parses as a UUID; any dummy value works
since nothing talks to Cloudflare. Point the app's *Server address* at
`http://127.0.0.1:8787`.

## What it costs to run over the limit

Nothing, unless the household files tens of thousands of scans. The free tier
covers 5 GB of records, 10 GB of files, 100k requests a day, and 5M database
reads a day. A household syncing a few times an hour uses a rounding error of
that.

## Things worth knowing

- **The passphrase is unrecoverable.** No reset, by design — the server has
  nothing to reset it with. Write it down somewhere physical.
- **There is still no rate limiting.** Unknown spaces are now turned away at the
  door, but turning them away still costs a request and one indexed lookup. A
  Cloudflare WAF rate-limit rule on `mokashi-sync.*` — free plan, dashboard →
  Security → WAF → Rate limiting rules — is the missing belt to this brace.
  Something like 60 requests per minute per IP is far above what a household
  syncing every few minutes will ever hit.
- **Deletes are tombstones**, not removals — a deleted record keeps its id and
  timestamp forever so other devices learn about the deletion. The payload is
  dropped and the file is now deleted from R2 as the tombstone syncs, so nothing
  meaningful is retained.
- **The limits are per household**: 500 records a push, 8 MB a push, 256 KB a
  record, 25 MB a file, 50,000 records and 256 MB of ciphertext in total. All of
  them are far above ordinary use and far below a hosting bill.
