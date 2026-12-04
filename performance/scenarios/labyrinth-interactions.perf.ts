import { minimumMeasuredFrames, measurementDuration } from "../scenario-contracts";
import { injectLabyrinthRun } from "../../tests/e2e/save-injection";
import { twoFloorLabyrinthMapFixture } from "../../tests/fixtures/labyrinth-map";
import { delay } from "../delay";
import { expect, test } from "../fixtures";

test.describe("labyrinth-interactions", () => {
  test("labyrinth node inspection and gradient borders", async ({ measureScenario }) => {
    await measureScenario({
      scenario: "labyrinth-interactions",
      profile: "transition",
      minFrames: minimumMeasuredFrames(),
      setup: async (page) => {
        await injectLabyrinthRun(page, { resume: true, labyrinthMap: twoFloorLabyrinthMapFixture() });
        await expect(page.getByRole("region", { name: "Labyrinth map" })).toBeVisible();
        await expect(page.getByRole("region", { name: "Labyrinth map" })).toHaveAttribute(
          "aria-description",
          "Floor 2",
        );
      },
      interact: async (page, phase) => {
        const nodes = page.getByRole("button", { name: /chamber/i, disabled: false });
        const deadline = Date.now() + measurementDuration();
        let index = 0;

        while (Date.now() < deadline) {
          const nodeCount = await nodes.count();
          if (nodeCount > 0) {
            await phase("labyrinth-node-inspect");
            const node = nodes.nth(index % nodeCount);
            await node.hover();
            await node.click();
            await expect(page.getByRole("complementary", { name: "Chamber details" })).toBeVisible();
            await page.keyboard.press("Escape");
          }

          index += 1;
          await delay(180);
        }
      },
    });
  });
});
