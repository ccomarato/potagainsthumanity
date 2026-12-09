# PoT Against Humanity — React client

A modern, mobile-first web client for the existing PoT Against Humanity
game server. Vite + React + TypeScript + Tailwind CSS. No Elm, no
Webpack, no Polymer, no Chromecast. English only.

The client implements the full playable loop: create/join/find games,
waiting room, owner settings, Start Game, Head Hobo call choices,
White Card selection and submission, Take Back, Reveal, Judge, likes,
scores, timers, round history, game end, and Play Again. It also
supports the server's house-rule actions for Comedy Writer blanks,
Never Have I Ever discards, and The Crackdown redraws.

## Run locally

Start the game server on port 8081, then:

```bash
cd client-react
npm install
npx vite --host 0.0.0.0
```

Open `http://localhost:5173` on the same computer, or
`http://<computer-LAN-IP>:5173` from a phone on the same Wi-Fi. The
Vite dev server proxies `/api`, including the WebSocket upgrade, to
`localhost:8081`. Override that target with `VITE_API_TARGET` if the
game server is elsewhere.

Production build:

```bash
npm run build
```

The production shape mirrors the old client: `client-react/Dockerfile`
builds the Vite bundle and serves `dist/` from nginx on port 8080,
proxying `/api`, with WebSocket upgrade headers, to the server named by
`UPSTREAM_HOST` (default `server:8081`; Azure sets `localhost:8081`).
CI's `client` image target in `docker-bake.hcl` builds this client, so
a version tag publishes the React client as `client-<version>` alongside
`server-<version>`.

## How state stays in sync

The server is authoritative. After WebSocket authentication it sends a
full `Sync` containing public game state plus only the receiving
player's private hand, submitted play, likes, and Head Hobo call
choices.

Small in-round events such as `PlaySubmitted`, `PlayTakenBack`,
`PlayRevealed`, presence changes, and timer expiry are applied
incrementally. Structural events such as game/round/stage changes,
configuration changes, roster changes, and role changes trigger a
fresh `Sync` by reconnecting. A second `Authenticate` cannot be sent
on the same socket, so re-sync always means a new socket.

Stage timers are derived from the server's `gameTime` anchor and each
round's `startedAt`, never from the device clock alone. The JWT is kept
in `sessionStorage`, so refreshing the tab restores the session; Leave
clears it.

## Privacy

This client never renders another player's hand and never logs Sync
payloads. In development it logs event names only. Deck card text is
rendered only as live data received from the game server; no deck text
is bundled into the client.

## Remaining work

- Phase 2 polish: spectator/presence refinement, richer history, and
  disconnect/reconnect presentation.
- Phase 3: PWA manifest/service worker, install prompt, offline shell,
  and a real-phone layout/playtest pass.
- Optional later work: custom decks, deck editor, additional
  languages, and Chromecast if wanted.
