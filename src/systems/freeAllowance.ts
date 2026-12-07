import { AdsManager } from "./AdsManager";
import { RemoteSettings } from "./RemoteSettings";

/** Free hints/undos per game when a video can never top them up (web build,
 * an iPhone build without ad keys): the old 1.7.1 amount. */
const NO_ADS_ALLOWANCE = 5;

/** Free hints or undos at the start of a Solitaire, Sudoku or Memory Match
 * game: the Remote Config value (default 2) where ads can refill them, the
 * old 5 where they cannot. */
export function freeAllowance(key: "free_hints" | "free_undos"): number {
  return AdsManager.adsUnavailable ? NO_ADS_ALLOWANCE : RemoteSettings.get(key);
}
