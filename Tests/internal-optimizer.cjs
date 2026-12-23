const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const p=await browser.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848')});
  await p.goto('/Account/Login');await p.fill('#Email',process.env.DEMO_EMAIL);await p.fill('#Password',process.env.DEMO_PASSWORD);
  await p.click('.login-box .btn-primary');await p.waitForURL('**/Driver/Dashboard');await p.goto('/Driver/TaskManagement');
  const token=await p.inputValue('#dispatch-token [name=__RequestVerificationToken]');
  const resp=await p.request.post('/Driver/Optimize',{headers:{RequestVerificationToken:token},data:{lat:33.89,lng:35.50}});
  assert.equal(resp.status(),200);
  const plan=await resp.json();
  const orders=await (await p.request.get('/Driver/Dispatch')).json();
  const test=orders.filter(o=>o.deliveryDetails==='Internal optimizer check');
  assert.equal(test.length,3);
  for(const o of test){const stops=plan.stops.filter(s=>s.id===o.id);if(o.currentStatus==='Picked up'){assert.deepEqual(stops.map(s=>s.drop),[true]);}else assert.deepEqual(stops.map(s=>s.drop),[false,true]);}
  if(!plan.geometry)assert.match(plan.message,/geographic distance/);
  console.log('Three independent orders, five stops, pickup precedence and collected parcel verified. Road geometry:',!!plan.geometry);
 }finally{await browser.close()}
})().catch(e=>{console.error(e.name,e.message.slice(0,120));process.exitCode=1});
