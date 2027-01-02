/** A player's purchases as the build path reads them. */
import type { Purchase } from './types.js';
/** One visit to the shop: what was bought and sold, same items stacked. */
export interface ShopVisit {
    /** Seconds into the game of its first action. */
    t: number;
    items: {
        item: number;
        sold: boolean;
        count: number;
        t: number;
    }[];
}
/**
 * A player's purchases as visits to the shop, in order. Actions closer than `VISIT_GAP` share a
 * visit; inside one, the same item bought (or sold) again is counted, not repeated.
 */
export declare function shopVisits(purchases: Purchase[]): ShopVisit[];
/** The jungle pets (Scorchclaw Pup, Gustwalker Hatchling, Mosstomper Seedling): each colours Smite. */
export declare const JUNGLE_PETS: readonly [1101, 1102, 1103];
/** Smite's summoner spell id. */
export declare const SMITE = 11;
/**
 * The jungle pet a player's Smite took its colour from: the last one bought and kept. The pet
 * leaves the inventory once grown, so only the purchases tell; null without them or without a pet.
 */
export declare function junglePet(purchases: Purchase[] | undefined): number | null;
/** One item of the final build, with when it was bought (null: no purchase made it, an upgrade). */
export interface OrderedItem {
    item: number;
    t: number | null;
}
/**
 * The final build in the order it was bought: each item of the end inventory (`items`, the
 * trinket slot excluded, and the role-quest slot) at the time of its last purchase that was not
 * sold afterwards. Consumables and jungle pets are left out; an item no purchase gave (Muramana,
 * upgraded boots) comes last, without a time. Empty without purchases.
 */
export declare function itemOrder(purchases: Purchase[] | undefined, items: number[], roleItem?: number): OrderedItem[];
/**
 * A finished inventory as the item wells show it: the six item slots packed to the front, so an
 * empty slot never leaves a hole between two items, and whatever follows (the trinket, slot 6) kept
 * in place.
 */
export declare function packItems(items: readonly number[]): number[];
