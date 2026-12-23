const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const p=await browser.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),permissions:['geolocation']});
 await p.goto('/');
 await p.fill('#Email','client@example.test');
 await p.fill('#Password',process.env.DEMO_Client);
 await p.locator('form .btn-primary').click();
 await p.waitForURL('**/Client/Dashboard');
 await p.goto('/Client/SelectDriver');
 await p.route('**/Client/Street',r=>r.fulfill({json:{street:''}}));
 for(const [key,latitude,longitude] of [['Pickup',34.131131,36.037841],['Dropoff',33.660485,35.741953]]){
   await p.context().setGeolocation({latitude,longitude});
   await p.click('[data-stop='+key+'] .pin-mode');
   await p.click('.locate');
   await p.locator('[data-stop='+key+'] .pin-coords').filter({hasText:'Lebanon'}).waitFor();
   console.log(await p.inputValue('#'+key));
 }
 async function route(button){
   const [r]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/Client/Quote')),p.click(button)]);
   if(!r.ok())throw Error(await r.text());
   const q=await r.json();
   console.log(q.km,q.minutes,q.suggestions || q.offers.length);
   assert(await p.isDisabled('#book'));
   return q;
 }
 let q=await route('#calculate');
 if(q.suggestions)q=await route('#road-options button');
 assert.equal(q.offers.length,0);
 assert(await p.isDisabled('#book'));
 assert.match(await p.innerText('#route-feedback'),/No available driver/);
 const road=q;
 await p.context().setGeolocation({latitude:34.136,longitude:36.037841});
 await p.click('[data-stop=Pickup] .pin-mode');
 await p.click('.locate');
 await p.waitForSelector('#calculate:enabled');
 await p.route('**/Client/Quote',r=>r.fulfill({json:{
   geometry:road.geometry,km:road.km,minutes:road.minutes,
   suggestions:{pickup:{point:{lat:34.131131,lng:36.037841},meters:540,city:'Yammouneh'}}
 }}),{times:1});
 await route('#calculate');
 await p.waitForSelector('#road-options button');
 assert.match(await p.innerText('#road-options'),/540 m/);
 assert.equal(await p.inputValue('#QuoteId'),'');
 const updated=await route('#road-options button');
 assert.equal(updated.km,road.km);
 assert.equal(await p.locator('#road-options').count(),0);
 console.log('Simulated road suggestion and real route recalculation passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,180));process.exitCode=1});

