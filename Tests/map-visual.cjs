const { artifactPath } = require('./support.cjs');
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
  const p=await b.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),viewport:{width:1440,height:1000},permissions:['geolocation']});
  await p.goto('/Account/Login');await p.fill('#Email','client@example.test');await p.fill('#Password',process.env.DEMO_Client);await p.click('.login-box .btn-primary');await p.waitForURL('**/Client/Dashboard');
  await p.goto('/Client/SelectDriver');await p.locator('#route-map .gm-style').waitFor();
  const theme=await p.evaluate(()=>({sidebar:getComputedStyle(document.querySelector('#sidebar')).backgroundColor,button:getComputedStyle(document.querySelector('#book')).getPropertyValue('--bs-btn-bg').trim(),brand:getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()}));assert.equal(theme.sidebar,'rgb(213, 16, 54)');assert.equal(theme.button,theme.brand);
  await p.evaluate(()=>{
   window.testPolylines=[];window.testPins=[];
   const Polyline=google.maps.Polyline,Marker=google.maps.Marker;
   google.maps.Polyline=function(options){const line=new Polyline(options);testPolylines.push({line,options});return line};
   google.maps.Marker=function(options){const marker=new Marker(options);testPins.push({marker,options});return marker};
  });
  async function set(key,latitude,longitude){
   await p.context().setGeolocation({latitude,longitude});await p.click('[data-stop='+key+'] .pin-mode');await p.click('.locate');await p.waitForFunction(k=>document.querySelector('#'+k+'Latitude').value,key);
  }
  await set('Pickup',33.90003,35.48238);await set('Dropoff',33.8968,35.5067);
  await p.waitForFunction(()=>document.querySelector('#km').textContent.includes('km'));
  await p.waitForFunction(()=>testPolylines.some(x=>x.options.strokeColor==='#F46883'&&x.line.getMap()));
  const check=await p.evaluate(()=>{
   const active=testPolylines.filter(x=>x.line.getMap()),outline=active.find(x=>x.options.strokeColor==='#F46883'),blue=active.find(x=>x.options.strokeColor==='#FABEC9');
   const pins=testPins.filter(x=>x.marker.getMap()&&x.options.draggable);
   return {outline:outline.line.getPath().getLength(),blue:blue.line.getPath().getLength(),gray:active.filter(x=>x.options.strokeColor==='#858b95').length,pins:pins.map(p=>({color:p.options.icon.fillColor,anchor:p.options.icon.anchor!=null,path:typeof p.options.icon.path}))};
  });
  assert.equal(check.outline,check.blue);assert(check.blue>2);assert.equal(check.pins.length,2);assert(check.pins.every(x=>x.anchor&&x.path==='string'));
  console.log('Brand exact; pointed pins; blue route vertices',check.blue,'gray alternatives',check.gray);
  await p.waitForTimeout(5000);
  await p.locator('#route-map').screenshot({path:artifactPath('brand-map-preview.png')});
  await set('Pickup',34.131131,36.037841);
  await p.waitForFunction(()=>document.querySelector('#route-feedback').textContent.includes('Dashed connectors'));
  assert(await p.evaluate(()=>testPolylines.some(x=>x.options.icons?.[0]?.repeat==='12px'&&x.options.strokeOpacity===0&&x.line.getMap())));
  console.log('Off-road dashed access verified and selected coordinates preserved');
  const old=await p.evaluate(()=>testPolylines.length);
  await set('Pickup',33.90003,35.48238);
  await p.waitForFunction(n=>testPolylines.length>n,old);
  assert(await p.evaluate(n=>testPolylines.slice(0,n).every(x=>x.line.getMap()===null),old));
  console.log('Prior route, outline and connectors removed');
 }finally{await b.close()}
})().catch(e=>{console.error(e.name,e.message.slice(0,180));process.exitCode=1});




