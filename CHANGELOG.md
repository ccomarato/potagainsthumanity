# Changelog

All notable changes to PoT Against Humanity, newest first. Entries are
added as fixes and features land on `main`, under **Unreleased**, and
moved under a version heading when that version is tagged.

## Unreleased

## v0.3.0 — 2026-12-09

### Added
- Game chat: a panel on the game page where anyone in the game can
  message everyone, with the last 100 messages kept server-side so late
  joiners, refreshes, and rejoins see the history.
- Shareable invite links: a "Copy invite link" button in the game
  header; opening the link lands on the Join tab with the game code
  prefilled.
- Owner player controls: long-press or right-click a player tile to
  remove them from the game or mark them away.
- Cards needed to win is always visible ("First to 7 Boner Points
  wins"), can be changed by the owner mid-game, and changes are
  announced to all players.
- Leave asks for confirmation while a game is live (not once it's over).

### Fixed
- Rejoining with the same game code and player name after leaving or
  disconnecting resumes that player (same score, hand, and owner
  privilege) instead of a Registration error. Kicked players cannot
  rejoin by name.
- Enforce Time Limit goes straight to judging with whatever was
  submitted, and the owner can enforce it as well as the Head Hobo.
- Player strip is ordered by Boner Points, then alphabetically.
- Game title no longer truncates in the header; opening Settings
  scrolls to the settings panel.
- Submission checkmarks stay attached to their player names when names
  wrap.
- Chat messages no longer display twice.
- A saved session that isn't valid on the server stops retrying
  instead of looping, and stale socket events no longer cause a
  reconnect twitch.
- Removed the redundant tagline text under the hero cards.
- Errors fixed in the Season 1 deck.

## v0.2.1 — 2026-12-09

### Fixed
- The footer no longer flashes "could not reach the game server" while
  the version check is still in flight.

## v0.2.0 — 2026-12-09

The React client release: the Elm client is replaced by a new
mobile-first React client, deployed to production.

### Added
- Full playable game loop in React: waiting room, Evil Apples-style
  game screen, tap-to-submit, Take Back, Reveal/Judge, likes, house
  rules (Comedy Writer, Never Have I Ever, The Crackdown, Head Hobo
  Choices with custom calls), spectator mode, scores, timers, round
  history, and Play Again.
- Sound effects: doorbell on game start, role-specific round-end
  sounds, Pete Weber/boos at game end, card click on selection, and a
  session-only mute toggle (sound always starts on in a new session).
- Random game names prepopulated on the New tab, blending ridiculous
  words with Season 1 deck words.
- Default stage time limits: Starting 45s, Playing 60s + 6s grace,
  Revealing off, Judging 30s + 6s grace.
- React production deployment (Dockerfile + nginx, CI, Azure Container
  Apps).

### Changed
- Plays display two cards wide; full player names show in the score
  strip; the Head Hobo's hand is hidden; the winning play pauses
  longer; game-over scores stay on one line.
- Built-in decks are now only PoT Season 1 and English CAH base; the
  Brazilian Portuguese deck was removed.

### Fixed
- Fresh public games listed as "Playing" instead of "SettingUp".
- House-rule state (Winners Pick) leaking between games and breaking
  Configure.

## Earlier versions

v0.1.x and earlier predate this changelog; see the git history and
tags. Highlights: v0.1.6 added idle-game garbage collection (games end
after 15 minutes with no human activity), v0.1.7 updated the server
to Node 26.
