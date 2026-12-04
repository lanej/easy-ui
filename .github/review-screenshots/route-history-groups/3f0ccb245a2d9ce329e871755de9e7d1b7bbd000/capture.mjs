import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const browser = await chromium.launch({
  headless: true,
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
const output =
  process.env.ROUTE_HISTORY_PROOF_DIR ?? "/tmp/easy-ui-route-history-proof";
const captures = [];
try {
  for (const [theme, width, height] of [
    ["light", 1180, 1000],
    ["dark", 1180, 1000],
    ["light", 390, 1160],
    ["dark", 390, 1160],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("requestfailed", (request) =>
      console.log(request.failure(), request.url()),
    );
    await page.goto(
      `http://127.0.0.1:9040/iframe.html?id=organisms-investigation-investigationworkspace--route-history-grouped&viewMode=story&globals=colorScheme:${theme}`,
    );
    const workspace = page.getByRole("region", {
      name: "Route history",
      exact: true,
    });
    const timeline = page.getByRole("region", { name: "Scan timeline" });
    const group = timeline.getByRole("button", { name: /2 scans/ });
    try {
      await group.waitFor({ timeout: 15000 });
    } catch (error) {
      console.log({
        body: await page.locator("body").innerText(),
        errors,
        timeline: await timeline.count(),
        buttons: await page.getByRole("button").allTextContents(),
        attrs: await page.locator("[data-route-scan-disclosure]").count(),
      });
      throw error;
    }
    await page
      .locator('[data-map-state="ready"]')
      .waitFor({ state: "attached" });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    assert.equal(await group.getAttribute("aria-expanded"), "false");
    assert.match(await group.textContent(), /05:38:03–05:38:26/);
    if (width > 665) {
      assert.equal(
        await group.evaluate(
          (button) =>
            new Set(
              [...button.children].map((child) =>
                Math.round(child.getBoundingClientRect().top),
              ),
            ).size <= 2,
        ),
        true,
      );
      const count = await group
        .getByText("2 scans", { exact: true })
        .boundingBox();
      const time = await group
        .getByText("05:38:03–05:38:26", { exact: true })
        .boundingBox();
      assert.ok(count && time && Math.abs(count.y - time.y) < 8);
    }
    assert.equal(
      await timeline.locator('[data-route-event="3"]').isVisible(),
      false,
    );
    await timeline
      .locator('[data-connection-id="1-2"]')
      .waitFor({ state: "attached" });
    assert.equal(
      await timeline.locator('[data-connection-id="3-6"]').count(),
      1,
    );
    if (theme === "light" && width === 1180) {
      await workspace.screenshot({
        path: join(output, "collapsed-light-1180.png"),
      });
      captures.push({
        filename: "collapsed-light-1180.png",
        width,
        height,
        theme,
      });
    }
    await group.focus();
    await page.keyboard.press("Enter");
    assert.equal(await group.getAttribute("aria-expanded"), "true");
    const second = timeline.locator('[data-route-event="3"]');
    await second.focus();
    await page.keyboard.press("Space");
    assert.equal(await second.getAttribute("aria-pressed"), "true");
    await page.getByText("Carrier arrival code A1", { exact: true }).waitFor();
    await timeline
      .locator('[data-connection-id="2-3"]')
      .waitFor({ state: "attached" });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      true,
    );
    await page.evaluate(() => window.scrollTo(0, 0));
    const filename = `expanded-${theme}-${width}.png`;
    await workspace.screenshot({ path: join(output, filename) });
    captures.push({ filename, width, height, theme });
    assert.deepEqual(errors, []);
    await page.close();
  }
  const receipt = {
    sourceCommit: process.env.ROUTE_HISTORY_SOURCE,
    browser: `Chromium ${browser.version()}`,
    command: `npm run build && npm run build:storybook; node --input-type=module -e "import { preview } from 'vite'; await preview({configFile:false,appType:'mpa',build:{outDir:'storybook-static'},preview:{host:'127.0.0.1',port:9040,strictPort:true}});"; PLAYWRIGHT_MODULE=<installed playwright> ROUTE_HISTORY_SOURCE=SOURCE_SHA node capture.mjs`,
    captures,
  };
  await writeFile(
    join(output, "provenance.json"),
    JSON.stringify(receipt, null, 2) + "\n",
  );
  console.log(JSON.stringify(receipt));
} finally {
  await browser.close();
}
