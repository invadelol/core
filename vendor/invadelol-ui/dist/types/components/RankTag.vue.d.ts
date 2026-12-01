import type { SoloRank } from '../logic/types';
import '../styles/base.css';
/**
 * A player's Solo/Duo rank in a row: the small crest, the tier in its colour, then the LP when
 * known. A rank read around the time of the game reads as is; the latest one, when nothing was
 * read then, says "now" after it (and why, on hover), so it is never taken for the rank they had
 * in that game. `short` writes the tier as "D1" or "GM" where a row has little room; a host can
 * switch a row to it with its own rule (hide `.iv-rank-full`, show `.iv-rank-short`).
 */
type __VLS_Props = {
    rank: SoloRank;
    size?: number;
    /** For narrow places: the tier as its short form ("D1", "GM"), the full name on hover. */
    short?: boolean;
};
declare const __VLS_export: import("vue").DefineComponent<__VLS_Props, {}, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<__VLS_Props> & Readonly<{}>, {
    short: boolean;
    size: number;
}, {}, {}, {}, string, import("vue").ComponentProvideOptions, false, {}, any>;
declare const _default: typeof __VLS_export;
export default _default;
