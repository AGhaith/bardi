# Backup service

Keeps a copy of each person's decks. [Neon](https://neon.com) holds the accounts and the list of files. [Cloudflare R2](https://developers.cloudflare.com/r2/) holds the files. One small Cloudflare Worker sits in front, so no key is ever inside the app.

You need a free Neon account and a Cloudflare account with R2 turned on.

1. **Neon:** create a project on AWS and turn on **Auth**. In the SQL editor, run [`schema.sql`](schema.sql).
2. **Cloudflare:** in this folder, sign in and create the bucket.

   ```bash
   npm install
   npx wrangler login
   npx wrangler r2 bucket create bardi-decks
   npx wrangler r2 bucket create bardi-shared
   ```

3. **Secrets:** paste the database connection string, then the Auth URL. Both are in the Neon console.

   ```bash
   npx wrangler secret put DATABASE_URL
   npx wrangler secret put NEON_AUTH_BASE_URL
   ```

4. **Deploy:** set `SHARE_URL` in `wrangler.jsonc` to `https://bardi-share.you.workers.dev`, then run `npm run deploy`. It prints two addresses: the backup service, and the one that shows shared decks.
5. **Neon again:** under **Auth > Configuration > Domains**, add that address. Sign-in is refused without it.
6. **Google only:** turn off email and password sign-in in Neon Auth. Bardi does not use it, and without checked emails a stranger could register somebody else's address.

   ```bash
   npx neon@latest neon-auth config email-password update --enabled false --project-id <your project>
   ```

7. **Google:** the button works straight away with keys Neon shares for testing, and Google's page then says Neon. Before other people use it, [add your own Google client](https://neon.com/docs/auth/guides/setup-oauth#production-setup).
8. **App:** set `SERVICE` in `app/ui/backup.js` to your address and build the app.

Anyone who knows the address can create an account. Each account can hold 100 MB, and each file 20 MB; both limits are at the top of `worker.js`. The app compresses decks and makes large pictures smaller before it uploads them.

Updating a service from before Google sign-in? Run `alter table public.files add column if not exists mark text;` in the SQL editor, then deploy.

Updating a service from before reports? Run the `public.reports` part of `schema.sql`, then deploy both Workers. From before marks in reports? Run `alter table public.reports add column marks jsonb not null default '[]'` first.

Updating a service from before usernames? Run the `public.people` part of `schema.sql`, then deploy, in that order: sign-in reads that table.

## Shared decks

`share.js` runs at its own address because a shared deck can run any script. It can read the `bardi-shared` bucket and nothing else. The deck sits in a frame without an origin and cannot reach the network. Keep it that way.

To take a deck down, use the last part of its link:

```bash
npx wrangler r2 object delete bardi-shared/<id> --remote
```

Its owner could share it again. To stop that, delete their account in Neon.

Updating a service from before sharing? Create the bucket, run the `public.shares` part of `schema.sql`, then deploy.

## Deck store

Run the `public.store` part of `schema.sql`. Then name the person who approves decks: `npx wrangler secret put STORE_KEEPER`, with their id from `neon_auth."user"`. Without it, nobody can approve anything. Looks are kept in the same table; a service from before them only needs a new deploy. Your own share address also goes in `frame-src` in `app/tauri.conf.json` and in `may_show` in `app/src/main.rs`.

`npm test` checks the service against a real Postgres engine, with stand-ins for Neon Auth and R2.
