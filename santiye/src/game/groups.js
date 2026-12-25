/** Çarpışma bitleri. 8-15 arası makinelere aittir (AssetPhysics). */
export const PLAYER_BIT = 1 << 6;
export const CONCRETE_BIT = 1 << 7;
/** Yalnızca verilen bite üye, her şeyle çarpışan collider. */
export const memberOf = (bit) => ((bit << 16) | 0xffff) >>> 0;
/** Verilen bitleri görmeyen sorgu. */
export const without = (bits) => ((0xffff << 16) | (0xffff & ~bits)) >>> 0;
