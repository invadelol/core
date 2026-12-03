import { english as n, fill as S, tk as R } from "./logic/i18n.js";
import { ago as c, compact as E, dayKey as I, dayLabel as h, kdaRatio as P, mmss as g, num as O, ordinal as k, pct as A, score100 as y, signedGold as L, signedLp as C } from "./logic/format.js";
import { BADGES as F, POSITIONS as G, QUEUE_FILTERS as U, QUEUE_SHORT as v, TIERS as M, UNKNOWN_QUEUE as b, count as N, inQueueFilter as B, kda as w, positionName as D, queueFilterOf as H, queueName as Q, queueShort as K, rankLabel as W, rankShort as q, rankValue as V, tierColor as j, tierRgb as Y, topBadges as Z, winRate as z } from "./logic/labels.js";
import { TEAM_AFK as X, TEAM_BASIS as $, TEAM_RATINGS as ee, detailTeamRating as oe, rowTeamRating as re, teamRating as ae, teamTip as te } from "./logic/team.js";
import { PINGS as me, SCORE_CATEGORIES as le, SCORE_PARTS as pe, hasEvents as se, laneLead as ie, lineColor as de, relation as ue, riotId as xe, roleSlot as ne, side as Se, skillMatrix as Re, skillPriority as Te, teamsOf as ce } from "./logic/detail.js";
import { shopVisits as Ie } from "./logic/shop.js";
import { FIGHT_GAP as Pe, PHASES as ge, involves as Oe, isEpic as ke, leadFor as Ae, scoreAt as ye, storyOf as Le, valueAt as Ce } from "./logic/story.js";
import { lpByGame as Fe } from "./logic/lp.js";
import { lastRecord as Ue, mainChampions as ve, mainRole as Me } from "./logic/profile.js";
import { PAGE_SIZE as Ne, endOfList as Be } from "./logic/pager.js";
import { fromCoreMatch as De, gameIdOf as He, playedWithFromCore as Qe, positionOf as Ke, profileFromCore as We, rankFromCore as qe, summaryOf as Ve } from "./logic/core.js";
import { RUNE_SLOTS as Ye, SHARD_ROWS as Ze, runePageView as ze } from "./logic/runes.js";
import { createInvadeUi as Xe, gameFavorite as $e, provideInvadeUi as eo, useFormat as oo, useInvadeUi as ro, useNames as ao } from "./context.js";
import { QUIET_DELAY as fo, sameKey as mo, useDelayedFlag as lo, useStableData as po } from "./stable.js";
import { provideStatGroups as io } from "./fit.js";
import { hideTip as xo, showTip as no } from "./tip.js";
import { default as Ro } from "./components/Button.vue.js";
import { default as co } from "./components/Icon.vue.js";
import { default as Io } from "./components/Link.vue.js";
import { default as Po } from "./components/Logo.vue.js";
/* empty css                     */
import { default as Oo } from "./components/Panel.vue.js";
import { default as Ao } from "./components/Segmented.vue.js";
import { default as Lo } from "./components/Skeleton.vue.js";
import { default as _o } from "./components/StarButton.vue.js";
/* empty css                           */
import { default as Go } from "./components/Switch.vue.js";
import { default as vo } from "./components/Tabs.vue.js";
import { default as bo } from "./components/TrendLine.vue.js";
/* empty css                          */
import { default as Bo } from "./components/ChampIcon.vue.js";
/* empty css                          */
import { default as Do } from "./components/ItemIcons.vue.js";
import { default as Qo } from "./components/ObjectiveIcon.vue.js";
import { default as Wo } from "./components/PerfDial.vue.js";
/* empty css                         */
import { default as Vo } from "./components/ProTag.vue.js";
/* empty css                       */
import { default as Yo } from "./components/RankCrest.vue.js";
/* empty css                          */
import { default as zo } from "./components/RankTag.vue.js";
/* empty css                        */
import { default as Xo } from "./components/RoleIcon.vue.js";
import { default as er } from "./components/RunePage.vue.js";
/* empty css                         */
import { default as rr } from "./components/StatIcon.vue.js";
import { default as tr } from "./components/StatLabel.vue.js";
import { default as mr } from "./components/MatchRow.vue.js";
/* empty css                         */
import { default as pr } from "./components/MatchRowSkeleton.vue.js";
/* empty css                                 */
import { default as ir } from "./components/TeamBadge.vue.js";
/* empty css                          */
import { default as ur } from "./components/MatchList.vue.js";
import { default as nr } from "./components/MoreMatches.vue.js";
import { default as Rr } from "./components/MatchDetailPanel.vue.js";
import { default as cr } from "./components/Scoreboard.vue.js";
import { default as Ir } from "./components/PlayerDetail.vue.js";
import { default as Pr } from "./components/Breakdown.vue.js";
import { default as Or } from "./components/GoldChart.vue.js";
import { default as Ar } from "./components/Timeline.vue.js";
import { default as Lr } from "./components/BuildTab.vue.js";
import { default as _r } from "./components/PlayerPicker.vue.js";
import { default as Gr } from "./components/ProfileLayout.vue.js";
import { default as vr } from "./components/PlayerHeader.vue.js";
import { default as br } from "./components/ChampionTable.vue.js";
import { default as Br } from "./components/RolesPanel.vue.js";
import { default as Dr } from "./components/LpGraph.vue.js";
import { default as Qr } from "./components/PlayedWithPanel.vue.js";
export {
  F as BADGES,
  Pr as Breakdown,
  Lr as BuildTab,
  Ro as Button,
  Bo as ChampIcon,
  br as ChampionTable,
  Pe as FIGHT_GAP,
  Or as GoldChart,
  co as Icon,
  Do as ItemIcons,
  Io as Link,
  Po as Logo,
  Dr as LpGraph,
  Rr as MatchDetailPanel,
  ur as MatchList,
  mr as MatchRow,
  pr as MatchRowSkeleton,
  nr as MoreMatches,
  Qo as ObjectiveIcon,
  Ne as PAGE_SIZE,
  ge as PHASES,
  me as PINGS,
  G as POSITIONS,
  Oo as Panel,
  Wo as PerfDial,
  Qr as PlayedWithPanel,
  Ir as PlayerDetail,
  vr as PlayerHeader,
  _r as PlayerPicker,
  Vo as ProTag,
  Gr as ProfileLayout,
  U as QUEUE_FILTERS,
  v as QUEUE_SHORT,
  fo as QUIET_DELAY,
  Ye as RUNE_SLOTS,
  Yo as RankCrest,
  zo as RankTag,
  Xo as RoleIcon,
  Br as RolesPanel,
  er as RunePage,
  le as SCORE_CATEGORIES,
  pe as SCORE_PARTS,
  Ze as SHARD_ROWS,
  cr as Scoreboard,
  Ao as Segmented,
  Lo as Skeleton,
  _o as StarButton,
  rr as StatIcon,
  tr as StatLabel,
  Go as Switch,
  X as TEAM_AFK,
  $ as TEAM_BASIS,
  ee as TEAM_RATINGS,
  M as TIERS,
  vo as Tabs,
  ir as TeamBadge,
  Ar as Timeline,
  bo as TrendLine,
  b as UNKNOWN_QUEUE,
  c as ago,
  E as compact,
  N as count,
  Xe as createInvadeUi,
  I as dayKey,
  h as dayLabel,
  oe as detailTeamRating,
  Be as endOfList,
  n as english,
  S as fill,
  De as fromCoreMatch,
  $e as gameFavorite,
  He as gameIdOf,
  se as hasEvents,
  xo as hideTip,
  B as inQueueFilter,
  Oe as involves,
  ke as isEpic,
  w as kda,
  P as kdaRatio,
  ie as laneLead,
  Ue as lastRecord,
  Ae as leadFor,
  de as lineColor,
  Fe as lpByGame,
  ve as mainChampions,
  Me as mainRole,
  g as mmss,
  O as num,
  k as ordinal,
  A as pct,
  Qe as playedWithFromCore,
  D as positionName,
  Ke as positionOf,
  We as profileFromCore,
  eo as provideInvadeUi,
  io as provideStatGroups,
  H as queueFilterOf,
  Q as queueName,
  K as queueShort,
  qe as rankFromCore,
  W as rankLabel,
  q as rankShort,
  V as rankValue,
  ue as relation,
  xe as riotId,
  ne as roleSlot,
  re as rowTeamRating,
  ze as runePageView,
  mo as sameKey,
  y as score100,
  ye as scoreAt,
  Ie as shopVisits,
  no as showTip,
  Se as side,
  L as signedGold,
  C as signedLp,
  Re as skillMatrix,
  Te as skillPriority,
  Le as storyOf,
  Ve as summaryOf,
  ae as teamRating,
  te as teamTip,
  ce as teamsOf,
  j as tierColor,
  Y as tierRgb,
  R as tk,
  Z as topBadges,
  lo as useDelayedFlag,
  oo as useFormat,
  ro as useInvadeUi,
  ao as useNames,
  po as useStableData,
  Ce as valueAt,
  z as winRate
};
