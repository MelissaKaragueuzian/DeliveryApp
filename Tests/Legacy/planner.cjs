const { artifactPath } = require('../support.cjs');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try {
  const p=await browser.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),permissions:['geolocation'],
    geolocation:{latitude:33.889035,longitude:35.503781},viewport:{width:1400,height:940}});
  await p.goto('/');
  await p.fill('#Email','client@example.test');
  await p.fill('#Password',process.env.DEMO_Client);
  await p.locator('form .btn-primary').click();
  await p.waitForURL('**/Client/Dashboard');
  let release,started;
  const slow=new Promise(r=>release=r), ready=new Promise(r=>started=r);
  await p.route('**/Client/Street',async route=>{
    const stale=route.request().postDataJSON().lat===33.889035;
    if(stale){started();await slow}
    await route.fulfill({json:{street:stale?'Old street':'New street'}});
  });
  await p.goto('/Client/SelectDriver');
  assert.equal(await p.getByText('Select a location.',{exact:true}).count(),2);
  assert.equal(await p.getByText('Select your pickup and drop-off locations.',{exact:true}).count(),1);
  assert.equal(await p.getAttribute('#manual','aria-pressed'),'true');
  assert(await p.isDisabled('#find'));
  const stop=key=>p.locator('[data-stop='+key+'] .pin-coords');
  await p.click('.locate');
  await Promise.race([ready,p.waitForTimeout(5000).then(()=>{throw Error('Street request missing')})]);
  for(const [key,latitude,longitude] of [['Pickup',33.878385,35.576185],['Dropoff',33.914514,35.586845]]){
    await p.context().setGeolocation({latitude,longitude});
    await p.click('[data-stop='+key+'] .pin-mode');
    await p.click('.locate');
    await stop(key).filter({hasText:'New street'}).waitFor();
  }
  const returned=p.waitForResponse(r=>r.url().endsWith('/Client/Street'));
  release();await returned;await p.waitForTimeout(450);
  assert.equal(await p.inputValue('#Pickup'),'Fanar');
  assert.equal(await p.inputValue('#Dropoff'),'Antelias');
  for(const k of ['Pickup','Dropoff']){
    assert.match(await stop(k).innerText(),/New street.*Metn.*Mount Lebanon/);
    assert.equal(await p.locator('[data-stop='+k+'] details small').isVisible(),false);
  }
  assert.equal(await p.locator('#booking a[href*="copyright"]').count(),1);
  assert.equal(await p.locator('#booking a[href*="fixthemap"]').count(),1);
  assert.equal(await p.locator('#DriverId').inputValue(),'');
  if(process.env.CAPTURE) await p.locator('.planner').screenshot({path:artifactPath('planner.png')});
  if(await p.locator('#saved option').count()>1){
    await p.click('[data-stop=Pickup] .pin-mode');
    await p.selectOption('#saved',{index:1});
    await stop('Pickup').filter({hasText:'Lebanon'}).waitFor();
    assert(!/\d{2}\.\d{4}/.test(await p.inputValue('#Pickup')));
    console.log('Saved stop resolved');
  }
  await p.setViewportSize({width:390,height:844});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.goto('/Home/Privacy#maps');
  await p.locator('#maps').waitFor();
  console.log('Short copy, manual default, out-of-order street responses, mobile, attribution and privacy passed');
 } finally {await browser.close()}
})().catch(e=>{console.error(e.stack.slice(0,350));process.exitCode=1});


