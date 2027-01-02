/*
|--------------------------------------------------------------------------
| Routes file
|--------------------------------------------------------------------------
|
| The routes file is used for defining the HTTP routes.
|
*/

import router from '@adonisjs/core/services/router'
import { RENDERER as OG_RENDERER } from '#services/og/version'
import AutoSwaggerModule from 'adonis-autoswagger'

type SwaggerInstance = typeof AutoSwaggerModule extends { default: infer T }
  ? T
  : typeof AutoSwaggerModule
const AutoSwagger = ((AutoSwaggerModule as unknown as { default?: unknown }).default ??
  AutoSwaggerModule) as SwaggerInstance

import swagger from '#config/swagger'
import { middleware } from '#start/middleware'
import { ANALYTICS_PANELS, analyticsUrls } from '#constants/analytics'
import { notFoundPage } from '#services/page_meta'
import { isRiotIdAddress } from '#services/riot_id'
import type { HttpContext } from '@adonisjs/core/http'
import { BETA_URL, BUGS_URL, DISCORD_URL, INSTAGRAM_URL, X_URL } from '../inertia/lib/links.js'
import { FORMATS, cardImagePath, parseCard } from '../inertia/lib/share_card.js'

const SummonersController = () => import('#controllers/summoners_controller')
const HealthChecksController = () => import('#controllers/health_checks_controller')
const MatchesController = () => import('#controllers/matches_controller')
const PlayerInsightsController = () => import('#controllers/player_insights_controller')
const AssetsController = () => import('#controllers/assets_controller')
const DownloadsController = () => import('#controllers/downloads_controller')
const AppPageController = () => import('#controllers/app_page_controller')
const DesktopController = () => import('#controllers/desktop_controller')
const DesktopBetaController = () => import('#controllers/desktop_beta_controller')
const DesktopReportsController = () => import('#controllers/desktop_reports_controller')
const DesktopDraftController = () => import('#controllers/desktop_draft_controller')
const HomeController = () => import('#controllers/home_controller')
const LensController = () => import('#controllers/lens_controller')
const RuneStatsController = () => import('#controllers/rune_stats_controller')
const BuildStatsController = () => import('#controllers/build_stats_controller')
const SpellStatsController = () => import('#controllers/spell_stats_controller')
const ChampionStatisticsController = () => import('#controllers/champion_statistics_controller')
const MatchupStatsController = () => import('#controllers/matchup_stats_controller')
const TierListStatsController = () => import('#controllers/tier_list_stats_controller')
const PickStatsController = () => import('#controllers/pick_stats_controller')
const SynergyController = () => import('#controllers/synergy_controller')
const LegalController = () => import('#controllers/legal_controller')
const ContactController = () => import('#controllers/contact_controller')
const PatchNotesController = () => import('#controllers/patch_notes_controller')
const NewDawnController = () => import('#controllers/new_dawn_controller')
const ChangelogController = () => import('#controllers/changelog_controller')
const MultisearchController = () => import('#controllers/multisearch_controller')
const ChampionsController = () => import('#controllers/champions_controller')
const ProsController = () => import('#controllers/pros_controller')
const StatsController = () => import('#controllers/stats_controller')
const LobbyGamesController = () => import('#controllers/lobby_games_controller')
const TierListsController = () => import('#controllers/tier_lists_controller')
const AccountController = () => import('#controllers/account_controller')
const AccountAuthController = () => import('#controllers/account_auth_controller')
const DesktopAccountController = () => import('#controllers/desktop_account_controller')
const SocialController = () => import('#controllers/social_controller')
const SharedBuildsController = () => import('#controllers/shared_builds_controller')
const ClipsController = () => import('#controllers/clips_controller')
const CommunitiesController = () => import('#controllers/communities_controller')
const PlayerTiersController = () => import('#controllers/player_tiers_controller')
const DesktopPlayerTiersController = () => import('#controllers/desktop_player_tiers_controller')
const DesktopClipsController = () => import('#controllers/desktop_clips_controller')
const DesktopCommunityController = () => import('#controllers/desktop_community_controller')
const ProfilesController = () => import('#controllers/profiles_controller')
const FeedController = () => import('#controllers/feed_controller')
const SkinsController = () => import('#controllers/skins_controller')
const DesktopCollectionController = () => import('#controllers/desktop_collection_controller')
const DiscordInteractionsController = () => import('#controllers/discord_interactions_controller')

// API routes group
router
  .group(() => {
    router.get('/summoners/search', [SummonersController, 'search'])
    /** Pros and teams whose name starts with `q`, for the site's search. */
    router.get('/pros/search', [ProsController, 'search'])
    /** One stored game's ten players, for a pro's recent games. */
    router.get('/pros/games/:matchId', [ProsController, 'board'])
    router
      .post('/summoners/sync', [SummonersController, 'sync'])
      .use(middleware.riotQuota({ kind: 'sync' }))
    /**
     * Summoner spells from our own ranked games, for any champion in any role. Before the
     * player routes: a numeric champion and a role never name a platform and a player.
     */
    router
      .get('/summoners/:champion/:role', [SpellStatsController, 'show'])
      .where('champion', /^\d+$/)
      .where('role', /^(top|jungle|mid|middle|adc|bottom|support|utility)$/i)
    router
      .get('/summoners/:summoner', [SummonersController, 'show'])
      .use(middleware.riotQuota({ kind: 'lookup' }))
    router
      .get('/summoners/:platform/:summoner', [SummonersController, 'show'])
      .use(middleware.riotQuota({ kind: 'lookup' }))

    router
      .get('/summoners/puuid/:puuid/mastery', [PlayerInsightsController, 'mastery'])
      .use(middleware.riotQuota({ kind: 'mastery' }))
    /** The live game, for a profile's Live section only: no page or timer asks it. */
    router
      .get('/summoners/puuid/:puuid/live', [PlayerInsightsController, 'live'])
      .use(middleware.riotQuota({ kind: 'live' }))

    // PUUID-based routes
    router
      .get('/summoners/puuid/:puuid/activity', [SummonersController, 'activity'])
      .use(middleware.httpCache())

    router
      .get('/summoners/puuid/:puuid/friends', [SummonersController, 'friends'])
      .use(middleware.httpCache())

    router
      .get('/summoners/puuid/:puuid/synergy', [SynergyController, 'report'])
      .use(middleware.httpCache())

    router
      .get('/summoners/puuid/:puuid/synergy/:mate', [SynergyController, 'together'])
      .use(middleware.httpCache())

    router
      .get('/summoners/puuid/:puuid/ranks', [SummonersController, 'ranks'])
      .use(middleware.httpCache())

    router
      .get('/summoners/puuid/:puuid/ladder', [SummonersController, 'ladder'])
      .use(middleware.httpCache())

    router
      .get('/summoners/puuid/:puuid/stats', [SummonersController, 'stats'])
      .use(middleware.httpCache())

    router
      .get('/summoners/puuid/:puuid/champions', [SummonersController, 'champions'])
      .use(middleware.httpCache())

    router
      .get('/summoners/puuid/:puuid/builds/:champion', [SummonersController, 'build'])
      .where('champion', /^\d+$/)
      .use(middleware.httpCache())

    router
      .get('/summoners/puuid/:puuid/season', [SummonersController, 'season'])
      .use(middleware.httpCache())

    // Older games are paced by `MatchPager`; what they cost still counts for the address.
    router
      .get('/summoners/puuid/:puuid/matches', [SummonersController, 'matches'])
      .use([middleware.riotQuota(), middleware.httpCache()])

    router.get('/summoners/puuid/:puuid/lens', [LensController, 'show']).use(middleware.httpCache())

    router
      .get('/matches/:id', [MatchesController, 'show'])
      .use([middleware.riotQuota({ kind: 'timeline' }), middleware.httpCache()])

    /** The known pros and the Solo/Duo ranks of a stored game's players (stored data only). */
    router.get('/matches/:id/players', [MatchesController, 'players'])

    /** Rune pages from our own ranked games, for any champion in any role. */
    router.get('/runes/:champion/:role', [RuneStatsController, 'show'])

    /** Item builds from our own ranked games, for any champion in any role. */
    router.get('/builds/:champion/:role', [BuildStatsController, 'show'])

    /** Lane matchups from our own ranked games, for any champion in any role and any stored patch. */
    router.get('/matchups/:champion/:role', [MatchupStatsController, 'show'])

    /** The tier list from our own ranked games, for any stored patch, bracket and region. */
    router.get('/tier-list', [TierListStatsController, 'show'])

    /** The stats studio's figures and a patch's notes, for the desktop app's Meta page. */
    router.get('/stats', [StatsController, 'feed']).use(middleware.httpCache())
    router
      .get('/patch-notes/:version?', [PatchNotesController, 'feed'])
      .where('version', /^\d{2}\.\d{1,2}$/)
      .use(middleware.httpCache())

    /** Everything counted for a champion in a role, for the desktop app's statistics page. */
    router.get('/statistics/:champion/:role', [ChampionStatisticsController, 'show'])

    /** Rune pages, builds and summoner spells of a pick, several brackets in one request. */
    router.get('/picks/:champion/:role', [PickStatsController, 'show'])

    router.put('/summoners/puuid/:puuid/increment', [SummonersController, 'incrementViews'])

    /** The stored games of a lobby's players, for the desktop app's scouting: no Riot request. */
    router.post('/lobby/games', [LobbyGamesController, 'show'])

    router.get('/health', [HealthChecksController, 'handle'])

    /** The desktop app's onboarding, daily ping, match uploads, player snapshots and crash reports (docs/desktop-sync.md). */
    router
      .group(() => {
        router.get('/config', [DesktopController, 'config'])
        router.post('/devices', [DesktopController, 'register'])
        router.delete('/devices/me', [DesktopController, 'revoke']).use(middleware.desktopAuth())
        router.post('/devices/me/seen', [DesktopController, 'seen']).use(middleware.desktopAuth())
        router.post('/link', [DesktopController, 'link']).use(middleware.desktopAuth())
        router.delete('/link/:puuid', [DesktopController, 'unlink']).use(middleware.desktopAuth())
        router
          .get('/resolve', [DesktopController, 'resolve'])
          .use(middleware.desktopAuth({ optional: true }))
        router.post('/matches', [DesktopController, 'upload']).use(middleware.desktopAuth())
        router.post('/matches/known', [DesktopController, 'known']).use(middleware.desktopAuth())
        router.post('/players', [DesktopController, 'players']).use(middleware.desktopAuth())
        router.post('/crashes', [DesktopController, 'crashes']).use(middleware.desktopAuth())
        router.get('/beta', [DesktopBetaController, 'show']).use(middleware.desktopAuth())
        router
          .get('/beta/feed/:target', [DesktopBetaController, 'feed'])
          .use(middleware.desktopAuth())
        router
          .post('/beta/feedback', [DesktopBetaController, 'feedback'])
          .use(middleware.desktopAuth())
        // Signed by core itself (a short-lived link from the feed), not by the device.
        router.get('/beta/download/:token', [DesktopBetaController, 'download'])
        router
          .get('/reports/similar', [DesktopReportsController, 'similar'])
          .use(middleware.desktopAuth({ optional: true }))
        router
          .post('/reports', [DesktopReportsController, 'store'])
          .use(middleware.desktopAuth({ optional: true }))
        /** The Invade account the app is connected to (§10), and its builds (§14). */
        router
          .post('/account/pair', [DesktopAccountController, 'pair'])
          .use(middleware.desktopAuth())
        router.get('/account', [DesktopAccountController, 'show']).use(middleware.desktopAuth())
        router
          .post('/account/changes', [DesktopAccountController, 'change'])
          .use(middleware.desktopAuth())
        router
          .get('/account/favorites', [DesktopAccountController, 'favorites'])
          .use(middleware.desktopAuth())
        router
          .post('/account/favorites', [DesktopAccountController, 'syncFavorites'])
          .use(middleware.desktopAuth())
        router
          .post('/account/verify', [DesktopAccountController, 'verify'])
          .use(middleware.desktopAuth())
        router
          .delete('/account', [DesktopAccountController, 'disconnect'])
          .use(middleware.desktopAuth())
        router
          .delete('/account/accounts/:puuid', [DesktopAccountController, 'removeAccount'])
          .use(middleware.desktopAuth())
        router
          .delete('/account/devices', [DesktopAccountController, 'signOutOtherApps'])
          .use(middleware.desktopAuth())
        router
          .delete('/account/devices/:id', [DesktopAccountController, 'signOutApp'])
          .use(middleware.desktopAuth())
        router.get('/builds', [DesktopAccountController, 'builds']).use(middleware.desktopAuth())
        router
          .put('/builds', [DesktopAccountController, 'syncBuilds'])
          .use(middleware.desktopAuth())
        /** The skins a proven League account owns, as the app read them (§13). */
        router
          .put('/collection', [DesktopCollectionController, 'replace'])
          .use(middleware.desktopAuth())
        /**
         * Clips posted from the app (§11): details, the files on signed addresses, complete; and
         * what happened around them (§12).
         */
        router.get('/clips', [DesktopClipsController, 'index']).use(middleware.desktopAuth())
        router.post('/clips', [DesktopClipsController, 'create']).use(middleware.desktopAuth())
        router
          .post('/clips/:id/complete', [DesktopClipsController, 'complete'])
          .use(middleware.desktopAuth())
        router
          .delete('/clips/:id', [DesktopClipsController, 'destroy'])
          .use(middleware.desktopAuth())
        router
          .get('/notifications', [DesktopClipsController, 'notifications'])
          .use(middleware.desktopAuth())
        /**
         * The community (§15): the feed, posts, comments and GGs, notifications, people,
         * search, the rail, privacy, League friends and presence. Signed, connected accounts.
         */
        router
          .group(() => {
            router.get('/me', [DesktopCommunityController, 'me'])
            router.get('/feed', [DesktopCommunityController, 'feed'])
            router.get('/people/:id/items', [DesktopCommunityController, 'personItems'])
            router.post('/items', [DesktopCommunityController, 'post'])
            router.get('/items/:id', [DesktopCommunityController, 'item'])
            router.delete('/items/:id', [DesktopCommunityController, 'removeItem'])
            router.get('/comments', [DesktopCommunityController, 'comments'])
            router.post('/comments', [DesktopCommunityController, 'comment'])
            router.delete('/comments/:id', [DesktopCommunityController, 'removeComment'])
            router.post('/gg', [DesktopCommunityController, 'gg'])
            router.post('/reports', [DesktopCommunityController, 'report'])
            router.get('/games/:matchId', [DesktopCommunityController, 'game'])
            router.put('/follows/:id', [DesktopCommunityController, 'follow'])
            router.delete('/follows/:id', [DesktopCommunityController, 'follow'])
            router.put('/requests/:id', [DesktopCommunityController, 'request'])
            router.delete('/requests/:id', [DesktopCommunityController, 'request'])
            router.get('/blocks', [DesktopCommunityController, 'blocks'])
            router.put('/blocks/:id', [DesktopCommunityController, 'block'])
            router.delete('/blocks/:id', [DesktopCommunityController, 'block'])
            router.get('/people', [DesktopCommunityController, 'people'])
            router.get('/people/:id/card', [DesktopCommunityController, 'card'])
            router.get('/people/:id/profile', [DesktopCommunityController, 'profile'])
            router.post('/league-friends', [DesktopCommunityController, 'matchLeague'])
            router.delete('/league-friends', [DesktopCommunityController, 'forgetLeague'])
            router.get('/notifications', [DesktopCommunityController, 'notifications'])
            router.get('/notifications/unread', [DesktopCommunityController, 'unread'])
            router.post('/notifications/read', [DesktopCommunityController, 'markRead'])
            router.post('/notifications/:id/read', [DesktopCommunityController, 'markOneRead'])
            router.get('/search', [DesktopCommunityController, 'search'])
            router.get('/rail', [DesktopCommunityController, 'rail'])
            router.get('/privacy', [DesktopCommunityController, 'privacy'])
            router.put('/privacy', [DesktopCommunityController, 'setPrivacy'])
            router.get('/mentionable', [DesktopCommunityController, 'mentionable'])
            router.get('/my/clips', [DesktopCommunityController, 'myClips'])
            router.get('/my/games', [DesktopCommunityController, 'myGames'])
            router.get('/clips', [DesktopCommunityController, 'clips'])
            router.get('/clips/:id/thread', [DesktopCommunityController, 'clipThread'])
            router.get('/clips/:id/media', [DesktopCommunityController, 'clipMedia'])
            router.put('/clips/:id/audience', [DesktopCommunityController, 'clipAudience'])
            router.put('/presence', [DesktopCommunityController, 'presence'])
            router.delete('/presence', [DesktopCommunityController, 'presence'])
            router.get('/groups', [DesktopCommunityController, 'groups'])
            router.post('/groups', [DesktopCommunityController, 'createGroup'])
            router.get('/groups/:id', [DesktopCommunityController, 'group'])
            router.put('/groups/:id', [DesktopCommunityController, 'updateGroup'])
            router.delete('/groups/:id', [DesktopCommunityController, 'removeGroup'])
            router.post('/groups/:id/members', [DesktopCommunityController, 'addGroupMember'])
            router.delete('/groups/:id/members/:puuid', [
              DesktopCommunityController,
              'removeGroupMember',
            ])
            router.get('/groups/:id/games', [DesktopCommunityController, 'groupGames'])
            router.get('/groups/:id/feed', [DesktopCommunityController, 'groupFeed'])
            router.get('/groups/:id/stats', [DesktopCommunityController, 'groupStats'])
            router.get('/groups/:id/board', [DesktopCommunityController, 'groupBoard'])
            router.put('/groups/:id/webhook', [DesktopCommunityController, 'setGroupWebhook'])
            router.delete('/groups/:id/webhook', [DesktopCommunityController, 'clearGroupWebhook'])
            router.post('/groups/:id/webhook/test', [
              DesktopCommunityController,
              'testGroupWebhook',
            ])
            router.post('/groups/:id/webhook/recap', [DesktopCommunityController, 'sendGroupRecap'])
            router.put('/groups/:id/webhook/posts', [DesktopCommunityController, 'setGroupPosts'])
            router.post('/groups/:id/discord/install', [
              DesktopCommunityController,
              'groupDiscordInstall',
            ])
            router.get('/groups/:id/discord/channels', [
              DesktopCommunityController,
              'groupDiscordChannels',
            ])
            router.put('/groups/:id/discord/channel', [
              DesktopCommunityController,
              'setGroupDiscordChannel',
            ])
            router.get('/groups/:id/challenge', [DesktopCommunityController, 'groupChallenge'])
            router.post('/groups/:id/challenge', [
              DesktopCommunityController,
              'createGroupChallenge',
            ])
            router.delete('/groups/:id/challenge', [
              DesktopCommunityController,
              'cancelGroupChallenge',
            ])
            router.get('/groups/:id/webhook/preview', [
              DesktopCommunityController,
              'groupPostsPreview',
            ])
          })
          .prefix('/community')
          .use(middleware.desktopAuth())
        /**
         * Player tier lists (§16): the account's own, and the one another person pinned. Not the
         * statistics of `/tier-list`. Signed, connected accounts.
         */
        router
          .group(() => {
            router.get('/', [DesktopPlayerTiersController, 'index'])
            router.post('/', [DesktopPlayerTiersController, 'create'])
            router.get('/pinned/:person', [DesktopPlayerTiersController, 'pinned'])
            router.get('/:id', [DesktopPlayerTiersController, 'show'])
            router.put('/:id', [DesktopPlayerTiersController, 'save'])
            router.put('/:id/visibility', [DesktopPlayerTiersController, 'visibility'])
            router.put('/:id/pin', [DesktopPlayerTiersController, 'pin'])
            router.delete('/:id/pin', [DesktopPlayerTiersController, 'pin'])
            router.delete('/:id', [DesktopPlayerTiersController, 'destroy'])
            router.post('/:id/report', [DesktopPlayerTiersController, 'report'])
          })
          .prefix('/player-tier-lists')
          .use(middleware.desktopAuth())
        // Draft advice, forwarded to the draft server with its key (docs/draft-advice.md).
        router.get('/draft/health', [DesktopDraftController, 'health'])
        router
          .get('/draft/champions', [DesktopDraftController, 'champions'])
          .use(middleware.desktopAuth())
        router
          .get('/draft/settings', [DesktopDraftController, 'settings'])
          .use(middleware.desktopAuth())
        router
          .post('/draft/advice', [DesktopDraftController, 'advice'])
          .use(middleware.desktopAuth())
        router.post('/draft/lane', [DesktopDraftController, 'lane']).use(middleware.desktopAuth())
        router
          .get('/draft/player', [DesktopDraftController, 'player'])
          .use(middleware.desktopAuth())
        router.post('/draft/player', [DesktopDraftController, 'load']).use(middleware.desktopAuth())
        router
          .post('/draft/player/refresh', [DesktopDraftController, 'refresh'])
          .use(middleware.desktopAuth())
        // Discord's interactions for the community server's bot: machine to machine like the
        // routes above, signed by Discord (Ed25519) instead of by a device.
        router.post('/discord/interactions', [DiscordInteractionsController, 'handle'])
      })
      .prefix('/desktop')

    /** The beta build workflow uploads installers here (docs/desktop-sync.md §8.6). */
    router.put('/beta/upload', [DesktopBetaController, 'upload'])
  })
  .prefix('/api')

/** A team's logo from our own origin, before the game art below takes `/cdn/:kind/:id`. */
router.get('/cdn/team/:id', [ProsController, 'logo'])
/** A league's logo (`resources/leagues`), before the game art below takes `/cdn/:kind/:id`. */
router.get('/cdn/league/:slug', [ProsController, 'leagueLogo'])
/** A pro's photo, fetched and resized server-side, before the game art below takes `/cdn/...`. */
router.get('/cdn/pro/:slug', [ProsController, 'photo'])

/**
 * Riot game art, proxied and mirrored so the site and the desktop app never
 * talk to Riot's CDNs directly (docs/cdn.md). `/:patch/:kind/:id` pins a patch
 * and is immutable; `/:kind/:id` follows the live one. Registered before the
 * summoner catch-all below.
 */
router
  .group(() => {
    router.get('/names/:kind', [AssetsController, 'names'])
    router.get('/skins/:champion', [AssetsController, 'skins'])
    router.get('/:patch/:kind/:id', [AssetsController, 'show'])
    router.get('/:kind/:id', [AssetsController, 'show'])
  })
  .prefix('/cdn')

/** Desktop app installers, before the summoner catch-all below. */
router.get('/download/:platform', [DownloadsController, 'show'])
/** A bare `/download` is someone looking for the app, not a player named "download". */
router.get('/download', ({ response }) => response.redirect().withQs().toPath('/app'))

/** The desktop app's landing page, before the summoner catch-all below. */
router.get('/app', [AppPageController, 'show']).use(middleware.httpCache({ page: true }))

/** The desktop app's release notes, all of them or opened at one version (`v0.3.2` leads to `0.3.2`). */
router.get('/app/changelog', [ChangelogController, 'index'])
router.get('/app/changelog/:version', [ChangelogController, 'show'])

/** Champion statistics, before the summoner catch-all below. */
router.get('/champions', [ChampionsController, 'index'])
/** One lane matchup, two champions side by side (`?role=` as on a champion's page). */
router.get('/champions/:slug/matchups/:opponent', [ChampionsController, 'matchup'])
router
  .get('/champions/:slug/:tab?', [ChampionsController, 'show'])
  .where('tab', /^(build|runes|items|matchups|statistics|pros)$/)
router.get('/tier-list', [ChampionsController, 'tierList'])
/** The other tier lists: items, runes, duos and ARAM. */
router.get('/tier-list/items', [TierListsController, 'items'])
router.get('/tier-list/runes', [TierListsController, 'runes'])
router.get('/tier-list/duos', [TierListsController, 'duos'])
router.get('/tier-list/aram', [TierListsController, 'aram'])
/** The stats studio: its hub, and one page per statistic (`/stats/kda`). */
router.get('/stats', [StatsController, 'index'])
router.get('/stats/:stat', [StatsController, 'index']).where('stat', /^[a-z0-9-]{1,40}$/)

/** Professional players and teams, before the summoner catch-all below. */
router.get('/pros', [ProsController, 'index'])
router.get('/leagues', [ProsController, 'leagues'])
router.get('/league/:slug', [ProsController, 'league'])
router.get('/teams', [ProsController, 'teams'])
router.get('/pro/:slug', [ProsController, 'show'])
router.get('/team/:slug', [ProsController, 'team'])

/** The ranked leaderboards and the esports overview, before the summoner catch-all below. */
const LeaderboardsController = () => import('#controllers/leaderboards_controller')
const EsportsController = () => import('#controllers/esports_controller')
router.get('/leaderboards', ({ response }) => response.redirect('/leaderboards/solo', false, 302))
router.get('/leaderboards/solo', [LeaderboardsController, 'solo'])
router.get('/leaderboards/flex', [LeaderboardsController, 'flex'])
router.get('/leaderboards/one-tricks', [LeaderboardsController, 'oneTricks'])
router.get('/leaderboards/pros', [LeaderboardsController, 'pros'])
router.get('/api/leaderboards/solo/place', [LeaderboardsController, 'place'])
router.get('/esports', [EsportsController, 'index'])
/** The live game page is gone: its old address leads home. */
router.get('/live', ({ response }) => response.redirect('/', false, 302))

/** Several players scouted side by side (a lobby), before the summoner catch-all below. */
router.get('/multisearch/:region?', [MultisearchController, 'show'])

/** A patch's notes (`/patch/26.22`), the newest at `/patch`, before the summoner catch-all below. */
router.get('/patch', [PatchNotesController, 'latest'])
router.get('/patch/:version', [PatchNotesController, 'show'])

/** The privacy policy, the legal notice and its terms, before the summoner catch-all below. */
router.get('/privacy', [LegalController, 'privacy'])
router.get('/legal', [LegalController, 'legal'])
router.get('/terms', ({ response }) => response.redirect('/legal#terms', false, 302))

/** The ways to reach the team, before the summoner catch-all below. */
router.get('/contact', [ContactController, 'show'])

/**
 * New Dawn, Riot's 2027 update: one page in three tabs, each its own address, and the rumours'
 * no-stakes votes. Before the summoner catch-all below.
 */
router.get('/new-dawn', [NewDawnController, 'overview'])
router.get('/new-dawn/posts', [NewDawnController, 'posts'])
router.get('/new-dawn/rumours', [NewDawnController, 'rumours'])
router.post('/api/new-dawn/votes/:rumour', [NewDawnController, 'vote'])

/**
 * Invade accounts: sign-in with Discord, the account's Favorites and settings, the page a desktop
 * app's link opens, and the JSON routes the pages use. Before the summoner catch-all below.
 */
router.get('/signin', [AccountAuthController, 'page'])
router.get('/auth/:provider', [AccountAuthController, 'redirect'])
router.get('/auth/:provider/callback', [AccountAuthController, 'callback'])
router.post('/signout', [AccountAuthController, 'signout'])
router.get('/account', [AccountController, 'favorites'])
router.get('/account/settings', [AccountController, 'settings'])
router.get('/account/link/:code', [AccountController, 'linkPage'])
router.get('/api/account', [AccountController, 'show'])
router.post('/api/account/changes', [AccountController, 'change'])
router.post('/api/account/link', [AccountController, 'approve'])
router.delete('/api/account', [AccountController, 'destroy'])

/**
 * Follows and Favorites from the site's buttons, and a person's followers and following. Before
 * the summoner catch-all below.
 */
router
  .put('/api/follows/:kind/:id', [SocialController, 'follow'])
  .where('kind', /^(user|player|pro)$/)
router
  .delete('/api/follows/:kind/:id', [SocialController, 'unfollow'])
  .where('kind', /^(user|player|pro)$/)
router.put('/api/saved/:kind/:id', [SocialController, 'save']).where('kind', /^(clip|match)$/)
router.delete('/api/saved/:kind/:id', [SocialController, 'unsave']).where('kind', /^(clip|match)$/)
router.get('/api/saved', [SocialController, 'savedKeys'])
router
  .get('/api/users/:handle/:list', [SocialController, 'list'])
  .where('list', /^(followers|following)$/)
router
  .get('/u/:handle/:list', [SocialController, 'listPage'])
  .where('list', /^(followers|following)$/)

/** A build kept on an Invade account, and Save to my builds. Before the summoner catch-all below. */
router.get('/build/:id', [SharedBuildsController, 'account'])
router.put('/api/builds/:id/save', [SharedBuildsController, 'save'])
router.delete('/api/builds/:id/save', [SharedBuildsController, 'unsave'])

/**
 * Clips: a clip's page, its files and link preview, the lists of a match and a League account,
 * comments and GGs, reports to the team, its owner's controls, and the local stand-in for signed
 * upload addresses.
 */
router.get('/clip/:id', [ClipsController, 'page'])
router.get('/clips/:file', [ClipsController, 'file'])
router.get('/og/clip/:file', [ClipsController, 'cover'])
router.get('/api/clips', [ClipsController, 'list'])
router.put('/api/clips/upload', [ClipsController, 'upload'])
router.patch('/api/clips/:id', [ClipsController, 'update'])
router.delete('/api/clips/:id', [ClipsController, 'destroy'])
router.put('/api/clips/:id/pin', [ClipsController, 'pin'])
router.delete('/api/clips/:id/pin', [ClipsController, 'pin'])
router.post('/api/clips/:id/comments', [ClipsController, 'comment'])
router.delete('/api/clips/:id/comments/:comment', [ClipsController, 'uncomment'])
router.put('/api/clips/:id/gg', [ClipsController, 'gg'])
router.delete('/api/clips/:id/gg', [ClipsController, 'gg'])
router.put('/api/clips/:id/comments/:comment/gg', [ClipsController, 'gg'])
router.delete('/api/clips/:id/comments/:comment/gg', [ClipsController, 'gg'])
router.post('/api/clips/:id/report', [ClipsController, 'report'])
router.post('/api/clips/:id/comments/:comment/report', [ClipsController, 'report'])

/**
 * Player tier lists: the champions a person says they play. A list's page, a person's lists, a
 * new one, the link preview, and the owner's writes. Not the statistics of `/tier-list`. Before
 * the profile's tabs and the summoner catch-all below.
 */
router
  .get('/u/:handle/tierlist/:id', [PlayerTiersController, 'page'])
  .where('handle', /^[A-Za-z0-9_]{2,24}$/)
router
  .get('/u/:handle/tier-lists', [PlayerTiersController, 'index'])
  .where('handle', /^[A-Za-z0-9_]{2,24}$/)
router.get('/account/tier-lists/new', [PlayerTiersController, 'fresh'])
router.get('/og/player-tiers/:file', [PlayerTiersController, 'preview'])
router.post('/api/player-tier-lists', [PlayerTiersController, 'create'])
router.get('/api/player-tier-lists/:id', [PlayerTiersController, 'show'])
router.put('/api/player-tier-lists/:id', [PlayerTiersController, 'save'])
router.put('/api/player-tier-lists/:id/visibility', [PlayerTiersController, 'visibility'])
router.put('/api/player-tier-lists/:id/pin', [PlayerTiersController, 'pin'])
router.delete('/api/player-tier-lists/:id/pin', [PlayerTiersController, 'pin'])
router.delete('/api/player-tier-lists/:id', [PlayerTiersController, 'destroy'])
router.post('/api/player-tier-lists/:id/report', [PlayerTiersController, 'report'])

/**
 * Invade profiles (`/u/<handle>` and its tabs) and the owner's Customize saves, before the
 * summoner catch-all below.
 */
router.get('/u/:handle/:tab?', [ProfilesController, 'page']).where('handle', /^[A-Za-z0-9_]{2,24}$/)

/** The feed: the signed-in person's Friends and Recommended, GGs and posts. Before the catch-all. */
router.get('/feed', [FeedController, 'page'])
router.get('/api/feed', [FeedController, 'list'])
router.post('/api/feed/gg', [FeedController, 'gg'])
router.post('/api/feed/posts', [FeedController, 'post'])
router.put('/api/profile', [ProfilesController, 'save'])

/**
 * Skins as players rate them: the hub, a skin's page, a list, and the signed-in person's marks,
 * reviews, likes and lists. Before the summoner catch-all below.
 */
router.get('/skins', [SkinsController, 'hub'])
router.get('/skins/lists/:id', [SkinsController, 'list'])
router.get('/skins/:id', [SkinsController, 'show']).where('id', /^\d{4,6}$/)
router.get('/api/skins/search', [SkinsController, 'search'])
router.put('/api/skins/:id/rating', [SkinsController, 'rate'])
router.put('/api/skins/:id/like', [SkinsController, 'like'])
router.put('/api/skins/:id/wish', [SkinsController, 'wish'])
router.put('/api/skins/:id/review', [SkinsController, 'review'])
router.put('/api/skin-reviews/:id/like', [SkinsController, 'likeReview'])
router.post('/api/skin-lists', [SkinsController, 'createList'])
router.patch('/api/skin-lists/:id', [SkinsController, 'updateList'])
router.delete('/api/skin-lists/:id', [SkinsController, 'deleteList'])
router.put('/api/skin-lists/:id/skins/:skin', [SkinsController, 'listSkin'])
router.put('/api/skin-lists/:id/like', [SkinsController, 'likeList'])

/**
 * A community (a group made in the app): its page, its SoloQ challenge and their link previews.
 * Before the summoner catch-all below.
 */
router.get('/community/:id', [CommunitiesController, 'page'])
router.get('/community/:id/challenge', [CommunitiesController, 'challenge'])
router.get('/og/community/:file', [CommunitiesController, 'card'])
router.get('/og/community/:id/challenge.jpg', [CommunitiesController, 'card'])

/** The community server, before the summoner catch-all below. */
router.get('/discord', ({ response }) => response.redirect(DISCORD_URL, false, 302))

/** The X and Instagram accounts, before the summoner catch-all below. */
router.get('/x', ({ response }) => response.redirect(X_URL, false, 302))
router.get('/instagram', ({ response }) => response.redirect(INSTAGRAM_URL, false, 302))

/** The desktop app's "Report a bug" button, so its target can change without an app release. */
router.get('/bugs', ({ response }) => response.redirect(BUGS_URL, false, 302))
/** "Become a beta tester", from the footer and the contact page. */
router.get('/beta', ({ response }) => response.redirect(BETA_URL, false, 302))

router.get('/swagger', async () => {
  return AutoSwagger.docs(router.toJSON(), swagger)
})

router.get('/docs', async () => {
  return AutoSwagger.ui('/swagger', swagger)
})

/** The share cards of the site's pages (`site_card`), before a profile's `/og/:summoner`. */
const SiteCardsController = () => import('#controllers/site_cards_controller')
/** The multisearch page's link preview: the lobby's seats, `/og/multisearch.jpg?summoners=…`. */
router.get('/og/multisearch.jpg', [MultisearchController, 'card'])
router.get('/og/home.jpg', [SiteCardsController, 'home'])
router.get('/og/champion/:slug/:file', [SiteCardsController, 'champion'])
router.get('/og/tier-list/:file', [SiteCardsController, 'tierList'])
router.get('/og/stats/:file', [SiteCardsController, 'stats'])
router.get('/og/pros/:file', [SiteCardsController, 'pros'])
router.get('/og/pro/:file', [SiteCardsController, 'pro'])
router.get('/og/team/:file', [SiteCardsController, 'team'])
router
  .get('/og/mastery/:file', [SiteCardsController, 'mastery'])
  .use(middleware.riotQuota({ kind: 'mastery', crossSite: true }))
router.get('/og/leaderboards/:file', [SiteCardsController, 'leaderboard'])
router.get('/og/esports.jpg', [SiteCardsController, 'esports'])
router.get('/og/patch/:file', [SiteCardsController, 'patch'])
router.get('/og/app.jpg', [SiteCardsController, 'app'])

router.get('/og/:summoner', [() => import('#controllers/social_cards_controller'), 'show'])
/** A profile's share card, drawn from its link: `/card/Name-Tag/stats-wide.png?q=…&n=…&l=…`. */
router.get('/card/:summoner/:design', [() => import('#controllers/share_cards_controller'), 'show'])

/** The match page's og:image, one player's game: `/og/match/:matchId/Name-Tag.jpg`. */
router.get('/og/match/:matchId/:file', [
  () => import('#controllers/match_cards_controller'),
  'show',
])

/** The link preview of one version of the desktop app: `/og/app/changelog/0.3.2.jpg`. */
router.get('/og/app/changelog/:file', [
  () => import('#controllers/changelog_cards_controller'),
  'show',
])

/** A build shared from the desktop app, and its link preview (`build_link`). */
router.get('/desktop/build/:version/:champion/:role/:groups', [SharedBuildsController, 'show'])
router.get('/og/build/:version/:champion/:role/:file', [SharedBuildsController, 'image'])

/** The desktop app's Discord presence picture; its badge is the static `/presence/invade.png`. */
router.get('/presence/:file', [() => import('#controllers/presence_cards_controller'), 'show'])

router.get('/sitemap.xml', [() => import('#controllers/sitemaps_controller'), 'index'])

/** What the site is and where its pages live, for language models (llmstxt.org). */
router.get('/llms.txt', async ({ response }) => {
  const { llmsFacts, llmsTxt } = await import('#services/llms_txt')
  response.header('Content-Type', 'text/plain; charset=utf-8')
  response.header('Cache-Control', 'public, max-age=3600')
  return response.send(llmsTxt(await llmsFacts()))
})

/** The IndexNow key file (`/<key>.txt`, app/services/indexnow.ts), before the summoner catch-all. */
router
  .get('/:keyFile', async ({ inertia, params, response }) => {
    const { indexNowKey } = await import('#services/indexnow')
    const key = indexNowKey()
    if (!key || params.keyFile !== `${key}.txt`) return notFoundPage({ inertia, response })
    response.header('Content-Type', 'text/plain; charset=utf-8')
    response.header('Cache-Control', 'public, max-age=3600')
    return response.send(key)
  })
  .where('keyFile', /^[A-Za-z0-9-]{8,128}\.txt$/)

router.get('/', [HomeController, 'show']).use(middleware.httpCache({ page: true }))

/** What the header's menus show beside their links: the tier list's picks and the top pros. */
router.get('/api/site/nav', [HomeController, 'nav'])

/** The site's search as an address (`?q=`), before the summoner catch-all below. */
router.get('/search', [HomeController, 'search'])

router.get('/:summoner/match/:matchId', async ({ inertia, params }) => {
  const { default: matchShareService } = await import('#services/match_share_service')
  // Link previews read the meta tags without running the page: the game's result, its share
  // card and its canonical address, for a stored game the player was in. Otherwise the page
  // keeps no social tags, as before.
  const share = await matchShareService.find(params.matchId, params.summoner).catch(() => null)
  // The address names the player by their Riot ID now; an older game shows them under the one
  // they had then. Their PUUIDs on the game's server let the page find them anyway.
  const { ownPuuids } = await import('#services/player_identity')
  return inertia.render('match', {
    summoner: params.summoner,
    matchId: params.matchId,
    social: share?.social ?? null,
    own: await ownPuuids(params.summoner, params.matchId).catch(() => []),
  })
})

router.get('/:summoner/:section?', async ({ inertia, params, request, response, invadeUser }) => {
  const section = params.section ?? 'overview'
  if (section === 'history')
    return response.redirect(`/${encodeURIComponent(params.summoner)}/matches`)
  if (
    !['overview', 'matches', 'lens', 'live', 'champions', 'mastery', 'friends', 'compare'].includes(
      section
    ) ||
    !isRiotIdAddress(params.summoner)
  )
    return notFoundPage({ inertia, response })
  const { default: summonerService } = await import('#services/summoner_service')
  // A stored profile can render in the HTML and removes the client lookup waterfall.
  // Unknown profiles still resolve through the API, where Riot errors are translated.
  const initialProfile = await summonerService.findStoredProfile(params.summoner).catch(() => null)

  /**
   * Knowing the puuid server-side means the browser can be told which
   * analytics requests are coming while it is still parsing the HTML, rather
   * than discovering them only after the bundle has downloaded, parsed and
   * hydrated. The panels' own `fetch` calls then land on connections that are
   * already open and, more often than not, on responses already in flight.
   */
  const preload = initialProfile ? analyticsUrls(initialProfile.puuid) : []
  // A pro's account carries the "Pro" tag and leads to their page.
  const identity = summonerService.normalize(params.summoner)
  const { default: proService, itemKinds } = await import('#services/pro_service')
  const pro = identity ? await proService.byRiotId(identity.gameName, identity.tagLine) : null
  // Which items finish a build and which are boots, for the main champion's core beside the games.
  const kinds = await itemKinds().catch(() => null)
  // A beta tester's profile says so.
  const { default: betaService } = await import('#services/desktop/beta_service')
  const betaTester = initialProfile ? await betaService.isTester(initialProfile.puuid) : false
  // The Follow button beside the Riot ID: how many follow this League account, and the visitor.
  const { default: followService } = await import('#services/social/follows')
  const follow = initialProfile
    ? await followService
        .state(invadeUser?.id ?? null, 'player', initialProfile.puuid)
        .catch(() => null)
    : null
  // The Invade profile that shows this account: its page links to its owner.
  const { default: profileService } = await import('#services/profiles/profile_service')
  const owner = initialProfile
    ? await profileService.ownerOf(initialProfile.puuid).catch(() => null)
    : null

  return inertia.render('summoner', {
    summoner: params.summoner,
    section,
    initialProfile,
    social: initialProfile ? profileSocial(initialProfile, section, request) : null,
    description: initialProfile
      ? `${initialProfile.gameName}#${initialProfile.tagLine}: League of Legends rank, match history, champion pool and recent performance.`
      : undefined,
    // A Riot ID we hold nothing for is a shell until the client looks it up: not a page for search.
    robots: initialProfile ? undefined : 'noindex, follow',
    jsonld: initialProfile ? profileJsonLd(initialProfile) : [],
    panels: ANALYTICS_PANELS,
    preload,
    pro,
    betaTester,
    follow,
    owner,
    items: kinds?.legendary.size
      ? { legendary: [...kinds.legendary], boots: [...kinds.boots] }
      : null,
  })
})

/**
 * A profile's link preview: the profile card, or on the Mastery tab the pool itself
 * (`/og/mastery/…`), at that tab's address.
 */
function profileSocial(
  profile: { gameName: string; tagLine: string },
  section: string,
  request: HttpContext['request']
) {
  const id = encodeURIComponent(`${profile.gameName}-${profile.tagLine}`)
  const title = `${profile.gameName}#${profile.tagLine} | invade.lol`
  // A link shared from the share dialog (`?card=stats-wide&…`) previews as that card, drawn fresh.
  const query = request.qs()
  if (section === 'overview' && typeof query.card === 'string') {
    const card = parseCard(query.card, query)
    const host = request.host() ?? 'invade.lol'
    const origin = host.endsWith('invade.lol')
      ? `https://${host}`
      : `${request.protocol()}://${host}`
    const [w, h] = [FORMATS[card.format].width, FORMATS[card.format].height]
    return {
      title,
      description: `${profile.gameName}'s League of Legends profile, recent performance and champion pool.`,
      url: `https://invade.lol/${id}`,
      image: `${origin}${cardImagePath(`${profile.gameName}-${profile.tagLine}`, card)}`,
      imageType: 'image/png',
      imageWidth: w,
      imageHeight: h,
      alt: `${profile.gameName}'s share card`,
    }
  }
  // The cards change through the day: a day's version, with the drawing's.
  const v = `${OG_RENDERER}.${new Date().toISOString().slice(0, 10).replaceAll('-', '')}`
  const tab = section === 'overview' ? '' : `/${section}`
  if (section === 'mastery')
    return {
      title,
      description: `${profile.gameName}'s champion mastery: every champion, sized by mastery points.`,
      url: `https://invade.lol/${id}/mastery`,
      canonical: `https://invade.lol/${id}/mastery`,
      image: `https://invade.lol/og/mastery/${id}.jpg?v=${v}`,
      imageType: 'image/jpeg',
      alt: `${profile.gameName}'s champion mastery pool, every champion a circle sized by its points, and their total points with a poro holding a heart`,
    }
  return {
    title,
    description: `${profile.gameName}#${profile.tagLine}'s League of Legends profile: rank, match history with a score for every game, and champion pool.`,
    url: `https://invade.lol/${id}${tab}`,
    canonical: `https://invade.lol/${id}${tab}`,
    image: `https://invade.lol/og/${id}?v=${v}`,
    imageType: 'image/jpeg',
    alt: `${profile.gameName}'s profile icon and name over their most played champion's splash art, their rank and recent win rate, with a poro reacting to it`,
  }
}

/** A profile's structured data: the page is about one player, known by their Riot ID. */
function profileJsonLd(profile: { gameName: string; tagLine: string }) {
  const url = `https://invade.lol/${encodeURIComponent(`${profile.gameName}-${profile.tagLine}`)}`
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      url,
      'mainEntity': {
        '@type': 'Person',
        'name': `${profile.gameName}#${profile.tagLine}`,
        'alternateName': profile.gameName,
        url,
      },
    },
  ]
}
