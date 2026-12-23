const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const roles=JSON.parse(process.env.UI_TEST_ACCOUNTS);
  const findings=[];
  for(const [role,email,pw] of roles){
   const p=await browser.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848'),viewport:{width:1440,height:900}});
   p.on('pageerror',e=>findings.push(role+' JS '+e.message.slice(0,100)));
   await p.goto('/Account/Login');await p.fill('#Email',email);await p.fill('#Password',pw);await p.click('.login-box .btn-primary');await p.waitForURL('**/Dashboard*');
   const urls=await p.locator('#sidebar a[href]').evaluateAll(a=>[...new Set(a.map(x=>x.pathname))]);
   for(const path of urls){
    await p.setViewportSize({width:1440,height:900});
    const res=await p.goto(path,{waitUntil:'domcontentloaded'});
    if(!res.ok()){findings.push(role+' '+path+' HTTP '+res.status());continue}
    await p.locator('main').waitFor();
    for(const width of [1440,900,390]){
     await p.setViewportSize({width,height:850});
     await p.waitForTimeout(60);
     const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
     if(overflow)findings.push(role+' '+path+' overflow '+width);
    }
   }
   console.log(role,urls.length,'pages at desktop, tablet and mobile widths');
   await p.close();
  }
  if(findings.length){console.log(findings.join('\n'));process.exitCode=1;}else console.log('No page errors or horizontal document overflow');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.name,e.message.slice(0,120));process.exitCode=1});
