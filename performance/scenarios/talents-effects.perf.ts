import { MenuPage } from "../../tests/pages/menu-page";
import { delay } from "../delay";
import { expect, test } from "../fixtures";
import { talentCategoryButtonName, minimumMeasuredFrames, measurementDuration } from "../scenario-contracts";

test.describe("talents-effects", () => {
  test("talent tree hover, node states, and keyword transitions", async ({ measureScenario }) => {
    await measureScenario({
      scenario: "talents-effects",
      profile: "continuous",
      minFrames: minimumMeasuredFrames(),
      setup: async (page) => {
        const menu = new MenuPage(page);
        await menu.gotoWithUnlockedMeta({ talentXP: { physical: 500, burn: 500, freeze: 500, mana: 500 } });
        await menu.openTalents();
      },
      interact: async (page, phase) => {
        const keywords = ["Physical", "Burn", "Freeze", "Mana"];
        const deadline = Date.now() + measurementDuration();
        let index = 0;
        while (Date.now() < deadline) {
          await phase("talent-keyword-swap");
          await page
            .getByRole("button", { name: talentCategoryButtonName(keywords[index % keywords.length]!), exact: true })
            .click();
          const talent = page.locator('[role="button"][aria-label^="Unlock talent:"]').first();
          if (await talent.isVisible().catch(() => false)) {
            await phase("talent-hover");
            await talent.hover();
          }
          await phase("talent-overview-return");
          await page.getByRole("button", { name: "Back", exact: true }).click();
          await expect(
            page.getByRole("button", {
              name: talentCategoryButtonName(keywords[(index + 1) % keywords.length]!),
              exact: true,
            }),
          ).toBeVisible();
          index += 1;
          await delay(250);
        }
        await expect(page.getByRole("heading", { name: "Talents" })).toBeVisible();
      },
    });
  });
});
