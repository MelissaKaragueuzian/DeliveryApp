const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({channel:'chrome'});
try{
const p=await b.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),permissions:['geolocation']});
p.on('console',m=>{if(m.type()==='error' && /Google Maps JavaScript API error/.test(m.text()))console.log(m.text().match(/Google Maps JavaScript API error: [A-Za-z]+/)?.[0]||'Google Maps error')});
await p.goto('/Account/Login');await p.fill('#Email','client@example.test');await p.fill('#Password',process.env.DEMO_Client);await p.click('.login-box .btn-primary');await p.waitForURL('**/Client/Dashboard');
await p.goto('/Client/SelectDriver');await p.locator('#route-map .gm-style').waitFor({timeout:30000});console.log('Google map rendered');
const token=await p.inputValue('#booking [name=__RequestVerificationToken]');
async function post(action,data){const r=await p.request.post('/Client/'+action,{headers:{RequestVerificationToken:token},form:data});console.log(action,r.status());assert(r.ok());return r.json()}
const places=await post('Autocomplete',{query:'Martyrs Square Beirut'});assert(places.length);
const place=await post('PlaceDetails',{id:places[0].id});assert(Number.isFinite(place.point.lat));
for(const [key,latitude,longitude] of [['Pickup',33.90003,35.48238],['Dropoff',33.8968,35.5067]]){
 await p.context().setGeolocation({latitude,longitude});await p.click('[data-stop='+key+'] .pin-mode');await p.click('.locate');await p.waitForFunction(k=>document.querySelector('#'+k+'Latitude').value,key)
}
await p.waitForFunction(()=>document.querySelector('#km').textContent.includes('km'),null,{timeout:30000});
console.log('Live road estimate:',await p.innerText('#km'),await p.innerText('#duration'));
const street=await p.request.post('/Client/Street',{headers:{RequestVerificationToken:token},data:{lat:33.9,lng:35.48}});
console.log('Geocoding',street.status());assert(street.ok());
assert(await p.locator('#book').isEnabled());console.log('Booking ready');
}finally{await b.close()}
})().catch(e=>{console.error(e.name,e.message.substring(0,140));process.exitCode=1});
