// Emberfall town: a street of buildings, a downtime board for spending the week, the people of Emberfall,
// and the rival company. The market, temple and common room open as drawers from their buildings.
import { useEffect, useState } from "react";
import type { CharacterSheet, DowntimeActivity, DowntimeResult } from "@tavern/engine";
import {
  CLASSES, RAISE_DEAD_DAYS, daysDead, dispositionLabel, itemName, phoenixAllowed, raiseDeadCost, resurrectionCost, sellFraction, templeDiscount, townFolkView,
  RIVAL_LEADER, RIVAL_NAME,
} from "@tavern/engine";
import type { AppCtx } from "../App";
import { api, attempt, toast } from "../api";
import { BuildingArt, TavernScene } from "../components/art/TavernArt";
import { Portrait } from "../components/art/Portrait";
import { Drawer } from "../components/table/Drawer";
import { HpBar, Pill, classLabel } from "../components/ui";

type Tab = "street" | "downtime" | "people";
type Open = { kind: "building"; id: string } | { kind: "market"; filter?: string } | { kind: "temple" } | { kind: "common" } | null;

const WARES: Record<string, string[]> = { smithy: ["weapon", "armor"], alchemist: ["consumable"], library: ["scroll"] };

export function Town({ ctx }: { ctx: AppCtx }) {
  const campaign = ctx.campaign;
  const [tab, setTab] = useState<Tab>("street");
  const [open, setOpen] = useState<Open>(null);
  const mine = ctx.characters.filter((x) => !x.retired);
  // heroes whose adventure is still running are away from town
  const live = new Set((campaign?.adventures ?? []).filter((a) => a.status === "exploring" || a.status === "combat").map((a) => a.id));
  const away = (h: CharacterSheet) => !!h.activeAdventureId && live.has(h.activeAdventureId);
  const firstHome = () => (mine.find((x) => !x.dead && !away(x)) ?? mine.find((x) => !x.dead))?.id ?? "";
  const [who, setWho] = useState(firstHome);
  useEffect(() => { if (!mine.some((x) => x.id === who)) setWho(firstHome()); }, [mine.map((x) => x.id).join()]);
  if (!campaign) return <div className="stage-loading">Walking into town…</div>;
  const c = campaign.campaign;
  const char = mine.find((x) => x.id === who);

  const post = async (path: string, body: unknown) => {
    const r = await attempt(() => api<{ ok: boolean; message?: string }>(path, { body }));
    if (r) { if (r.message) toast(r.message); await Promise.all([ctx.refreshCampaign(), ctx.refreshCharacters()]); }
    return r;
  };

  return (
    <div className="town-screen">
      <section className="town-banner">
        <TavernScene winter={c.season === "winter"} />
        <div className="town-banner-text">
          <div className="drawer-kicker">Emberfall · week {c.week}{c.day ? `, day ${c.day}` : ""}</div>
          <h1>{campaign.world.tavern}</h1>
          <p className="small">Behind the bar: <strong>{campaign.world.keeper.name}</strong> — {campaign.world.keeper.description}</p>
          <div className="row">
            <Pill>Treasury {c.treasury} gp</Pill>
            <Pill>Prosperity {c.prosperity}</Pill>
            {Object.entries(c.materials).map(([k, v]) => <Pill key={k}>{k} {v}</Pill>)}
          </div>
          {(c.rumours ?? []).length > 0 && (
            <ul className="gossip">{(c.rumours ?? []).slice(0, 3).map((r, i) => <li key={i}>“{r.text}” <span className="muted">— {r.source}</span></li>)}</ul>
          )}
        </div>
      </section>

      <HeroStrip heroes={mine} who={who} setWho={setWho} week={c.week} away={away} />

      <nav className="tabs town-tabs" role="tablist">
        <button role="tab" className={tab === "street" ? "active" : ""} onClick={() => setTab("street")}>🏘 The street</button>
        <button role="tab" className={tab === "downtime" ? "active" : ""} onClick={() => setTab("downtime")}>📅 Spend the week</button>
        <button role="tab" className={tab === "people" ? "active" : ""} onClick={() => setTab("people")}>🤝 Friends &amp; rivals</button>
      </nav>

      {tab === "street" && <Street ctx={ctx} char={char} setOpen={setOpen} post={post} />}
      {tab === "downtime" && <DowntimeBoard ctx={ctx} char={char} />}
      {tab === "people" && <People ctx={ctx} />}

      {open?.kind === "building" && <BuildingDrawer ctx={ctx} id={open.id} onClose={() => setOpen(null)} setOpen={setOpen} post={post} />}
      {open?.kind === "market" && <MarketDrawer ctx={ctx} char={char} filter={open.filter} onClose={() => setOpen(null)} post={post} />}
      {open?.kind === "temple" && <TempleDrawer ctx={ctx} onClose={() => setOpen(null)} post={post} />}
      {open?.kind === "common" && <CommonRoomDrawer ctx={ctx} onClose={() => setOpen(null)} />}
    </div>
  );
}

function HeroStrip({ heroes, who, setWho, week, away }: { heroes: CharacterSheet[]; who: string; setWho: (id: string) => void; week: number; away: (h: CharacterSheet) => boolean }) {
  if (!heroes.length) return <p className="muted panel">Create a hero to trade, work and spend downtime in Emberfall.</p>;
  return (
    <div className="hero-strip" role="radiogroup" aria-label="Acting as">
      <span className="small muted">Acting as</span>
      {heroes.map((h) => {
        const used = h.downtimeWeek === week;
        const out = away(h);
        return (
          <button key={h.id} role="radio" aria-checked={h.id === who} className={`hero-chip ${h.id === who ? "on" : ""} ${h.dead ? "dead" : ""} ${out ? "away" : ""}`} onClick={() => setWho(h.id)}
            title={h.dead ? "Dead" : out ? "Away on an adventure" : used ? "Downtime spent this week" : "Downtime free this week"}>
            <Portrait seed={h.id} species={h.species} classId={h.classId} size={30} dead={h.dead} />
            <span><strong>{h.name}</strong><span className="small muted"> {h.gold} gp</span></span>
            {out ? <span className="small muted">🥾 away</span> : !h.dead && <span className={`dt-dot ${used ? "used" : ""}`} aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// The street

type Post = (path: string, body: unknown) => Promise<unknown>;

function Street({ ctx, char, setOpen, post }: { ctx: AppCtx; char?: CharacterSheet; setOpen: (o: Open) => void; post: Post }) {
  const campaign = ctx.campaign!;
  const c = campaign.campaign;
  const [donation, setDonation] = useState(10);
  return (
    <div className="street">
      <article className="street-card plaza">
        <div className="plaza-art" aria-hidden="true">🏪</div>
        <div className="street-info">
          <strong>Market square</strong>
          <div className="small muted">Stalls, traders and the town's general goods. {sellFraction(c) > 0.5 ? "Dorna Vell's friends get 60% when they sell." : "Sell your loot for half its value."}</div>
        </div>
        <div className="street-actions"><button className="primary" onClick={() => setOpen({ kind: "market" })}>Browse the stalls</button></div>
      </article>
      <article className="street-card plaza">
        <div className="plaza-art" aria-hidden="true">🪙</div>
        <div className="street-info">
          <strong>Town treasury</strong>
          <div className="small muted">Every building is paid for from here. Donations fill it; the counting-house makes it grow.</div>
        </div>
        <div className="street-actions row">
          <input type="number" min={1} value={donation} aria-label="Donation in gold" onChange={(e) => setDonation(Math.max(1, Number(e.target.value) || 1))} style={{ width: 70 }} />
          <button disabled={!char || char.dead || char.gold < donation} onClick={() => post("/town/donate", { characterId: char!.id, amount: donation })}>Donate</button>
        </div>
      </article>
      {campaign.buildings.map((b) => {
        const cur = b.level > 0 ? b.def.levels[b.level - 1]?.description : undefined;
        return (
          <article key={b.def.id} className={`street-card ${b.level === 0 ? "unbuilt" : ""}`}>
            <button className="street-art" onClick={() => setOpen({ kind: "building", id: b.def.id })} aria-label={`About ${b.def.name}`}>
              <BuildingArt id={b.def.id} level={b.level} max={b.def.levels.length} />
            </button>
            <div className="street-info">
              <strong>{b.def.name}</strong> <Pill>{b.level === 0 ? "Empty plot" : `Level ${b.level}`}</Pill>
              <div className="small muted">{cur ?? b.def.description}</div>
            </div>
            <div className="street-actions">
              {b.def.id === "tavern" && <button onClick={() => setOpen({ kind: "common" })}>Common room</button>}
              {b.def.id === "temple" && b.level > 0 && <button onClick={() => setOpen({ kind: "temple" })}>Temple</button>}
              {WARES[b.def.id] && b.level > 0 && campaign.shop.some((s) => WARES[b.def.id].includes(s.kind)) && <button onClick={() => setOpen({ kind: "market", filter: b.def.id })}>Wares</button>}
              {b.nextCost && <button className={b.canUpgrade ? "primary" : ""} onClick={() => setOpen({ kind: "building", id: b.def.id })}>{b.level === 0 ? "Build…" : "Upgrade…"}</button>}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function costText(cost: Record<string, number | undefined> | undefined) {
  if (!cost) return "";
  return Object.entries(cost).filter(([, v]) => v).map(([k, v]) => (k === "gold" ? `${v} gp` : `${v} ${k}`)).join(", ");
}

function BuildingDrawer({ ctx, id, onClose, setOpen, post }: { ctx: AppCtx; id: string; onClose: () => void; setOpen: (o: Open) => void; post: Post }) {
  const campaign = ctx.campaign!;
  const b = campaign.buildings.find((x) => x.def.id === id);
  if (!b) return null;
  const manager = campaign.role === "owner" || campaign.role === "site-admin";
  return (
    <Drawer title={b.def.name} kicker={b.level === 0 ? "An empty plot" : `Level ${b.level} of ${b.def.levels.length}`} onClose={onClose}
      footer={b.nextCost ? (
        <button className="primary" disabled={!b.canUpgrade} onClick={async () => { await post("/town/build", { buildingId: id }); }}>
          {b.level === 0 ? "Build" : `Upgrade to level ${b.level + 1}`} · {costText(b.nextCost)}
        </button>
      ) : <span className="muted small">Fully built.</span>}>
      <BuildingArt id={b.def.id} level={b.level} max={b.def.levels.length} />
      <p className="prose">{b.def.description}</p>
      <ol className="levels">
        {b.def.levels.map((l, i) => (
          <li key={i} className={i < b.level ? "done" : i === b.level ? "next" : ""}>
            <strong>Level {i + 1}</strong> {i < b.level ? "✓" : <span className="muted small">({costText(l.cost)})</span>}
            <div className="small">{l.description}</div>
          </li>
        ))}
      </ol>
      {b.nextCost && !b.canUpgrade && <p className="small muted">The treasury or the town's stores are short. Donate gold, or bring materials home from jobs (labouring in downtime helps too).</p>}
      {!manager && <p className="small muted">Anyone in the campaign can pay for buildings from the treasury.</p>}
      {b.def.id === "temple" && b.level > 0 && <button onClick={() => setOpen({ kind: "temple" })}>Visit the temple</button>}
    </Drawer>
  );
}

function MarketDrawer({ ctx, char, filter, onClose, post }: { ctx: AppCtx; char?: CharacterSheet; filter?: string; onClose: () => void; post: Post }) {
  const campaign = ctx.campaign!;
  const kinds = filter ? WARES[filter] : undefined;
  const items = campaign.shop.filter((it) => !kinds || kinds.includes(it.kind));
  const title = filter ? campaign.buildings.find((b) => b.def.id === filter)?.def.name ?? "Wares" : "Market square";
  const frac = sellFraction(campaign.campaign);
  return (
    <Drawer title={title} kicker={char ? `${char.name} · ${char.gold} gp` : "Pick a hero to trade"} onClose={onClose} wide>
      <ul className="shop">
        {items.map((it) => (
          <li key={it.itemId}>
            <span><strong>{it.name}</strong> <span className="muted small">{it.kind}</span><div className="small muted">{it.description}</div></span>
            <button disabled={!char || char.dead || char.gold < it.price} onClick={() => post("/town/buy", { characterId: char!.id, itemId: it.itemId })}>{it.price} gp</button>
          </li>
        ))}
        {!items.length && <li className="muted">The stalls are bare.</li>}
      </ul>
      {!filter && char && char.inventory.length > 0 && (
        <>
          <h3>Sell from {char.name}'s pack <span className="small muted">({Math.round(frac * 100)}% of value)</span></h3>
          <ul className="shop">
            {char.inventory.map((i) => (
              <li key={i.itemId}>
                <span>{itemName(i.itemId)} ×{i.qty}{i.equipped ? " (equipped)" : ""}</span>
                <button onClick={() => post("/town/sell", { characterId: char.id, itemId: i.itemId })}>Sell</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Drawer>
  );
}

function TempleDrawer({ ctx, onClose, post }: { ctx: AppCtx; onClose: () => void; post: Post }) {
  const campaign = ctx.campaign!;
  const c = campaign.campaign;
  const mine = ctx.characters.filter((x) => !x.retired);
  const dead = [...mine.filter((x) => x.dead), ...ctx.companions.filter((x) => x.dead && x.ownerId === "ai")];
  const manager = campaign.role === "owner" || campaign.role === "site-admin";
  return (
    <Drawer title="Temple of the Dawnfather" kicker="Brother Oswin keeps the lamps lit" onClose={onClose} wide>
      <p className="small muted">A week of recuperation is a downtime activity (📅 Spend the week). Here the temple brings back the dead.</p>
      <h3>The fallen</h3>
      {!dead.length && <p className="muted">No one is waiting on the temple's mercy. Long may it last.</p>}
      <ul className="shop">
        {dead.map((d) => {
          const hard = d.hardcore || c.settings.hardcore;
          const left = RAISE_DEAD_DAYS - daysDead(d);
          const canRaise = !hard && campaign.services.includes("service:raiseDead") && left > 0;
          const canRes = !hard && campaign.services.includes("service:resurrection");
          const feather = phoenixAllowed({ hardcore: c.settings.hardcore, difficulty: c.settings.difficulty }, d);
          return (
            <li key={d.id} className="fallen">
              <span>💀 <strong>{d.name}</strong>{d.ownerId === "ai" && <> <Pill>regular</Pill></>}{d.epithet ? ` ${d.epithet}` : ""} — {CLASSES[d.classId].name} {d.level}
                {hard ? " · hardcore: cannot return" : d.diedAt ? (left > 0 ? ` · ${Math.ceil(left)} day${Math.ceil(left) === 1 ? "" : "s"} left for Raise Dead` : " · too long for Raise Dead") : ""}
                {d.deathCount > 0 && <> · <span title="Each return from death: −1 to death saving throws (max −3)">⚰ returned {d.deathCount}×</span></>}
              </span>
              {!hard && (
                <span className="row">
                  <button disabled={!canRaise} title={canRaise ? "" : "Needs temple level 2 and a body less than 14 days dead"} onClick={() => post("/town/raise", { characterId: d.id, rite: "raise" })}>Raise Dead · {Math.round(raiseDeadCost(d) * templeDiscount(c))} gp</button>
                  {canRes && <button onClick={() => post("/town/raise", { characterId: d.id, rite: "resurrect" })}>Resurrection · {Math.round(resurrectionCost(d) * templeDiscount(c))} gp</button>}
                  {d.ownerId === ctx.user.id && feather.ok && <button className="primary" onClick={() => ctx.go({ name: "shop" })} title="Use a Phoenix Feather from the Curio Shop">🪶 Phoenix Feather</button>}
                </span>
              )}
              {d.ownerId === "ai" && manager && <button title="Take them off the roster; their name goes on the Wall of Lanterns" onClick={() => { if (confirm(`Lay ${d.name} to rest? They leave the tavern for good.`)) post(`/regulars/${d.id}/rest`, {}); }}>🕯 Lay to rest</button>}
            </li>
          );
        })}
      </ul>
      <p className="small muted">
        Raise Dead (temple level 2): within {RAISE_DEAD_DAYS} days, returns with 1 HP and 2 levels of exhaustion. Resurrection (temple level 3): no time limit, full health.
        Each costs more for every earlier death, and every return leaves a mark: −1 to death saves (max −3).
      </p>
    </Drawer>
  );
}

function CommonRoomDrawer({ ctx, onClose }: { ctx: AppCtx; onClose: () => void }) {
  return (
    <Drawer title="The common room" kicker="Who's drinking at the Broken Lantern" onClose={onClose}>
      <ul className="chronicle">
        {ctx.companions.map((p) => (
          <li key={p.id} className="regular"><Portrait seed={p.id} species={p.species} classId={p.classId} size={40} dead={p.dead} /> <strong>{p.name}</strong> <span className="small muted">{classLabel(p)}</span> <HpBar hp={p.hp} max={p.maxHp} small /></li>
        ))}
        {!ctx.companions.length && <li className="muted">Just you and the barkeep.</li>}
      </ul>
      <button onClick={() => ctx.go({ name: "characters" })}>📜 Hire or manage regulars</button>
    </Drawer>
  );
}

// ---------------------------------------------------------------------------------------------
// Downtime

interface DowntimeView { characterId: string; week: number; used: boolean; away: boolean; activities: DowntimeActivity[] }

function DowntimeBoard({ ctx, char }: { ctx: AppCtx; char?: CharacterSheet }) {
  const [view, setView] = useState<DowntimeView | null>(null);
  const [pick, setPick] = useState<DowntimeActivity | null>(null);
  const [result, setResult] = useState<{ name: string; r: DowntimeResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const week = ctx.campaign?.campaign.week;
  const load = async () => {
    if (!char) { setView(null); return; }
    const v = await attempt(() => api<DowntimeView>(`/town/downtime/${char.id}`));
    setView(v ?? null);
  };
  useEffect(() => { void load(); }, [char?.id, char?.gold, char?.downtimeWeek, week]);

  if (!char) return <p className="muted panel">Pick a hero above.</p>;
  if (char.dead) return <p className="muted panel">{char.name} is dead. The temple may be able to help.</p>;
  const spent = view?.used;

  const choose = async (act: DowntimeActivity, optionId: string) => {
    setBusy(true);
    const r = await attempt(() => api<{ ok: boolean; result: DowntimeResult }>("/town/downtime", { body: { characterId: char.id, activity: act.id, option: optionId } }));
    setBusy(false);
    if (r) {
      setResult({ name: act.name, r: r.result });
      setPick(null);
      await Promise.all([ctx.refreshCampaign(), ctx.refreshCharacters()]);
    }
  };

  return (
    <div className="downtime">
      <p className="small muted">
        Between adventures each hero gets <strong>one activity a week</strong>. A week passes as your parties travel and work; downtime comes back each new week (it's week {week} now).
      </p>
      {result && (
        <div className={`dt-result ${result.r.success ? "ok" : "bad"}`} role="status">
          <div className="drawer-kicker">{result.name}{result.r.roll ? ` · ${result.r.roll}` : ""}</div>
          <p>{result.r.text}</p>
          <div className="row small">
            {result.r.gold ? <Pill>{result.r.gold > 0 ? "+" : ""}{result.r.gold} gp</Pill> : null}
            {result.r.xp ? <Pill>+{result.r.xp} XP</Pill> : null}
            {(result.r.items ?? []).map((i) => <Pill key={i.itemId}>+{i.qty} {itemName(i.itemId)}</Pill>)}
          </div>
        </div>
      )}
      {view?.away && <p className="panel muted">{char.name} is away on an adventure.</p>}
      {spent && !view?.away && <p className="panel">✓ {char.name} has spent this week. Pick another hero, or wait for week {(week ?? 0) + 1}.</p>}
      <div className="dt-grid">
        {(view?.activities ?? []).map((a) => (
          <button key={a.id} className={`dt-card ${a.available ? "" : "locked"}`} disabled={!a.available || spent || view?.away || busy} onClick={() => setPick(a)}>
            <span className="dt-icon" aria-hidden="true">{a.icon}</span>
            <strong>{a.name}</strong>
            <span className="small">{a.blurb}</span>
            {!a.available && <span className="small muted">🔒 {a.reason}</span>}
          </button>
        ))}
      </div>
      {pick && (
        <Drawer title={pick.name} kicker={`${char.name} · ${char.gold} gp · week ${week}`} onClose={() => setPick(null)} wide>
          <p className="small">{pick.blurb}</p>
          {groups(pick).map(([g, opts]) => (
            <section key={g || "_"}>
              {g && <h3>{g}</h3>}
              <ul className="dt-options">
                {opts.map((o) => (
                  <li key={o.id}>
                    <button disabled={!!o.disabled || busy} onClick={() => choose(pick, o.id)}>
                      <strong>{o.label}</strong>
                      {o.note && <span className="small muted">{o.note}</span>}
                      {o.disabled && <span className="small warn">{o.disabled}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!pick.options.length && <p className="muted">Nothing to do here right now.</p>}
        </Drawer>
      )}
    </div>
  );
}

function groups(a: DowntimeActivity): [string, DowntimeActivity["options"]][] {
  const out = new Map<string, DowntimeActivity["options"]>();
  for (const o of a.options) { const g = o.group ?? ""; out.set(g, [...(out.get(g) ?? []), o]); }
  return [...out.entries()];
}

// ---------------------------------------------------------------------------------------------
// People and rivals

function People({ ctx }: { ctx: AppCtx }) {
  const c = ctx.campaign!.campaign;
  const folk = townFolkView(c);
  const rival = c.rival;
  return (
    <div className="people">
      <section>
        <h2>People of Emberfall</h2>
        <p className="small muted">Work beside them, drink with them, help them: at <strong>friend</strong> (3 hearts) each grants your company a perk.</p>
        <div className="folk-grid">
          {folk.map((f) => (
            <article key={f.name} className={`folk-card ${f.perkActive ? "friend" : ""}`}>
              <Portrait seed={f.name} species="human" classId="bard" size={52} />
              <div>
                <strong>{f.name}</strong>
                <div className="small muted">{f.role}</div>
                <div className="hearts" aria-label={`Disposition ${f.disposition}: ${dispositionLabel(f.disposition)}`} title={dispositionLabel(f.disposition)}>
                  {Array.from({ length: 5 }, (_, i) => <span key={i} className={i < f.disposition ? "on" : ""}>♥</span>)}
                  <span className="small muted"> {dispositionLabel(f.disposition)}</span>
                </div>
                <div className={`small ${f.perkActive ? "perk-on" : "muted"}`}>{f.perkActive ? "✦ " : "Perk: "}{f.perk}</div>
                <div className="small muted">Likes: {f.likes}</div>
                {f.lastMemory && <div className="small memory">“{f.lastMemory}”</div>}
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="rival-card">
        <h2>Rivals</h2>
        {!rival ? <p className="muted">No other company has come to Emberfall — yet.</p> : (
          <>
            <div className="row"><strong>{RIVAL_NAME}</strong> <span className="small muted">led by {RIVAL_LEADER}</span></div>
            <div className="renown" aria-label={`Renown ${rival.renown} of 6`}>
              Renown {Array.from({ length: 6 }, (_, i) => <span key={i} className={i < rival.renown ? "on" : ""}>⚑</span>)}
            </div>
            <p className="small muted">They take contracts off the board when you leave them too long. At renown 4 they start strong-arming the town, and someone will pay to put them in their place.</p>
            <ul className="chronicle">{[...rival.deeds].reverse().slice(0, 6).map((d, i) => <li key={i}><span className="muted small">Week {d.week}</span> {d.text}</li>)}</ul>
          </>
        )}
      </section>
    </div>
  );
}
