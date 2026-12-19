import type { TrekView } from "./campaign/trek.js";
// Shared contract between the server and the web client.
import type { AbilityScores, CharacterSheet, ClassId, CombatCommand, EncounterState, LogEntry, Skill, Ability, Point } from "./types.js";
import type { CampaignState, BuildingDef, CampaignSettings } from "./campaign/types.js";
import type { CharacterCreationInput, LevelUpChoices } from "./rules/character.js";
import type { DmMode } from "./campaign/adventure.js";

export interface UserInfo { id: string; name: string; isAdmin: boolean; email?: string; altEmails?: string[]; revoked?: boolean; canCreateCampaigns?: boolean }

/** A campaign as listed for a player (the switcher and the landing page). */
export interface CampaignSummary {
  id: string;
  name: string;
  role: "owner" | "player" | "site-admin";
  ownerName: string;
  members: number;
  week: number;
  completed: number;
  aiMode: "own-key" | "site-key" | "none";
}

/** What the campaign owner sees on the Campaign screen. */
export interface CampaignManageView {
  id: string;
  name: string;
  joinCode: string;
  ownerUserId: string;
  members: { userId: string; name: string; email?: string; role: "owner" | "player"; joinedAt: number; lastSeen?: number; heroes: number }[];
  ai: { mode: "own-key" | "site-key" | "none"; ownKeyHint?: string; useSiteKey: boolean; siteMonthlyCapUsd?: number; usage: { month: string; siteUsd: number; ownUsd: number }; siteKeyConfigured: boolean };
  settings: CampaignSettings;
}

export interface AccessListView { configured: boolean; policyName?: string; emails: string[]; unlinked: string[]; error?: string }

export type AuthConfig =
  | { mode: "invite" }
  | { mode: "access"; signedIn: false; allowInvite?: boolean }
  | { mode: "access"; signedIn: true; email: string; needsProfile: true; suggestedName: string }
  | { mode: "access"; signedIn: true; email: string; user: UserInfo; token: string };

export interface AdminOverview {
  authMode: "access" | "invite";
  campaigns: { id: string; name: string; ownerName: string; members: number; week: number; aiMode: string; useSiteKey: boolean; siteMonthlyCapUsd?: number; siteUsd: number; ownUsd: number; month: string }[];
  users: (UserInfo & { createdAt: number; lastSeen?: number; characters: number; embers?: number })[];
  characters: CharacterSheet[];
  adventures: { id: string; title: string; status: string; dmMode: string; startedAt: number; updatedAt: number; host: string; autonomous: boolean; party: { name: string; player: string }[] }[];
}

export interface RosterHero { id: string; name: string; classId: ClassId; species: string; level: number; dead: boolean; retired: boolean; prestige: number; player: string; onAdventure: boolean }

export interface OptionView { id: string; label: string; check?: string; available: boolean; reason?: string }

export interface PartyMemberView {
  characterId: string;
  name: string;
  classId: ClassId;
  species: string;
  level: number;
  hp: number;
  maxHp: number;
  ac: number;
  controller: "human" | "ai-player";
  userId: string;
  userName?: string;
  dead: boolean;
  conditions: string[];
}

export interface AdventureView {
  id: string;
  title: string;
  scenarioId: string;
  status: "exploring" | "combat" | "complete" | "failed" | "retreated";
  dmMode: DmMode;
  hostUserId: string;
  dmUserId?: string;
  autonomous?: boolean;
  /** pending road event (drawn on the trek) */
  event?: { id: string; title: string; text: string; options: OptionView[] };
  /** the overland journey to the job, while it lasts */
  trek?: TrekView;
  node: { id: string; title: string; narration: string; options: OptionView[]; npcs: { name: string; role: string }[] } | null;
  /** DM-only info (human DM sees this) */
  dmInfo?: { dmNotes?: string; hiddenOptions: OptionView[]; nodes: { id: string; title: string }[]; npcs: { name: string; role: string; personality: string; secrets?: string[] }[] };
  party: PartyMemberView[];
  encounter?: EncounterState;
  log: LogEntry[];
  thinking: boolean;
  openSeats: number;
  summary?: { xp: number; gold: number; outcome: string; embers?: number };
  /** dice skin per roller (character id and combatant id) so everyone sees each player's dice */
  diceSkins?: Record<string, string>;
  /** the party's open vote on the current choice */
  vote?: { kind: "choose" | "event" | "camp"; openedAt: number; voters: { userId: string; name: string; optionId?: string }[]; canCall: boolean };
  /** table talk this viewer may see */
  chat?: { id: string; userId: string; name: string; text: string; at: number; to?: string; toName?: string }[];
  /** who has this adventure open right now */
  present?: string[];
  /** the users the table is waiting on (their turn in battle, or their vote) */
  waitingOn?: string[];
}

export interface AdventureSummary {
  id: string;
  title: string;
  scenarioId?: string;
  status: AdventureView["status"];
  dmMode: DmMode;
  party: { name: string; classId: ClassId; level: number; controller: "human" | "ai-player" }[];
  hostName: string;
  openSeats: number;
  autonomous?: boolean;
  updatedAt: number;
  /** users the table is waiting on (their turn, or their vote) */
  waitingOn?: string[];
  /** user ids playing in this adventure */
  players?: string[];
}

export interface ScenarioSummary {
  id: string;
  name: string;
  hook: string;
  summary: string;
  location: string;
  recommendedLevel: [number, number];
  available: boolean;
  reason?: string;
  completed: boolean;
  mapPosition: [number, number];
  arc: string;
}

export interface ShopItem { itemId: string; name: string; price: number; kind: string; description: string; requires?: string }

export interface CampaignView {
  campaign: CampaignState;
  scenarios: ScenarioSummary[];
  buildings: { def: BuildingDef; level: number; canUpgrade: boolean; nextCost?: BuildingDef["levels"][number]["cost"] }[];
  shop: ShopItem[];
  services: string[];
  adventures: AdventureSummary[];
  world: { name: string; tavern: string; overview: string; keeper: { name: string; description: string } };
  aiAvailable: boolean;
  /** the viewer's role in this campaign */
  role?: "owner" | "player" | "site-admin";
}

export type AdventureAction =
  | { kind: "choose"; optionId: string }
  | { kind: "event"; optionId: string }
  | { kind: "say"; text: string }
  | { kind: "combat"; command: CombatCommand }
  | { kind: "autoTurn" }
  | { kind: "takeOver"; characterId: string }
  | { kind: "release"; characterId: string }
  | { kind: "retreat" }
  // treks
  | { kind: "travel"; pace?: "careful" | "normal" | "fast" }
  | { kind: "camp"; choice: "rest" | "forage" | "pressOn" }
  // human DM tools
  | { kind: "dmNarrate"; text: string }
  | { kind: "dmGoto"; nodeId: string }
  | { kind: "dmCheck"; skill?: Skill; ability?: Ability; dc: number; who: "best" | "group" | string; reason: string }
  | { kind: "dmAward"; gold?: number; itemId?: string; xp?: number; characterId?: string }
  | { kind: "dmChooseFor"; optionId: string; characterId?: string }
  | { kind: "dmSpawn"; monsterId: string; at: Point }
  | { kind: "dmEnd"; outcome: "success" | "failure" | "retreat" }
  // the table (Phase 6)
  | { kind: "chat"; text: string; to?: string }
  | { kind: "callVote" }
  | { kind: "dmHp"; characterId: string; amount: number }
  | { kind: "dmCondition"; characterId: string; condition: string; on: boolean };

export interface NewAdventureRequest {
  scenarioId: string;
  characterIds: string[];       // the requester's own characters (human-controlled)
  companionIds: string[];       // AI companions to bring along
  dmMode: DmMode;               // "ai" (Claude DM), "scripted" (no API key), "human" (requester DMs)
  openSeats: number;            // seats friends may join
  autonomous?: boolean;         // AI-only party plays on its own
  useMap?: boolean;             // spend a Pathfinder's Map: safe roads on the trek
  /** marching pace for the trek */
  pace?: "careful" | "normal" | "fast";
}

export type ServerMessage =
  | { type: "adventure"; view: AdventureView }
  | { type: "campaign" }
  | { type: "error"; message: string };

export type CreateCharacterRequest = Omit<CharacterCreationInput, "ownerId" | "trustedRoll"> & { rollToken?: string; personalQuestId?: string; asCompanion?: boolean };
export type LevelUpRequest = LevelUpChoices;
export interface RollResponse { scores: number[]; rollToken: string }
export type { CharacterSheet, AbilityScores, Point };
