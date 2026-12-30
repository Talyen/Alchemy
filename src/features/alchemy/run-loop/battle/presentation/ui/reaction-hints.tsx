import { useGameTranslation } from "@/components/use-game-translation";
import { REACTION_DEFINITIONS, REACTION_RULES } from "@/lib/battle";
import { getKeywordTextShineColors } from "@/lib/keyword-text-shine";
import type { ReactionHint } from "../../../../shared/types";
import { renderMessage } from "../../../../shared/ui/localized-description";
import { ShineText } from "../../../../shared/ui/shine-text";
import { TooltipBody, TooltipSeparator } from "../../../../shared/ui/tooltips/tooltip-panel";

/** Explains reactions on the enemy status that sets them up, using this enemy's numbers. */
export function ReactionHints({ reactions }: { reactions: readonly ReactionHint[] }) {
  const i18n = useGameTranslation();
  return (
    <>
      <TooltipSeparator />
      {reactions.map(({ id, bonus, setup }) => (
        <div key={id} data-reaction-hint={id} className="mt-2">
          <p className="text-sm font-bold">
            <ShineText colors={getKeywordTextShineColors(REACTION_DEFINITIONS[id].keywords)}>
              {i18n.displayText(REACTION_DEFINITIONS[id].text)}
            </ShineText>
          </p>
          <TooltipBody className="mt-0">
            <p>{i18n.read(() => renderMessage({ ...REACTION_RULES[id], values: { bonus, setup } }))}</p>
          </TooltipBody>
        </div>
      ))}
    </>
  );
}
