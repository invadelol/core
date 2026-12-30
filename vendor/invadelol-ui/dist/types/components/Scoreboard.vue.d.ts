import type { MatchDetail } from '../logic/types';
import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/detail.css';
/**
 * Both teams in one table, the viewed player's team first. The team line carries the result
 * word in its colour (the only result colour), the viewed player's team rating on their side,
 * objectives with counts, bans and totals; each
 * player row follows the table spec, the viewed player's row in brand. A name links to that
 * player (through the host's `linkTo` / `onOpen`). A row opens that player's game under it
 * (`PlayerDetail`), one at a time: a click anywhere on it but a link, or its chevron button.
 * Every player whose Solo/Duo rank the source knows has it at the end of the name's line in a
 * wide table, after the position (short) in a narrower one (`RankTag`), and a known pro their tag
 * after the position and the lead (`ProTag`, to their pro page). Neither moves what comes before
 * it when a host fills them in after the game.
 * Stat heads carry Riot's icons; when a translated name no longer fits its column, every head
 * drops to its icon (`StatLabel`). On a phone the figures under the name lead with their icon.
 */
type __VLS_Props = {
    detail: MatchDetail;
    puuid: string;
};
declare const __VLS_export: import("vue").DefineComponent<__VLS_Props, {}, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<__VLS_Props> & Readonly<{}>, {}, {}, {}, {}, string, import("vue").ComponentProvideOptions, false, {}, any>;
declare const _default: typeof __VLS_export;
export default _default;
