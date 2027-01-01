import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";

import { ATTACK_LUNGE_DURATION_MS, CAST_BRACE_DURATION_MS } from "@/lib/game-constants";
import { cn } from "@/lib/utils";

export type CombatantAttackAim = 1 | -1;

const ANIMATION_CLASSES = ["attack-lunge-blocked", "animate-attack-lunge", "animate-cast-brace"] as const;

function removeCombatantAnimations(node: HTMLElement) {
  node.classList.remove(...ANIMATION_CLASSES);
}

export function CombatantAttackLunge({
  attackToken = 0,
  blockedToken = 0,
  castToken = 0,
  aim,
  className,
  children,
}: {
  attackToken?: number;
  blockedToken?: number;
  castToken?: number;
  aim: CombatantAttackAim;
  className?: string;
  children: ReactNode;
}) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const prevAttackTokenRef = useRef(attackToken);
  const prevCastTokenRef = useRef(castToken);
  const prevBlockedTokenRef = useRef(blockedToken);

  useEffect(() => {
    const prev = prevAttackTokenRef.current;
    prevAttackTokenRef.current = attackToken;
    if (attackToken <= prev) return;
    const node = nodeRef.current;
    if (!node) return;
    removeCombatantAnimations(node);
    void node.getBoundingClientRect();
    node.classList.add("animate-attack-lunge");
  }, [attackToken]);

  // Follows the lunge effect, so a hit blocked in the same update turns that lunge into a bounce.
  useEffect(() => {
    const prev = prevBlockedTokenRef.current;
    prevBlockedTokenRef.current = blockedToken;
    const node = nodeRef.current;
    if (blockedToken <= prev || !node?.classList.contains("animate-attack-lunge")) return;
    removeCombatantAnimations(node);
    node.classList.add("attack-lunge-blocked");
  }, [blockedToken, attackToken]);

  useEffect(() => {
    const prev = prevCastTokenRef.current;
    prevCastTokenRef.current = castToken;
    if (castToken <= prev) return;
    const node = nodeRef.current;
    if (!node) return;
    removeCombatantAnimations(node);
    void node.getBoundingClientRect();
    node.classList.add("animate-cast-brace");
  }, [castToken]);

  return (
    <div
      ref={nodeRef}
      className={cn(
        "relative origin-bottom transform-gpu will-change-transform [backface-visibility:hidden]",
        className,
      )}
      data-testid="combatant-attack-lunge"
      style={
        {
          "--attack-aim": aim,
          "--attack-lunge-ms": `${ATTACK_LUNGE_DURATION_MS}ms`,
          "--cast-brace-ms": `${CAST_BRACE_DURATION_MS}ms`,
        } as CSSProperties
      }
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget) return;
        removeCombatantAnimations(event.currentTarget);
      }}
    >
      {children}
    </div>
  );
}
