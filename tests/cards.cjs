// Run against example/links.toml with synchronization enabled in tests/local.sh.
const assert = require("node:assert/strict");
const { chromium, firefox } = require("playwright");
const url = process.env.URL;
assert.ok(["localhost", "127.0.0.1"].includes(new URL(url).hostname));

async function checkPanels(page, ...selectors) {
  for (const selector of selectors) await page.locator(selector).first().waitFor();
  const issues = await page.evaluate(selectors => {
    const errors = [];
    const compact = matchMedia("(max-width: 740px)").matches;
    const x = compact ? 16 : 24, y = compact ? 16 : 20;
    const near = (a,b) => Math.abs(a-b) <= 1;
    if (document.documentElement.scrollWidth > innerWidth) errors.push("page overflow");
    for (const selector of selectors) {
      const node = document.querySelector(selector);
      const css = getComputedStyle(node), rect = node.getBoundingClientRect();
      const rows = node.classList.contains("panel-rows");
      const padding = [css.paddingTop,css.paddingRight,css.paddingBottom,css.paddingLeft].map(parseFloat);
      if (padding.some((v,i) => v !== (rows ? 0 : i%2 ? x : y))) errors.push([selector,padding]);
      if (node.scrollWidth > node.clientWidth+1) errors.push([selector,"overflow"]);
      if (rows) {
        const row = node.firstElementChild;
        if (!near(row.getBoundingClientRect().width,node.clientWidth) ||
            parseFloat(getComputedStyle(row).paddingLeft) !== x) errors.push([selector,"row"]);
      }
      if (!node.classList.contains("action-panel")) continue;
      const button = node.querySelector(":scope > button.primary");
      const action = button.getBoundingClientRect();
      const text = node.firstElementChild.getBoundingClientRect();
      if (!near(rect.right-action.right, x+1) || action.height < 44 ||
          !near(text.left-rect.left,x+parseFloat(css.borderLeftWidth))) errors.push([selector,"insets"]);
      if (compact && !node.classList.contains("no-review") ? (!near(action.left,text.left) || action.top < text.bottom+10)
                  : (action.left < text.right+10 || !near(action.top+action.height/2,rect.top+rect.height/2)))
        errors.push([selector,"placement"]);
      if (!button.disabled && getComputedStyle(button).backgroundColor !==
          getComputedStyle(document.querySelector("#today .primary")).backgroundColor)
        errors.push([selector,"color"]);
    }
    return errors;
  }, selectors);
  assert.deepEqual(issues, [], JSON.stringify({viewport:page.viewportSize(),issues}));
}

async function run(engine) {
  const browser = await engine.launch();
  try {
    const p = await browser.newPage();
    await p.goto(url);
    await p.locator('#category-picks input[value="数学"]').check();
    await p.click("#explore > summary");
    for (const width of [1100,741,740,375,320]) {
      await p.setViewportSize({width,height:800});
      await p.emulateMedia({colorScheme:width === 320 ? "dark" : "light"});
      await checkPanels(p, "#today","#assessment","#mix",".book-card",".guide-content");
      assert.equal(await p.locator("#assess-summary").textContent(),"数学・2冊");
      await p.evaluate(() => $("assess-summary").textContent = "LongName".repeat(15)+"・106冊");
      await checkPanels(p, "#assessment");
      await p.evaluate(() => updateSets());
    }
    await p.locator("#assess-start").focus();
    await p.keyboard.press("Tab");
    await p.keyboard.press("Shift+Tab");
    assert.ok(await p.locator("#assess-start").evaluate(b => b.matches(":focus-visible") &&
      getComputedStyle(b).outlineStyle !== "none"));
    await p.evaluate(() => assessment(bank.slice(0,2).map(q=>[q.id]),"数学",{n:1,custom:true}));
    assert.ok(await p.locator("#assess-start").isDisabled());
    assert.match(await p.locator("#assess-note").textContent(), /2〜2問/);
    await p.locator("#child-picks input[value='算数']").check();
    for (const id of ["#assessment","#mix"]) assert.ok(await p.locator(id).isHidden());
    await p.locator(".book-card:visible .browse").first().click();
    await checkPanels(p, ".contents-list");
    await p.click("#records");
    await checkPanels(p, "#history");
    assert.equal(await p.locator("#account-sync:visible").count(),0);
    await p.click("#preferences");
    await checkPanels(p, "#settings");
    await p.locator("#account-sync").waitFor();
    const entries = await p.evaluate(() => history.length);
    await p.click("#preferences");
    assert.equal(await p.evaluate(() => history.length),entries);
    await p.goBack();
    await checkPanels(p, "#history");
    await p.click("#home");
    await p.click("#custom");
    await checkPanels(p, "#filters",".listing");
    console.log(engine.name(), "card spacing, wrapping, hidden states and focus OK");
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const engine of [chromium, firefox]) await run(engine);
})().catch(error => { console.error(error); process.exitCode=1; });
