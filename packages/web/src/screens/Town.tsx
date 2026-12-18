// Emberfall town: the Broken Lantern, the treasury, buildings and services.
import type { AppCtx } from "../App";
import { TavernScene } from "../components/art/TavernArt";
import { Pill } from "../components/ui";
import { TownPanel } from "./Tavern";

export function Town({ ctx }: { ctx: AppCtx }) {
  const campaign = ctx.campaign;
  if (!campaign) return <div className="stage-loading">Walking into town…</div>;
  const c = campaign.campaign;
  return (
    <div className="town-screen">
      <section className="town-banner">
        <TavernScene winter={c.season === "winter"} />
        <div className="town-banner-text">
          <div className="drawer-kicker">Emberfall · week {c.week}</div>
          <h1>{campaign.world.tavern}</h1>
          <p className="small">Behind the bar: <strong>{campaign.world.keeper.name}</strong> — {campaign.world.keeper.description}</p>
          <div className="row">
            <Pill>Treasury {c.treasury} gp</Pill>
            <Pill>Prosperity {c.prosperity}</Pill>
            {Object.entries(c.materials).filter(([, v]) => v).map(([k, v]) => <Pill key={k}>{k} {v}</Pill>)}
          </div>
          {(c.rumours ?? []).length > 0 && (
            <ul className="gossip">{(c.rumours ?? []).slice(0, 3).map((r, i) => <li key={i}>“{r.text}”</li>)}</ul>
          )}
        </div>
      </section>
      <TownPanel ctx={ctx} />
    </div>
  );
}
