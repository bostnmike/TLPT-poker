// Read-only confirmation/entrance checks. Never submit a form or call RSVP APIs.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.argv[2] || 'http://127.0.0.1:8897';
const output = process.env.TLPT_CONFIRMATION_SCREENSHOTS;

(async () => {
  const browser = await chromium.launch({...(process.env.CI ? {} : {channel:'chrome'}), headless:true});
  try {
    for (const width of [1440, 820, 390, 320]) {
      const page = await browser.newPage({viewport:{width,height:1000}, reducedMotion:'reduce'});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
      await page.goto(base + '/register.html?submitted=1');
      await page.evaluate(() => document.fonts.ready);
      const confirmation = page.locator('#register-confirmation');
      assert.equal(await confirmation.isVisible(), true);
      assert.equal(await page.locator('#register-form').isVisible(), false);
      assert.equal(await page.locator('.register-intake-note').isVisible(), false, 'Do not repeat the intake introduction after submission');
      assert.equal(await confirmation.getByRole('heading', {name:'The books are being reviewed.'}).count(), 1);
      const norm = confirmation.locator('.register-confirmation-norm img');
      await norm.scrollIntoViewIfNeeded();
      await norm.evaluate(img => img.decode());
      assert.deepEqual(await norm.evaluate(img => [img.naturalWidth,img.naturalHeight]), [512,768]);
      const transparency = await norm.evaluate(img => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        const context = canvas.getContext('2d');
        context.drawImage(img,0,0);
        return [[.15,.2],[.85,.2],[.05,.1],[.95,.95]].map(([x,y]) =>
          context.getImageData(Math.floor(x*canvas.width),Math.floor(y*canvas.height),1,1).data[3]);
      });
      assert.deepEqual(transparency,[0,0,0,0], 'Norm cutout must have no dark painted or translucent backdrop');
      const qr = confirmation.locator('.register-app-qr img');
      if (width > 600) {
        await qr.scrollIntoViewIfNeeded();
        await qr.evaluate(img => img.decode());
        assert.ok(await qr.evaluate(img => img.naturalWidth >= 240));
      } else {
        assert.equal(await qr.isVisible(), false, 'Phone users get the direct install link instead of an unscannable QR');
      }
      const cta = confirmation.getByRole('link', {name:'Get the RSVP App'});
      assert.equal(await cta.getAttribute('href'), 'https://tlpt-rsvp.tlpt-bostnmike.workers.dev/');
      assert.ok((await cta.boundingBox()).height >= 44, 'App CTA has a usable touch target');
      if (width > 600) {
        const x = await page.locator('.register-confirmation-copy').evaluate(el => el.getBoundingClientRect().x);
        const appX = await page.locator('.register-app-copy').evaluate(el => el.getBoundingClientRect().x);
        assert.ok(Math.abs(x - appX) <= 1, 'Confirmation and app copy share one column edge');
      }
      await cta.focus();
      assert.equal(await cta.evaluate(el => el === document.activeElement), true);
      assert.equal(await confirmation.getByRole('link', {name:/See the installation guide/}).getAttribute('href'), 'rsvp-app.html');
      assert.ok((await confirmation.innerText()).includes('Your name will appear after The Commish approves your file'));
      const cards = confirmation.locator('.register-video-card');
      assert.equal(await cards.count(),3);
      const videoIds = ['KUArnlk48KQ','WFy0mP9u0Bw','0ioNSdNGmME'];
      for (let index=0;index<videoIds.length;index++) {
        const card = cards.nth(index);
        assert.equal(await card.getAttribute('href'),'https://www.youtube.com/watch?v='+videoIds[index]);
        assert.equal(await card.getAttribute('target'),'_blank');
        assert.equal(await card.getAttribute('rel'),'noopener noreferrer');
        await card.scrollIntoViewIfNeeded();
        await card.locator('img').evaluate(img => img.decode());
        assert.ok(await card.locator('img').evaluate(img => img.naturalWidth > 0));
        const box = await card.boundingBox();
        assert.ok(box.height>=44 && box.x>=0 && box.x+box.width<=width+1,'Video card stays inside the screen with a usable touch target');
        await card.focus();
        assert.equal(await card.evaluate(el => el === document.activeElement),true);
        await card.evaluate(el => el.blur());
      }
      assert.equal(await confirmation.locator('video, audio, iframe').count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      for (const selector of ['.register-confirmation-main','.register-app-download','.register-app-link',...(width > 600 ? ['.register-app-qr'] : [])]) {
        const box = await confirmation.locator(selector).boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width + 1, selector + ': inside viewport');
      }
      if (output) {
        await cta.evaluate(el => el.blur());
        await page.mouse.move(1,1);
        fs.mkdirSync(output, {recursive:true});
        // Dedicated component capture: omit unrelated fixed shell overlays only
        // during this screenshot; the existing shared-shell gate tests them.
        await confirmation.screenshot({path:path.join(output, 'confirmation-' + width + '.png'), style:'.site-header, .skip-link {opacity:0 !important;}'});
      }
      await page.goto(base + '/register.html');
      assert.equal(await page.locator('#register-form').isVisible(), true);
      assert.equal(await page.locator('.register-intake-note').isVisible(), true);
      assert.equal(await confirmation.isVisible(), false);
      assert.equal(errors.length, 0, errors.join('\n'));
      await page.close();
    }
    console.log('PASS: confirmation links, roster hold, image loading, touch targets and bounds at 1440/820/390/320; intake remains intact');
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
