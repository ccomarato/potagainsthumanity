# Changelog

All notable changes to PoT Against Humanity, newest first. New entries are added
under **Unreleased** as fixes and features land on `main`, and moved
under a version heading when that version is tagged.

## v0.8.18 — 2027-01-02

- **Virtuals:** The Big Thropper’s lines revised — general is now “This is the Big Thropper speaking.” and “Do I what? Will I what?”; win round/game “Oh, Baby! You know what I like!”; win round “Oh, you sweet thang.”; lose round/game gains “Take it all from this creep.”
- **White Cards:** Season 2 gains “The Big Thropper who reportedly attended his own record burning” (Episode 321, his debut) and loses “a meatwad” — still 500 White Cards.

## v0.8.17 — 2026-12-31

- **Bushwick dialog:** “Draw a White Card” is now the default option, and the wildcard writing box only appears after tapping “Write my wildcard” — no keyboard popping up unnecessarily.
- **Chris Brown Rule:** the write-your-own Black Card option is now the bottom of the three choices, and its writing box only appears after tapping it.

## v0.8.16 — 2026-12-31

- **Black Cards:** name swaps — Eduardo is now Raymundo, George W. Bush is Craig Goldy, Kim Kardashian is Merrill Osmond, the Dalai Lama is the Pope, Tom Cruise is Jack Noseworthy, Batman is Jeff Lynne, Spencer is Gerardo, and Ted Cruz is Vinnie Vincent.
- **White Cards:** 14 new Season 3 responses from the episode notebook, including a mass defecation at the 50 yard line of Soldier Field, PAKENUGA, Rodney King night at the ballpark, Shirley Hemphill-themed 7-Up, clocks, cheese, and the Matterhorn, and known devil worshipper Belinda Carlisle. Season 3 is now 230 White Cards.

## v0.8.15 — 2026-12-31

- **Black Cards:** “Peter got ____ for Christmas, because he accidentally sent his wishlist to "Satan"”.
- **Virtuals:** Pope Leo XIV’s scripture set revised — still 50 quotes, with new selections (including Samson’s foxes, the foreskins bride-price, eating flesh and drinking blood, Gehenna, and Herod eaten by worms); quotations within verses now use single quotes.

## v0.8.14 — 2026-12-31

- **Cards:** “I’m a crypto billionaire. I invested in ____ Coin early” now TitleCases its answer.
- **Virtuals:** Diminutive Andrew built out with titty sauce yams lines (general, win round, win game) and moved to the developing tier; Nicardo Joñez trimmed to “Take me there.” plus “Not quite. Not quite.” for every win/lose situation; The Big Thropper gains “You give good face.”, “You sweet thang.”, “You know what I like!”, a “Hello, Baaaaaaaaaby!” join greeting, and developing-tier status.

## v0.8.13 — 2026-12-30

- **Cleanup:** removed dead code — Heroku deployment files, Elm-era compose files, stale containerapp snapshot, unused fail sounds, one-off backfill scripts, unused server helpers, the Elm-era `/api/config` endpoint and adverts config, and unused dependencies (`fast-json-patch`, `@neon/env`).
- **Dependencies:** in-range patch/minor updates across root, server, and client; package floors bumped to installed versions.

## v0.8.12 — 2026-12-29

- **About:** Legal & privacy text corrected to the approved wording (White Card content is the intellectual property of Pod of Thunder).

## v0.8.11 — 2026-12-29

- **About:** new collapsed “Legal & privacy” section — unofficial/noncommercial fan project notice, Cards Against Humanity CC BY-NC-SA 2.0 credit, MassiveDecks AGPLv3 source link, and a short privacy note; © Webswerve.
- **Cards:** “Hello class, and welcome to ____ 101” now TitleCases its answer.
- **Decks:** headers and author fields now credit © Webswerve (card text original to this fork, CC BY-NC-SA 2.0).

## v0.8.10 — 2026-12-28

- **Settings fix:** changing a setting (e.g. number of virtual players) can no longer flip back to the old value when applies race; only one settings change is in flight at a time and edits made during it re-apply against the fresh config.

## v0.8.9 — 2026-12-28

- **Settings:** a settings change that races another apply no longer shows a raw “TestError” banner; it retries quietly as intended.

## v0.8.8 — 2026-12-28

- **Tutorial:** the key term on six cards (Head Hobo, #NoHobo, Chris Brown Rule, Boner Point, Bushwick it, Retard in Boy's Room) is now italic yellow.
- **Cards:** Season 3 prompt now reads “Here in Podthundistan, we're putting the "fun" back in ____.”

## v0.8.7 — 2026-12-28

- **Postgres audit fixes:** human Bushwick discards now persist (the replacement card could revert on resync); enforcing a soft time limit works again; kick/leave/go-away during the Chris Brown prompt pick no longer roll back; ambient virtual trash talk is back, virtual lines retire per game again (no more repeats), and the @-mention reply cooldown applies; the round timer no longer resets on reconnect; admin Active games includes private games; timeout polling can't double-fire.
- **Info icons:** the Boner Point ⓘ on the instruction line is gone.

## v0.8.6 — 2026-12-28

- **Tutorial:** the Other Optional Settings card now reads title, intro, then the list; Decks wording clarified.

## v0.8.5 — 2026-12-28

- **Sound engine:** effects now play through WebAudio buffers instead of primed audio elements, which could swallow the game-start doorbell (and, in a bad session, every sound).
- **Info icons:** superscript, glued to their word so they never orphan on their own line; the redundant Bushwick ⓘ in settings is gone.

## v0.8.4 — 2026-12-28

- **Tutorial:** new #NoHobo and Chris Brown Rule cards after the Head Hobo card; the settings card is now a short “Other Optional Settings” card (The Crackdown, Decks, Time limits, Privacy), so the tutorial popup is smaller.
- **Info icons:** Head Hobo ⓘ in the round header, Boner Point ⓘ on the instruction line, Bushwick ⓘ beside the Bushwick button; the orphan glossary line is gone.
- **Black Card blank:** a yellow underscore instead of the dotted “Blank” box.
- **Admin console:** Traffic now reports PWA page views and PWA visitor-days (display mode tracked on each page view).

## v0.8.3 — 2026-12-28

- **Tutorial:** new first card explaining the lobby (join code and invite link); Virtual players card now comes before Game settings and notes they are configurable via the Retard in Boy's Room rule.
- **Doorbell fix:** the game-start doorbell can no longer be swallowed by sound priming.
- Card edit in the Season 2 deck (“show-and-tell” lowercase).

## v0.8.2 — 2026-12-28

- **Bushwick fix:** a Bushwicked card can no longer stay in your hand — the replacement swaps in, or the client resyncs.
- **Onboarding corrections:** Bushwick is any time, unlimited (only the wildcard is once per game); the tutorial prompt card is purple like the real thing; new tutorial card explaining every game setting.
- **Glossary:** the loud tap-a-term bar is replaced with a small info icon next to each relevant option.

## v0.8.1 — 2026-12-28

- **Abuse controls:** broad rate limits (20 game creations per hour, chat burst then 1 per second, 30 failed joins per hour) with soft “slow down” errors; player reporting (Harassment, Hate speech, Spam) reviewed silently on the admin page; kicking a player blocks them from rejoining that game for 15 minutes.
- **First-time onboarding:** one-time contextual hints in your first game, tap-to-define glossary for Head Hobo, Bushwick, Boner Point, and virtual players, and an optional guided tutorial linked from the create page.
- **Join codes:** random four-character codes again (the database store had briefly issued predictable two-character codes).

## v0.8.0 — 2026-12-28

- **Games survive server restarts:** live games now store in PostgreSQL instead of memory, so a deploy or crash no longer kills games in progress. Events are sent only after the write commits.
- **Content seed fix:** scripted reaction lines no longer collide in the database seed, which had been silently rolling back content sync.
- Edits to cards in the Season 1, Season 2, and Season 3 decks (title italics).
- Additional random game names added.

## v0.7.6 — 2026-12-27

- **TitleCase prompts:** responses that become a title or proper name now title-case main words (minor words stay lowercase). Italic title prompts: “____: *The Movie*,” “____: *The Musical*,” “*Waiting for ____*,” “*This is ____*,” and the sex-tape name. TitleCase-only prompts include the hookup app, teen trend, roadtrip game, dance craze, magazine, University/Department of ____, Fighting ____, World Series/Plague of ____, ____ Day, both ____-Man cards, hottest club, and Gay Pride theme.
- **Reaction fix:** Bruce Kulick’s *The Dirt* line now only answers Nikki Sixx when Nikki actually speaks after winning a round.


## v0.7.5 — 2026-12-27

- **Virtual player development:** Paul Stanley (79 lines), Gene Simmons (60), and Bruce Kulick (20, crossing into developing tier at 0.75x) get big line additions; The Big Thropper gets lose lines. Paul gains a second join greeting, “The rollercoaster is about to begin.”
- **Scripted reactions:** Pope Leo XIV answers Paul Stanley’s pope-died line with the John Paul I story when both are at the table; Bruce Kulick and Paul Stanley occasionally comment on Gene Simmons round wins; Bruce occasionally comments on a Nikki Sixx round win. Each at most once per game.
- **Solo-live fix:** the “hobos congregate” answer can no longer reply to a suppressed opening line; Bruce Kulick walks alone on either side of the exchange.
- **Chat italics:** *…* in chat now renders italic, so book titles like *The Dirt* slant properly.


## v0.7.4 — 2026-12-26

- **New virtual player: Ozzy** — joins with “Let the madness begin!” and arrives developed, with 38 lines across general, win/lose round, and win/lose game.
- **Virtual player tiers by line count:** Pope Leo XIV alone at deity tier (1.25x); developed players with 30+ lines at 1.0x; developing players with 10–29 lines at 0.75x; undeveloped players under 10 lines at 0.5x, and only they may pull from the common pool.

- **UX improvement:** submitted status slimmed to one line, Bushwicked cards moved beneath the chat, and a floating pill shows unread chat messages when chat is off-screen.
- **Card fix:** “Paramus, NJ” now reads “Paramus, New Jersey.”

## v0.7.3 — 2026-12-24

- **UX improvement:** when judging starts and you are not the Head Hobo, auto-scroll lands in the same place as at the start of a round.
- **Virtual player fix:** situation lines now surface far more often instead of drowning in general lines.
- **Virtual player fix:** no virtual player speaks twice in a row; whoever spoke last sits out until another player speaks or the game ends. Creamy Goo added to predefined game names, Goo to the noun pool.
- **End game fix:** ending a not-yet-started game closes the lobby and goes home; analytics page lists active games with join links and codes.
- **UX improvement:** tighter header, score target merged under the game name, slimmer player strip, hidden strip scrollbar.
- **UX improvement:** during a game, the code and header buttons (Copy invite link, Sound, Game settings, Mark me away, Spectate, Leave game, End game) hide behind a ⚙ cog in the upper right; tap to show, tap to hide. Settings renamed to Game settings.
- **Score-limit notice flashes and disappears** after a few seconds instead of sticking on screen; the "First to n Boner Points wins" bar stays.
- **Round auto-scroll for everyone:** every player scrolls to the round header at the start of each round, unless they're actively messaging; the Head Hobo scrolls regardless.

## v0.7.2 — 2026-12-24

- **UX improvement:** About page Retard in Boy's Room entry broken into paragraphs, Advanced explanation behind a yellow-caret toggle. About page explains the Advanced virtual-player picker and Head Hobo rotation with Head Hobo's Pick off.
- **UX improvement:** All expand/collapse carets are the same small yellow ▸/▾ on the left; analytics heatmap coverage note removed.
- **Virtual player development:** Top and mid tier virtual players only say their own lines or stay silent, never the common list.
- **Virtual player fix:** Advanced virtual player list is alphabetical; virtual players join only at Start Game, so picking names in settings never ghosts anyone.
- **Analytics page update:** the Categories bar now has the same ▸/▾ expand/collapse toggle as the game.
- **Advanced virtual player picker:** with Retard in Boy's Room on, a small Advanced toggle under Virtual players lets the owner pick specific virtual players for the game; unpicked slots still fill randomly.
- **Head Hobo auto-scroll:** when your turn as Head Hobo comes up, the page scrolls to the round header so you're ready to judge.

## v0.7.1 — 2026-12-24

- **Bushwick fix:** a Bushwick replacement card now stays in the discarded card's hand slot on screen instead of jumping to the front.
- **Bushwick draws stay in place:** a drawn replacement now takes the discarded card's hand slot, same as a wildcard, instead of landing at the front of the hand.
- **New virtual player: Nikki Sixx**

## v0.7.0 — 2026-12-23

- **Virtual player development**
- **Analytics updates:** analytics heatmap fills in every country with any audience activity in the selected range — per-country Natural Earth polygons with visible borders under the state/city blobs, hover/tap for name and views, Countries layer toggle controls the fill; page views now store the ISO country code, schema v5, with existing located views backfilled from country names. Analytics audience heatmap now sits on a world map: Natural Earth landmass outline embedded in the page — no external map tiles — scaling with the pop-out ZOOM. Audience geo heatmap on the analytics admin page under Audience & geo: countries, states, and cities as heat blobs sized by views, layer toggles, pop-out view with pinch/wheel/button zoom and drag pan; page views now store MaxMind latitude/longitude, schema v4, with existing located views backfilled by place name.
- **Analytics updates:** (analytics Categories None/All buttons and the notifications radio now actually work — the site's Content Security Policy was blocking the admin page's inline script; it now runs under a per-response nonce on that page only. Notifications moved above the Categories selector and is no longer a filterable category. Analytics Categories dropdown now has None and All buttons at the bottom: None hides every category, All shows every category; the choice is remembered on refresh).
- **New analytics page:** analytics admin page: notifications On/Off radio, On by default and applying immediately; Categories dropdown to show any combination of sections, All by default, selection remembered on refresh.
- **PWA manifest update:** PWA manifest declares `handle_links: preferred`, so join links can open in the installed app instead of a browser tab.
- **Bushwick updates:** Bushwick wildcard stays in place: a custom response now replaces the discarded card in its hand slot instead of landing at the front of the hand, minimizing scrolling.
- **Webhook implementation:** ntfy phone notification when a new game is created, with an on/off toggle on the analytics admin page — no redeploy needed to flip it; analytics house rules now show their current names.
- **Deployment updates:** (deploy passes secrets via env + parameters file instead of inline shell interpolation, which could mangle values containing spaces; MaxMind credentials trimmed and length-logged for diagnosis.
- **Geolocation updates:** redeploy to pick up corrected MaxMind credentials so GeoLite2 geo lookups work.
- **Infrastructure update:** server container halved to 0.25 vCPU / 0.5 GiB; a week of metrics showed the whole app peaking under 90 MB.
- **Fix:** pageview beacon no longer blocked by the admin auth check.
- **Bushwicked cards panel** stays a sideways-scrolling row, but cards are now Head Hobo judging-view size at natural height (no stretched whitespace).
- **Solo-live-player exchange ends at "hobos congregate"** — the first virtual no longer answers back just because they were named.
- **Chris Brown Rule wording** now mirrors Bushwick: custom prompts are an "if allowed" option, not a given.
- **Database and analytics enabled.** The game now logs to a managed PostgreSQL database (Neon): content is seeded there, games and custom cards are logged, and thorough analytics are recorded — first-party page views with daily-salted visitor hashes (raw IPs are never stored; local MaxMind GeoLite2 geo), lobbies created, every round and submitted White Card, joins/leaves/rejoins, Bushwicks and wildcards, chat and @-mention counts (never human chat content), and virtual-player lines spoken — with a token-protected admin stats page at `/api/analytics`. Games still run in memory exactly as before.

## v0.6.2 — 2026-12-21

- **Card wording fix:** “soakin’ up the Cuban ass juice down in Miami Beach.”
- **Card styling fix:** *Cooking With Semen* is italic now.
- **New Barry White lines.**
- **New Gerardo lines.**
- **New Mr. Rake Da Leaves lines.**
- **New Retard in Boy’s Room lines.**
- **New Dickie Poncho lines.**
- **New Jack Noseworthy lines.**
- **Settings no longer snap back.** Changing a setting while the previous change was still applying (e.g. turning on Retard in Boy’s Room, then picking 3 virtual players) could be overwritten by the earlier change landing; the newer choice now sticks.
- **Settings no longer unhide themselves on the final page.**

- **Virtual players chatter less.** Ambient chat slows to a line every 90–150 seconds, and who speaks follows the same chat-rate tiers as their reactions.

- **Bushwick: allow a custom response.** With the option on, a player who Bushwicks may write their own replacement White Card — a wildcard — instead of drawing one. Once per game per player.

## v0.6.1 — 2026-12-21

- **New Paul Stanley and Gene Simmons lines**, including a call-and-response: when Paul says “Honey, that ain’t no pistol that’s my…”, Gene or Bruce answers “LOVE GUN!”
- **New Paul Anka lines.**
- **Virtual players Bushwick less often.**
- **The game stays warm.** One replica now runs at all times, so the first player after a quiet spell no longer waits on a cold start.
- **@-mentions in game chat.** Type @ to pick a player; they get a banner and a buzz, and the message is highlighted for them.
- **Virtual player chat rates retuned.** The least developed virtual players talk least, the mid-tier a little less than default, and Pope Leo XIV a little more.
- **Game-styled messages.** Validation, confirmations, and error banners are drawn by the game now instead of the browser's own popups.
- **Edits to cards and virtual player lines.**
- **Custom card logging groundwork.** When the database is configured, Black Cards written under the Chris Brown rule and White Cards written for future rule enablement are logged with their creator and a timestamp, queryable through the read-only API. Still dormant with no database configured.

## v0.6.0 — 2026-12-19

- **Virtual players quote the whole winning card** when they react to it — no more clipped quotes.
- **White Cards repeat less from game to game.** The server remembers recently dealt White Cards and deals new games from the fresh end of the pool first, the same cooldown Black Cards already had.
- **Edits to cards in the Season 2 and Season 3 decks.**
- **Newly drawn White Cards go to the front of your hand**, so you see them without scrolling — round refills, extra draws, and Bushwick replacements.
- **More random game name parts.**
- **Virtual player enhancements.**
- **Content database and game logging groundwork.** When a PostgreSQL database is configured, all game content (decks with episode numbers, virtual players and their lines, Pope facts, random game names) is seeded into it, every game started is logged there (who started it, when, configuration and rules, who joined, winner), and a token-protected read-only API can answer questions about the content and the log. Not enabled yet: with no database configured, games run in memory exactly as before.
- **Groundwork for a database backend.** The PostgreSQL store was repaired and optimized — lobby summaries, a lost-update race, deck caching, connection robustness, and TLS support for managed Postgres — but it is not enabled; games still run in memory exactly as before. External decks also cache and refresh correctly now.

## v0.5.6 — 2026-12-17

- **Virtual players play their personalities.** They read the Black Card and pick White Cards that actually fit, flavored by who they are — the Pope leans sacred, Dave Mustaine leans aggression, Paul Stanley leans showmanship, Lou Rawls leans romance. They judge the same way, hold a small grudge against whoever keeps winning, and react to the actual winning card.
- **Virtual players talk on their own.** While a game is running, a virtual player will drop one of their general lines in the chat every so often, unprompted.
- **Name a virtual player in chat and they answer.** Address one directly — by full name or first name — and they talk back. Virtual players naming each other counts too.
- **Virtual players can answer each other.** When one virtual player talks after losing a round, another virtual player in the same game may fire back with a line of their own, once per game.
- **Virtual players capitalize a quoted card that starts their sentence.**
- **Pope Leo XIV talks a little less.** He is still chattier than most virtual players, just not by as much.
- **See who Bushwicked without scrolling.** A notice at the top of the game screen names the player and the card, and names now sit above the cards in the Bushwicked panel.
- **The Crackdown always costs one Boner Point.** The cost setting is gone.
- **Your phone stays awake while a game is open** — no dimming or auto-lock mid-round.
- **Virtual players are chosen with a 1-2-3 selector** instead of a number box.
- **Additional random game names were added.**
- **Edits to cards in the Season 1 deck.**
- **Edits to cards in the Season 2 deck.**
- **Edits to cards in the Season 3 deck.**

## v0.5.5 — 2026-12-15

- **Paul Stanley, Gene Simmons, and Bruce Kulick join the virtual players**, and virtual players have been further developed for more abject idiocy in the game chat. When a virtual player talks, they usually say one of their own lines, and no line repeats in a game.
- **Install app pill next to Create a game**, so the game can be pinned to the home screen on Android and iOS without digging through the browser menu. The About page explains it too.
- **Create a game opens to the Rules tab by default**, and the Chris Brown Rule now sits above The Crackdown in the rules list everywhere it appears.
- **Your hand hides once your play is in**, to cut down on scrolling. Taking your play back shows it again.
- **#NoHobo voting shows who has voted** and who is still out, without showing what anyone voted for.
- **Edits to cards in the Season 2 deck.**
- **Edits to cards in the Season 3 deck.**
- **Additional random game names were added.**

## v0.5.4 — 2026-12-15

- **Josh Todd joins the virtual players.** Two lines that any virtual player could say are his alone now.
- **An enforced time limit no longer marks anyone away.** A player who runs out of time is removed from that round only and can play again as soon as the next round starts.
- **With the Chris Brown Rule, the deck Black Cards come first.** The write-your-own option is listed third, as "...or write your own Black Card".
- **Removed the note promising custom decks and ManyDecks sources** from the deck settings.

## v0.5.3 — 2026-12-14

- **Edits to cards in the Season 1 deck.**
- **Edits to cards in the Season 2 deck.**
- **Edits to cards in the Season 3 deck.**
- **Head Hobo Choices is now the Chris Brown Rule.** The Head Hobo always draws three Black Cards and chooses one of them, or has the choice to write their own prompt; the number of choices is no longer adjustable.
- **The README has been brought up to date** with the current game, decks, house rules, and deployment.

- **Fixed a false "game no longer exists" message after changing a #NoHobo vote.** Every vote forced the client to reconnect for a fresh copy of the game state, and rapid vote changes could race that reconnect into an authentication failure that looked like a dead game. Votes now update in place, and a transient authentication failure on reconnect retries instead of declaring the game gone.
- **Additional random game names were added.**
- **Marco Mendoza has retired as a virtual player.**
- **New games are public by default.** They appear in the Find list unless the owner unchecks the public box in Settings to make the game private.
- **Ending a game tears it down.** When the owner explicitly ends a game, it now leaves the public games list immediately and takes no new joins, instead of lingering in Find until it timed out. A game that ends naturally at the score limit is unaffected: players may hang out on the final page and read the winner.
- **Bushwick is on by default in new games**, and its rule description now reads: "At any time, a player may discard a White Card from their hand and draw a new card. When they do this, the discarded card is shown publicly."

## v0.5.2 — 2026-12-13

- **Fixed a black screen when a White Card with italic text was in your hand.** Cards with an italicized title inside the line were sent to the client in a form it could not render, crashing the game screen for whoever held one. They now render with the italics intact.

- **Virtual players do not repeat themselves.** A virtual player no longer uses the same chat line more than once in a game, and a general line used by one virtual player will not be used by another in that game.
- **Virtual players talk less.** Chat from virtual players is roughly half as frequent as before, so it lands as occasional color rather than running commentary. Pope Leo XIV remains chattier than the rest, since he has scripture and pope facts to get through.
- **Edits to cards in the Season 1 deck.**
- **Edits to cards in the Season 2 deck.**

## v0.5.1 — 2026-12-13

- **New virtual players: Barry White and Dave Mustaine.** Both join the roster of virtual players who can fill out a game, each with their own chat lines. Velvet Insane and Raymundo have retired from the roster, and Virtual Tooj is now simply Tooj.
- **Pope Leo XIV has been developed further.** He joins games with virtual players more often than the other virtual players, announces "Time for Pope Stuff!" when he arrives, quotes from an expanded arsenal of fifty Bible verses, and occasionally drops a fact about a past pope, always beginning "Did you know in the year...".
- **Virtual player chat lines refreshed.** Several virtual players gained new lines for winning and losing rounds, and a few old lines were retired. When only one live player remains at the table, the second virtual player now addresses the first by name.
- **Prompts repeat less often.** The server remembers the last 250 Black Cards drawn in any game and pushes them to the bottom of new games' decks, so the same prompts stop coming up game after game.
- **A game nobody scored in has no winner.** Ending a game with every player on zero Boner Points used to declare everyone the winner. Now nobody wins and players return to the home screen.
- **Settings apply no longer fails when virtual players join.** Changing settings while virtual players were being added could make the server reject the change with a raw version error. The settings panel now retries quietly against the fresh settings.
- **Additional random game names were added.** New games occasionally get a predefined name instead of a random adjective and noun, and more words were added to the random name pool.
- **The name example rotates.** The create-game name field now shows a random virtual player's name as the example instead of the same name every time.
- **Clearer lobby and play hints.** The waiting room now says you may start the game now with virtual players, or wait until your friends join, and the play instruction is simply "Tap a White Card to play it."
- **New losing-round sound.** The sound played when you lose a round has been replaced.
- **Edits to cards in the Season 1 deck.**
- **Edits to cards in the Season 2 deck.**
- **Edits to cards in the Season 3 deck.**

## v0.5.0 — 2026-12-12

- **Fixed #NoHobo players being unable to play every few rounds.** The Head Hobo rotation still ran behind the scenes in #NoHobo games, and when it landed on a live player the server rejected their card as if they were the Head Hobo — tapping did nothing and the round stalled. Everyone can play every round now, as intended.


- **Game codes are random now.** Codes used to be sequential, so the first game after every server restart was always "2W" and the next codes were predictable. New games get a random four-character code.


- **"Boner Points to win."** The score-limit setting was labeled "Cards needed to win," which was wrong — you win with Boner Points, not cards. Renamed in the settings, the settings summary, and the in-game change announcement.

- **New house rule: #NoHobo.** There is no Head Hobo — everyone plays every round, then the players vote with their likes. The most-liked play wins the Boner Point; a tie means nobody scores. Each player gets one vote — spectators can vote too — and can move it until voting closes, which happens when everyone has voted or the judging time limit runs out. #NoHobo can't be combined with Head Hobo's Pick or Head Hobo Choices: turning one on turns the others off, in both the settings and on the server. Games still need at least three players, since a two-player #NoHobo game would tie every round. The rule is described in the About section, and the house rules are now listed in the same order everywhere — Retard in Boy's Room first, Head Hobo's Pick last.
- **Any live player can enforce the time limit.** Enforcing used to be limited to the Head Hobo and the game owner. Now any live player can enforce it, both while cards are being played and while the round is being judged (or voted on, under #NoHobo, where enforcing closes the vote with the likes that are in).
- **Born to walk alone.** When a game starts with only one live player, or departures leave only one live player at the table, a virtual player always says so in the chat.

- **Likes no longer count double.** A like given while plays were being revealed or judged was added to the player's heart total twice — once when given and again when the round was judged. Each like now counts exactly once.

- **Returning to the app refreshes the game.** Switching away and back could leave the screen showing a stale round because the connection died while the app was backgrounded. The client now forces a fresh connection and resync when it returns to the foreground stale.
- **Taps during a reconnect are no longer lost.** Returning to the app after it was backgrounded could leave a dead connection that silently swallowed taps — pressing Start game appeared to do nothing. Actions taken while reconnecting are now queued and sent once the connection is back, and the client detects a half-open connection (via a new server ping every 15 seconds) and reconnects on its own.

- **Starting with unapplied settings asks first.** If the owner changed settings but didn't apply them and then presses Start game, they're asked whether to start with their custom settings (applying them first) or without them. Unsaved edits are also no longer discarded when the settings panel is closed.

- **Installed-app polish.** The home-screen icon is now labeled "PoT Against Humanity" instead of "PoT", and launching the installed app shows a branded splash screen for a couple of seconds instead of flashing past before it can be seen.

## v0.4.1 — 2026-12-12

- **The installable-app files actually ship now.** The v0.4.0 client image was missing the web app manifest, icons, and service worker because the build never copied them in, so browsers still refused to install the app. Fixed in the client build.

## v0.4.0 — 2026-12-12

- **The Start button no longer hangs on "Starting…".** If the Start tap never reached the server — a dropped connection, for example — the button stayed disabled on "Starting…" with no way to retry. It now resets after a few seconds if the game has not started, so the owner can tap Start again.

- **Prompt punctuation stays with the blank.** On a Black Card, the period (or other closing punctuation) after the blank could wrap onto its own line, leaving a lone "." under the card text. Punctuation touching a blank now stays on the same line as the blank.

- **Edits to cards in the Season 2 deck.**

- **Player tile outline no longer clipped.** The yellow outline around the Head Hobo's tile in the player strip was cut off at the top by the strip's scrolling row. The row now has room for the outline on all sides.

- **Rejoining after a dropped connection works again.** A phone that locked, lost signal, or had its browser killed could leave the server thinking the player was still connected, so joining again under the same name failed with a bare "Registration" error. The server now pings connections and drops ones that stop answering, a same-name rejoin resumes the player when their old connection is actually gone, and the start screen offers a one-tap "Rejoin game" button when this browser was in a game that is still running. Join errors now say what went wrong in plain words.

- **Returning players show up without a refresh.** When a player who had disconnected reconnected, the rest of the table was never told, so they stayed "Offline" on everyone else's screen until a refresh. The server now announces the reconnection and their tile updates immediately.

- **Apply changes lights up while you type.** Number fields in game settings (score limit, time limits, and the like) only registered their value when you tapped away, so the Apply changes button stayed dimmed while the keyboard was up. Values now register as you type and the button lights up right away.

- **The game can be installed as an app.** PoT Against Humanity now ships a web app manifest, icons, and a service worker, so browsers offer "Install app" instead of only a shortcut. The installed app opens full-screen from its own icon; the service worker is network-first, so updates still arrive immediately and game traffic is never cached.

- **Episode tag on White Cards is now bold** as well as italic, so it stands out under the deck name.

- **Virtual players are now full players.** With the Retard In Boy's Room rule on, virtual players play a random card from their own hand a few seconds into each round (instead of instantly playing the same first card every time), and they take their turn as Head Hobo like anyone else: they pick the Black Card when Head Hobo Choices is on, reveal the plays one at a time, and judge the winner. A game can now run with a single human player plus virtual players. Virtual players added in settings while a game is already running are dealt in from the next round.
- Additional random game names were added.

- **Virtual players are capped at three per game**, and a game always needs at least one live player: if the last live player leaves, the game ends with the current leader as winner, and if the last live player disconnects, they have 15 minutes to rejoin before the game is automatically ended the same way.

- **Virtual players are marked with a small robot icon** on their player tile, and their tile reads "Virtual player" when nothing else applies, so virtual players are easy to tell apart from live ones.

- **Virtual players join automatically when a game drops below three active players.** If live players leaving or going away would leave a round short-handed, a virtual player joins at the start of the round and announces their arrival in game chat. Once in, they stay for the rest of the game even if the live players return. Their name is picked at random from the usual list, no two virtual players in a game ever share a name, and a virtual player never takes a name that a live player in the game already has.

- **Starting a game short-handed now asks first.** A game needs at least three live + virtual players in the lobby. If the owner presses Start game (or Play again) before enough players are in — and hasn't already enabled Retard in Boy's Room with enough virtual players in settings — they're asked whether to add virtual players and start, or wait for more players to join. Virtual players no longer join silently at game start; they only join on their own once a game is running and the table drops below three.

- **Virtual players talk trash in game chat.** They mouth off when a round starts, when they play a card, while judging as Head Hobo, after winning or losing a round, when they join a short-handed game, and sometimes when a live player talks in chat. Each name on the roster has its own signature lines mixed in. "Virtual Tooj" also joins the roster of potential virtual players.

- **Virtual players judge with taste.** A virtual Head Hobo no longer picks the winning play purely at random: plays other players liked are much more likely to win, and longer, meatier cards get a small edge.
- **Virtual players react to the game ending and greet new arrivals.** A winning virtual player gloats on the game-over screen (a losing one is bitter about it), and virtual players sometimes trash-talk a live player who just joined the lobby.

## v0.3.2 — 2026-12-11

- **Retired Elm client removed from the repo.** The old Elm client (`client/`) and its `elm-material` submodule are gone; the React client is the only client now. The build no longer tries to fetch the submodule, which was failing on its old SSH address.

- **Season 2 deck response reworded.** "like a drunk, horny Gandhi" (Episode 461) now reads "behaving like a drunk, horny Gandhi".

- **Stage timer is readable on the yellow Head Hobo banner.** The timer used pale yellow text on the yellow banner, so the countdown could not be read. It now uses deep purple on the yellow banner (and keeps its old colors on the purple banner).
- **Long words no longer run off White Cards.** A long unbroken word such as a domain name now wraps inside the card instead of overflowing its edge.
- **Played answers now honor the Capitalize transform.** The game ignored the transform on a call's blank when showing played cards, so an answer played into a Capitalize blank stayed lowercase. The played card now shows the answer capitalized (or uppercased, for UpperCase blanks) wherever a play is shown.
- **The Played and Selected pills no longer crowd the deck and episode labels.** The card footer now lets the labels keep their full width, with the pills pinned clear to the side.

- **The Pick 2 explanation is hidden from the About page.** None of the three decks has a multiple-blank Black Card, so the example card and Pick 2 section are commented out rather than deleted, ready to restore if multi-blank cards are ever added.

- **Packing a Blackjack and Happy Ending are hidden.** Both house rules are commented out of the About page and removed from the Rules settings, so they cannot be selected in a new game. Neither is on by default, so existing games are unaffected. The code is commented out, not deleted, and can be restored later.

- **Comedy Writer is hidden.** The house rule is commented out of the About page and removed from the Rules settings, including its "Blank cards to add" and "Blank cards only" options, so it cannot be selected in a new game. The code is commented out, not deleted, and can be restored later.

- **The Game password box on the Join tab is hidden behind a toggle.** Most games have no password, so the box no longer sits out in the open. A small caret next to "Game password" expands it for the games that do have one.

- **Random game names tweaked.** Hooligans joins the noun pool.
- **More random game names, mined from all three decks.** The default game name picker previously drew its deck words from Season 1 only. It now also draws from Seasons 2 and 3: 63 new adjectives (109 deck adjectives total) and 92 new nouns (156 deck nouns total), so names like "Jingoistic Insults" and "Fuzzy Meatballs" can turn up.

- **AI players get random names.** With the Retard In Boy's Room rule on, the first AI player was always named Retard In Boy's Room, because that name was pinned to the front of the candidate list and the rest were shuffled behind it. All sixteen candidate names now go through the same shuffle, so each AI player added gets a random name from the pool.

## v0.3.1 — 2026-12-11

### Added
- **Season 1 deck response added.** "dweeby white people" (from
  Episode 191) is now a White Card in the Season 1 deck; it was
  highlighted in the master response list as included but was missing
  from the deck file.

### Fixed
- **Duplicate Season 1 deck response removed.** "Jamaican daggering"
  appeared twice in the Season 1 deck; it is now in the deck once,
  with that capitalization.
- **White Cards now show the [Pod of Thunder](https://podofthunder.com) episode they come from.** Under the deck name in the lower left of each White Card, a second line reads "Episode 341" (or whichever episode the card is from), in the same style as the deck name but in italics. The episode numbers come from the master workbook and travel with the card: each deck file now carries a matching episode number for every response, the server attaches it to the card, and the game shows it. Cards with no episode, like Comedy Writer blanks, show just the deck name as before.
- **CAH base deck deleted from the repo.** The `cah-base-en.deck.json5` file is gone; the game now ships only PoT decks.
- **Season 2 and Season 3 decks are now playable, and the CAH base deck is gone.** New games now start with all three PoT decks selected — Season 1, Season 2, and Season 3. The English CAH base deck no longer appears in the game at all. The game owner can still remove any deck from a game, or add back any deck the server offers, from the Decks tab in game settings.
- **Season 2 and Season 3 decks added.** Two new decks, `pah-season2-en.deck.json5` and `pah-season3-en.deck.json5`, built the same way as the Season 1 deck. Season 2 has 200 calls picked at random from the prompts not yet assigned to a deck, and all 500 responses assigned to Season 2 in the master workbook. Season 3 has 200 calls picked at random from the remaining unassigned prompts, and all 213 responses assigned to Season 3. Prompts carrying the "Transform on blank: Capitalize" note capitalize the answer played into the blank. Neither deck is wired into the game yet.
- **Season 1 deck prompts replaced with 200 randomly selected prompts.** The Season 1 deck's calls were replaced with 200 prompts picked at random from the 775 single-blank prompts in the master workbook (the 13 multi-blank prompts were excluded); 15 of the 200 were already in the deck. Prompts carrying the "Transform on blank: Capitalize" note in the workbook now capitalize the answer played into the blank, matching how the old deck handled those prompts. The Season 1 deck now has 200 calls and 500 responses.
- **Seven Season 1 deck responses reworded.** Seven White Cards had a dash or colon after the opening phrase changed to a comma, to match the master workbook: "Cher, Gene Simmons’s old fucktoy", "Burt Young, what a great fucking American", "Bruce Fairbairn, what a fucking pussy", "Euell Gibbons, swimming in ass and tapping that pineapple pussy around the clock", "bookstore bathrooms, disproportionately destroyed by people", "Bobcat Goldthwait, coked to the absolute brink of death", and "Panera, the preferred place to meet a hired assassin". The Season 1 deck still has 500 responses.
- **Five Season 1 deck responses added.** "staggering back to the drum riser to suck down a Coors Light" (Episode 18), "Tommy Lee’s cock sliding into Pamela Anderson and ruining her forever" (Episode 49), "swishing about the Mediterranean straddling a bidet" (Episode 106), "Native Americans who are unable to take solid shits" (Episode 109), and "foraging the island for foodstuffs and “other items”, and giving exotic luaus with the provisions gathered" (Episode 167) are now White Cards in the Season 1 deck. The Season 1 deck now has 500 responses.
- **Six Season 1 deck responses removed.** "no robustness or visible moisture" (Episode 294), "luring your guitar player to the Bahamas to assassinate him" (Episode 297), “a female empowerment anthem called “Bitch In The Pit”” (Episode 298), "furburger" (Episode 298), and "medieval times, when fucking midgets were just running around" (Episode 299), "Gorky Park: the sperm that penetrated a Russian student who trimmed his balls in the street with one foot up on a Lenin statue when the wall came down" (Episode 393) are no longer White Cards in the Season 1 deck; they were Season 2 episode lines that did not belong in the Season 1 deck. The Season 1 deck now has 495 responses.
- **Season 1 deck typo corrected.** The White Card "phereomones and
  rhinestones" now reads "pheromones and rhinestones".

## v0.3.0 — 2026-12-09

### Added
- **Game chat.** Every game page (waiting room and in-game) has a
  "Game chat" panel at the bottom where any player or spectator can
  send a message to everyone in the game. Your own messages are marked
  "(you)". The server keeps the last 100 messages with the game, so
  someone who joins late, refreshes the page, or rejoins sees the
  conversation so far. Chat history survives Play Again; it is lost
  when the server restarts.
- **Invite links.** The game header has a "Copy invite link" button
  that copies a link of the form `https://pot.webswerve.com/?join=CODE`.
  Anyone opening the link lands on the Join tab with the game code
  already filled in, so they only have to enter their name.
- **Owner player controls.** The game owner can long-press (on a
  phone) or right-click (on a computer) another player's name tile at
  the top of the game screen to get two options: "Remove from game"
  (with a confirmation; a removed player cannot rejoin under the same
  name) and "Mark as away". Non-owners do not see this menu.
- **Cards needed to win is visible and adjustable during play.** The
  game screen always shows a banner such as "First to 7 Boner Points
  wins" (or "No card limit — the game goes on" when no limit is set).
  The owner can change this number in Settings while a game is
  running; the change applies to the current game, takes effect at the
  next round boundary, and is announced to every player on screen.
- **Leave confirmation.** Tapping Leave while a game is in the waiting
  room or in progress now asks "Leave this game?" before removing you.
  Once the game is over, Leave works immediately with no confirmation.
  (End Game already asked for confirmation.)

### Fixed
- **Rejoining resumes your player.** Previously, if you left a game or
  got disconnected and tried to rejoin with the same game code and the
  same player name, the server rejected you with a Registration error.
  Now you resume as that exact player, keeping your score, your hand
  of cards, and owner privileges if you had them. A name that is still
  connected is still rejected, and a player the owner removed cannot
  rejoin by name.
- **Enforce Time Limit now ends the playing stage.** Previously,
  enforcing an expired Playing timer only dealt with individual lost
  players and the round could hang. Now, once the Playing timer has
  elapsed, the Head Hobo or the game owner can enforce it and the game
  moves straight to judging (or revealing, if that stage is enabled)
  with whatever cards were submitted. Players who had not submitted
  are marked away, and if nobody submitted, a fresh round starts.
- **Player order is a leaderboard.** The player tiles at the top of
  the game screen are now ordered by Boner Points, most first, with
  ties broken alphabetically. In the waiting room they are alphabetical.
- **Long game titles display in full.** The header previously cut long
  game titles off with an ellipsis; the full title now wraps onto its
  own line. Tapping Settings also scrolls the page to the settings
  panel, instead of opening it off-screen where it looked like nothing
  had happened.
- **Submission markers stay with names.** The checkmark showing that a
  player has submitted could be left stranded at the end of a line
  when a long player name wrapped; it now stays attached to the name.
- **Chat messages no longer appear twice.** Each chat message is now
  identified uniquely and duplicates are discarded, so a message shows
  exactly once for every player.
- **Invalid saved sessions stop retrying.** If the browser held a
  saved session from a different server (for example, a local test
  client restoring a live-site session), the client retried forever
  and appeared stuck. It now stops and explains that the saved session
  is not valid on this server. Relatedly, events from a replaced
  connection no longer trigger spurious reconnects, which had made the
  connection indicator flicker between "Reconnecting" and "Live" on
  phones.
- **Homepage tagline shown once.** The line "The recognized symbol of
  excellence in online gaming." appeared both on the white hero card
  and again as plain text underneath; the duplicate underneath was
  removed.
- **Season 1 deck corrections.** Errors in the Season 1 deck's card
  text were fixed.

## v0.2.1 — 2026-12-09

### Fixed
- **No false server-error message in the footer.** On page load, the
  footer briefly flashed "could not reach the game server" while the
  version check was still in flight, even when the server was fine. It
  now waits for the check to finish before reporting a problem.

## v0.2.0 — 2026-12-09

This release replaces the old Elm client with a new mobile-first React
client and puts it into production at pot.webswerve.com. The server
and game protocol are unchanged in structure; the player-facing game
is new.

### Added
- **Complete playable game in the React client.** Creating and joining
  games by code, finding public games, a waiting room with player and
  spectator counts, owner settings (decks, rules, time limits,
  privacy), and the full round loop: the Head Hobo picks or writes the
  Black Card, players tap White Cards in their hand to submit them
  (two taps for Pick 2 cards), Take Back to change a submission,
  reveal, judging, liking plays, round history, scores, stage timers,
  game-over standings, and Play Again.
- **House rules in the React client.** Comedy Writer (write your own
  White Card), Never Have I Ever (discard a card), The Crackdown
  (redraw your hand at a point cost), and Head Hobo Choices (the Head
  Hobo chooses from several Black Cards or writes a custom one), along
  with the other rule toggles in Settings.
- **Spectator mode.** Players can switch between playing and
  spectating from the waiting room or mid-game (with a confirmation,
  since spectating mid-game gives up your hand and score), and the
  owner can enable Audience mode so new joiners start as spectators.
- **Sound effects.** A doorbell rings for everyone when a game starts.
  When a round ends, the Head Hobo hears "That's nice for daddy", the
  round winner hears "Hell yes", and the other players hear a fail
  sound; spectators hear nothing. When the game ends, the winner hears
  the Pete Weber call and everyone else hears boos. Selecting a White
  Card clicks. A mute toggle in the header silences sounds for the
  current session only; a new session always starts with sound on.
- **Random game names.** The New tab pre-fills an editable game name
  made of a ridiculous adjective and noun, blending general silliness
  with words taken from the Season 1 deck.
- **Default stage time limits.** New games default to: Starting 45
  seconds, Playing 60 seconds plus a 6-second grace period, Revealing
  stage off, Judging 30 seconds plus a 6-second grace period (the
  grace period is also the pause that shows the winning play).
- **Production deployment for the React client.** The React client
  ships as its own container image (nginx serving the app and proxying
  the game API, including WebSockets), built by CI on every tag and
  deployed to Azure Container Apps alongside the server.

### Changed
- **Game screen layout.** Submitted plays display two cards wide so
  they are readable on phones; full player names show in the score
  strip instead of being cut off; the Head Hobo's hand is hidden while
  they judge; the winning play stays on screen longer before the next
  round; final standings fit on one line.
- **Built-in decks reduced to two.** The game now ships with the PoT
  Season 1 deck (the default) and the English Cards Against Humanity
  base deck. The Brazilian Portuguese deck was removed entirely.

### Fixed
- **Public games listed with the wrong status.** A newly created
  public game that had not started yet was listed as "Playing" in the
  Find tab instead of "SettingUp".
- **House-rule state leaking between games.** The Winners Pick house
  rule remembered the previous game's round winner and carried it
  into new games, which also broke changing settings (Configure) in
  those games. Each game now starts with clean house-rule state.

## v0.1.7 — 2026-11-11

### Changed
- **Server updated to Node 26.** The server and its container image
  now run on Node 26 (previously capped below it), keeping the runtime
  on a supported release.

## v0.1.6 — 2026-11-05

### Fixed
- **Abandoned games no longer run forever.** A started game with no
  human activity — for example a public game whose players all left —
  previously kept cycling rounds indefinitely. The server now removes
  a game after 15 minutes with no genuine human activity (joining or
  taking an action); reconnects and round timers do not count as
  activity.

## v0.1.5 — 2026-11-05

### Changed
- **Fork attribution.** The README and NOTICE now state plainly that
  PoT Against Humanity is a fork of MassiveDecks (originally developed
  by Reread Games, AGPLv3), and upstream links, badges, and funding
  references that pointed at the original project were removed or
  corrected to Webswerve.

## Earlier versions

v0.1.4 and earlier (February–March 2026) were dependency, build, and
deployment-configuration updates to the original Elm client; they
predate this changelog and changed nothing player-facing.
