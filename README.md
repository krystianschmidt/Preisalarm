# Preisalarm

A self-hosted price tracker for things you can describe but have not picked yet.

Most price trackers follow one product page. Preisalarm follows a description:
*"winter tyres 205/55 R16, Continental, Michelin or Goodyear, set of four, at most
€480 per set"*. You fill in a form or describe it in a chat. A worker then searches
Google Shopping, and if you like eBay and classified ads, on a schedule. It groups
what it finds by model, weighs price against quality, keeps the price history and
sends a push message to your phone when something fits.

> **Made for Germany.** The interface is in German, and so are the matching rules:
> they read German offer titles. Searches go to google.de, ebay.de and
> kleinanzeigen.de. In this README, labels from the interface are quoted in German
> with a translation.

**Status:** in daily use on the author's own server since 31 December 2026. What was
measured and what is only assumed is kept apart in the [findings](docs/findings/)
(German).

**Stack:** Next.js 16, React 19, TypeScript, SQLite with Drizzle, Zod, Vitest, Docker.

**How it was built:** a solo project, started in July 2026. The code was written
largely by AI coding agents, steered through specifications ([OpenSpec](openspec/)),
tests and the instructions in [CLAUDE.md](CLAUDE.md). The UI was prototyped in Claude
Design first.

## Contents

- [Features](#features)
- [What you need, and what it costs](#what-you-need-and-what-it-costs)
- [Install with Docker](#install-with-docker)
- [Security: there is no login](#security-there-is-no-login)
- [How it works](#how-it-works)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Data protection](#data-protection)
- [Further documentation](#further-documentation)
- [License](#license)

## Features

- Describe a product in a form or in a chat with an AI: a kind of product or one
  particular model, with dimensions, brands, quantity, condition and target price
- Searches Google Shopping and, optionally, eBay, Kleinanzeigen (classified ads) and
  all shops behind the best find. Everything goes through SerpApi, no shop is scraped
- Fixed rules you can follow for every offer. Optionally an AI reads along and spots
  accessories and wrong models
- If a title leaves something open, the app looks at the offer's page. If it is still
  unclear, it asks instead of guessing
- Whatever was sorted out is listed with the reason and can be brought back
- One entry per model instead of a long list, with filters for new or used, variant
  and brand
- A recommendation by price, brand, ratings and seller, with adjustable weight
- Tests, reviews and opinions about a model at the press of a button
- Tells apart the price of one piece, a pack and the whole quantity
- Price history per product, also as a table for Excel. Wrong readings can be
  discarded
- Push messages through ntfy, per product: target reached, every new offer, a new low
  or a price drop. Nothing arrives twice, and quiet hours are available
- Search on demand, or on a schedule with its own interval per product
- Shows how many searches are left and tells you when it can no longer search
- Works on a phone and can be added to its home screen

## What you need, and what it costs

- A machine with **Docker** that stays on, such as a NAS or a small server
- A **SerpApi key**. 250 searches a month are free
- Optional: an **Anthropic API key** for the chat and the AI that reads offers
- Optional: the **ntfy app** for push messages

As of January 2027:

- **SerpApi:** each query takes one search per run, and each additional source one
  more. A product with one query and all sources takes about 120 searches a month when
  searched daily; searched weekly, the free plan covers about a dozen of them. Opening
  the pages of offers only uses what the scheduled searches leave over.
- **Anthropic, optional:** the first product described in the chat cost about $0.10.
  The AI help cost about one US cent on the first run of a product; after that it only
  reads new titles and pages. It is off until you switch it on in the settings, and it
  pauses at the monthly limit you set there.
- **ntfy:** free.

## Install with Docker

You need neither Node.js nor a compiler. Images are published for amd64 and arm64.
The arm64 image has only been started under emulation so far, not on a real device.

### 1. Create the stack

**With Docker Compose:** put [docker-compose.yml](docker-compose.yml) in an empty
folder, and next to it a file named `.env`:

```dotenv
SERPAPI_KEY=your-serpapi-key

# Optional: chat and AI help
ANTHROPIC_API_KEY=

# Optional: push messages. Pick something long and hard to guess.
NTFY_TOPIC=
```

Then start it:

```bash
docker compose up -d
```

**With Portainer:** *Stacks → Add stack → Web editor*, paste the content of
[docker-compose.yml](docker-compose.yml), enter the values from the table below under
*Environment variables*, then *Deploy the stack*.

**Build the image yourself** instead of downloading it, from a clone of this
repository:

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

Open `http://<address-of-the-machine>:3000`. The welcome page shows which keys are in
place and leads to your first product.

If a server should follow every change to a repository by itself, see
[deploy/README.md](deploy/README.md).

### 2. Values

| Variable | Required | Meaning |
| --- | --- | --- |
| `SERPAPI_KEY` | yes | Without it nothing can be searched. |
| `ANTHROPIC_API_KEY` | for the AI | Without it products are described in the form, and only the rules judge offers. |
| `APP_ORIGINS` | for your own domain names | Comma-separated host names the app is reached under, see step 3. |
| `NTFY_TOPIC` | for push messages | A long topic that is hard to guess. It is the only protection. |
| `WORKER_TZ` | no | Time zone of the schedule. Default `Europe/Berlin`. |
| `WORKER_SCHEDULE` | no | Cron expression. Only counts until times are saved in the settings. Default: daily at 06:00. |
| `APP_PORT` | no | Port on the host. Default 3000. With `127.0.0.1:3000` the app is only reachable from that machine. |

### 3. Use your own domain name

The IP address of the host, its bare machine name and `localhost` work right away. If
the app gets a name with a dot, for example behind a reverse proxy, **that name has to
be listed in `APP_ORIGINS`**:

```dotenv
APP_ORIGINS=preisalarm.home.example
```

If it is missing, the app answers „Zugriff abgelehnt“ (access denied) and says which
name to add. This is on purpose: as there is no login, a foreign web page could
otherwise point its own name at this address and read and change everything through a
visitor's browser (DNS rebinding).

Behind a reverse proxy, two more things matter:

- **The proxy should serve the app under its own name only**, not as the default site
  for any name. Some proxies hide the requested name from the app, and then it cannot
  recognise a foreign one. You notice this when pages load without an entry and only
  saving is refused. With a port other than 80 or 443, the entry then needs the port as
  well: `preisalarm.home.example:8443`.
- **The name the proxy itself uses to call the app may need an entry too.** That is the
  case if it contains a dot and the proxy passes it on, for example `nas.home.example`
  or `host.docker.internal`. The message names it.

### 4. Update

The running version is shown at the bottom left, and on a phone in the settings under
„Betrieb“ (operation). Change it in the `image:` line of the compose file and deploy
again. If the
new version changes the database, the data is copied first and then adapted.

### 5. Back up your data

The `backup` service copies the database at every start and every night at 2:30 into
the folder `backup` beside it. Before every change to the database structure there is
another copy, whose name ends in `-vor-update`. Copies are deleted after two weeks.

They are in the same Docker volume as the data. Against a broken disk they only help
if they are somewhere else, too:

```bash
docker compose cp backup:/app/data/backup ./preisalarm-copies
```

To restore one:

```bash
docker compose stop app worker
docker compose exec backup sh -c "cd data && rm -f app.db-wal app.db-shm && cp backup/<file> app.db"
docker compose up -d
```

If the copy only exists outside, bring it back in first:

```bash
docker compose cp ./preisalarm-copies/<file> backup:/app/data/backup/
```

The data is in a volume and not in a folder of the host because SQLite needs a file
system that honours locks reliably, and a Windows folder in a container does not.

## Security: there is no login

**Preisalarm has no users, no passwords and no access control.** Whoever reaches the
address can read everything and create, change and delete products.

- **On your home network** every device can use it.
- **Never put it on the internet as it is.** It needs a reverse proxy with access
  control in front, basic auth at the very least. Nginx Proxy Manager, Traefik and
  Caddy can all do that.
- **Foreign web pages** cannot use the app through a visitor's browser: it only answers
  under addresses that belong to it and cannot be embedded. Behind a reverse proxy this
  only holds if the proxy serves it under its own name only (step 3). It does not help
  against somebody who opens the address themselves.
- The settings page does not show keys, only whether they are set.
- The ntfy topic is a secret. Anybody who knows it can read your messages.

## How it works

### Describe a product

Under **Produkte → Neues Produkt** (products → new product) there are two ways:

- **Beschreiben** (describe), with an Anthropic key: say what you want in your own
  words. The AI asks until it knows enough and makes a proposal you can adjust.
- **Selbst ausfüllen** (fill in yourself): the same as a form.

You look either for a **kind of product**, for which the app finds and compares
models, or for **one particular model**, for which it finds the best price. You can
state:

- target price and quantity, and whether the target is per piece or for all
- new, used or both, with a separate limit for used
- words the title must or must not contain, dimensions and brands
- in your own words, what matters to you; the AI help reads this
- the search queries and the sources
- whether price or quality counts more for the recommendation

You can change all of this later, except whether it is a kind of product or one model.
New rules apply at once, also to what has already been found.

If you insist on certain brands, put them into the search queries, best one query per
brand. Otherwise Google returns mostly other brands.

### Search

| Source | What it brings |
| --- | --- |
| Google Shopping | Offers from shops, mostly with ratings. One search per query |
| eBay | New and used, with condition, seller and shipping, without auctions |
| Kleinanzeigen | Classified ads with place and link, about every second one with a price. They are not part of the price history, because they may already be sold |
| All shops for the best find | Shipping costs and direct links to the shops |

If an offer states its shipping costs, they are part of the price. Otherwise it says
„Versand nicht genannt“ (shipping not stated), which is nearly always the case on
Google Shopping.

One failed search does not stop the rest of the run.

### Judge the offers

1. **Fixed rules** settle what is a fact: required and excluded words, dimensions,
   brands, condition, currency, monthly rates and whether the price is believable. They
   also turn away accessories, spare parts, broken items, phones whose price requires a
   contract and, if you want one model, its siblings: the "Pro Max" when you asked for
   the "Pro".
2. **The AI help**, if switched on, reads each new title once: is this the product, and
   which model is it? It does not bring back what a rule has turned away.
3. **The offer's page** is opened if the title leaves something open. The missing detail
   is often there, in the shop's own title, the specifications or the description. The
   rules and the AI help then judge again. The cheapest find is checked in the same way
   before its price counts.
4. **You** are asked if it is still unclear. Your answer goes first.

A price is not believed below 15 percent of the target price, or below a fifth of what
the same model usually costs. Below half of the usual price the offer stays, marked
„Auffallend günstig“ (strikingly cheap).

What was sorted out is listed on the product's page under „Aussortiert“, by reason.
„Passt doch“ (fits after all) brings an offer back.

### Answer questions

Unclear offers are listed under **Fragen** (questions). Confirm or reject them there.
The same question does not come back, and every answer can be undone. If there are pages
that have not been looked at yet, the button „Auf den Seiten nachsehen“ (look at the
pages) does it, and says beforehand how many searches it takes.

### Compare and weigh

What fits is listed by model, with all its sellers. At the top there are up to four
suggestions with their reasons: the recommendation, the cheapest, the best new or used
one, and the best rated. The recommendation takes price, brand, ratings, condition and
seller into account. You choose how much quality may cost: „Nur der Preis“ (price
only), „Ausgewogen“ (balanced) or „Qualität zuerst“ (quality first). Messages always go
by the price.

„Tests und Bewertungen“ (tests and reviews) fetches ratings, opinions, tests, videos
and all shops for a model. This takes two searches.

### Price history

Every fitting offer with a price is measured once per run. The price of a run is its
cheapest comparable offer.

- **An offer is not what you want:** „Passt nicht“ (does not fit) excludes it, „Modell
  ausschließen“ (exclude model) all offers of that model.
- **Only one price was wrong:** discard the single reading under „Messungen hinter den
  Zahlen“ (readings behind the figures).

Both can be undone.

### Messages

Each product's page has a section **Alarm** where you choose what it reports:

| Occasion | When |
| --- | --- |
| Target price reached | Once, until the price has risen above the target again. This is the default |
| Classified ad within the target | Automatically, if Kleinanzeigen is searched: each new one once, as long as no shop is that cheap |
| Every new offer | Instead of "once": everything new that fits and costs at most the target |
| New low | At least two percent cheaper than ever before |
| Price drop | 10, 15, 20 or 30 percent below the usual price of the last 30 days |

The last two also work without a target price. They start after five days and five
runs, because before that there is nothing to compare with. There is at most one message
per product and run. If the app can no longer search, you get a message about that, too.

### Finish a product

- **Gekauft** (bought) ends the search and records what it cost where.
- **Kopieren** (copy) opens the form with the same details.
- **Pausieren** (pause) stops the search, **Löschen** (delete) removes the product and
  its history.

## Configuration

Most things are set in the app under **Einstellungen** (settings):

- **Suchplan** (schedule): one to four times a day, and how many searches that takes a
  month. Each product can be searched less often: daily, every two days, weekly or only
  on request.
- **Auf den Seiten nachsehen** (look at the pages): whether the worker opens an offer's
  page before asking you. One search per page, each page once, at most ten per product
  and run. Scheduled searches go first.
- **KI-Hilfe** (AI help): off by default. „Sparsam“ (thrifty) uses Claude Haiku and is
  usually enough, „Gründlich“ (thorough) uses Claude Opus and costs about forty times as
  much. With a monthly limit.
- **Benachrichtigung** (notifications): quiet hours, a button in the message that leads
  back to the app, and a test message. For the button, the address of this app passes
  through the ntfy server, so it is off by default.

### Get a SerpApi key

Create an account at [SerpApi](https://serpapi.com/) and copy the API key. As a safety
net, a run stops after 50 searches, which is what the free plan answers per hour.
Products that were not reached come first in the next run.

### Get an Anthropic key (optional)

1. Create an API key in the [Claude Console](https://platform.claude.com/), for a
   single workspace and not for the whole organisation. Choose your own expiry date, as
   it cannot be changed later.
2. Add credit, from $5 (as of December 2026). A Claude subscription is not needed and
   does not replace it.
3. Enter the key as `ANTHROPIC_API_KEY`.

The chat uses `claude-opus-5-6`, which requires 30-day data retention. Organisations
with zero data retention set `ANTHROPIC_MODEL=claude-opus-5-5`.

### Set up ntfy (optional)

1. Install the ntfy app or open the web app.
2. Choose a long topic that is hard to guess, such as `preisalarm-7f3k9x2q`, and
   subscribe to it.
3. Enter it as `NTFY_TOPIC` and restart the stack.
4. Send a test message under **Einstellungen → Benachrichtigung**.

### All variables

[.env.example](.env.example) lists every variable with its meaning.

## Troubleshooting

**No push messages arrive.**
Is `NTFY_TOPIC` set, and have you subscribed to exactly that topic? Does the test
message in the settings arrive? Are messages switched on for the product? If **Alarme**
says „kommt nach der Ruhezeit“, the message is waiting for the end of the quiet hours.

**A scheduled run does not start.**
The app shows when it will search next, at the bottom left or, on a phone, at the top.
If it says „meldet sich nicht“ (not responding), the worker is not running; look at
`docker compose logs worker`. After a start it waits for the next scheduled time.

**The run starts at the wrong hour.**
Set `WORKER_TZ`. The settings show the time zone in use.

**Everything is asked about or sorted out.**
The product's page says which rule applies, under „Aussortiert“. Often it is a required
word that hardly any title contains. On the other hand, the app needs at least one
word, dimension, fixed brand or the AI help to tell offers apart at all.

**The AI help does nothing.**
The settings say why: switched off, no key, or the monthly limit has been reached.

**Only the form appears for a new product.**
The chat needs an Anthropic key. Set it and restart.

**„Zugriff abgelehnt“ (access denied).**
The app is called by a name it does not know. If it is yours, add it to `APP_ORIGINS`
and restart, see [step 3](#3-use-your-own-domain-name).

**The button in a message leads nowhere.**
It leads to the address under which the app was open when you switched the button on.
Open the settings on your phone and choose „Stattdessen … verwenden“. Away from home
your phone needs a VPN to reach an app on your home network.

**A second worker does not start.**
Only one worker may use a database at a time. The operating system releases the lock
when the process ends, even after a crash. If another owner is reported, a process is
really still running.

**`database is locked`**
Check whether another program has the database file open, and whether it is on a local
disk and not on a network share.

## Development

You need **Node.js 24** and **pnpm 11.17.0** through Corepack.

```bash
git clone https://github.com/krystianschmidt/Preisalarm.git
cd Preisalarm
corepack enable pnpm
pnpm install
cp .env.example .env     # then enter SERPAPI_KEY; PowerShell: Copy-Item
pnpm db:migrate
```

App and worker are two processes. Start each in its own terminal:

```bash
pnpm dev       # http://localhost:3000, reachable from this machine only
pnpm worker    # searches on schedule and on request, uses up searches
```

For example data run `pnpm db:seed`. **It empties the tables first**; your own products
are only deleted with `--force`. With a real key the worker searches for the examples as
well, which takes about ten searches per run.

### Architecture

```text
Browser
  │
  ▼
Next.js app ───────────────┐
  │ products, chat, UI     │
  ▼                        ▼
Anthropic API (optional)   SQLite (WAL)
  ▲                        ▲
  │ AI help                │
  │                        │
Worker ────────────────────┘
  ├─ SerpApi: Google Shopping, eBay, Kleinanzeigen, shops
  ├─ rules, then AI help, then the offer's page, then a question
  └─ ntfy push messages
```

The worker is separate so that searches do not depend on web requests. The app never
searches itself: it leaves a request in the database.

### Commands

| Command | Purpose |
| --- | --- |
| `pnpm verify` | Formatting, lint, types, tests and dependency audit. Run it before every change |
| `pnpm build` / `pnpm start` | Build the app / serve the build, on this machine only |
| `pnpm worker:once` | One run, then exit. Uses up searches |
| `pnpm test` | Tests. They never make network calls |
| `pnpm format` | Format with Prettier |
| `pnpm db:generate` | Create a migration after changing the schema |
| `pnpm db:backup` | Copy the database to `data/backup/` |
| `pnpm alert:test` | Send one real push message |
| `pnpm capture:serp "<query>" <file.json> [ebay]` | Save a real SerpApi answer under `fixtures/`. Uses one search |

### Project structure

```text
app/           Pages (Next.js App Router)
src/
  components/  User interface, by page
  db/          Schema and data access
  lib/         Rules, prices, search, assistant, messages, view models
  worker/      Scheduler and worker
drizzle/       Database migrations
fixtures/      Recorded and synthetic test data
tests/         Vitest suite
openspec/      Specifications and changes
deploy/        Push-to-live deployment to your own server
docs/          Concept, plans and findings (German)
```

## Data protection

- Searches go to SerpApi. Shops, classified ads and price comparison sites are never
  contacted directly.
- Anthropic receives what you write in the chat. With the AI help switched on it also
  receives the product description, the titles of offers with your answers to them,
  specifications and descriptions from the pages that were opened, and what was found
  about tests and reviews. The seller's name is not sent.
- Messages pass through the ntfy server you configured.
- Everything else stays in your database.

## Further documentation

- [Running it on a server](deploy/README.md): how a push goes live, how the server is
  set up and how a backup is restored

The working documents are in German:

- [Concept](docs/preisalarm-tool-konzeption.md)
- [Plan of the later stages](docs/ausbauplan.md)
- [Findings](docs/findings/): what was measured and what is assumed
- [Security advisories](docs/security-advisories.md)

## License

[MIT](LICENSE), with two exceptions that are not ours to license: the prototype runtime
`docs/design_handoff_preisalarm/support.js`, and the recorded search results in
`fixtures/`, whose texts belong to the shops and providers.
