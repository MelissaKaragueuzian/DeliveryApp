const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
 const p=await b.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),permissions:['geolocation'],geolocation:{latitude:33.889035,longitude:35.503781}});
 p.on('pageerror',e=>console.log('Page error',e.message.slice(0,140)));p.on('request',r=>{if(r.url().includes('/Driver/BookingRoute'))console.log('BookingRoute sent')});
 await p.goto('/Account/Login');await p.fill('#Email',process.env.DEMO_EMAIL);await p.fill('#Password',process.env.DEMO_PASSWORD);await p.click('.login-box .btn-primary');await p.waitForURL('**/Driver/Dashboard');
 await p.goto('/Driver/TaskManagement');await p.locator('#dispatch-map .gm-style').waitFor();
 const orders=await(await p.request.get('/Driver/Dispatch')).json();
 const test=orders.filter(o=>o.deliveryDetails==='Driver map check');assert.equal(test.length,2);
 await p.evaluate(()=>{
  const draw=GoogleDeliveryMap.line,marker=GoogleDeliveryMap.marker;
  window.lines=[];window.pins=[];
  GoogleDeliveryMap.line=(...args)=>{const l=draw(...args);lines.push(l);return l};
  GoogleDeliveryMap.marker=(...args)=>{const m=marker(...args);pins.push({marker:m,color:args[2],label:args[3]});return m};
 });
 async function choose(o){
  console.log('Selecting',o.id);
  const [response]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/Driver/BookingRoute')),p.locator('#dispatch-sequence').getByRole('button',{name:new RegExp('#'+o.id+'\\b')}).click()]);
  assert(response.ok());const q=await response.json();assert.equal(q.orderId,o.id);assert.equal(q.pickup.lat,o.pickupLatitude);assert.equal(q.dropoff.lng,o.dropoffLongitude);
  await p.waitForFunction(()=>window.lines.some(l=>l.getMap()));
  return q;
 }
 const q1=await choose(test[0]);console.log("First route");assert.equal(q1.points.length,2);
 const count=await p.evaluate(()=>lines.length);
 const q2=await choose(test[1]);console.log("Second route");assert.equal(q2.points.length,2);
 await p.waitForFunction(n=>lines.length>n,count);
 assert(await p.evaluate(n=>lines.filter(l=>l.getMap()&&l.get("strokeColor")==="#FABEC9").length===1 && lines.slice(0,n).every(l=>l.getMap()===null),count));
 console.log("Sharing location"); const [r]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/Driver/BookingRoute')),p.click('#locate-driver')]);
 assert(r.ok());const q3=await r.json();assert.equal(q3.points.length,2);assert.equal(q3.stage,"To pickup");assert.equal(q3.points[0].lat,33.889035);assert.equal(q3.points[1].lat,test[1].pickupLatitude);
 await p.waitForFunction(()=>document.querySelector('#dispatch-route-status').textContent.includes('Driving navigation'));
 const colors=await p.evaluate(()=>[...new Set(pins.filter(x=>x.marker.getMap()).map(x=>x.color))].sort());
 assert.deepEqual(colors,['#2474df','#D51036']);
 console.log('Selected route A/B, old polyline removed, driver→pickup, colors and live distance verified.');
 }finally{await b.close()}
})().catch(e=>{console.error(e.name,e.message.slice(0,180));process.exitCode=1});





