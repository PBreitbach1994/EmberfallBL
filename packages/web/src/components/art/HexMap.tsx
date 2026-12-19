// The world map: a pannable, zoomable hex map of the Marches with jobs, parties and landmarks on it.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  LANDMARKS, RIVER_PATH, TERRAIN_INFO, TOWN_HEX, WORLD_COLS, WORLD_ROWS, WORLD_TILES, roadTo, scenarioHex,
  type HexTile, type ScenarioSummary,
} from "@tavern/engine";
import { hash } from "./Portrait";
import { Icon } from "../table/icons";

const R = 10;                       // hex radius in map units
const HW = Math.sqrt(3) * R;        // hex width
const VS = 1.5 * R;                 // row spacing
export const hexCenter = (q: number, r: number) => ({ x: HW * (q + 0.5 * (r & 1)) + HW / 2 + 6, y: VS * r + R + 6 });
const MAP_W = HW * (WORLD_COLS + 0.5) + 12;
const MAP_H = VS * (WORLD_ROWS - 1) + 2 * R + 12;
const corners = (cx: number, cy: number, rad = R) => Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 180) * (60 * i - 30);
  return `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
}).join(" ");

const REGION_LABELS: { text: string; at: [number, number]; size?: number }[] = [
  { text: "The Frostbound Peaks", at: [15, 1.4], size: 6.5 },
  { text: "The Ashwood", at: [5, 11] },
  { text: "The Mirelands", at: [4, 18.6] },
  { text: "The Barrow Hills", at: [24, 17] },
  { text: "The Keep Marches", at: [25.5, 8.5] },
  { text: "Greywater", at: [21.5, 6.3], size: 4.2 },
];

export interface MapPin { id: string; scenario: ScenarioSummary; q: number; r: number; parties: number }

export function useMapPins(scenarios: ScenarioSummary[], activeByScenario: Record<string, number>): MapPin[] {
  return useMemo(() => {
    const taken = new Set<string>();
    // place available jobs first so they get their true spot
    const sorted = [...scenarios].sort((a, b) => Number(b.available) - Number(a.available));
    return sorted.map((s) => ({ id: s.id, scenario: s, ...scenarioHex(s.mapPosition, taken), parties: activeByScenario[s.id] ?? 0 }));
  }, [scenarios, activeByScenario]);
}

function TileGlyph({ t, x, y }: { t: HexTile; x: number; y: number }) {
  const h = hash(`${t.q},${t.r}`);
  const j = (n: number) => ((h >> n) % 5) - 2;
  switch (t.terrain) {
    case "forest":
      return <g className="g-forest">{[[-4, 1], [3, -1], [0, 4]].slice(0, 2 + (h % 2)).map(([dx, dy], i) => <path key={i} d={`M${x + dx + j(i)} ${y + dy - 5} l3.4 6.5 h-6.8z`} />)}</g>;
    case "mountains":
      return <g className="g-mount"><path d={`M${x - 7} ${y + 4} L${x - 1 + j(1)} ${y - 6} L${x + 7} ${y + 4}z`} /><path className="snow" d={`M${x - 3 + j(1) / 2} ${y - 2} L${x - 1 + j(1)} ${y - 6} L${x + 1.6 + j(1) / 2} ${y - 2.2}z`} /></g>;
    case "hills":
      return <g className="g-hill"><path d={`M${x - 6} ${y + 2} q4 -6 8 0`} /><path d={`M${x - 1} ${y + 4} q4 -5 7 0`} /></g>;
    case "marsh":
      return <g className="g-marsh"><path d={`M${x - 4} ${y + 2} v-4 M${x - 2} ${y + 2} v-5 M${x + 2} ${y + 3} v-4 M${x + 4} ${y + 3} v-3`} /><path d={`M${x - 6} ${y + 4} h10`} /></g>;
    case "water":
      return <g className="g-water"><path d={`M${x - 5} ${y} q2.5 -2 5 0 t5 0`} /><path d={`M${x - 4} ${y + 3} q2 -1.6 4 0 t4 0`} /></g>;
    case "farmland":
      return <g className="g-farm"><path d={`M${x - 5} ${y - 2} h10 M${x - 6} ${y + 1} h12 M${x - 5} ${y + 4} h10`} /></g>;
    default:
      return (h % 7 === 0) ? <circle className="g-plain" cx={x + j(2)} cy={y + j(4)} r={0.8} /> : null;
  }
}

/** Smooth curve through hex centres. */
function curve(points: { x: number; y: number }[]): string {
  if (points.length < 2) return "";
  let d = `M${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], c = points[i];
    d += ` Q${p.x} ${p.y} ${(p.x + c.x) / 2} ${(p.y + c.y) / 2}`;
  }
  const last = points[points.length - 1];
  return d + ` T${last.x} ${last.y}`;
}

export interface MapRoute { path: { q: number; r: number }[]; at: number; destination: string }

export function HexMap({ pins, selectedId, onPick, winter, children, discovered, revealed, route, zoom = 0.82 }: {
  pins: MapPin[]; selectedId?: string | null; onPick: (pin: MapPin) => void; winter?: boolean; children?: ReactNode;
  /** landmark ids the company has found; others show as unexplored */
  discovered?: string[];
  /** landmarks marked on the map by research or the watchtower (named, but not yet visited) */
  revealed?: string[];
  /** a party's trek: the road walked, where they are, and where they're going */
  route?: MapRoute;
  /** how much of the map's width to show at first */
  zoom?: number;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const focus = route ? route.path[Math.min(route.at, route.path.length - 1)] : TOWN_HEX;
  const home = useMemo(() => { const c = hexCenter(focus.q, focus.r); const w = MAP_W * zoom; const h = MAP_H * zoom; return { x: c.x - w / 2, y: c.y - h / 2, w, h }; }, [focus.q, focus.r, zoom]);
  const [vb, setVb] = useState(home);
  const drag = useRef<{ x: number; y: number; vb: typeof vb; moved: boolean } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; vb: typeof vb } | null>(null);

  const clamp = (v: typeof vb) => {
    const w = Math.max(MAP_W * 0.16, Math.min(MAP_W * 1.15, v.w));
    const h = w * (v.h / v.w);
    return { w, h, x: Math.max(-w * 0.35, Math.min(MAP_W - w * 0.65, v.x)), y: Math.max(-h * 0.35, Math.min(MAP_H - h * 0.65, v.y)) };
  };
  // keep the map's aspect matched to the element so hexes stay round
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      setVb((v) => {
        const aspect = r.height / r.width;
        let w = v.w;
        // tall screens (phones): zoom in so the map fills the height instead of leaving empty bands
        if (w * aspect > MAP_H * 0.95) w = (MAP_H * 0.95) / aspect;
        const h = w * aspect;
        const cx = v.x + v.w / 2, cy = v.y + v.h / 2;
        return clamp({ x: cx - w / 2, y: cy - h / 2, w, h });
      });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!route) return;
    setVb((v) => { const c = hexCenter(focus.q, focus.r); return clamp({ ...v, x: c.x - v.w / 2, y: c.y - v.h / 2 }); });
  }, [route ? route.at : -1]); // eslint-disable-line react-hooks/exhaustive-deps
  const zoomAt = (factor: number, cx?: number, cy?: number) => setVb((v) => {
    const px = cx ?? v.x + v.w / 2, py = cy ?? v.y + v.h / 2;
    const w = v.w * factor, h = v.h * factor;
    return clamp({ x: px - (px - v.x) * factor, y: py - (py - v.y) * factor, w, h });
  });
  const toMap = (clientX: number, clientY: number) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: vb.x + ((clientX - r.left) / r.width) * vb.w, y: vb.y + ((clientY - r.top) / r.height) * vb.h };
  };
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const p = toMap(e.clientX, e.clientY); zoomAt(e.deltaY > 0 ? 1.12 : 1 / 1.12, p.x, p.y); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  const onDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), vb };
      drag.current = null;
    } else drag.current = { x: e.clientX, y: e.clientY, vb, moved: false };
  };
  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = svgRef.current!.getBoundingClientRect();
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const f = pinch.current.d / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const v0 = pinch.current.vb;
      setVb(clamp({ x: v0.x + (v0.w - v0.w * f) / 2, y: v0.y + (v0.h - v0.h * f) / 2, w: v0.w * f, h: v0.h * f }));
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) { d.moved = true; svgRef.current?.setPointerCapture(e.pointerId); }
    if (d.moved) setVb(clamp({ ...d.vb, x: d.vb.x - (dx / r.width) * d.vb.w, y: d.vb.y - (dy / r.height) * d.vb.h }));
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    setTimeout(() => { drag.current = null; }, 0);
  };
  const clickPin = (p: MapPin) => { if (drag.current?.moved) return; onPick(p); };

  const town = hexCenter(TOWN_HEX.q, TOWN_HEX.r);
  const river = curve(RIVER_PATH.map((h) => hexCenter(h.q, h.r)));
  const roads = pins.filter((p) => p.scenario.available || p.scenario.completed).map((p) => ({ id: p.id, d: curve(roadTo(p).map((h) => hexCenter(h.q, h.r))) }));

  return (
    <div className="hexmap-wrap">
      <svg ref={svgRef} className={`hexmap ${winter ? "winter" : ""}`} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid slice"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} role="img" aria-label="Map of the Emberfall Marches">
        <defs>
          <filter id="hmPaper"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="3" /><feColorMatrix values="0 0 0 0 0.3  0 0 0 0 0.2  0 0 0 0 0.1  0 0 0 0.22 0" /><feComposite in2="SourceGraphic" operator="in" /></filter>
          <radialGradient id="hmVignette" cx="50%" cy="50%" r="70%"><stop offset="60%" stopColor="#000" stopOpacity="0" /><stop offset="100%" stopColor="#1a120b" stopOpacity="0.55" /></radialGradient>
          <radialGradient id="hmGlow"><stop offset="0%" stopColor="#ffb347" stopOpacity="0.85" /><stop offset="100%" stopColor="#ff8a1e" stopOpacity="0" /></radialGradient>
        </defs>
        <rect x={-MAP_W} y={-MAP_H} width={MAP_W * 3} height={MAP_H * 3} className="hm-sea" />
        <g className="hm-tiles">
          {WORLD_TILES.map((t) => {
            const c = hexCenter(t.q, t.r);
            const v = ((hash(`${t.q}:${t.r}`) % 9) - 4) * 0.012;
            return <polygon key={`${t.q},${t.r}`} points={corners(c.x, c.y)} fill={TERRAIN_INFO[t.terrain].color} style={{ filter: `brightness(${1 + v})` }} className={`hm-tile t-${t.terrain}`}><title>{`${TERRAIN_INFO[t.terrain].name} · ${t.region}`}</title></polygon>;
          })}
        </g>
        <rect x={0} y={0} width={MAP_W} height={MAP_H} filter="url(#hmPaper)" className="hm-paper" pointerEvents="none" />
        <g className="hm-glyphs" pointerEvents="none">{WORLD_TILES.map((t) => { const c = hexCenter(t.q, t.r); return <TileGlyph key={`${t.q},${t.r}`} t={t} x={c.x} y={c.y} />; })}</g>
        <path d={river} className="hm-river" pointerEvents="none" />
        <path d={river} className="hm-river-hi" pointerEvents="none" />
        <g className="hm-roads" pointerEvents="none">{roads.map((r) => <path key={r.id} d={r.d} />)}</g>
        <g className="hm-labels" pointerEvents="none">
          {REGION_LABELS.map((l) => { const c = hexCenter(l.at[0], l.at[1]); return <text key={l.text} x={c.x} y={c.y} style={{ fontSize: l.size ?? 5.2 }}>{l.text}</text>; })}
        </g>
        <g className="hm-landmarks">
          {LANDMARKS.map((l) => {
            const c = hexCenter(l.q, l.r);
            const visited = !discovered || discovered.includes(l.id);
            const marked = !visited && !!revealed?.includes(l.id);
            const known = visited || marked;
            return (
              <g key={l.id} transform={`translate(${c.x} ${c.y})`} className={`lm lm-${l.kind} ${known ? "" : "lm-unknown"} ${marked ? "lm-marked" : ""}`}>
                <title>{visited ? `${l.name} — ${l.description}` : marked ? `${l.name} (marked on your map, not yet visited) — ${l.description}` : "Unexplored — travel near it to find out what's here"}</title>
                <circle r={3.6} /><text y={1.6}>{known ? ({ ruin: "♜", shrine: "✚", camp: "⛺", crossing: "⚓", tower: "♖", stones: "⁂" } as Record<string, string>)[l.kind] : "?"}</text>
                {known && discovered && <text y={7.2} className="lm-name">{l.name}</text>}
              </g>
            );
          })}
        </g>
        <g className="hm-town" transform={`translate(${town.x} ${town.y})`}>
          <circle r={14} fill="url(#hmGlow)" />
          <path d="M-7 4 V-2 L-3.5 -5.5 L0 -2 V4 M0 4 V-4 L4 -7.5 L8 -4 V4 Z M-9 4 H10" className="town-shape" />
          <text y={13} className="town-label">Emberfall</text>
        </g>
        {route && (() => {
          const pts = route.path.map((h) => hexCenter(h.q, h.r));
          const walked = pts.slice(0, route.at + 1);
          const here = pts[Math.min(route.at, pts.length - 1)], dest = pts[pts.length - 1];
          return (
            <g className="trek-route" pointerEvents="none">
              <path d={curve(pts)} className="route-ahead" />
              {walked.length > 1 && <path d={curve(walked)} className="route-walked" />}
              <g transform={`translate(${dest.x} ${dest.y})`} className="route-dest"><path d="M0 0 V-12 L8 -9 L0 -6" /><text y={6.5}>{route.destination}</text></g>
              <g transform={`translate(${here.x} ${here.y})`} className="party-marker"><circle r={7} className="halo" /><circle r={4.2} /><text y={1.7}>⚑</text></g>
            </g>
          );
        })()}
        <g className="hm-pins">
          {pins.map((p) => {
            const c = hexCenter(p.q, p.r);
            const s = p.scenario;
            const state = s.completed ? "done" : s.available ? "open" : "locked";
            const contract = s.arc === "Contracts";
            return (
              <g key={p.id} transform={`translate(${c.x} ${c.y})`} className={`mpin mpin-${state} ${contract ? "mpin-contract" : ""} ${selectedId === p.id ? "sel" : ""}`} onClick={() => clickPin(p)} role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onPick(p); }} aria-label={`${s.name}${s.completed ? " (completed)" : s.available ? "" : " (locked)"}`}>
                <title>{`${s.name} — ${s.location}`}</title>
                {state === "open" && <circle r={9} className="mpin-pulse" />}
                <path d="M0 0 C-5 -5 -6.5 -8.5 -6.5 -11 A6.5 6.5 0 1 1 6.5 -11 C6.5 -8.5 5 -5 0 0Z" className="mpin-body" />
                <text y={-8.6} className="mpin-glyph">{state === "done" ? "✓" : state === "locked" ? "🔒" : contract ? "$" : "!"}</text>
                {p.parties > 0 && <g transform="translate(6 -15)" className="mpin-party"><circle r={3.8} /><text y={1.5}>{p.parties}</text></g>}
                {(!contract || selectedId === p.id) && <text y={7.5} className="mpin-label">{s.name}</text>}
              </g>
            );
          })}
        </g>
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="url(#hmVignette)" pointerEvents="none" />
      </svg>
      <div className="map-zoom">
        <button className="icon-btn" onClick={() => zoomAt(1 / 1.3)} aria-label="Zoom in"><Icon name="plus" /></button>
        <button className="icon-btn" onClick={() => zoomAt(1.3)} aria-label="Zoom out"><Icon name="minus" /></button>
        <button className="icon-btn" onClick={() => setVb((v) => clamp({ ...home, h: home.w * (v.h / v.w), y: town.y - (home.w * (v.h / v.w)) / 2 }))} aria-label="Centre on Emberfall"><Icon name="center" /></button>
      </div>
      {children}
    </div>
  );
}
