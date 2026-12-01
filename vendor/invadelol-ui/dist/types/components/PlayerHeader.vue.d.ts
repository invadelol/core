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
 *
 * The rest is the host's to turn on, each piece apart (without them the plate is as above): the
 * main role and champions as a line under the name (`mains`), the player's counts on their Invade
 * account (`social`), Share profile (`shareUrl`) and Edit (`editable`), and the League accounts
 * on their Invade profile under the rank (`accounts`, shown with two or more).
 */
type __VLS_Props = {
    profile: ProfileView;
    games: MatchSummary[];
    /** Extra neutral badges after the chips, from the host (a role the player holds there). */
    badges?: string[];
    /** Where the player stands on their server's ladder, as the host writes it ("#1,204 · top 2%"). */
    standing?: string | null;
    /**
     * The main role and the two most played champions as a line under the name ("Mid, Ahri and
     * Syndra"), after the chips; no role chip then.
     */
    mains?: boolean;
    /** "Last game 2 hr. ago" under the name. */
    lastGame?: boolean;
    /** Counts from the player's Invade account as figures under the name; one left out is not shown. */
    social?: {
        followers?: number | null;
        following?: number | null;
        friends?: number | null;
    } | null;
    /** The link Share profile copies (also emitted as `share`); no button without it. */
    shareUrl?: string | null;
    /** Edit, on the viewer's own profile: emits `edit`. */
    editable?: boolean;
    /** The League accounts on the player's Invade profile: from two on, a line under the rank that emits `accounts`. */
    accounts?: {
        icon: number;
        name: string;
    }[] | null;
};
declare const __VLS_export: import("vue").DefineComponent<__VLS_Props, {}, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {
    share: (url: string) => any;
    accounts: () => any;
    edit: () => any;
}, string, import("vue").PublicProps, Readonly<__VLS_Props> & Readonly<{
    onShare?: ((url: string) => any) | undefined;
    onAccounts?: (() => any) | undefined;
    onEdit?: (() => any) | undefined;
}>, {
    badges: string[];
    standing: string | null;
    mains: boolean;
    lastGame: boolean;
    social: {
        followers?: number | null;
        following?: number | null;
        friends?: number | null;
    } | null;
    shareUrl: string | null;
    editable: boolean;
    accounts: {
        icon: number;
        name: string;
    }[] | null;
}, {}, {}, {}, string, import("vue").ComponentProvideOptions, false, {}, any>;
declare const _default: typeof __VLS_export;
export default _default;
