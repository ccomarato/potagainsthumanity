import type {
  ComedyWriter,
  NeverHaveIEver,
  PackingHeat,
  Reboot,
} from "../rules.js";
import type * as CzarChoices from "./czar-choices.js";
import type * as HappyEnding from "./happy-ending.js";
import type * as NoHobo from "./no-hobo.js";
import * as Rando from "./rando.js";
import type * as WinnersPick from "./winners-pick.js";

/**
 * Non-standard rules that can be applied to a game.
 */
export interface HouseRules {
  packingHeat?: PackingHeat;
  reboot?: Reboot;
  comedyWriter?: ComedyWriter;
  rando: Rando.Rando;
  neverHaveIEver?: NeverHaveIEver;
  happyEnding?: HappyEnding.HappyEnding;
  czarChoices?: CzarChoices.CzarChoices;
  winnersPick?: WinnersPick.WinnersPick;
  noHobo?: NoHobo.NoHobo;
}

/**
 * The public view of the internal model.
 */
export interface Public {
  packingHeat?: PackingHeat;
  reboot?: Reboot;
  comedyWriter?: ComedyWriter;
  rando?: Rando.Public;
  neverHaveIEver?: NeverHaveIEver;
  happyEnding?: HappyEnding.HappyEnding;
  czarChoices?: CzarChoices.CzarChoices;
  winnersPick?: WinnersPick.WinnersPick;
  noHobo?: NoHobo.NoHobo;
}

export const censor = (houseRules: HouseRules): Public => ({
  ...houseRules,
  rando: Rando.censor(houseRules.rando),
  // Internal round state is not configuration and must not leak into
  // the public config (Configure validation rightly rejects it).
  ...(houseRules.happyEnding === undefined ? {} : { happyEnding: {} }),
  ...(houseRules.winnersPick === undefined ? {} : { winnersPick: {} }),
});
