const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try {
  const ctx=await browser.newContext({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848')});
  const first=await ctx.newPage(), second=await ctx.newPage();
  for(const p of [first,second]){
   await p.goto('/Account/Login');
   await p.fill('#Email','client@example.test');
   await p.fill('#Password',process.env.DEMO_Client);
  }
  await first.click('.login-box .btn-primary');
  await first.waitForURL('**/Client/Dashboard');
  const [response]=await Promise.all([second.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/Account/Login')),second.click('.login-box .btn-primary')]);
  console.log('Stale login POST',response.status());
  if(process.argv.includes('before'))return;
  await second.waitForURL('**/Client/Dashboard');
  await second.getByText(/another tab/).waitFor({timeout:4000});
  console.log('Shared session message passed');
  await ctx.clearCookies();
  await second.goto('/Account/Login');
  await second.fill('#Email','client@example.test');
  await second.fill('#Password',process.env.DEMO_Client);
  await ctx.clearCookies();
  await second.click('.login-box .btn-primary');
  await second.getByText(/sign-in form expired/i).waitFor();
  assert.equal(await second.inputValue('#Password'),'');
  await second.fill('#Email','client@example.test');
  await second.fill('#Password',process.env.DEMO_Client);
  await second.click('.login-box .btn-primary');
  await second.waitForURL('**/Client/Dashboard');
  console.log('Shared session, expired form, and fresh sign-in passed');
 } finally {await browser.close()}
})().catch(e=>{console.error(e.name);process.exitCode=1});
