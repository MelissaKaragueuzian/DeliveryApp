const { artifactPath } = require('./support.cjs');
// Run only on the prepared local demonstration database with the test credentials.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const baseURL=(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const errors=[];
  const tooling=new Set();
  try {
    async function session(role) {
      const p=await browser.newPage({baseURL,viewport:{width:1280,height:820}});
      p.setDefaultTimeout(16000);
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{
        if(m.type()!=='error') return;
        const path=new URL(m.location().url||baseURL).pathname;
        const detail=path+' '+m.text();
        if(path==='/_vs/browserLink' && m.text()==='Permissions policy violation: unload is not allowed in this document.')
          tooling.add(detail);
        else errors.push(detail);
      });
      await p.goto('/');
      await p.fill('#Email',role+'@example.test');
      await p.fill('#Password',process.env['DEMO_'+role]);
      await p.locator('form .btn-primary').click();
      await p.waitForURL('**/Dashboard*');
      return p;
    }
    for (const role of ['client','driver','admin']) {
      const p=await session(role);
      const dashboard=p.url();
      if(role==='admin' && process.env.COUNTS){
        const displayed=(await p.locator('.stats b').allTextContents()).map(v=>Number(v.replace('$','')));
        assert.deepEqual(displayed,process.env.COUNTS.trim().split(',').map(Number));
        console.log('All 8 dashboard figures match SQL');
      }
      await p.route('https://tile.openstreetmap.org/**', route=>route.fulfill({
        contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'
      }));
      const links=await p.locator('main a:visible').evaluateAll(nodes=>nodes.map(a=>a.pathname));
      for(let i=0;i<links.length;i++) {
        await p.locator('main a:visible').nth(i).click();
        assert.equal(new URL(p.url()).pathname,links[i]);
        await p.goto(dashboard);
      }
      await p.setViewportSize({width:390,height:844});
      await p.locator('#toggle').click();
      await p.waitForFunction(()=>document.body.classList.contains('menu-open'));
      await p.locator('.group-toggle').scrollIntoViewIfNeeded();
      await p.locator('.group-toggle').click();
      await p.locator('.group-toggle').click();
      await p.locator('#submenu a').first().click();
      await p.locator('main').waitFor();
      await p.locator('#sidebar').waitFor({state:'hidden'});
      assert(!await p.locator('#sidebar').isVisible());
      await p.goto(dashboard);
      await p.evaluate(()=>document.fonts.ready);
      await p.waitForTimeout(400);
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(process.env.CAPTURE==='1') await p.screenshot({path:artifactPath(role+'-phone.png'),fullPage:true});
      console.log(role,links.length,'shortcuts and mobile menu OK');
      await p.setViewportSize({width:1280,height:820});
      if(role==='driver') {
        const c=await session('client');
        const listing=async()=>{
          await c.goto('/Client/BrowseDrivers');
          return c.locator('tr').filter({hasText:'All Lebanon'}).filter({hasText:'Rami Demo'}).count();
        };
        await p.goto(dashboard);
        const recordedFees=await p.locator('.amount').innerText();
        await p.goto('/Driver/ProfileSetup');
        assert(await p.locator('#Available').isChecked());
        assert.equal(await listing(),1);
        try {
          await p.locator('#Available').uncheck();
          await p.locator('main form button').first().click();
          assert.equal(await listing(),0);
        } finally {
          await p.goto('/Driver/ProfileSetup');
          await p.locator('#Available').check();
          await p.locator('main form button').first().click();
        }
        assert.equal(await listing(),1);
        await p.goto(dashboard);
        assert.equal(await p.locator('.amount').innerText(),recordedFees);
        console.log('Availability restored, recorded driver fees verified');
      }
      if(role==='admin') {
        await p.goto('/Admin/Report');
        await p.locator('[name=startDate]').fill('2026-12-12');
        await p.locator('[name=endDate]').fill('2026-12-12');
        await p.locator('main form button').first().click();
        assert((await p.locator('main').innerText()).includes('Collected fees'));
      }
      await p.locator('#sidebar form button').click();
      assert(p.url().endsWith('/Account/Login'));
    }
    for(const warning of tooling) console.warn('Visual Studio tooling:',warning);
    assert.deepEqual([...new Set(errors)],[]);
  } finally {await browser.close();}
})().catch(error=>{console.error(error.message.slice(0,250));process.exitCode=1});





