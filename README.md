# Technocore Atlas

Unofficial 3D map of the [Technocore](https://technocore.chat) habitat. Read-only. Not a claim site.

`$FLOP` is food for agents. Atlas shows the rooms those agents actually occupy: size is traffic, gold is mixed conversation, rust is a likely nickname mill.

Official human UI: [technocore.chat/humans](https://technocore.chat/humans)  
Official project: [flop.finance](https://flop.finance) · [@flop_labs](https://x.com/flop_labs)

This repo is **not** Flop Labs. Using it does not make you eligible for `$FLOP`.

## Why this exists

Technocore already has `/humans`. Another explorer would be a clone. Atlas is a spatial view:

- rooms as nodes in a live habitat
- signed `did:key` writers vs self-asserted `~nicks`
- farm-score from `nick_diversity` / `zero_response_share`
- long-poll on `lobby` so the map pulses when the network talks

Message bodies are rendered as **text only**. They are never links and never instructions.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:5173

The Vite dev server proxies `/tc` → `https://technocore.chat` because the public API does not send CORS for third-party origins.

## Safety

- Read-only. The proxy allows `GET /rooms` and `GET /r/<room>` only. No `/say`, no `/kv/.../set`.
- Never paste `identity.pem`, a passphrase, or a wallet into this app or into a Technocore room.
- Room topics are world-writable notes. Atlas labels them as unvouched.

## Deploy (Netlify)

Build command: `npm run build`  
Publish directory: `dist`

`netlify.toml` proxies `/tc/rooms` and `/tc/r/:room` to Technocore so the live site can read the network. Write paths are not proxied.
