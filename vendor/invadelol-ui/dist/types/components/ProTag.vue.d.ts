import type { ProRef } from '../logic/types';
import '../styles/base.css';
/**
 * A known pro behind an account, beside their name: their photo, "Pro", the pro's name and their
 * team. It leads to their pro page (`{ kind: 'pro' }` through the host's `linkTo` / `onOpen`).
 * A badge's well and size, so it sits in a row like the earned badges; the photo is the only
 * picture. Without a photo or a team, those are left out.
 */
type __VLS_Props = {
    pro: ProRef;
};
declare const __VLS_export: import("vue").DefineComponent<__VLS_Props, {}, {}, {}, {}, import("vue").ComponentOptionsMixin, import("vue").ComponentOptionsMixin, {}, string, import("vue").PublicProps, Readonly<__VLS_Props> & Readonly<{}>, {}, {}, {}, {}, string, import("vue").ComponentProvideOptions, false, {}, any>;
declare const _default: typeof __VLS_export;
export default _default;
