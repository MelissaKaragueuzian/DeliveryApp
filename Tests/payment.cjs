const { artifactPath } = require('./support.cjs');
// Local synthetic order only. Stripe-hosted frames receive official test data.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
 const p=await b.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),viewport:{width:1440,height:950}});
 p.setDefaultTimeout(105000);
 p.on('pageerror',e=>console.log('Browser error',e.name));
 await p.goto('/');
 await p.fill('#Email','client@example.test');
 await p.fill('#Password',process.env.DEMO_Client);
 await p.locator('form .btn-primary').click();
 await p.waitForURL('**/Client/Dashboard');
 const id=Number(process.env.PAYMENT_ORDER);
 await p.goto('/Client/TrackOrder');
 const order=p.locator('.order').filter({hasText:'Stripe Elements integration test'}).filter({hasText:new RegExp('#'+id+'\\b')});
 assert.equal(await order.count(),1);
 assert((await order.innerText()).includes('$8.00'));
 assert.equal((await p.request.get('/Desk/Receipt/'+id)).status(),404);
 assert.equal((await p.request.post('/stripe/webhook',{headers:{'Stripe-Signature':'t=1,v1=00'},data:{}})).status(),400);
 await order.locator('a[href*="Payments/Checkout"]').click();
 await p.waitForFunction(()=>!!document.querySelector('#flip')?.onclick);
 await p.click('#flip');
 assert.equal(await p.getAttribute('#flip','aria-pressed'),'true');
 await p.click('#flip-label');
 await p.setViewportSize({width:390,height:844});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.setViewportSize({width:1440,height:950});
 await p.locator('#pay:enabled,#retry:not([hidden])').first().waitFor();
 console.log('Card flip, mobile, receipt gate and invalid webhook passed');
 if(await p.isVisible('#retry')) {console.log('SDK',await p.evaluate(()=>typeof window.Stripe));throw Error('Checkout initialization failed');}
 const frame=p.frameLocator('#stripe-field iframe:visible').last();
 const field=name=>frame.locator('input[name="'+name+'"]');
 await field('number').waitFor();
 console.log('Stripe fields loaded');
 if(process.env.PAYMENT_CAPTURE)await p.locator('.pay-grid').screenshot({path:artifactPath('pay-ui.png')});
 async function enter(n){
  for(const [key,value] of Object.entries({number:n,expiry:'1234',cvc:'123'})){
    await field(key).click();
    await field(key).press('Control+a');
    await field(key).pressSequentially(value,{delay:45});
  }
  if(await field('postalCode').isVisible())await field('postalCode').fill('10001');
 }
 await enter('4000000000000002');
 await p.click('#pay');
 await p.locator('#retry').waitFor();
 assert.match(await p.innerText('#pay-status'),/declin/i);
 assert.equal((await p.request.get('/Desk/Receipt/'+id)).status(),404);
 console.log('Decline verified, receipt still locked');
 if(process.env.WEBHOOK_ONLY) {
  // Prevent the browser from marking the order paid. Only the webhook can unlock this receipt.
  await p.route('**/Payments/Session**',r=>{console.log('Browser verification blocked');return r.abort()});
  await enter('4000056655665556');
  await p.click('#retry');
  await p.waitForFunction(()=>document.querySelector('#retry').textContent==='Check payment again');
  let unlocked=false;
  for(let i=0;i<20;i++){
   if((await p.request.get('/Desk/Receipt/'+id)).ok()){unlocked=true;break}
   await p.waitForTimeout(1500);
  }
  assert(unlocked,'No webhook confirmation');
  await p.unroute('**/Payments/Session**');
  await p.reload();
 } else {
  await enter('4242424242424242');
  await p.click('#retry');
 }
 await p.locator('#paid').waitFor();
 const receipt=await p.request.get('/Desk/Receipt/'+id);
 assert.equal(receipt.status(),200);
 assert.equal((await receipt.body()).subarray(0,4).toString(),'%PDF');
 await p.goto('/Payments/History');
 const row=p.locator('tr').filter({hasText:'#'+id});
 assert.match(await row.innerText(),/8\.00.*Paid/s);
 console.log('Retry paid, PDF receipt and history passed');
 }finally{await b.close()}
})().catch(e=>{console.error(e.name,e.stack.split('\n').filter(l=>l.includes('payment.cjs:')).slice(-1).join('').split('payment.cjs:').pop());process.exitCode=1});

