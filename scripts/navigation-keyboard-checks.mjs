import assert from 'node:assert/strict';

// The navigation popover contains tools, appearance choices and destinations.
// Every visible enabled control participates in its arrow-key sequence.
export async function verifyNavigationKeyboard(page) {
  const original=await page.locator('html').getAttribute('data-theme');
  const results=[];
  for(const theme of ['gold','mono','silver']) {
    await page.locator(`.atlas-themes [data-theme="${theme}"]`).click();
    const count=await page.locator('#scene-menu button, #scene-menu a').evaluateAll(elements=>elements.filter(el=>el.checkVisibility()&&!el.matches(':disabled')).length);
    assert.ok(count>=10,'navigation controls missing');
    await page.locator('#scene-switcher').focus();
    const focusedIndex=()=>page.locator('#scene-menu button, #scene-menu a').evaluateAll(elements=>elements.filter(el=>el.checkVisibility()&&!el.matches(':disabled')).indexOf(document.activeElement));
    for(let step=0;step<=count;step++) {
      await page.keyboard.press('ArrowDown');
      assert.equal(await focusedIndex(),step%count,`${theme} ArrowDown ${step} skipped a visible control`);
    }
    for(let step=1;step<=count;step++) {
      await page.keyboard.press('ArrowUp');
      assert.equal(await focusedIndex(),(count-step)%count,`${theme} ArrowUp ${step} skipped a visible control`);
    }
    const names=await page.locator('#scene-menu button, #scene-menu a').evaluateAll(elements=>elements.filter(el=>el.checkVisibility()&&!el.matches(':disabled')).map(el=>el.textContent.trim()));
    results.push({theme,controls:count,names,passed:true});
  }
  await page.locator(`.atlas-themes [data-theme="${original}"]`).click();
  return results;
}
