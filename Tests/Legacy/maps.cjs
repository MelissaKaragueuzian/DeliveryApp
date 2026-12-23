const { artifactPath } = require('../support.cjs');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const baseURL=(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try {
  const page=await browser.newPage({baseURL,viewport:{width:1440,height:1000},
   geolocation:{latitude:33.8968,longitude:35.5067},permissions:['geolocation']});
  page.setDefaultTimeout(12000);
  const errors=[];
  const tiles=new Set();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{
   if(r.url().includes('tile.openstreetmap.org'))tiles.add(r.status());
   if(r.status()>=400)console.log(new URL(r.url()).pathname.substring(0,30),r.status());
  });
  await page.goto('/');
  await page.fill('#Email','client@example.test');
  await page.fill('#Password',process.env.DEMO_Client);
  await page.locator('form .btn-primary').click();
  await page.waitForURL('**/Client/Dashboard');
  await page.goto('/Client/SelectDriver');
  await page.locator('#route-map.leaflet-container').waitFor();
  assert.equal(await page.locator('#Area').count(),0);
  await page.fill('#Pickup','American University of Beirut');
  await page.locator('.search').first().click();
  await page.waitForFunction(()=>document.querySelector('.places').textContent.length>0);
  const choices=page.locator('.places button');
  console.log('Search results',await choices.count(),'tiles',Array.from(tiles));
  if(await choices.count()) await choices.first().click();
  else {
    console.log(await page.locator('.places').first().innerText());
    await page.context().setGeolocation({latitude:33.8985,longitude:35.4823});
    await page.locator('.locate').click();
    await page.locator('.stop-pin.Pickup').waitFor();
    await page.context().setGeolocation({latitude:33.8968,longitude:35.5067});
  }
  await page.locator('[data-stop="Dropoff"] .pin-mode').click();
  await page.locator('.locate').click();
  await page.locator('.stop-pin.Dropoff').waitFor();
  assert.equal(await page.locator('.stop-pin').count(),2);
  await page.locator('#calculate').click();
  await page.waitForFunction(()=>!document.querySelector('#calculate').disabled);
  assert(await page.locator('#book').isDisabled());
  await page.locator('#offers button').first().click();
  await page.waitForSelector('#book:enabled');
  const summary=await page.locator('.route-summary').innerText();
  console.log(summary);
  if(await page.locator('#book').isDisabled()) console.log(await page.locator('#route-feedback').innerText());
  await page.waitForTimeout(1000);
  await page.waitForFunction(()=>document.querySelectorAll('.leaflet-tile-loaded').length>0 &&
    [...document.querySelectorAll('.leaflet-tile')].every(t=>t.complete && t.naturalWidth>0),null,{timeout:25000});
  await page.waitForTimeout(600);
  console.log('tiles',Array.from(tiles),'errors',errors);
  if(process.env.CAPTURE) await page.screenshot({path:artifactPath('map-check.png'),fullPage:true});
  assert(await page.locator('#book').isEnabled());
  assert(await page.locator('.leaflet-overlay-pane path').count()>0);
  const edited=await page.request.post('/Client/Create',{form:{
    __RequestVerificationToken:await page.locator('[name=__RequestVerificationToken]').first().inputValue(),
    DriverId:await page.inputValue('#DriverId'), Pickup:'Changed destination', Dropoff:'Elsewhere', Method:'Cash',
    DeliveryDetails:'Negative test',QuoteId:await page.locator('#QuoteId').inputValue()
  },maxRedirects:0});
  assert.equal(edited.status(),200);
  assert((await edited.text()).includes('route expired or changed'));
  const pin=page.locator('.stop-pin.Dropoff');
  const oldCoords=await page.textContent('[data-stop=Dropoff] .location-details small');
  await pin.scrollIntoViewIfNeeded();
  const pos=await pin.boundingBox();
  await page.mouse.move(pos.x+17,pos.y+17);
  await page.mouse.down();
  await page.mouse.move(pos.x+35,pos.y+40,{steps:6});
  await page.mouse.up();
  assert(await page.locator('#book').isDisabled());
  assert.equal(await page.locator('#QuoteId').inputValue(),'');
  await page.waitForFunction(()=>document.querySelector('#Dropoff').value.length>0);
  assert.notEqual(await page.textContent('[data-stop=Dropoff] .location-details small'),oldCoords);
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('[data-stop="Pickup"] .pin-mode').click();
  await page.locator('#route-map').click({position:{x:125,y:135}});
  await page.waitForFunction(()=>document.querySelector('#Pickup').value.length>0);
  assert.doesNotMatch(await page.inputValue('#Pickup'),/\d{2}\.\d{4}/);
  assert.equal(await page.locator('#booking a[href*="/copyright"]').count(),1);
  assert(await page.locator('.map-disclosure').isVisible());
  await page.context().clearPermissions();
  await page.locator('.locate').click();
  await page.getByText('Location unavailable.',{exact:false}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Drag invalidation, mobile and location denial passed');
 } finally { await browser.close(); }
})().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1});


