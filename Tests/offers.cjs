const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const baseURL=(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848');
  async function login(email,password,role){
   const p=await browser.newPage({baseURL,permissions:['geolocation']});
   await p.goto('/Account/Login');await p.fill('#Email',email);await p.fill('#Password',password);await p.click('.login-box .btn-primary');await p.waitForURL('**/'+role+'/Dashboard');return p;
  }
  const client=await login('client@example.test',process.env.DEMO_Client,'Client');
  await client.route('**/Client/RoutePreview', route=>route.fulfill({status:503,body:'{}',contentType:'application/json'}));
  await client.goto('/Client/SelectDriver');
  assert.equal(await client.locator('#calculate,#range,#manual,#sortOffers').count(),0);

  for(const [key,latitude,longitude] of [['Pickup',33.9,35.49],['Dropoff',33.914514,35.586845]]){
   await client.context().setGeolocation({latitude,longitude});
   await client.click('[data-stop='+key+'] .pin-mode');await client.click('.locate');
   await client.waitForFunction(k=>document.querySelector('#'+k+'Latitude').value,key);
  }
  await client.getByText('Route estimate unavailable. You can still request a driver.').waitFor();
  await client.fill('#DeliveryDetails','Driver offer workflow test');
  await client.click('#book');await client.waitForURL('**/Client/TrackOrder');
  const order=client.locator('.order').filter({hasText:'Driver offer workflow test'}).first();
  const id=Number(await order.getAttribute('data-order-id'));
  console.log('Request created',id);
  assert.match(await order.innerText(),/Searching for a driver/);
  const [a,b]=await Promise.all(JSON.parse(process.env.DRIVER_TEST_ACCOUNTS).map(x=>login(...x,'Driver')));
  for(const p of [a,b]){await p.goto('/Driver/TaskManagement');await p.locator('#dispatch-map').waitFor();}
  async function post(p,action,form){return p.request.post('/Driver/'+action,{headers:{RequestVerificationToken:await p.inputValue('#dispatch-token [name=__RequestVerificationToken]')},form})}
  const nearby=await a.request.post('/Driver/Nearby',{headers:{RequestVerificationToken:await a.inputValue('#dispatch-token [name=__RequestVerificationToken]')},data:{lat:33.90001,lng:35.49001}});
  assert(nearby.ok());assert((await nearby.json()).some(o=>o.id===id));
  const repeated=await a.request.post("/Driver/Nearby",{headers:{RequestVerificationToken:await a.inputValue("#dispatch-token [name=__RequestVerificationToken]")},data:{lat:33.90001,lng:35.49001}});assert(!(await repeated.json()).some(o=>o.id===id));
  for(const p of [a,b])assert((await (await p.request.get('/Driver/Dispatch')).json()).some(o=>o.id===id));
  assert.equal((await client.request.get('/Driver/Dispatch')).status(),403);
  const race=await Promise.all([a,b].map(p=>post(p,'AcceptRequest',{id})));
  assert.deepEqual(race.map(r=>r.status()).sort(),[200,409]);
  const winner=race[0].ok()?a:b,loser=winner===a?b:a;
  assert.equal((await post(winner,'UpdateTaskStatus',{id,status:'Heading to pickup'})).status(),400);
  assert((await post(winner,'ProposePrice',{id,price:9.25,eta:15})).ok());
  await order.getByText('Driver offer · $9.25').waitFor();
  await order.getByRole('button',{name:'Decline offer'}).click();await order.getByText('Searching for a driver').waitFor();
  assert((await post(loser,'AcceptRequest',{id})).ok());
  assert((await post(loser,'ProposePrice',{id,price:12.5,eta:20})).ok());
  await order.getByText('Driver offer · $12.50').waitFor();
  await order.getByRole('button',{name:'Confirm $12.50'}).click();
  await order.getByText('Confirmed',{exact:true}).waitFor();assert.match(await order.innerText(),/\$12\.50/);
  assert.equal((await post(loser,'ProposePrice',{id,price:20,eta:5})).status(),409);
  assert.equal((await post(loser,'UpdateTaskStatus',{id,status:'Delivered'})).status(),400);
  for(const status of ['Heading to pickup','Arrived at pickup','Picked up','Out for delivery','Arrived at destination']){
   const r=await post(loser,'UpdateTaskStatus',{id,status});assert(r.ok());
  }
  assert.equal((await winner.request.get('/Desk/TrackingRoute/'+id)).status(),404);
  await client.route('**/Client/RoutePreview', route=>route.fulfill({status:503,body:'{}',contentType:'application/json'}));
  await client.goto('/Client/SelectDriver');
  for(const [key,latitude,longitude] of [['Pickup',33.901,35.49],['Dropoff',33.915,35.586845]]){
   await client.context().setGeolocation({latitude,longitude});await client.click('[data-stop='+key+'] .pin-mode');await client.click('.locate');
   await client.waitForFunction(k=>document.querySelector('#'+k+'Latitude').value,key);
  }
  await client.fill('#DeliveryDetails','Driver offer workflow test');await client.click('#book');await client.waitForURL('**/Client/TrackOrder');
  const secondId=Number(await client.locator('.order').filter({hasText:'Driver offer workflow test'}).first().getAttribute('data-order-id'));
  assert.notEqual(secondId,id);
  assert((await post(loser,'AcceptRequest',{id:secondId})).ok());
  const two=await (await loser.request.get('/Driver/Dispatch')).json();
  assert(two.some(o=>o.id===id)&&two.some(o=>o.id===secondId));
  console.log('Driver manages multiple independent deliveries');
  if(process.env.DEMO_Admin){
   const admin=await browser.newPage({baseURL});await admin.goto('/Account/Login');await admin.fill('#Email','admin@example.test');await admin.fill('#Password',process.env.DEMO_Admin);await admin.click('.login-box .btn-primary');await admin.waitForURL('**/Admin/Dashboards');await admin.getByRole('heading',{name:'Recent delivery activity'}).waitFor();assert.match(await admin.innerText('main'),/Arrived at destination/);
  }
  console.log('Booking despite missing Google credentials, nearby candidate, simultaneous reservation, rejected offer, confirmation, locked price and arrival transitions passed');
  
 }finally{await browser.close()}
})().catch(e=>{console.error(e.name,e.message.slice(0,200));process.exitCode=1});




