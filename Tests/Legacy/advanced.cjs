const { artifactPath } = require('../support.cjs');
// Run only on the prepared local demonstration database with the test credentials.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const baseURL=(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const errors=[];
  const tooling=new Set();
  try {
    async function session(role) {
      const p=await browser.newPage({baseURL,viewport:{width:1280,height:820}});
      p.setDefaultTimeout(18000);
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{
        if(m.type()!=='error') return;
        const path=new URL(m.location().url||baseURL).pathname;
        const detail=path+' '+m.text();
        if(path==='/_vs/browserLink' && m.text()==='Permissions policy violation: unload is not allowed in this document.')
          tooling.add(detail);
        else errors.push(detail);
      });
      await p.goto('/');
      await p.fill('#Email',role+'@example.test');
      await p.fill('#Password',process.env['DEMO_'+role]);
      await p.locator('form .btn-primary').click();
      await p.waitForURL('**/Dashboard*');
      return p;
    }
    const c=await session('client'), d=await session('driver'), a=await session('admin');
    const shot=async(p,name)=>{
        await p.evaluate(()=>document.fonts.ready);
        await p.waitForTimeout(400);
        assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        if(process.env.CAPTURE) await p.screenshot({path:artifactPath(name+'.png'),fullPage:true});
    };
    for(const p of [c,d,a]){
      p.on('dialog',x=>x.accept());
      p.setDefaultTimeout(16000);
      await p.getByText('Live',{exact:true}).waitFor();
    }
    await shot(c,'client-overview');
    await shot(d,'courier-overview');
    await shot(a,'admin-overview');
    await a.selectOption('#period','month');
    assert(await a.locator('#month').isVisible());
    const csv=await a.request.get('/Admin/Report?export=true');
    assert((await csv.text()).startsWith('Order,CreatedUTC'));
    assert.equal((await c.request.get('/Admin/Report?export=true')).status(),403);
    await c.goto('/Client/BrowseDrivers');
    await c.fill('#market input[type=search]','Jounieh');
    await c.selectOption('#sort','stars');
    const row=c.locator('tr').filter({hasText:'Rami Demo'}).filter({hasText:'Jounieh'}).first();
    const profile=await row.locator('a').getAttribute('href');
    if(await row.locator('.heart').getAttribute('aria-pressed')==='false') await row.locator('.heart').click();
    await c.check('#liked');
    await row.waitFor();
    console.log('Dashboard, export, marketplace and favorites passed');
    await c.goto(profile);
    const driverId=await c.locator('#DriverId').getAttribute('data-profile');
    await c.context().grantPermissions(['geolocation']);
    for(const [name,latitude,longitude] of [['Pickup',33.90003,35.48238],['Dropoff',33.89680,35.50670]]){
        await c.context().setGeolocation({latitude,longitude});
        await c.locator('[data-stop="'+name+'"] .pin-mode').click();
        await c.locator('.locate').click();
        await c.locator('.stop-pin.'+name).waitFor();
    }
    await c.fill('#Promo','CEDAR10');
    const time=new Date(Date.now()+86400000).toISOString().slice(0,16);
    await c.fill('#Scheduled',time);
    await c.fill('#DeliveryDetails','Demo art prints');
    await c.fill('#Instructions','Keep flat');
    await c.selectOption('#Category','Fragile');
    for(const [field,value] of Object.entries({WeightKg:'1.3',LengthCm:'20',WidthCm:'30',HeightCm:'4'}))
        await c.fill('#'+field,value);
    await c.click('#calculate');
    await c.locator('#offers article[data-id="'+driverId+'"] button').click();
    await c.waitForSelector('#book:enabled');
    assert.equal(await c.innerText('#fee'),'$7.20');
    await c.click('#book');
    await c.waitForURL('**/Client/TrackOrder');
    const order=c.locator('.order').first();
    const id=(await order.locator('h2').innerText()).match(/#(\d+)/)[1];
    assert((await order.innerText()).includes('Keep flat'));
    await order.getByText('Save pickup').click();
    await c.waitForURL('**/Client/Addresses');
    await c.goto('/Client/SelectDriver');
    await c.selectOption('#saved',{index:1});
    await c.locator('.stop-pin.Pickup').waitFor();
    await d.goto('/Driver/TaskManagement');
    const job=d.locator('.order').filter({hasText:'#'+id+' '}).first();
    await job.getByText('View driving route').click();
    await job.locator('.leaflet-overlay-pane path').waitFor();
    await d.fill('#schedule',time.slice(0,10));
    assert(await job.isVisible());
    console.log('Promo, schedule, package, saved pickup, route passed',id);
    await d.goto('/Desk/Conversation/'+id);
    await c.goto('/Desk/Conversation/'+id);
    await d.getByText('Live',{exact:true}).waitFor();
    await c.fill('[name=body]','Please call at the gate.');
    await c.getByText('Send',{exact:true}).click();
    await d.getByText('Please call at the gate.').waitFor();
    await d.fill('[name=body]','Understood.');
    await d.getByText('Send',{exact:true}).click();
    await c.getByText('Understood.').waitFor();
    assert.equal((await a.request.get('/Desk/Conversation/'+id)).status(),404);
    await d.goto('/Desk/Inbox');
    await d.getByText('Mark all read').click();
    assert.equal(await (await d.request.get('/Desk/Unread')).json(),0);
    await c.goto('/Client/TrackOrder');
    await c.locator('.order').first().getByText('Cancel delivery').click();
    await c.locator('.order[data-state=Canceled]').first().waitFor();
    console.log('SignalR conversation, privacy, inbox, client cancellation passed');
    const key='Support sample '+Date.now();
    await c.goto('/Desk/Support');
    await c.fill('[name=subject]',key);
    await c.fill('[name=body]','Can I reuse a saved address?');
    await c.getByText('Send request').click();
    await a.goto('/Desk/Support');
    const ticket=a.locator('section').filter({hasText:key});
    await ticket.locator('input[name=reply]').fill('Yes. Choose your saved stop in the planner.');
    await ticket.getByText('Reply and resolve').click();
    await c.reload();
    await c.getByText('Support · Yes.',{exact:false}).first().waitFor();
    await a.goto('/Desk/Promotions');
    const code='TEST'+Date.now();
    await a.fill('[name=code]',code);
    await a.fill('[name=percent]','12');
    await a.getByText('Create code').click();
    await a.locator('form').filter({hasText:code}).getByText('Pause').click();
    await a.getByText(code+' · 12% · Paused').waitFor();
    console.log('Support and promo controls passed');
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e.stack.slice(0,600));process.exitCode=1});



