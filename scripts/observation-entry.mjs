import assert from 'node:assert/strict';
import { shotMoments } from '../solar-system/src/experiment-catalog.js';

// Exercise the actual public route. Old comparison tools now live beside their moments.
export async function enterObservation(page, id) {
  const moment = shotMoments.has(id);
  const menu = page.locator(moment ? '#moments-dialog' : '#observatory-dialog');
  if (!await menu.isVisible()) {
    const other = page.locator(moment ? '#observatory-dialog' : '#moments-dialog');
    if (await other.isVisible()) {
      await page.keyboard.press('Escape');
      await other.waitFor({ state: 'hidden' });
    }
    await page.locator(moment ? '#topbar-moments' : '#topbar-observatory').click();
  }
  await menu.locator(`[data-${moment ? 'moment-shot' : 'experiment'}="${id}"]`).click();
  await menu.waitFor({ state: 'hidden' });
  await page.locator(`#atlas-observation[data-scene="${id}"][data-ready="true"]`).waitFor({ timeout: 45000 });
  return menu;
}

export async function verifyInstrumentReturn(page, id) {
  const shot = page.locator('#atlas-observation[open]');
  const position = await shot.getAttribute('data-position');
  const choice = await shot.getAttribute('data-choice');
  await shot.locator('.ob-tools').click();
  const panel = page.locator(`#sky-lab-dialog[open][data-lab="${id}"]`);
  await panel.waitFor({ timeout: 15000 });
  await panel.locator('.sl-next').click();
  await page.waitForFunction(() => document.querySelector('#sky-lab-dialog .sl-now strong')?.textContent);
  assert.doesNotMatch(await panel.locator('.sl-now').innerText(), /NaN|undefined/);
  await panel.locator('.sl-close').click();
  await shot.waitFor();
  assert.equal(await shot.getAttribute('data-position'), position);
  assert.equal(await shot.getAttribute('data-choice'), choice);
}
