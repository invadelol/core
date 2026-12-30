# Changelog

## 0.4.0 - 2026-12-30

### New

- **Invade accounts.** Sign in with Google or Discord from the app. Everything works as before without an account. <!-- highlight -->
- **Your favorites follow you.** Champions, builds, runes, matchups, games and clips you star are kept on your account and come back on your other computers. <!-- highlight -->
- **Clips with a link.** Share a clip on invade.lol, choose who can see it, and read its comments and GGs in the app. <!-- highlight -->
- **A profile you arrange.** Choose what your profile puts forward and in which order: your best game, clips, skins, champions.
- **Your own tier lists.** Rank the champions you play, share the list with a link, pin it on your profile.
- **Overlays for ARAM, ARAM: Mayhem and Arena.** Augment tiers on their cards, a setup in champ select, what to buy and which skill to level. The scouting overlay (Alt+X) opens in ARAM and ARAM: Mayhem too.
- **Your priorities for the draft model.** Drag them on the Live page during champ select, and its picks follow.
- **Told before the game, not after.** Invade says when it cannot record and why, or when League runs as administrator and hides the overlays.
- **Simple or Detailed.** Settings choose how much a game's scoreboard shows.
- **A strip of the whole game on the clip page,** with its moments.

### Changed

- **Lighter.** Fewer requests, less work while the window is minimized or a game loads.
- **The window opens where you closed it:** same place, size and screen.
- **The Games tab shows the players' ranks** while the League client is open.
- **Posted clips and clip notifications open in the app.**

### Fixed

- **The Objectives overlay announces the first Baron at 20:00.**
- **The post-game tabs** no longer flash the first time you open them.
- **Your champ select build stays** when the game's connection drops and comes back.
- **Clips recorded with Windows HDR on** are no longer far too bright.
- **The overlays come back** once League leaves exclusive fullscreen.
- **The Live page asks again** when a game's players do not come, instead of loading for ever.

## 0.3.13 - 2026-12-16

### New

- **Draft advice in champ select.** A draft model trained on ranked games rates the champions you can pick: for your seat it says which ones the draft favours and why (lane, counters, synergy, scaling). It shows in the champ select overlay and on the Live page, and replaces the Counters and Draft odds overlays. <!-- highlight --> <!-- image draft.webp -->
- **Region themes.** Thirteen regions of Runeterra dress the whole window, from Piltover and Zaun to the Void, Ixtal and Bandle City, and the in-game overlays take the theme's accent. Settings → Appearance. <!-- highlight --> <!-- image themes.webp -->
- **A theme of your own.** In Appearance, Your theme is made of six picks: dark or light, the accent, the background tint, the brightness, the glow and the text contrast.
- **Tabs in the main window.** A champion, a player or a clip opens in its own tab; pin the ones you keep, close the others. Settings → Appearance turns the tabs off, or their sounds on. <!-- highlight --> <!-- image tabs.webp -->
- **Champions becomes Meta.** One page with picture tabs: Champions, Items, Runes, Duos, One-tricks, Stats and Patch.
- **Every one-trick of every champion,** with a search for champions and players, a champion picker and a flag on each server.
- **Play and copy a clip without your microphone.** Clips keep the game's sound on a track of its own.
- **Choose which objectives make a clip:** steals, dragons, Baron, Herald and Voidgrubs, towers. Settings → Recording.
- **900p recording.**

### Changed

- **A new first launch.** The clips, champ select and overlays steps are redone: champ select as the League client shows it, the overlays on a real game screen.
- **The Build path overlay hides once your build is complete,** and comes back next game.
- **Champions and Matchups keep their answers:** coming back to a page shows it at once.
- **Item rows have no hole:** an empty slot goes to the end.
- **Home's Match history uses the history page's win and loss colours.**
- **Full-page errors and empty pages** show the poro and the way out.

### Fixed

- **The Objectives overlay stays centred** when its width changes.
- **A game's detail opens on the profile's player,** not on the first player of the blue side.
- **Loading screen plates sit on the right players** on the red side and in ARAM.
- **The overlays stay up** while one of Invade's own windows is in front.
- **A disabled overlay shows a crossed eye** instead of a label that covered long names.

## 0.3.12 - 2026-12-09

### Changed

- **The window answers your hand.** Buttons, rows, tabs and switches share one hover, one press and one focus, and the mark of a tab or a filter slides to the one you pick.
- **The poro looks at your pointer,** and you can pet it.
- **No more tooltips in the sidebar.**

### Fixed

- **Wrapped for an account League never opened on this PC.** Home offers Wrapped only for accounts it can read here, and Wrapped no longer says the account is not yours: it waits for League to sign in to it.

## 0.3.11 - 2026-12-08

### New

- **Invade Wrapped 2026 on Home.** Your year of League as a story made to share, read from the League client. <!-- highlight --> <!-- image wrapped.webp -->

## 0.3.10 - 2026-12-07

### New

- **Invade Wrapped 2026.** Your year of League as a story: your champions, your roles, your duo, your best game and your climb, read from the League client. Every card saves as a picture to share. It waits on Home; open League on your account to build it. <!-- highlight --> <!-- image wrapped.webp -->
- **A Build tab on every game.** A game's detail shows each player's buys in order with the minute of each, the build path, the runes with their stat shards, the summoner spells and the skill order. <!-- highlight --> <!-- image buildtab.webp -->
- **Ranks and pros in a game's detail.** Every player's Solo/Duo rank sits by their name in the scoreboard, and known pros carry a tag with their team. <!-- image ranktags.webp -->
- **League Classic skins.** The Collection keeps League Classic's skins apart: a switch with the two games' logos turns the whole page to one game or the other. <!-- image classic.webp -->
- **Your own rune page in a build.** In My builds, pick a build's runes yourself, with each rune's win rate under it. Invade sets that page in champ select, and share links carry it. <!-- image runepage.webp -->
- **One key hides every overlay.** Alt H hides all the in-game overlays and brings them back. Overlays → All overlays changes the key or turns it off.
- **Camp timers always on.** A switch in Overlays → Minimap timers keeps League's own camp timers on the minimap at all times.
- **Choose your microphone.** Settings → Video and audio says which microphone is recorded.
- **Up to three build pages per champion in the in-game shop,** with your own builds on top of Invade's.

### Changed

- **Invade fits large screens.** On 1440p and 4K monitors the window opens larger, and its text, buttons and cards grow with the screen. Settings → General → Interface size: Automatic, or a fixed size from 100% to 200%. <!-- highlight -->
- **Scoreboard gold, as an item lead.** On Tab, the gold between two players reads like the value of the items one of them is ahead by.
- **Settings → In game shows each overlay as a preview card.**
- **The Collection opens without League.** Invade keeps each account's skins and shows them at once, then refreshes them from the client.
- **Glass on controls.** Buttons, menus and what floats over the page take a soft glass, and the profile's tabs and filters are underlined.
- **A new first launch,** one scene per step.
- **Clips.** A clip opens on its own page, where I and O set the ends of a trim, and the post-game page leads with the game's best moment.
- **Match lists name every queue** and gain an Other filter. Practice Tool, custom and tutorial games stay out of the history and its totals.

### Fixed

- **No yellow border while recording.** On Windows 11, Invade asks for a capture without the yellow frame around the game.
- **Wins and losses are easy to tell apart again** in the game lists.
- **Roles stay in League's order** on the Alt X overlay and the loading screen.
- **Swiftplay and ARAM: Mayhem** are recorded under their own mode switches.
- **A recorded game gets its result** when the client only knows it after the save.
- **Matchups of a champion without a main role** wait for the role before their first load.
- **The champ select build sheet** keeps its items inside at every size.

## 0.3.9 - 2026-11-29

### New

- **A new look, from invade.lol.** The main window takes the site's look: its typeface and its light, buttons you want to press, filled icons, one or two lit panels per page and the rest laid on the page. Home opens on your rank in the light of its tier, your main champion behind it, and empty pages have a poro. <!-- highlight --> <!-- image look.webp -->
- **Scout the lobby in game.** Hold Alt X: a card per player with their last 40 games, their win rate on their champion, their usual build and their cooldowns. The key changes in Overlays. <!-- highlight --> <!-- image scout.webp -->
- **The game you just played, at once.** When a game ends, Invade opens it by itself with the client's end-of-game figures for all 10 players, then the full match detail, your LP change and every Invade score as soon as they come. A switch in Settings turns it off. <!-- highlight --> <!-- image postgame.webp -->
- **A profile like invade.lol's.** Your rank stands in the header with your place on your server's ladder. Champions lists every champion you played, with its win rate, KDA and time played, and Friends shows how you play with each duo partner and regular. <!-- image profile.webp -->
- **Your collection.** Every skin and ward skin of your account, owned or missing, with its rarity and the day you bought it, as a gallery. <!-- image collection.webp -->
- **Invade's build in the in-game shop.** Once you lock in a champion, its build goes into League as an item set named Invade, ready on the shop's build page. Your own item sets stay as they are. Settings → In game.
- **Invade in front at champ select.** A switch brings the Invade window forward on Live game as champ select begins, once, and never during a game. Off by default. Settings → In game.
- **Summoner spells in your builds.** Pick a build's two spells in My builds: Invade sets them in champ select, Flash on your key, and share links carry them.
- **Items, duos and one-tricks.** Champions gains invade.lol's item, duo and one-trick tier lists, and each champion page a One-tricks tab.
- **The lane phase in Matchups.** Gold, experience and CS against each opponent at 15 minutes, and the kill participation by then.
- **Start in the tray.** Settings → General → Startup: when Invade starts with your session, it can open its window or stay in the tray, ready for your game.
- **Your games on invade.lol again.** After a ranked game, Invade sends it and your LP change to invade.lol, so your profile there is up to date at once. Settings says what Invade sends.
- **Talk to your stats from AI apps.** Claude and other AI apps can read your games, ranks and builds from Invade, when you allow it in Settings.
- **Game sound and microphone apart.** Recordings keep the game's sound and your microphone on separate tracks, and the player can play one alone.
- **Who holds Baron and Elder.** The Objectives overlay names each player who still holds the buff and drops them on death, shows the next spawn first, and can put blue and red on their map sides.

### Changed

- **The Live tab in game.** The two teams face each other in two tables with their champions' art; click a player for their sheet. <!-- image livegame.webp -->
- **The Overlays page, simpler.** The settings sit beside a picture of your screen where each overlay is placed and resized.
- **Scoreboard gold, in the board's own material.** On Tab, each gold difference sits on a navy plate framed in gold, in the colour of the side of the board that leads.
- **ACE in green.** The best player of the losing team has its own colour in match rows, the scoreboard and the score dial; MVP stays gold.
- **Discord presence, phase by phase.** Switch idle, champ select, the game or the result off one by one, keep champ select hidden until the game loads, and keep the result 1, 3, 10 or 30 minutes. Settings → In game.
- **The foot of the sidebar** says what Invade sees: in game, champ select, League closed, or else your rank.
- **Christmas, quieter.** A soft snowfall, warm lights along the top of the page and a Snowdown poro, until the end of December.
- **Build editor items** show in your language and can be searched in English too.
- **Matchups and favourites** count invade.lol's ranked games only.
- **A daily check-in.** Once a day, Invade tells invade.lol which version it runs and on which system, and nothing else, so we know how many people use each version. Settings → Data turns it off.

### Fixed

- **Fewer stutters in game.** The recorder no longer restarts the capture every minute when no picture comes, and the heavy work waits for the end of the game. A line in the log each minute of a game now says what Invade uses.
- **The storage limit never deletes the game you just played**, even when it is bigger than the limit.
- **Windowed games keep recording after Alt+Tab.** The capture follows League's window when it changes mode, size or screen, so the video no longer freezes on its first picture while the sound goes on.
- **One Invade rune page.** Importing runes no longer creates a new Invade page in every champ select.
- **No black recordings.** Invade no longer records or shows HEVC videos the window cannot play.
- **Builds after the third item** follow the same evidence rule as the rest of the build.
- **Watching your highlights on a Mac no longer closes Invade.** Seeking, skipping to the next clip or closing the player could quit the app.
- **The scouting card of your lane** follows the opponent you picked in champ select.
- **Overlays shown on Tab follow your scoreboard key.** If you hold another key than Tab for the scoreboard, they now show on that key.
- **Keyboard focus** shows on every button and segmented control.
- **Long overlay names** stay inside the Overlays list, and Settings categories open beside the folded sidebar.
- **Every window size.** On Home the rank no longer runs into the LP line at the default window size, a game's Analysis shows all ten players from 1280 px wide, a champion's one-tricks keep their last column, and the Beta page no longer shrinks to a sliver on very wide screens.

## 0.3.8 - 2026-11-05

### Fixed

- **Recording hotfix: games are recorded on every PC again.** On some PCs, AMD graphics in particular, a game could stay empty or be saved as a green video that would not play. Invade now moves to another encoder within seconds when one stops or writes no picture, and never plays a damaged video. <!-- highlight -->
- **The sound of clips stays in sync with the picture.** On Windows, the sound could fall behind the picture, more and more over a game. Clips cut from a 0.3.7 recording not saved yet come out in sync too. <!-- highlight -->

## 0.3.7 - 2026-11-04

### New

- **A light theme.** The sun at the top of the window turns Invade light: a soft grey window with white panels. The moon brings the dark theme back, and Invade keeps your choice. <!-- image light.webp -->
- **Recordings, redesigned.** Search your games and clips, filter them by result, mode, date or champion, sort them and star the ones you keep. File games in folders and subfolders by dragging them, double-click a game to rename it, and select several to move or delete them at once. A delete, move or rename can be undone with Ctrl Z. The player goes on to the next clip, opens the full game at the clip's moment and copies the video so you can paste it anywhere. Auto-record shows next to the title, with its settings one click away. Nothing moves on your disk. <!-- image recordings.webp -->
- **Christmas in the main window.** From 15 November to 31 December, snow falls in the sidebar and the top bar, frost settles in a corner of the page and lights hang along its top, in light and dark. Nothing moves during a game or with reduced motion. Settings → General → Appearance turns it off until next year.
- **How your team played, on every game.** Match history and the scoreboard rate your four teammates from great to poor, against games with the same result, so a loss can still have a good team. invade.lol gives the same game the same rating.
- **Pick your lane opponent in champ select.** When two enemies could be in your lane, Counters shows both in its title: click the one you face, and Counters, Runes & build and the Live tab follow. A second click goes back to Invade's guess.
- **Copy a build as a League item set.** In the build editor, Import into League copies the build with each row's win rate and pick rate, and the skill order in its title. Paste it in League: Collection, Items, Import.
- **Build path and Next skill in ARAM** and ARAM: Mayhem, from the champion's ARAM build and skill order.
- **Resize an overlay in game** by pulling one of its bottom corners, from 70% to 250%.
- **Objectives: Soon or All.** Soon shows only the objectives that spawn within 1:30, those up now and the buffs a team holds. All, the default, keeps every timer. Overlays → Objectives.

### Changed

- **The Live tab, redesigned.** In champ select, both teams face each other lane by lane around the clock, with each lane's win rate between the two players. The picks into your opponent sit below and your build beside them, Import runes on top, and the draft estimate shows what it is made of when you hover it. In game, each pair of laners faces off with the gold between them, then what you buy next, your pace and the gold lead. The last draft stays until the game loads, and the board stays once the game ends. <!-- highlight --> <!-- image live.webp -->
- **Champ select overlays, redesigned and next to the client.** Runes & build, Draft odds and Counters now sit beside the League client's window instead of at the edges of a large screen, in one calmer look. Runes & build says in one line what is not in the client yet. Overlays you had moved in champ select start from their new place. <!-- highlight --> <!-- image champselect.webp -->
- **Matchups from Invade's own games.** The Matchups page and each champion's Matchups tab count invade.lol's ranked games, for any patch it holds, with patch and rank menus and a pick rate column. Your pool on Matchups → Draft helper is no longer capped at 10 champions.
- **The tier list and champion pages follow invade.lol,** for every patch it offers, so a new patch shows without an app update. The tier list has no KDA column any more, and asks you to retry when invade.lol can't be reached.
- **Scoreboard gold, cleaner.** On Tab the figures sit straight on League's scoreboard, without plates, and the team line sits below the team scores. Dragging the scoreboard by its dragon band moves the gold with it.
- **League's own stat icons in match details,** on the scoreboard, team totals and Breakdown. In a narrow window only the icons stay, named when you hover them.
- **Settings → invade.lol is now part of General.**
- **Lighter on your computer.** While League is in front, the main window holds its clocks and animations; out of the game with Alt+Tab, the overlays stop drawing; and Invade waits for the League client before it watches your account and Discord. Dual-GPU Macs are no longer switched to their discrete graphics by Invade.
- **A clearer log.** Each line has its time, level and source, and each step of a game is written down, so a bug report says what happened.

### Removed

- **Invade no longer sends anything from the League client to invade.lol:** not your games, your LP, the players in your games or your accounts. Settings → General → What Invade reads lists what it reads.
- **No win estimate during a game.** The Live tab no longer shows a win chance once the game runs. Draft odds in champ select stay.
- **No Smurf, Hot streak or Tilted tags** on other players. The threat ranking shows in champ select and on the loading screen only; Autofill, One-trick, First time and Veteran stay.
- **Invade no longer looks at the game's picture.** ARAM: Mayhem's Augments panel follows the game's data alone and lists every rarity, and Next skill and the minimap timers are placed from League's layout and settings. Clip recording is unchanged.

### Fixed

- **Windows games are saved, even when the video encoder stops answering.** Games no longer stay "Recording" forever: what Invade writes stays readable, and the game is saved even when the encoder never finishes the file. <!-- highlight -->
- **Windows: an encoder that records nothing is replaced.** When a graphics card's encoder takes the game and gives back no video, Invade switches to another one, then to the processor at 720p as a last resort, and remembers what works on your PC. When nothing can record, Invade says so instead of losing the game.
- **Windows: an auto-hidden taskbar** shows again from the screen edge with the champ select overlay up.
- **Windows: a left click on the tray icon brings the window back,** and a minimized window comes back on its monitor, at its size.
- **Loading screen plates stay on the right card,** in ARAM and ARAM: Mayhem too. A streamer-mode player's card gets a grey cell, and when Invade can't tell whose card is whose, the row is greyed instead of shifted.
- **Update shows your new games** without reopening the profile, client open or closed.
- **A game you just played** now says it just ended and shows up a moment later, instead of saying invade.lol can't be reached.
- **Runes and builds load faster** for any pick.
- **The Build path no longer asks for boots again** once the bot lane role quest moves them.
- **The overlay comes back on Windows** after WebView2 errors that could keep it away for a whole evening.
- **Played with shows each teammate's own icon.**
- **Recordings hold up better.** A save retried after a disk error leaves no stray clips, the Recordings page and the recording settings stay usable when the capture check fails, and one unreadable setting no longer resets the others.
- **A switch Invade could not save goes back** and says so.
- **The Live tab drops the lobby** once the draft is over, and Home never shows the previous account's LP after a switch.
- **Champion search finds kaisa, drmundo and leesin.**
- **Russian and Polish plurals are right,** and labels fit in German, Polish and Russian.
- **Your computer's account name stays hidden** in crash reports and Copy diagnostics, however a path spells it.

## 0.3.6 - 2026-10-23

### Fixed

- **Overlay hotfix: move and fold your overlays again.** A few minutes into a game, Windows could send the clicks on an overlay's title to the game instead, so the overlay could be neither moved nor folded with its minus. <!-- highlight -->
- **No more white screen in champ select or in game.** Grabbing an overlay's title could turn the whole screen white until you pressed Alt+Tab. <!-- highlight -->

## 0.3.5 - 2026-10-22

### New

- **Scout the loading screen.** Each player's rank, recent form and record on their champion, right on their card of League's loading screen, for as long as it lasts. <!-- highlight -->
- **Inhibitor timers on the minimap.** When an inhibitor falls, the time until it stands again shows right on it, on League's own minimap, at any minimap size and side.
- **ARAM: Mayhem augments follow the offer.** On Windows the Augments panel opens when the three cards are on screen, lists the most picked augments of the offered rarity, and closes with them. <!-- highlight -->
- **The build editor does more.** Drag items within and between rows (Alt copies), rows of any size, several starting sets, early buys, situational items, elixirs, the trinket and the max order of Q, W and E. In game, the Build path offers the early buys, the trinket and the elixirs when they're due.
- **Builds from Invade's own ranked games.** Rune pages, starting items, boots, core, situational items and summoner spells now come from invade.lol, so picks the bundled data left out (Seraphine mid, Poppy jungle) get a full build instead of a lone rune page.

### Changed

- **Scoreboard gold you can read.** Hold Tab in any mode with a scoreboard, the Practice Tool too: each team's gold above the board with the lead between them, then each lane on its row, on Invade's own panels whatever the Background setting. <!-- highlight -->
- **Overlays get out of the way.** Another app in front of League hides them at once, and they're back on top the moment League is in front again.
- **Starting Invade during a game** opens it minimized in the taskbar, so the game keeps the keyboard.
- **Next skill** is a chevron and a frame on the ability to level, with your keyboard's letters (A Z E R on AZERTY), in the size and colour you choose, at the HUD scale League really uses, and off Kha'Zix's evolution buttons.
- **The Build path follows the item you're building,** once its components are worth 1,000 gold and fit it better than the planned item.
- **Your Invade activity on Discord turns off at once.** Settings → In game → Discord → Show my Invade activity on Discord clears it and closes the connection right away, and nothing shows until you turn it back on.
- **Champ select panels stay opaque,** whatever the Background setting: there's no game behind them.
- **Nobody in the fights counts as AFK.** A player in at least three of their team's kills and a quarter of them never loses their score as AFK.
- **The Overlays page previews the minimap timers on League's own minimap.**

### Fixed

- **Grabbing an overlay no longer makes it vanish** on Windows, and a grab that missed works again without leaving the title.
- **No flicker when an overlay's title takes the mouse,** and no flash of the overlays as the game starts.
- **Overlays sit right on screens with different display scaling,** placed in one step without taking the focus.
- **Windows game recordings never freeze,** and Invade's log says why one doesn't save.
- **Invade logs what its overlays do,** so a bug report says why one didn't show.

## 0.3.4 - 2026-10-20

### New

- **Your own builds.** On a champion's My builds tab, start from Invade's build, swap the items, give it any name (a new one is named after its first two core items) and keep as many as you like per role, each on one row of the table with its whole route. Champ select and the in-game Build path follow the one you choose, and a short invade.lol link shares it, with the build shown on the page and in the Discord preview, or imports a friend's. <!-- highlight --> <!-- image builds.webp -->
- **Choose when each overlay shows.** Always, only while Tab is held, or only while a key or combination you pick is held in game. No key is set for you. Overlays → an overlay → When it shows. <!-- highlight --> <!-- image visibility.webp -->
- **Next skill.** When a skill point is waiting, one arrow points down at the ability your build levels next, right on League's own ability bar, at any resolution and HUD size. It goes away once the point is spent. A suggestion: level what you like. <!-- image skills.webp -->
- **Previous patch.** The tier list, champion pages and Matchups can switch to last patch's data (26.19) from the patch label. A champion's build on 26.19 is the one most played on that patch. Champ select, ARAM and My builds stay on the current patch. <!-- image patch.webp -->
- **The whole build path in game.** The Build path overlay (was Next item) starts with your starting items, then shows the next item with its components: what you own, what your gold buys now, then the rest, and the route to your sixth item. Components and boots come in the order players really buy them in ranked. <!-- image buildpath.webp -->
- **Fold an overlay to its title.** The minus on a panel's title folds it to a slim bar; click the bar to open it again. It stays folded for your next games.
- **Your build path in the match detail.** Every purchase with its time, with sold items apart, and the role quest reward (where a bot laner's boots end up) as a seventh item.
- **Discord, from the lobby to the result.** In the client, friends see your main champion and rank; in champ select, the phase and, once you lock in, your own pick and role. Nothing about the other players.
- **Clips carry a small Invade mark** in the corner.

### Changed

- **Objectives with the game's own icons.** The next dragon shows its element once the Rift has changed (the plain dragon head before), Void Grubs, Herald and Baron wait in grey until they matter, and the soul race shows the dragons each team took. <!-- image objectives.webp -->
- **Scoreboard gold follows the scoreboard.** Drag the Tab scoreboard or swap its rows, and the gold plates move with it.
- **Lane gold compares what each player holds.** Every figure is the shop value of both players' items, the same as the Live tab's.
- **Invade speaks your computer's language,** not League's: if you play League in another language for its voices, Invade stays in yours. Settings → Language.
- **The window opens on every launch,** at login and during a game too, and opening Invade again brings it forward.
- **Settings, one page per category.** Click Settings in the sidebar and its categories open under it: General, Recording, Video and audio, In game, invade.lol and Data. The search bar finds any setting. <!-- image settings.webp -->
- **Calmer empty pages.** Live game with no game, and Recordings with none yet, now show one line and at most one button.
- **Updates show as one slim line** in the sidebar, its bottom edge filling while it downloads.
- **A lighter start of champ select, on Mac above all.** The overlay gets ready while you queue instead of the moment champ select opens, your runes and spells go into League before Invade looks up the other players, and those lookups go a few at a time so League stays smooth. <!-- highlight -->

### Fixed

- **Match history no longer gets stuck on two games.** Invade now asks League for a full page instead of a two-game preview that the client could keep serving from its cache. Previously archived games stay available when League returns a shorter list. <!-- highlight -->
- **Stronger protection for saved history.** Incomplete client responses keep each saved game's owner, and database recovery preserves earlier backups and the write journals. Copy diagnostics now includes the database's availability and game counts.
- **Champ select is read to the end.** A session with odd values could go unread from the bans until the game started. Invade now keeps reading it, waits up to 5 seconds on a slow PC, never takes another player's pick for yours, and no longer needs a restart when it lost track of the last game.
- **Recording shortcuts can be changed on a Mac.** The shortcut field now takes the keys you press, shortcuts show as ⌃⌥⇧⌘, and the overlay says why a shortcut pressed in game did nothing: game recording is off, or the game is already being recorded.
- **The overlay no longer acts like a web page over the game.** A right click on it opens no menu, and Ctrl+P no longer opens the print dialog over the game.
- **Overlays come back after Alt+Tab.** When you return to the game, Invade puts them back on top, and hiding them from the tray during a game no longer loses them.
- **Your name on the welcome screen** no longer goes blank when League answers before it knows it.
- **The LP of the game you just played** is never put on the previous one.
- **Ranked games are never shown as custom games** when League leaves out the queue.
- **Invade no longer freezes** when the tray is clicked as a game starts or ends.
- **Discord no longer says you're in the client** while League is closed.
- **A recording keeps going** if the clip mark can't be drawn, without the mark.
- **A player hidden in champ select stays hidden,** even when the client sends an odd value.
- **Crashes fixed:** the Abilities tab of a champion without tips, and deleting a recording on Windows.

## 0.3.3 - 2026-10-17

### New

- **Choose what Tab does to the overlays.** Holding Tab can hide them as before, keep them on screen, or show them only while you hold it. Overlays → All overlays. <!-- highlight -->
- **Turn off the automatic rune import.** A new switch in Settings → Champ select: off, Invade puts nothing in the client by itself, and the Import button on the Live tab still does it when you ask.
- **Bigger overlays.** Each panel goes up to 250% for 4K and ultrawide screens, and always stays on screen.

### Changed

- **Runes and build follow your role from champ select.** Smite counts as jungle when the game gives no role, and a role swap brings the right page. If your champion is almost never played in that role, Invade shows no build rather than another role's. <!-- highlight -->
- **ARAM: Mayhem augments, one rarity at a time.** Tabs switch between silver, gold and prismatic, with up to 12 augments each and how often players pick them.
- **A dot on the (i) after an update,** until you open the release notes.

### Fixed

- **Mac: the overlay now shows over League in Borderless.** Invade looked for the game window under the wrong name, so the overlay stayed hidden behind the game; it now sits on top and you can move its panels. <!-- highlight -->
- **Mac: the Tab permission button works.** When macOS won't show its prompt, it opens Input Monitoring in System Settings.
- **Mac: screen recording no longer says the permission is missing** once you've allowed it. If macOS needs Invade restarted for it, a Restart Invade button does it.
- **The window opens on one screen.** With two or three monitors, Invade opens centred on one screen and fully inside it, and the video player fits a small window.
- **Recordings stop before your disk is full.** Invade keeps space free for League and your system, and saves the recording it stops.

## 0.3.2 - 2026-10-16

### New

- **Your game, live on your Discord profile.** While you play, friends see your champion, rank and score on a card drawn by invade.lol, with a line that follows the game: a gank, a multikill, a stolen Baron, your CS. A button opens the game live on invade.lol, and the result stays up for three minutes after the game. Settings → Discord turns it off, or hides the live button. <!-- highlight --> <!-- image presence.webp -->
- **Most picked augments in ARAM: Mayhem.** When you can choose an augment (at the start, while dead, just after you respawn), a small panel lists the augments players pick most on your champion, by rarity, in your language. <!-- image augments.webp -->
- **Invade starts when you log in.** It waits in the tray, ready for your first game, and opening it yourself still shows the window. Settings → Startup turns it off, and updates keep your choice.
- **Anonymous crash reports.** When Invade crashes, it reports the version, your system and the first line of the error, with names, Riot IDs and folders removed, so the crash gets fixed without you having to report it. Settings → Data turns it off; until you change it, it follows your usage statistics choice.
- **What's new has its own page.** The (i) at the top right now opens the notes of every version, with pictures. The window after an update leads there too, and Settings no longer has a Changelog.

### Changed

- **Move a panel by its header.** Grab the whole top of a panel, Invade logo included, and it follows from the first click. A cursor just passing over a panel still leaves your clicks to the game.
- **The overlay follows the game mode.** Outside Summoner's Rift (ARAM, ARAM: Mayhem, Arena and other modes), it no longer shows Rift objectives, lane gold, rank targets or builds, and champ select no longer imports a Rift rune page. Both ARAM modes keep the team gold lead on the scoreboard. The Live tab no longer suggests Rift builds, lane picks or draft odds in those champ selects either.
- **Builds, tiers and matchups are on patch 26.20,** and patches go by their 2026 names, as in the game client and Riot's patch notes.
- **Build rows only say how many games they rest on.** The win rate, pick rate and confidence next to spells, skill order, starting items and the other rows are gone.

### Fixed

- **Scoreboard gold is right.** It counts what your items really cost, so finishing an item no longer makes a lane look behind and starting items never show as a lead. Each figure stays on its player however often you open the scoreboard. Gold per minute and the Live tab's team gold count the same way. <!-- highlight -->
- **Overlays you switch off stay off after a restart.** Invade now saves your overlay choices, panel positions and the tray's Show / hide the moment you change them, so a shutdown, a crash or an update can no longer turn every overlay back on. <!-- highlight -->
- **Runes you change yourself in champ select stay yours.** Invade no longer writes its page over yours, even when you open or click the app. Its import button still puts its page in when you ask.
- **Deleting a whole game works on Windows again.** It failed with "Could not move to the Recycle Bin, Code 124". If the Recycle Bin or Trash can't take a recording, Invade says why and what to do, and never deletes it for good. A game still recording or saving can't be deleted.
- **Home: the rank tile no longer writes over today's games** in a small window, in any language.
- **Mac: the overlay shows over League in Borderless.** Clips record the game's window there instead of the whole screen, and moving a panel no longer takes the focus away from the game.

## 0.3.1 - 2026-10-15

### New

- **Summoner spells go in with the runes.** When Invade puts your rune page in the client, the build's two summoner spells go in too. Flash stays on your key (D or F), junglers keep Smite, and a spell you change yourself is left alone for the rest of the champ select. Settings → Champ select turns it off. <!-- highlight --> <!-- image spells.webp -->
- **Images ship with the app.** Champions, items, runes, spells, abilities and rank emblems are packed in Invade, so they show at once, even offline; invade.lol only fills in what came out after the release.
- **What's new, after each update.** A small window tells you what changed the first time you open Invade after an update, and the (i) at the top right keeps every version. <!-- image whatsnew.webp -->

### Changed

- **Update from the sidebar, even during a game.** The update sits at the bottom left again, with its progress. It installs mid-game too: the game is not touched, the overlay is back a few seconds later, and a clip being recorded is kept.
- **Every player of your game is read from the loading screen on.** As soon as the client names the ten players, Invade reads each one's rank and champion mastery, then their recent games, and sends them to invade.lol as it reads them, during the game, so every profile you meet is complete there. The game you just played still goes first, the moment it ends. Settings → invade.lol says what is sent. <!-- highlight -->
- **One Invade at a time.** Opening Invade again brings the running window forward instead of starting a second copy.
- **The tray's Show / hide overlay is remembered** across launches.
- **Safer release builds:** each window may only do what it needs, a stricter content policy, and diagnostics that show `~` instead of your home folder.

### Fixed

- **Enemy ranks and profile links are back in game.** 0.3.0 took every player the client lists without a name for a hidden one; only a player the game itself hides stays anonymous now. <!-- highlight --> <!-- image ranks.webp -->
- **Windows: Invade closed itself about 3 seconds after launch** on a PC started less than 6 hours before.
- **Windows: Show in folder and Open in player** opened the wrong folder.
- **A damaged recording** no longer crashes or freezes the app, at launch or on the Recordings page.
- **The overlay no longer freezes** when the game's live data has an empty field.
- **Scouting** no longer takes a champion hovered for a ban for the ally's locked pick.
- **Your own rune page named "Invade…"** is never overwritten or deleted.
- And about 25 smaller fixes found by a new, much deeper test suite.

## 0.3.0 - 2026-10-14

### New

- **Discord, X and Report a bug** at the top right of the window: join the community, follow Invade, or tell us what broke, in one click.
- **Riot's legal notice** at the bottom of Settings.

### Changed

- **A real Invade score, and a harder one.** Each game is now measured against the Emerald pace of your role (CS, gold, kill participation, vision, KDA) as well as against your lobby, so your average reflects your level instead of sitting near 50. An average Emerald game is about 41, 80 is roughly one game in 25, 90 a few in a thousand, and 100 takes a game of the year. Scores below 80 spread wider, so a good game and a rough one no longer look alike. The app and invade.lol give the same score for the same game. <!-- image score.webp -->
- **80 and 90 glow gold** on the score dial.
- **AFK players are not scored** and no longer count when the rest of the lobby is rated.
- **No flash when you change a filter.** Home's queue, the profile's feed, Champions (rank and role), a champion's build and Matchups keep what they show until the new data has arrived, then swap in one go: no empty frame, no skeleton, no crest fading out and back, no dials redrawing. A slow answer dims the page slightly; a fast one shows nothing.
- **A champion's page changes role or rank in one go:** figures, build and matchups swap together, never one role on top and another below.
- **ARAM augments show their popularity only.** Riot's developer rules do not allow augment win rates, so their tier and performance are gone.
- **Brawl and League Classic games stay off invade.lol and out of your stats.** Riot has not approved Brawl data and asks that League Classic data not be shown, so these games are no longer uploaded, listed, counted or scored.
- **Players who hide their name are never identified.** In champ select and in game, a player the client marks as hidden (ranked lobbies, streamer mode's Hide My Name) is never looked up, shown or sent to invade.lol.

## 0.2.9 - 2026-10-12

### New

- **Counters overlay** in champ select: once your lane opponent is known, the three best picks into them. The same counter engine drives the Matchups page and the Live tab.
- **League closed, data still there:** match details, scores, *Played with* and any player you click open from invade.lol when the League client cannot answer.
- **Favorite games and clips.** Star a game or a clip; favorite clips are never removed by the storage limit.
- **Record all PC sound** (Settings → Recordings): Discord, music and other apps in your clips, with their own volume. Off by default.
- **Search players from invade.lol:** the search bar (⌘K) suggests players as you type, even with League closed.
- **Infinite match history:** older games load as you scroll.
- **Player detail in a match:** click a scoreboard row to see that player's build, score breakdown and lane matchup.
- **Copy diagnostics** and **Open logs folder** (Settings → Updates), to send us what went wrong when runes or overlays do not work.

### Improved

- **Home** is one calm screen of tiles that never scrolls: rank, a larger performance column (score, CS, KP, vision, KDA, gold per minute), match history with scores, clips, favorites and champions. <!-- image home.webp -->
- **Profile:** balanced at every window width; a calmer LP history chart; full rank emblems that never cover text.
- **Rune import:** the button really imports and shows the client's answer; runes follow every change of pick; your existing rune pages are kept whenever possible.
- **Champ select overlays** are on by default and appear within about a second.
- **League in a custom folder** is found from the running client.
- **Scoreboard gold (Tab)** sits down the middle of the scoreboard, on small plates.
- **invade.lol** receives every game the app reads (your games, matches you open, profiles you view), compressed and only when it does not have them yet.
- **Champions:** grouped by tier by default; the table head stays solid.
- **Window light:** one soft violet light, no tier tint across the page.
- **Overlays page:** shows an alert only when something needs fixing.
- Matches and profiles are drawn by the same components as invade.lol.

### Fixed

- Runes imported only for the first champion, or for a champion being banned.
- Clicking *Use this setup & import runes* said "Runes imported" without importing.
- Match details and other players' profiles were empty with League closed.
- Games that ended while Invade was closed never reached invade.lol.
- Sorting the Champions table by a column turned *Group by tier* off for good.
- Clip cards grew on hover and clips were squashed on small windows.
- The recording dot was stretched.

### Removed

- The **Win & gold** overlay.
- The "League is closed" notes on Home, the profile and the sidebar.
