const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const p=await browser.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),permissions:['geolocation'],geolocation:{latitude:33.889035,longitude:35.503781}});
  await p.addInitScript(()=>{const watch=navigator.geolocation.watchPosition.bind(navigator.geolocation);navigator.geolocation.watchPosition=(success,error,options)=>{window.testNavigationGps=success;return watch(success,error,options)}});
  p.on('pageerror',e=>console.log('Page error',e.message.slice(0,140)));
  await p.goto('/Account/Login');await p.fill('#Email',process.env.DEMO_EMAIL);await p.fill('#Password',process.env.DEMO_PASSWORD);await p.click('.login-box .btn-primary');await p.waitForURL('**/Driver/Dashboard');
  await p.goto('/Driver/TaskManagement');await p.locator('#dispatch-map .gm-style').waitFor();
  const orders=await(await p.request.get('/Driver/Dispatch')).json();
  const o=orders.find(x=>x.deliveryDetails==='Navigation workflow check');assert(o);
  const token=await p.inputValue('#dispatch-token [name=__RequestVerificationToken]');
  async function route(action){
   const [r]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/Driver/BookingRoute'),{timeout:40000}),action()]);
   assert(r.ok(),'route HTTP '+r.status()+' '+(r.ok()?'':await r.text()).slice(0,80));return r.json();
  }
  const preview=await route(()=>p.locator('#dispatch-sequence').getByRole('button',{name:new RegExp('#'+o.id+'\\b')}).click());assert.equal(preview.stage,'Preview');
  const first=await route(()=>p.click('#locate-driver'));
  assert.equal(first.stage,'To pickup');assert.equal(first.points.length,2);assert.equal(first.points[1].lat,o.pickupLatitude);
  assert(first.road.steps.length>0);
  await p.getByText('To pickup',{exact:true}).waitFor();
  await p.waitForFunction(()=>document.querySelector('#navigation-metrics').textContent.includes('remaining'));
  console.log('Traffic-aware approach, route instructions and '+first.alternatives.length+' alternative(s)');
  const before=await p.innerText('#navigation-metrics');console.log('Before',before);
  const [lng,lat]=first.road.geometry.coordinates[Math.floor(first.road.geometry.coordinates.length*.6)];
  await p.evaluate(([latitude,longitude])=>window.testNavigationGps({coords:{latitude,longitude,accuracy:5}}),[lat,lng]);
  await p.waitForFunction(v=>document.querySelector('#navigation-metrics').textContent!==v,before);
  console.log('Remaining distance/time updated along road');
  const reroute=await route(()=>p.evaluate(()=>window.testNavigationGps({coords:{latitude:33.878385,longitude:35.576185,accuracy:5}})));
  assert.equal(reroute.stage,'To pickup');assert.equal(reroute.points[0].lat,33.878385);
  console.log('Deviation rerouted from latest GPS coordinate');
  for(const status of ['Heading to pickup','Arrived at pickup']){
   const r=await p.request.post('/Driver/UpdateTaskStatus',{headers:{RequestVerificationToken:token},form:{id:o.id,status}});assert(r.ok());
  }
  const delivery=await route(async()=>{const r=await p.request.post('/Driver/UpdateTaskStatus',{headers:{RequestVerificationToken:token},form:{id:o.id,status:'Picked up'}});assert(r.ok());});
  if(delivery.stage!=='To destination'){await p.waitForFunction(()=>document.querySelector('#navigation-stage').textContent==='To destination');}
  else{assert.equal(delivery.points[1].lat,o.dropoffLatitude);}
  console.log('Pickup completion switched navigation to destination');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.name,e.message.slice(0,180));process.exitCode=1});


