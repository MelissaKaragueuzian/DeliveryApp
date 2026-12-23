const { artifactPath } = require('../support.cjs');
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const baseURL = (process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848');
const password = 'Qw!1' + require('node:crypto').randomUUID();
const suffix = Date.now().toString().slice(-6);
const errors=[];
const go = (p,path) => p.goto(path);
const button = (p,name) => (['Show password','Hide password','Navigation'].includes(name)
  ? p.locator('button[aria-label="'+name+'"]')
  : p.locator('button').filter({hasText:new RegExp('^'+name+'$')})).first().click();
const check = async(p,value) => assert.ok((await p.locator('body').innerText()).includes(value),value+' missing on '+p.url());
async function fill(p,values) {
  for (const [name,value] of Object.entries(values))
    await p.locator('[name="'+name+'"]').first().fill(value);
}
async function login(p,Email,Password=password) {
  await go(p,'/Account/Login');
  await fill(p,{Email,Password});
  await p.locator('#RememberMe').check();
  await button(p,'Sign in');
  assert((await p.context().cookies()).some(x=>x.name.includes('Identity.Application')&&x.expires>0));
}
async function register(p,role,Name) {
  const demo = process.env.PREPARE_DEMO && ['Maya Demo','Rami Demo'].includes(Name);
  const Email = demo ? role.toLowerCase()+'@example.test' : role+Name.split(' ')[0]+suffix+'@example.test';
  const Password = demo ? process.env['DEMO_'+role] : password;
  await go(p,'/'+role+'/Register');
  await fill(p,{Email,Password,Name,ContactInformation:'Demo contact'});
  if(role==='Driver') await fill(p,{'Vehicle.VehicleType':'Van','Vehicle.Plate':'DEMO 42','Vehicle.LicenseDetails':'Test license'});
  await button(p,'Register');
  await check(p,'Sign out');
  console.log(role,'registered',p.url());
  await button(p,'Sign out');
  await login(p,Email,Password);
  assert(p.url().endsWith('/'+role+'/Dashboard'),p.url());
  if(role==='Driver') await p.getByText('Vehicle & profile').click();
  await check(p,'Sign out');
}
async function post(p,path,data,expected,csrf=true) {
  const token=await p.locator('[name=__RequestVerificationToken]').first().inputValue();
  const response=await p.request.post(path,{form:{...data,...(csrf?{__RequestVerificationToken:token}:{})},maxRedirects:0});
  assert.equal(response.status(),expected,path);
}
async function shot(p,name) {
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.evaluate(()=>document.fonts.ready);
  await p.waitForTimeout(280);
  if(process.env.CAPTURE==='1') await p.screenshot({path:artifactPath(name+'.png'),fullPage:true});
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const page=async()=> {
      const p=await browser.newPage({baseURL,viewport:{width:1280,height:820}});
      p.setDefaultTimeout(16000);
      p.on('dialog',dlg=>dlg.accept());
      // The dedicated maps check covers live tiles. Avoid fetching them in this workflow.
      await p.route('https://tile.openstreetmap.org/**', route=>route.fulfill({
        contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>'
      }));
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{if(m.type()==='error' && !m.location().url.includes('/_vs/browserLink') && !(m.location().url.endsWith('/Client/Quote') && m.text().includes('400'))) errors.push(m.text())});
      p.on('response',r=>{if(r.status()>=500) console.log(r.status(),r.url())});
      return p;
    };
    const c=await page(),d=await page(),a=await page();
    await go(c,'/');
    await check(c,'Welcome back');
    await button(c,'Show password');
    assert.equal(await c.locator('#Password').getAttribute('type'),'text');
    await button(c,'Hide password');
    await shot(c,'home');
    await c.getByText('Sign up for free!').click();
    await c.locator('.roles a').last().click();
    await shot(c,'register');
    await c.locator('.roles a').first().click();
    await c.getByText('Sign in',{exact:true}).click();
    await register(c,'Client','Maya Demo');
    if (process.env.MOBILE_ONLY) {
      await c.setViewportSize({width:390,height:844});
      await shot(c,'browse-mobile');
      return;
    }
    await register(d,'Driver','Rami Demo');
    await login(a,'admin@example.test',process.env.DELIVERY_ADMIN_PASSWORD);
    await check(a,'Admin dashboard');
    console.log('Registration, logout and login passed');
    assert.equal((await c.request.get('/Admin/Report')).status(),403);
    assert.equal((await d.request.get('/Driver/TaskManagement')).status(),403);
    await post(c,'/Client/Create',{},400,false);
    const zone=process.env.PREPARE_DEMO?'Jounieh':'Zone '+suffix;
    const profile={Name:'Rami Demo',ContactInformation:'Demo contact',VehicleType:'Van',Plate:'DEMO 42',LicenseDetails:'Sample license',Areas:'Beirut, Mount Lebanon, '+zone,Start:'0',End:'24',Rate:'8'};
    await fill(d,profile);
    await shot(d,'profile');
    await d.locator('#Available').check();
    await button(d,'Save profile');
    await check(d,'Driver profile saved');
    await a.reload();
    const row=a.locator('tr').filter({hasText:zone});
    const manage=await row.locator('form').getAttribute('action');
    await row.getByText('Approve',{exact:true}).click();
    await check(a,'Approved');
    await d.reload();
    await d.locator('#PricingModel').selectOption('perKm');
    await fill(d,{Rate:'2.50'});
    await button(d,'Save profile');
    await check(d,'Approved');
    await go(c,'/Client/BrowseDrivers');
    await check(c,'Rami Demo');
    assert.equal(await c.locator('option[value="Stripe"]').count(),0);
    await c.fill('#market input[type=search]',zone);
    await c.locator('tr').filter({hasText:zone}).getByText('View profile').click();
    assert.equal(await c.locator('option[value="Stripe"]').count(),0);
    const driverId=await c.locator('#DriverId').getAttribute('data-profile');
    // Two public Beirut coordinates. Both bookings reuse the same cached road.
    async function setStops() {
      await c.context().grantPermissions(['geolocation']);
      for (const [name,latitude,longitude] of [['Pickup',33.90003,35.48238],['Dropoff',33.89680,35.50670]]) {
        await c.context().setGeolocation({latitude,longitude});
        await c.locator('[data-stop="'+name+'"] .pin-mode').click();
        await c.locator('.locate').click();
        await c.locator('.stop-pin.'+name).waitFor();
      }
    }
    const order={DeliveryDetails:'One parcel'};
    await fill(c,order);
    await setStops();
    await c.locator('#calculate').click();
    await c.locator('#offers article[data-id="'+driverId+'"] button').click();
    await c.waitForSelector('#book:enabled');
    const km=parseFloat(await c.locator('#km').innerText());
    const fee=(Math.round(Math.round(km*100)*2.5)/100).toFixed(2);
    assert.equal(await c.locator('#fee').innerText(),'$'+fee);
    await button(c,'Request delivery');
    await check(c,'Pending');
    await check(c,'$'+fee);
    await check(c,'Estimated drive');
    const id=(await c.locator('h2').first().innerText()).match(/#(\d+)/)[1];
    console.log('Approval, area validation and manual order passed',id);
    const other=await page();
    await register(other,'Driver','Tala Demo');
    await fill(other,{...profile,Name:'Tala Demo',Plate:'TEST 77',Areas:'Byblos'});
    await button(other,'Save profile');
    await a.reload();
    await a.locator('tr').filter({hasText:'Tala Demo'}).filter({hasText:'Pending'}).first().getByText('Approve',{exact:true}).click();
    await go(other,'/Driver/TaskManagement');
    const secondClient=await page();
    await register(secondClient,'Client','Lina Demo '+suffix);
    await go(secondClient,'/Client/TrackOrder');
    assert.equal(await secondClient.locator('h2').count(),0);
    await post(secondClient,'/Client/Review',{id,rating:4,review:'Wrong client'},404);
    await post(other,'/Driver/UpdateTaskStatus',{id,status:'Accepted'},404);
    assert.equal(await other.locator('h2').count(),0);
    await post(c,'/Client/Review',{id,rating:5,review:'Early'},400);
    await go(d,'/Desk/Documents');
    const jpeg=await d.locator('.brand').screenshot({type:'jpeg'});
    const sample={name:'vehicle.jpg',mimeType:'image/jpeg',buffer:jpeg};
    await d.setInputFiles('[name=photo]',sample);
    await button(d,'Save document');
    const file=await d.getByText('Download document').getAttribute('href');
    assert.equal((await a.request.get(file)).status(),200);
    assert.equal((await other.request.get(file)).status(),404);
    await d.getByText('Assignments').click();
    await check(d,'33.90003');
    await check(d,'Estimated drive');
    await post(d,'/Driver/UpdateTaskStatus',{id,status:'Delivered',collected:true},400);
    await c.getByText('Live',{exact:true}).waitFor();
    await button(d,'Accepted');
    await check(d,'Accepted');
    await shot(d,'tasks');
    await go(d,'/Driver/Dashboard');
    await shot(d,'driver');
    await go(d,'/Driver/TaskManagement');
    await c.locator('[data-state=Accepted]').first().waitFor();
    await check(c,'Accepted');
    await button(d,'In Progress');
    await post(d,'/Driver/UpdateTaskStatus',{id,status:'Delivered'},400);
    await c.locator('.handoff strong').waitFor();
    const pin=await c.locator('.handoff strong').innerText();
    await post(d,'/Driver/UpdateTaskStatus',{id,status:'Delivered',collected:true,pin:'000000'},302);
    await d.reload();
    await check(d,'Incorrect handoff');
    await d.fill('[name=pin]',pin);
    await d.setInputFiles('[name=photo]',sample);
    await d.locator('[name=collected]').first().check();
    await button(d,'Delivered');
    await c.getByText('PDF receipt').waitFor();
    await check(c,'Paid');
    const proof=await c.getByText('Download proof of delivery').getAttribute('href');
    assert.deepEqual(await (await c.request.get(proof)).body(),jpeg);
    assert.equal((await secondClient.request.get(proof)).status(),404);
    console.log('Private vehicle document and delivery proof passed');
    const receipt=await c.request.get('/Desk/Receipt/'+id);
    assert.equal(receipt.status(),200);
    assert.equal((await receipt.body()).subarray(0,4).toString(),'%PDF');
    require('node:fs').writeFileSync(artifactPath('demo-receipt.pdf'),await receipt.body());
    assert.equal((await secondClient.request.get('/Desk/Receipt/'+id)).status(),404);
    await c.locator('[name=rating]').first().selectOption('5');
    await fill(c,{review:'On time and easy to coordinate.'});
    await button(c,'Submit review');
    await check(c,'On time');
    await post(c,'/Client/Review',{id,rating:1,review:'Again'},400);
    await go(c,'/Client/SelectDriver/'+driverId);
    await check(c,'On time');
    console.log('Status, cash, review and transition checks passed');
    await go(d,'/Driver/ProfileSetup');
    await d.locator('#PricingModel').selectOption('fixed');
    await fill(d,{Rate:'8'});
    await button(d,'Save profile');
    await go(c,'/Client/SelectDriver');
    await post(c,'/Client/Create',{...order,Method:'Stripe'},200);
    await go(c,'/Client/TrackOrder');
    assert.equal(await c.locator('.order').count(),1);
    await go(c,'/Client/SelectDriver');
    await fill(c,order);
    await setStops();
    await c.locator('#calculate').click();
    await c.locator('#offers article[data-id="'+driverId+'"] button').click();
    await c.waitForSelector('#book:enabled');
    assert.equal(await c.locator('#fee').innerText(),'$8.00');
    await button(c,'Request delivery');
    await check(c,'$8.00');
    await shot(c,'history');
    await go(c,'/Client/Dashboard');
    await shot(c,'client');
    await c.setViewportSize({width:390,height:844});
    await shot(c,'mobile');
    await button(c,'Navigation');
    await c.getByText('Browse drivers').click();
    await c.fill('#market input[type=search]',zone);
    await check(c,'5.0 / 5');
    assert(await c.locator('table').evaluate(t=>t.scrollWidth<=innerWidth));
    await shot(c,'browse-mobile');
    await a.reload();
    await check(a,'Delivered');
    await shot(a,'admin');
    await a.getByText('View reports').click();
    await check(a,'Client spending');
    await check(a,'BEIRUT');
    await shot(a,'reports');
    await go(d,'/Driver/TaskManagement');
    await button(d,'Reject');
    await check(d,'Canceled');
    for(const state of ['Suspended','Blocked','Approved']) {
      await post(a,manage,{state},302);
      if(state==='Approved') await login(d,process.env.PREPARE_DEMO?'driver@example.test':'DriverRami'+suffix+'@example.test',process.env.DEMO_Driver||password);
      assert.equal((await d.request.get('/Driver/TaskManagement',{maxRedirects:0})).status(),state==='Approved'?200:state==='Blocked'?302:403);
    }
    await c.setViewportSize({width:1280,height:820});
    for(const p of [c,d,a]) {
      const group=p.locator('.group-toggle');
      await group.click();
      assert.equal(await group.getAttribute('aria-expanded'),'false');
      await group.click();
      const links=await p.locator('nav a').evaluateAll(list=>list.map(x=>x.pathname));
      for(const path of links) {
        console.log(path); await p.locator('nav a[href="'+path+'"]').click();
        assert.equal(new URL(p.url()).pathname,path);
        await p.locator('nav [aria-current]').waitFor({timeout:4000});
        assert.equal(await p.locator('[aria-current]').count(),1,path);
        assert((await p.locator('main').innerText()).trim().length>0);
        await p.setViewportSize({width:390,height:844});
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),path);
        await p.setViewportSize({width:1280,height:820});
      }
      console.log('Navigation checked',links.length);
    }
    await go(c,'/Client/Profile');
    await fill(c,{Name:'Maya Demo',ContactInformation:'Sample contact'});
    await button(c,'Save profile');
    await check(c,'Profile updated');
    await go(a,'/Admin/Clients');
    await a.locator('tr').filter({hasText:'Lina Demo '+suffix}).getByText('Block client').click();
    await check(a,'Client access blocked');
    await a.locator('tr').filter({hasText:'Lina Demo '+suffix}).getByText('Restore access').click();
    await check(a,'Client access restored');
    await go(a,'/Admin/Report');
    await fill(a,{startDate:'2026-12-13',endDate:'2026-12-01'});
    await button(a,'Apply dates');
    await check(a,'Choose a valid date range');
    await a.getByText('All dates').click();
    await check(a,'Collected fees');
    for(const p of [a,c,d]) {await button(p,'Sign out');await check(p,'Welcome back');}
    assert.deepEqual(errors,[]);
    console.log('Manual selection, fixed rate, mobile, reports, cancellation and moderation passed');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e.stack.replace(/value=.*/g,'').slice(0,950));process.exitCode=1});




