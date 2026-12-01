/**
 * What a profile's plate and feed say about a player in a few words: their main role and champions,
 * and the record of their latest games.
 */
import type { MatchSummary, Position, ProfileView } from './types.js';
/** The role of most of the loaded Summoner's Rift games: at least three games and 40% of them. */
export declare function mainRole(lanes: ProfileView['lanes']): Position | null;
/**
 * The champions a player is known for, most first: those with at least two loaded games, else the
 * ones with the most mastery points.
 */
export declare function mainChampions(profile: Pick<ProfileView, 'champions' | 'card'>, max?: number): number[];
/** The record of the latest `n` games of a list, newest first whatever its order, remakes aside. */
export declare function lastRecord(games: readonly MatchSummary[], n: number): {
    /** Games in the list, remakes aside. */
    kept: number;
    /** Games summed up (`n` at most). */
    games: number;
    wins: number;
    losses: number;
    kills: number;
    deaths: number;
    assists: number;
};
