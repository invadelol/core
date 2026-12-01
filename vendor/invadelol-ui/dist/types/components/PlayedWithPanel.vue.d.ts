import type { PlayedWith } from '../logic/types';
import '../styles/base.css';
import '../styles/primitives.css';
import '../styles/profile.css';
/**
 * The people this player queues with: teammates seen in at least two of their latest full games,
 * on the page ground. A row links to that player's profile. Renders nothing until the host has
 * the list. Titled "Teammates", so it does not repeat a "Played with" tab beside it.
 */
type __VLS_Props = {
    data: PlayedWith | null;
};
declare const __VLS_export: import("vue").DefineComponent<__VLS_Props, {}, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<__VLS_Props> & Readonly<{}>, {}, {}, {}, {}, string, import("vue").ComponentProvideOptions, false, {}, any>;
declare const _default: typeof __VLS_export;
export default _default;
