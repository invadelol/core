import type { MatchSummary, ProfileView } from '../logic/types';
import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
/**
 * The player's plate: who they are and where they stand, the page's first and heaviest block.
 * The icon with its level as a key under it, the Riot ID (copied in one click), a few chips (You,
 * the main role, the host's badges) and the last game; then the rank as an object: its emblem
 * standing in its tier's light, the tier and the LP as figures, the record and the ladder place
 * (`standing`, written by the host), the other queue on one line. The main champion's splash fills
 * the band's right end, beyond the text, faded into the sheet.
 */
type __VLS_Props = {
    profile: ProfileView;
    games: MatchSummary[];
    /** Extra neutral badges after the chips, from the host (a role the player holds there). */
    badges?: string[];
    /** Where the player stands on their server's ladder, as the host writes it ("#1,204 · top 2%"). */
    standing?: string | null;
};
declare const __VLS_export: import("vue").DefineComponent<__VLS_Props, {}, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<__VLS_Props> & Readonly<{}>, {}, {}, {}, {}, string, import("vue").ComponentProvideOptions, false, {}, any>;
declare const _default: typeof __VLS_export;
export default _default;
