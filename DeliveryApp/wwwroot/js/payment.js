(() => {
    const get=id=>document.getElementById(id);
    const card=get('flip'), form=get('payment-form'), pay=get('pay'), status=get('pay-status'), retry=get('retry');
    card.onclick=get('flip-label').onclick=()=>card.setAttribute('aria-pressed',String(card.getAttribute('aria-pressed')!=='true'));
    document.querySelectorAll('[data-copy]').forEach(button=>button.onclick=async()=>{
        try {
            await navigator.clipboard.writeText(button.dataset.copy.replaceAll(' ',''));
            get('copied').textContent='Test number copied.';
        } catch { get('copied').textContent='Select the number and copy it manually.'; }
    });
    let actions, busy=false;
    function progress(text,active=true) {
        busy=active;
        status.textContent=text;
        status.classList.toggle('busy',active);
        form.setAttribute('aria-busy',String(active));
        pay.disabled=active || !actions;
        retry.hidden=true;
    }
    function problem(text) {
        progress(text,false);
        pay.hidden=true;
        retry.hidden=false;
        retry.textContent=actions?'Retry payment':'Check payment again';
    }
    async function session(check=false) {
        const data=new FormData(form);
        data.set('verifyOnly',String(check));
        const response=await fetch(form.action,{method:'POST',body:data,cache:'no-store'});
        if(!response.ok || response.redirected) throw Error();
        return response.json();
    }
    function paid() {
        progress('',false);
        get('entry').hidden=true;
        get('paid').hidden=false;
        get('paid').scrollIntoView({block:'nearest'});
    }
    async function verify() {
        actions=null;
        progress('Verifying payment…');
        for(let i=0;i<4;i++){
            if((await session(true)).paid) return paid();
            await new Promise(resolve=>setTimeout(resolve,1500));
        }
        problem('Payment is still unconfirmed. Check again before retrying.');
    }
    async function start(){
        progress('Opening secure test checkout…');
        try {
            const data=await session();
            if(data.paid) return paid();
            if(!data.secret) return await verify();
            const checkout=Stripe(data.key).initCheckoutElementsSdk({
                clientSecret:data.secret,
                elementsOptions:{appearance:{variables:{colorPrimary:'#d51036',borderRadius:'10px',fontFamily:getComputedStyle(form).fontFamily}}}
            });
            const element=checkout.createPaymentElement({layout:'tabs',wallets:{applePay:'never',googlePay:'never',link:'never'}});
            const ready=new Promise((resolve,reject)=>{
                element.on('ready',resolve);
                element.on('loaderror',()=>reject(Error()));
                setTimeout(()=>reject(Error()),90000);
            });
            element.mount('#stripe-field');
            const [result]=await Promise.all([checkout.loadActions(),ready]);
            if(result.type!=='success') throw Error();
            actions=result.actions;
            progress('',false);
        } catch { problem('Unable to open test checkout. Please try again.'); }
    }
    form.onsubmit=async e=>{
        e.preventDefault();
        if(busy || !actions) return;
        progress('Processing payment…');
        try {
            const result=await actions.confirm({redirect:'if_required',returnUrl:location.origin+location.pathname});
            if(result.type==='error') {
                problem(result.error.message || 'Your payment was declined. Try another test card.');
                return;
            }
            await verify();
        } catch {
            actions=null;
            problem('We could not verify the payment. Check its status before trying again.');
        }
    };
    retry.onclick=()=>actions ? form.requestSubmit() : location.reload();
    start();
})();
