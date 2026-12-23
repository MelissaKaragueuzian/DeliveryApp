const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const point=p=>({lat:p.lat,lng:p.lng});
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const p=await browser.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),permissions:['geolocation']});
  await p.goto('/Account/Login');await p.fill('#Email','client@example.test');await p.fill('#Password',process.env.DEMO_Client);await p.click('.login-box .btn-primary');await p.waitForURL('**/Client/Dashboard');
  await p.goto('/Client/SelectDriver');await p.locator('#route-map .gm-style').waitFor();
  await p.evaluate(()=>{
   const original=GoogleDeliveryMap.marker, draw=GoogleDeliveryMap.line;
   window.testMarkers={};window.testLines=[];
   GoogleDeliveryMap.marker=(...args)=>{const m=original(...args);window.testMarkers[args[3]]=m;return m};
   GoogleDeliveryMap.line=(...args)=>{const line=draw(...args);window.testLines.push(line);return line};
  });
  async function set(key,lat,lng){
   await p.context().setGeolocation({latitude:lat,longitude:lng});await p.click('[data-stop='+key+'] .pin-mode');await p.click('.locate');
   await p.waitForFunction(([k,v])=>Number(document.querySelector('#'+k+'Latitude').value)===v,[key,lat]);
  }
  async function response(action){
   const [r]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/Client/RoutePreview')),action()]);
   assert(r.ok(), 'Route HTTP '+r.status());const q=await r.json();return {q,body:r.request().postDataJSON()};
  }
  await set('Pickup',33.90003,35.48238);
  let result=await response(()=>set('Dropoff',33.89680,35.50670));
  assert.deepEqual(point(result.q.start.requested),result.body.pickup);assert.deepEqual(point(result.q.end.requested),result.body.dropoff);
  await p.waitForFunction(()=>window.testLines.length>0);
  assert(await p.evaluate(()=>window.testLines[0].getPath().getLength()>2));
  console.log('Initial exact endpoints',result.q.start.offsetMeters,result.q.end.offsetMeters,'m; geometry vertices',result.q.geometry.coordinates.length);
  const oldCount=await p.evaluate(()=>window.testLines.length);
  const moved={lat:33.889035,lng:35.503781};
  result=await response(()=>p.evaluate(point=>{
    const marker=window.testMarkers.B;
    google.maps.event.trigger(marker,'dragstart');marker.setPosition(point);
    google.maps.event.trigger(marker,'dragend',{latLng:new google.maps.LatLng(point)});
  },moved));
  assert.deepEqual(result.body.dropoff,moved);
  assert.deepEqual(point(result.q.end.requested),moved);
  await p.waitForFunction(count=>window.testLines.length>count,oldCount);
  assert(await p.evaluate(n=>window.testLines.slice(0,n).every(line=>line.getMap()===null)&&window.testLines.filter(line=>line.getMap()&&line.get("strokeColor")==="#FABEC9").length===1,oldCount));
  assert.match(await p.innerText('#km'),/ km/);
  console.log('Marker drag recalculated exact coordinates; old line removed.');
  const offroad=await response(()=>set('Pickup',34.131131,36.037841));
  assert.deepEqual(point(offroad.q.start.requested),{lat:34.131131,lng:36.037841});
  await p.waitForFunction(()=>!document.querySelector('#route-feedback').textContent.includes('Calculating'));
  if(offroad.q.start.offsetMeters>25)assert.match(await p.innerText('#route-feedback'),/Pickup A: nearest drivable point/);
  console.log('Road access offset',offroad.q.start.offsetMeters,'m; warning checked');
  assert(await p.locator('#book').isEnabled());
  await p.route('**/Client/RoutePreview',r=>r.fulfill({json:offroad.q}),{times:1});
  await set('Dropoff',33.90003,35.48238);
  await p.getByText('The route does not match your selected locations. Please recalculate.').waitFor();
  assert(await p.evaluate(()=>window.testLines.every(line=>line.getMap()===null)));
  assert.equal(await p.innerText('#km'),'—');
  await p.route('**/Client/RoutePreview',r=>r.fulfill({status:429,body:'Quota reached'}),{times:1});
  await set('Dropoff',33.89680,35.50670);
  await p.getByText('Today’s Google Maps quota is exhausted. You can still request a driver.').waitFor();
  assert.equal(await p.innerText('#km'),'—');
  assert(await p.locator('#book').isEnabled());
  console.log('Mismatched route and quota failure rejected without stale geometry');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.name,e.message.slice(0,200));process.exitCode=1});





