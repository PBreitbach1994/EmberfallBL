// Boss rules for the campaign's villains. Keyed by the name a creature has in its encounter (so Aldric is a
// boss but not every wight), with defaults for creatures that only ever appear as bosses.
import type { BossDef } from "../../types.js";

export const BOSSES_BY_NAME: Record<string, BossDef> = {
  "Gritch Two-Knives": { title: "Warchief of the Warren",
    phases: [{ at: 0.5, name: "Whistle for the Clan", text: "Gritch puts two fingers in his mouth and whistles — and more goblins tumble out of the tunnels.", summon: [{ monsterId: "goblinWarrior", count: 2 }] }] },
  "Redcap Jory": { title: "Bandit Chief of the Narrows",
    phases: [{ at: 0.5, name: "Blood in the Cap", text: "Jory wipes blood from his eyes and grins. 'Now I'm angry.'", enrage: { hit: 1, dmg: 2 } }] },
  "Hrimfang": { title: "Alpha of the Frostbound",
    legendary: { perRound: 1, actionIds: ["bite"] },
    phases: [{ at: 0.5, name: "The Pack Answers", text: "Hrimfang throws back his head and howls. Grey shapes answer from the ridge.", summon: [{ monsterId: "wolf", count: 2 }] }] },
  "Aldric, the Hollow King": { title: "The Hollow King",
    legendary: { perRound: 1, actionIds: ["necroticSword"] },
    phases: [
      { at: 0.6, name: "Rise, My Court", text: "Aldric raises his sword and one of the dead of his court claws its way up through the flagstones.", summon: [{ monsterId: "skeleton", count: 1 }] },
      { at: 0.3, name: "The Unyielding", text: "The Hollow King refuses to fall. Grave-light pours from his crown; his wounds knit with stolen life.", heal: 10, enrage: { hit: 1, dmg: 2 } },
    ] },
  "Mother Cendra": { title: "High Priestess of the Hollow Court",
    phases: [{ at: 0.5, name: "Blood for the King", text: "Cendra cuts her own palm and the cultists' eyes burn black.", enrage: { hit: 1, dmg: 2 } }] },
  "Sir Haldric": { title: "Knight of the Rime",
    phases: [{ at: 0.5, name: "Frost-Mail", text: "Ice spreads across Sir Haldric's armour; his blows fall heavier.", enrage: { hit: 1, dmg: 3 } }] },
  "The Frost-Speaker": { title: "Herald of the Long Winter",
    phases: [{ at: 0.5, name: "Call the Cold", text: "The Frost-Speaker shrieks a word of Primordial, and the air splits into shards of living ice.", summon: [{ monsterId: "iceMephit", count: 2 }] }] },
  "Captain Vesna Crane": { title: "Captain of the Ashen Banners",
    phases: [{ at: 0.5, name: "Rally the Banners", text: "Vesna Crane raises her scorched banner. 'On me, Banners! Show them what we're paid for!'", enrage: { hit: 1, dmg: 2 } }] },
  "Grandmother Sedge": { title: "Keeper of the River's Bargains",
    phases: [{ at: 0.5, name: "Sheds Her Skin", text: "Sedge peels off her old skin like a wet coat. Underneath she is taller, greener, and much hungrier.", enrage: { hit: 1, dmg: 2 }, summon: [{ monsterId: "drowned", count: 1 }] }] },
};

export const BOSSES_BY_MONSTER: Record<string, BossDef> = {
  rimeQueen: { title: "Queen of the Long Winter",
    legendary: { perRound: 1, actionIds: ["frostScepter", "iceLance"] },
    phases: [
      { at: 0.66, name: "Winter Answers", text: "The Rime Queen lifts her scepter and the snow itself takes shape around her.", summon: [{ monsterId: "iceMephit", count: 2 }] },
      { at: 0.33, name: "The Cracked Crown", text: "Her crown splits with a sound like a frozen lake breaking. The cold becomes fury.", enrage: { hit: 1, dmg: 2 } },
    ] },
  motherGreywater: { title: "Spirit of the River",
    legendary: { perRound: 1, actionIds: ["torrent"] },
    phases: [{ at: 0.5, name: "The River Rises", text: "Mother Greywater sinks into the spring and rises again, swollen with floodwater, and the drowned rise with her.", heal: 20, summon: [{ monsterId: "drowned", count: 2 }] }] },
  mireHag: { title: "Hag of the Mirelands",
    phases: [{ at: 0.5, name: "Sheds Her Skin", text: "The hag peels off her old skin like a wet coat, and comes on faster.", enrage: { hit: 1, dmg: 2 } }] },
};

export function bossFor(monsterId: string, name?: string): BossDef | undefined {
  return (name ? BOSSES_BY_NAME[name] : undefined) ?? BOSSES_BY_MONSTER[monsterId];
}
