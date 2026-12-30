# PoT Against Humanity

[![Current Release Version](https://img.shields.io/github/v/tag/ccomarato/potagainsthumanity?label=release&sort=semver)](https://github.com/ccomarato/potagainsthumanity/releases)
[![Build Status](https://img.shields.io/github/workflow/status/ccomarato/potagainsthumanity/Build)](https://github.com/ccomarato/potagainsthumanity/actions)
[![License](https://img.shields.io/github/license/ccomarato/potagainsthumanity)](LICENSE)

PoT Against Humanity is a party game based on [Cards Against Humanity][cah],
themed around the [Pod of Thunder](https://podofthunder.com) podcast. Play with boners and hobos alike!

The judge is the **Head Hobo**, prompts are **Black Cards**, answers are
**White Cards**, and points are **Boner Points**.

[cah]: https://cardsagainsthumanity.com/

## About this fork

PoT Against Humanity is a fork of MassiveDecks, originally developed
and maintained by Reread Games. MassiveDecks, and therefore this fork,
is licensed under the GNU Affero General Public License v3 — see
[LICENSE](LICENSE) and [NOTICE](NOTICE.md).

This fork is maintained by Webswerve, separately in this repository.
It is not the upstream MassiveDecks project, and it is not maintained
by Reread Games. No link in this fork points at the upstream author's
account.

Changes made in this fork include:

- Rebranding to PoT Against Humanity, with a new mobile-first React web
  client (`client-react/`) replacing the original Elm client.
- Three built-in [Pod of Thunder](https://podofthunder.com) decks — Season 1, Season 2, and Season 3 —
  with 200 prompts each. White Cards are tagged with the podcast episode
  they came from. The original Cards Against Humanity base deck is not
  included. The card text is original to this fork, © Webswerve, licensed
  CC BY-NC-SA 2.0.
- Virtual players with personalities who play as full participants and
  talk in the game chat, including a well developed Pope Leo XIV.
- House rules including #NoHobo (no Head Hobo; everyone plays and votes
  with likes), The Crackdown, Bushwick, the Chris Brown Rule, and
  Head Hobo's Pick.
- Game chat, spectators, sound effects, and installable PWA support.
- Prompts repeat less: the game remembers recently drawn prompts and
  pushes them to the back of the deck for new games.

If you run a modified version of this game over a network, you must offer
its users the corresponding source code, as required by AGPLv3 section 13.

## Features

- Play together in the same room or online, on any device with a web
  browser. The client is designed mobile-first and can be installed as
  a PWA.
- New games are public by default; the owner can make a game private in
  Settings, and can set a join password.
- Join with a four-character game code or an invite link.
- Customise the rules: house rules, virtual players, custom cards, and
  time limits if you want them.
- Spectators can watch and chat; in #NoHobo games they can also vote.
- In-game chat with the other players.

## How it works

The back-end is written in [TypeScript][typescript] (`server/`) and is
authoritative for game state. The web client is written in
[React][react] with [Vite][vite] and [Tailwind CSS][tailwind]
(`client-react/`), and is served by nginx in production.

Game state is held in memory: restarting or redeploying the server ends
any games in progress.

[typescript]: https://www.typescriptlang.org/
[react]: https://react.dev/
[vite]: https://vite.dev/
[tailwind]: https://tailwindcss.com/

## Deploying

Build the images from this repository — see the Dockerfiles in `server/`
and `client-react/`. Do not use the upstream MassiveDecks images; they
are a different project.

There are example deployments in [the deployment folder](deployment),
including an Azure Container Apps ARM template
(`deployment/containerapp.json`) and Docker Compose files.

## Development

You will need Node.js and npm. Install dependencies in both packages:

```sh
cd server && npm install
cd ../client-react && npm install
```

Run the server (builds first, then starts):

```sh
cd server && npm start
```

Run the client in development mode:

```sh
cd client-react && npm run dev
```

The decks live in `server/decks/` as JSON5 files, one per season.
Card changes are build-driven: edit the deck file and ship a new build.
Notable changes are recorded in [CHANGELOG.md](CHANGELOG.md).

If you have any problems with the game, please [raise an issue][issue].

[issue]: https://github.com/ccomarato/potagainsthumanity/issues/new

## Credits

### Original project

MassiveDecks, by Reread Games and its contributors.
Copyright in the original code is held by its respective contributors.
This fork does not claim authorship of the original MassiveDecks code.
The fork itself is maintained by Webswerve.

### Inspiration

The 'Cards Against Humanity' game concept is used under a
[Creative Commons BY-NC-SA 2.0 license][cah-license] granted
by [Cards Against Humanity][cah].

[cah-license]: https://creativecommons.org/licenses/by-nc-sa/2.0/

PoT Against Humanity is also inspired by:

- [Pretend You're Xyzzy][xyzzy] - another web implementation.

[xyzzy]: https://pretendyoure.xyz/zy/
