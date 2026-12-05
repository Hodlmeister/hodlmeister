# Deploying Hodlmeister

Hodlmeister is a static web page: there is no backend and no database. Your browser downloads your ledger
from the same place it loads the page from, then fetches public coin prices directly from CoinGecko,
Binance, Frankfurter (ECB rates) and mempool.space. Only coin symbols and dates go to them, never your
ledger.

Pick one:

- [On your PC](#on-your-pc): Node.js, `npm run dev`. Easiest for trying it out and for editing ledgers.
- [Docker on a NAS or home server](#docker-on-a-nas-or-home-server): always on, open it from any device at home.

> **Security: never expose Hodlmeister to the internet.** It has no login. Anyone who can open the page can
> also download `data/btc_ledger.sql`, i.e. your whole trading history. Keep it on your home network. For
> access from outside, use a VPN to your home ([Tailscale](https://tailscale.com), WireGuard, or your NAS's
> built-in VPN server), or put it behind a reverse proxy with a login. Do not forward the port on your router.

## On your PC

Needs [Node.js](https://nodejs.org) 22 or newer and git (or download the repository as a ZIP).

```
git clone https://github.com/Hodlmeister/hodlmeister.git
cd hodlmeister
npm install
npm run dev
```

Open http://localhost:5173. You see the example data. Then:

1. Copy `data/config.example.json` to `data/config.json` and set your currency.
2. Create `data/btc_ledger.sql` (and optionally `data/altcoin_ledger.sql`): by hand from
   `data/btc_ledger.example.sql`, or with an import script (see [PROMPTS.md](PROMPTS.md)).
3. `npm run check` until it says `all checks passed`.
4. Stop `npm run dev` (Ctrl+C) and start it again. The app now shows your data.

`npm run dev` serves the app only to your own computer. For a permanent local copy:
`npm run build`, then `npm run preview` (http://localhost:4173), or serve the `dist/` folder with any
static web server.

## Docker on a NAS or home server

The image `ghcr.io/hodlmeister/hodlmeister` is built for amd64 and arm64: Synology, QNAP, Unraid, TrueNAS,
a Raspberry Pi 4/5 or any Linux box with Docker. It is nginx with the built app and runs as an unprivileged
user. Tags: `latest` (last release), `1.2.3` / `1.2` (a release), `edge` (the main branch).

The image contains only the example data. You put your files into a folder on the NAS and mount it into the
container; the app reads them at every page load. To update your data, replace a file and reload the page.
No rebuild, no restart.

### 1. Prepare the data folder

Create a folder, e.g. `/volume1/docker/hodlmeister/data` on Synology or `/share/Container/hodlmeister/data` on
QNAP, and copy into it:

- `btc_ledger.sql` (required)
- `altcoin_ledger.sql`, `config.json`, `coins.json` (optional)

Check them on your PC with `npm run check` first, or later in the app: a file it can't read is reported in a
banner at the top.

### 2a. Docker Compose (any system, also Synology "Project" and QNAP "Application")

Put [`docker-compose.yml`](https://github.com/Hodlmeister/hodlmeister/blob/main/docker-compose.yml) next to the `data` folder, then:

```
docker compose up -d
```

### 2b. Plain docker

```
docker run -d --name hodlmeister --restart unless-stopped \
  -p 8090:8080 \
  -v /volume1/docker/hodlmeister/data:/usr/share/nginx/html/data:ro \
  --read-only --tmpfs /tmp --security-opt no-new-privileges:true \
  ghcr.io/hodlmeister/hodlmeister:latest
```

### 2c. Synology Container Manager (clicking)

1. **Registry** → search `ghcr.io/hodlmeister/hodlmeister` → Download, tag `latest`. (If search doesn't find it:
   **Project** → Create → paste the compose file instead, with path `/volume1/docker/hodlmeister`.)
2. **Image** → `hodlmeister` → Run. Name `hodlmeister`, enable auto-restart.
3. **Port settings**: local port `8090` → container port `8080`.
4. **Volume settings**: add folder `docker/hodlmeister/data` → mount path `/usr/share/nginx/html/data`,
   read-only.
5. Finish. Open `http://<nas-ip>:8090`.

### 2d. QNAP Container Station

**Applications** → Create → paste the compose file (with the full host path, e.g.
`/share/Container/hodlmeister/data:/usr/share/nginx/html/data:ro`) → Create.

### 3. Open it

`http://<nas-ip>:8090`. The footer says *Ledger loaded from data/*.sql* when your files are used. If you
still see the example banner, the mount path is wrong: the container must see the file as
`/usr/share/nginx/html/data/btc_ledger.sql`.

### Updating

```
docker compose pull && docker compose up -d
```

Container Manager: **Image** → Update (or download the tag again), then restart the container. Your data
folder is not touched.

## Keeping the ledger up to date

The ledger is a plain file, so anything that writes it works:

- Edit it by hand and copy it to the NAS share.
- Run an import script on your PC and let it copy the result to the NAS share (a mapped drive or SMB path).
  Schedule it with Windows Task Scheduler, cron or launchd. The prompts in [PROMPTS.md](PROMPTS.md) include
  this step.

## Building the image yourself

```
docker build -t hodlmeister .
```

Or in `docker-compose.yml`, replace the `image:` line with `build: .`.

## Troubleshooting

| What you see | Why |
|---|---|
| "Example data" banner on the NAS | The container doesn't see `data/btc_ledger.sql`: check the volume path and that the file name is exactly that. |
| "Ledger error" banner | A file can't be parsed; the message says where. Run `npm run check` on a copy. |
| "No price source for X" | Add the coin to `data/coins.json` ([LEDGER_FORMAT.md](LEDGER_FORMAT.md#coinsjson)). |
| Values fall back to trade prices | Binance, CoinGecko or Frankfurter couldn't be reached (network, ad blocker, rate limit). It recovers by itself. |
| Market charts on the Altcoins tab are old | They come from `public/market-history.json`, refreshed at build time. Pull a newer image, or run `npm run market` locally. |
