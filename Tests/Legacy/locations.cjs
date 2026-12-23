// Local demo database only. The synthetic cash order is canceled after verification.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const points=[
 ['Fanar',33.878385,35.576185,'Metn','Mount Lebanon'],
 ['Antelias',33.914514,35.586845,'Metn','Mount Lebanon'],
 ['Beirut',33.889035,35.503781,'Beirut','Beirut'],
 ['Jounieh',33.978558,35.635702,'Keserwan','Mount Lebanon'],
 ['Byblos',34.123585,35.651501,'Jbeil','Mount Lebanon'],
 ['Tripoli',34.437232,35.836809,'Tripoli','North'],
 ['Zahle',33.847125,35.904803,'Zahle','Bekaa'],
 ['Saida',33.582357,35.388326,'Saida','South']
];
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try {
  const p=await browser.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),permissions:['geolocation']});
  p.setDefaultTimeout(30000);
  p.on('dialog',x=>x.accept());
  const modes=[];
  p.on('request',r=>{if(r.url().endsWith('/Client/Quote')) modes.push(r.postDataJSON().mode)});
  await p.goto('/');
  await p.fill('#Email','client@example.test');
  await p.fill('#Password',process.env.DEMO_Client);
  await p.locator('form .btn-primary').click();
  await p.waitForURL('**/Client/Dashboard');
  if (process.env.CHECK_OFFERS) {
    await p.goto('/Client/BrowseDrivers');
    assert.equal(await p.locator('tbody tr').filter({hasText:'Rami Demo'}).count(),1);
    assert(!/Zone \d+/.test(await p.innerText('tbody')));
    console.log('Marketplace has one Rami Demo and no test zones');
  }
  await p.goto('/Client/SelectDriver');
  const token=await p.inputValue('#booking [name=__RequestVerificationToken]');
  const post=(path,data)=>p.request.post('/Client/'+path,{headers:{RequestVerificationToken:token},data});
  for (const [city,lat,lng,district,governorate] of points) {
    const a=await (await post('Locate',{lat,lng})).json();
    assert.deepEqual([a.city,a.district,a.governorate,a.country],[city,district,governorate,'Lebanon']);
    console.log(city,district,governorate);
  }
  assert.equal((await post('Locate',{lat:33.8,lng:35.1})).status(),400);
  for(const [i,stop] of ['Pickup','Dropoff'].entries()){
    const [city,latitude,longitude]=points[i];
    await p.context().setGeolocation({latitude,longitude});
    await p.click('[data-stop="'+stop+'"] .pin-mode');
    await p.click('.locate');
    await p.locator('[data-stop="'+stop+'"] .pin-coords').filter({hasText:city}).waitFor();
    assert.match(await p.innerText('[data-stop="'+stop+'"] .pin-coords'),/Metn.*Mount Lebanon/s);
  }
  const response=async selector=>{
    const [r]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/Client/Quote')),p.click(selector)]);
    if (!r.ok()) throw Error(await r.text());
    return r.json();
  };
  await p.fill('#Scheduled',new Date(Date.now()+3*86400000).toISOString().slice(0,16));
  const q=await response('#calculate');
  assert.deepEqual(modes,['compare']);
  assert(!q.id && !q.recommended && !await p.inputValue('#DriverId'));
  assert.equal(await p.innerText('#fee'),'—');
  assert(q.offers.every(o=>o.areas.includes('Mount Lebanon')||o.areas.includes('Metn')));
  console.log('Manual default',q.km,q.minutes,q.offers.length);
  const fixed=q.offers.find(o=>o.areas.includes('Jounieh') && o.name==='Rami Demo');
  const km=q.offers.find(o=>o.pricingModel==='perKm');
  assert(fixed);
  assert.equal(q.offers.filter(o=>o.name==='Rami Demo').length,1);
  assert(!q.offers.some(o=>/Zone \d+/.test(o.areas)));
  const choose=id=>response('#offers article[data-id="'+id+'"] button');
  if (km) {
    await choose(km.driverId);
    await p.waitForSelector('#book:enabled');
    assert.equal(await p.innerText('#fee'),'$'+(Math.round(q.km*100*km.rate)/100).toFixed(2));
  }
  const rec=await response('#find');
  assert(rec.recommended && !rec.id);
  await p.getByText('Confirm recommendation',{exact:true}).waitFor();
  assert.equal(await p.inputValue('#DriverId'),'');
  await choose(rec.recommended);
  await p.waitForSelector('#book:enabled');
  assert.equal(+await p.inputValue('#DriverId'),rec.recommended);
  await p.click('#manual');
  assert(!await p.inputValue('#QuoteId'));
  await choose(fixed.driverId);
  await p.waitForSelector('#book:enabled');
  assert.equal(await p.innerText('#fee'),'$'+fixed.rate.toFixed(2));
  console.log('Per km',km?.amount,'fixed',fixed.amount,modes);
  if (process.env.CHECK_OFFERS) {
    assert.equal(await p.locator('#offers article').filter({hasText:'Rami Demo'}).count(),1);
    console.log('Driver cards and recommendation verified without placing an order');
    return;
  }
  const details='Boundary demo '+Date.now();
  await p.fill('#DeliveryDetails',details);
  const form=await p.locator('#booking').evaluate(f=>Object.fromEntries(new FormData(f)));
  form.Amount='0.01';
  const create=()=>p.request.post('/Client/Create',{form,maxRedirects:0});
  const statuses=await Promise.all([create(),create()]);
  assert.deepEqual(statuses.map(r=>r.status()).sort(),[200,302]);
  await p.goto('/Client/TrackOrder');
  const order=p.locator('.order').filter({hasText:details});
  assert.equal(await order.count(),1);
  assert((await order.innerText()).includes('$'+fixed.amount.toFixed(2)));
  const id=(await order.locator('a[href*="Conversation"]').getAttribute('href')).split('/').pop();
  await order.getByText('Cancel delivery').click();
  await p.locator('.order[data-state=Canceled]').filter({hasText:details}).waitFor();
  console.log('One cash order, tampered fee ignored, canceled',id,'expected driver',fixed.driverId);
 }finally{await browser.close()}
})().catch(e=>{console.error(e.stack.slice(0,500));process.exitCode=1});

