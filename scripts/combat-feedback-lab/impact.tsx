import { useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import { loadBundledCatalogs } from "@/app/load-localization";
import "@/index.css";
import "./impact.css";
import type { CombatTextEvent, ReactionId } from "@/lib/battle";
import { REACTION_DEFINITIONS } from "@/lib/battle";
import { BOSS_HEALTH_MULTIPLIER } from "@/lib/game-constants";
import { characterArt, enemyBestiary } from "@/lib/game-data";
import { initializeLanguage } from "@/lib/localization/language";
import {
  createCombatFeedback,
  createCombatFeedbackState,
  type CombatFeedbackState,
} from "@/features/alchemy/run-loop/battle/combat-feedback";
import { ArtPanel } from "@/features/alchemy/run-loop/battle/presentation/ui/actor-panel";
import { CombatTextRail } from "@/features/alchemy/run-loop/battle/presentation/ui/combat-text";

declare global {
  interface Window {
    setLabSpeed: (rate: number) => void;
  }
}

type Target = "player" | "enemy";
interface Scenario {
  label: string;
  target?: Target;
  boss?: boolean;
  from: number;
  max: number;
  events: CombatTextEvent[];
}
const hit = (stat: string, amount: number, extra = {}, target: Target = "enemy") =>
  ({ kind: "damage", target, stat, amount, ...extra }) as CombatTextEvent;
const reaction = (reactionId: ReactionId, direct: CombatTextEvent, bonus: number) => [
  direct,
  { kind: "notice", signal: "reaction", target: "enemy", stat: "effect", reactionId } as unknown as CombatTextEvent,
  hit(REACTION_DEFINITIONS[reactionId].stat, bonus, { reactionId }),
];

const SCENARIOS: Scenario[] = [
  { label: "Ordinary hit", from: 54, max: 54, events: [hit("physical", 4)] },
  { label: "Big hit", from: 54, max: 54, events: [hit("physical", 15)] },
  { label: "Crushing hit", from: 54, max: 54, events: [hit("burn", 26)] },
  { label: "Crushing Critical", from: 54, max: 54, events: [hit("physical", 28, { critical: true })] },
  { label: "Shatter", from: 50, max: 54, events: reaction("shatter", hit("physical", 8), 5) },
  { label: "Toxic Shock", from: 50, max: 54, events: reaction("toxicShock", hit("poison", 7), 4) },
  { label: "Killing blow", from: 6, max: 54, events: [hit("physical", 9)] },
  { label: "Reaction kill", from: 11, max: 54, events: reaction("rupture", hit("bleed", 8), 6) },
  { label: "Boss killing blow", boss: true, from: 20, max: 210, events: [hit("holy", 37)] },
  {
    label: "You take a big hit",
    target: "player",
    from: 30,
    max: 30,
    events: [hit("physical", 9, {}, "player")],
  },
];

const enemy = enemyBestiary.find((entry) => entry.title === "Skeleton") ?? enemyBestiary[0]!;
const boss = enemyBestiary.find((entry) => entry.enemyType === "boss")!;

function Lane({ emphasized, scenario, run }: { emphasized: boolean; scenario: Scenario; run: number }) {
  const [state, setState] = useState<CombatFeedbackState>(createCombatFeedbackState);
  const [health, setHealth] = useState(scenario.from);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const target = scenario.target ?? "enemy";

  useEffect(() => {
    let current = createCombatFeedbackState();
    const after = Math.max(
      0,
      scenario.from - scenario.events.reduce((sum, event) => sum + (event.kind === "damage" ? event.amount : 0), 0),
    );
    const ordinary = { scale: Infinity, defeated: false };
    const struck = { scale: scenario.max / (scenario.boss ? BOSS_HEALTH_MULTIPLIER : 1), defeated: after === 0 };
    const feedback = createCombatFeedback({
      update: (reduce) => {
        current = { ...current, ...reduce(current) };
        setState(current);
      },
      isVisible: () => true,
      now: () => Date.now(),
      // Without this reader the production owner emits exactly the shipped feedback.
      ...(emphasized
        ? {
            readHealth: () => ({
              player: target === "player" ? struck : ordinary,
              enemy: target === "enemy" ? struck : ordinary,
            }),
          }
        : {}),
    });
    const timer = window.setTimeout(() => {
      setHealth(after);
      feedback.actions.showCombatTexts(scenario.events);
    }, 450);
    return () => {
      clearTimeout(timer);
      feedback.cancel();
    };
  }, [emphasized, run, scenario, target]);

  useLayoutEffect(() => {
    let frame = 0;
    const follow = () => {
      const anchor = panel.current?.getBoundingClientRect();
      const scene = stage.current?.getBoundingClientRect();
      if (anchor && scene && layer.current)
        Object.assign(layer.current.style, {
          left: `${anchor.x - scene.x}px`,
          top: `${anchor.y - scene.y}px`,
          width: `${anchor.width}px`,
          height: `${anchor.height}px`,
        });
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, []);

  const foe = scenario.boss ? boss : enemy;
  return (
    <div ref={stage} className="impact-stage">
      <ArtPanel
        side={target}
        title={target === "player" ? "Knight" : foe.title}
        art={target === "player" ? characterArt.knight : foe.art}
        health={health}
        maxHealth={scenario.max}
        statuses={[]}
        shimmerId="impact-lab"
        shimmerActive={false}
        shimmerToken={undefined}
        onHoverShimmer={() => {}}
        surfaceRef={panel}
        isDead={health <= 0}
        isBoss={false}
        impactCue={target === "player" ? state.playerImpactCue : state.enemyImpactCue}
      />
      <div ref={layer} className="impact-text-anchor">
        <CombatTextRail
          bursts={state.floatingCombatBursts.filter((burst) => burst.target === target)}
          reactions={state.reactionAnnouncements}
        />
      </div>
    </div>
  );
}

function ImpactLab() {
  const query = new URLSearchParams(location.search);
  const [index, setIndex] = useState(Number(query.get("scenario") ?? 2));
  const [run, setRun] = useState(0);
  const [speed, setSpeed] = useState(Number(query.get("speed") ?? 1));
  const [loop, setLoop] = useState(query.get("loop") !== "0");
  const scenario = SCENARIOS[index] ?? SCENARIOS[0]!;

  useEffect(() => window.setLabSpeed(speed), [speed]);
  useEffect(() => {
    if (!loop) return;
    const timer = window.setTimeout(() => setRun((value) => value + 1), 2700);
    return () => clearTimeout(timer);
  }, [index, loop, run, speed]);

  return (
    <main className="impact-lab">
      <header>
        {SCENARIOS.map((item, position) => (
          <button
            key={item.label}
            type="button"
            aria-pressed={position === index}
            onClick={() => {
              setIndex(position);
              setRun((value) => value + 1);
            }}
          >
            {item.label}
          </button>
        ))}
        <hr />
        <button type="button" onClick={() => setRun((value) => value + 1)}>
          Replay
        </button>
        <button type="button" aria-pressed={loop} onClick={() => setLoop(!loop)}>
          Repeat
        </button>
        {[1, 0.5, 0.2].map((rate) => (
          <button key={rate} type="button" aria-pressed={speed === rate} onClick={() => setSpeed(rate)}>
            {rate === 1 ? "Full speed" : `${rate * 100}% speed`}
          </button>
        ))}
      </header>
      <div className="impact-lanes">
        {[false, true].map((emphasized) => (
          <section key={String(emphasized)} className="impact-lane">
            <h2>{emphasized ? "After" : "Before"}</h2>
            <Lane key={`${index}-${run}`} emphasized={emphasized} scenario={scenario} run={run} />
          </section>
        ))}
      </div>
    </main>
  );
}

await loadBundledCatalogs();
await initializeLanguage();
ReactDOM.createRoot(document.getElementById("root")!).render(<ImpactLab />);
