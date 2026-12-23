const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
 const p=await browser.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),permissions:['geolocation']});
 await p.goto('/Account/Login');await p.fill('#Email','client@example.test');await p.fill('#Password',process.env.DEMO_Client);await p.click('.login-box .btn-primary');await p.waitForURL('**/Client/Dashboard');
 await p.goto('/Client/SelectDriver');await p.locator('#route-map .gm-style').waitFor();
 const token=await p.inputValue('#booking [name=__RequestVerificationToken]');
 const send=(a,b)=>p.request.post('/Client/RoutePreview',{headers:{RequestVerificationToken:token},data:{pickup:{lat:a[0],lng:a[1]},dropoff:{lat:b[0],lng:b[1]}}});
 const pairs=[
 ['Beirut urban',[33.90003,35.48238],[33.8968,35.5067]],
 ['Tripoli to Byblos',[34.437232,35.836809],[34.123585,35.651501]],
 ['Fanar to Antelias',[33.878385,35.576185],[33.914514,35.586845]],
 ['Zahle to Saida',[33.847125,35.904803],[33.582357,35.388326]],
 ['Yammouneh to Kafraiya',[34.131131,36.037841],[33.660485,35.741953]]
 ];
 for(const [name,a,b] of pairs){
  const r=await send(a,b);assert(r.ok(),name+' HTTP '+r.status());
  const q=await r.json();assert(q.geometry.coordinates.length>1&&q.km>0&&q.minutes>0);
  assert.equal(q.start.requested.lat,a[0]);assert.equal(q.start.requested.lng,a[1]);assert.equal(q.end.requested.lat,b[0]);assert.equal(q.end.requested.lng,b[1]);
  console.log(name,q.km+' km',q.minutes+' min',q.alternatives.length+' alternatives','access offsets',q.start.offsetMeters,q.end.offsetMeters);
 }
 assert.equal((await send([33.8,35.1],[33.9,35.49])).status(),400);
 assert.equal((await send([33.9,35.49],[33.9,35.49])).status(),400);
 console.log('Invalid and identical pins rejected');
 // Live screen verification with the remote pair; the real route is visible and the original pins stay unchanged.
 for(const [key,latitude,longitude] of [['Pickup',34.131131,36.037841],['Dropoff',33.660485,35.741953]]){
  await p.context().setGeolocation({latitude,longitude});await p.click('[data-stop='+key+'] .pin-mode');await p.click('.locate');await p.waitForFunction(k=>document.querySelector('#'+k+'Latitude').value,key);
 }
 await p.waitForFunction(()=>document.querySelector('#km').textContent.includes('km'));
 assert.equal(+await p.inputValue('#PickupLatitude'),34.131131);
 assert.equal(+await p.inputValue('#DropoffLongitude'),35.741953);
 console.log('Remote route shown on booking page',await p.innerText('#km'),await p.innerText('#duration'));
 }finally{await browser.close()}
})().catch(e=>{console.error(e.name,e.message.slice(0,160));process.exitCode=1});
