const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:'chrome'});
try{
const accounts=JSON.parse(process.env.DRIVER_TEST_ACCOUNTS);
async function login([email,password]){
 const p=await browser.newPage({baseURL:(process.env.DELIVERYAPP_TEST_URL || 'http://localhost:52848')});await p.goto('/Account/Login');await p.fill('#Email',email);await p.fill('#Password',password);
 await p.click('.login-box .btn-primary');await p.waitForURL('**/Driver/Dashboard');
 await p.goto('/Driver/TaskManagement');await p.locator('#dispatch-map .gm-style').waitFor();
 const token=await p.inputValue('#dispatch-token [name=__RequestVerificationToken]');
 return {p,token};
}
const [a,b]=await Promise.all(accounts.map(login));
const id=Number(process.env.DISPATCH_TEST_ID);
for(const x of [a,b])assert((await (await x.p.request.get('/Driver/Dispatch')).json()).some(o=>o.id===id));
const responses=await Promise.all([a,b].map(x=>x.p.request.post('/Driver/AcceptRequest',{headers:{RequestVerificationToken:x.token},form:{id}})));
assert.deepEqual(responses.map(r=>r.status()).sort(),[200,409]);
const winner=responses[0].ok()?a:b,loser=winner===a?b:a;
assert(!(await (await loser.p.request.get('/Driver/Dispatch')).json()).some(o=>o.id===id));
assert((await (await winner.p.request.get('/Driver/Dispatch')).json()).some(o=>o.id===id&&o.currentStatus==='Awaiting price'));
const premature=await winner.p.request.post('/Driver/UpdateTaskStatus',{headers:{RequestVerificationToken:winner.token},form:{id,status:'Heading to pickup'}});
assert.equal(premature.status(),400);
const proposal=await winner.p.request.post('/Driver/ProposePrice',{headers:{RequestVerificationToken:winner.token},form:{id,price:8.50,eta:10}});
assert(proposal.ok());
assert((await (await winner.p.request.get('/Driver/Dispatch')).json()).some(o=>o.id===id&&o.currentStatus==='Awaiting customer confirmation'));
assert(!(await (await loser.p.request.get('/Driver/Dispatch')).json()).some(o=>o.id===id));
console.log('Google maps loaded, atomic first reservation 200/409, loser queue cleared and confirmation gate verified.');
}finally{await browser.close()}
})().catch(e=>{console.error(e.name,e.message.slice(0,140));process.exitCode=1});

