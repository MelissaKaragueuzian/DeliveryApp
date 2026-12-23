const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{
  for(const [email,pw,role,path] of JSON.parse(process.env.MAP_REVIEW_ACCOUNTS)){
   const p=await b.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),viewport:{width:390,height:850}});
   await p.goto('/Account/Login');await p.fill('#Email',email);await p.fill('#Password',pw);await p.click('.login-box .btn-primary');await p.waitForURL('**/Dashboard*');await p.goto(path);
   const fixture=process.env.SHARED_MAP_TEST_ID;
   const map=(fixture?p.locator(`details.trip[data-id="${fixture}"]`):p.locator('details.trip')).first();
   if(!(await map.isVisible())){
    await map.evaluate(item=>{for(let parent=item.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;});
   }
   const id=await map.getAttribute('data-id');
   const [response]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/Desk/TrackingRoute/'+id)),map.locator('summary').click()]);
   assert(response.ok(),role+' shared map HTTP '+response.status());
   await map.locator('.trip-status').filter({hasText:/\d+\.\d+ km/}).waitFor({timeout:30000});
   await map.locator('.gm-style').waitFor({timeout:15000});
   const alternatives=map.locator('.trip-alternatives button');
   if(await alternatives.count()>1){await alternatives.nth(1).click();assert.equal(await alternatives.nth(1).getAttribute('aria-pressed'),'true');}
   console.log(role,await map.locator('.trip-status').innerText(),'alternatives',await alternatives.count());
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   await p.close();
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e.name,e.message.slice(0,180));process.exitCode=1});


