(() => {
    'use strict';
    const one = selector => document.querySelector(selector);
    const all = selector => [...document.querySelectorAll(selector)];
    const path = location.pathname;
    const notice = one('.event-toast');
    notice.querySelector('button').onclick = () => notice.hidden = true;
    document.addEventListener('submit',event=>{
        const text=event.target.dataset.confirm;
        if(text && !window.confirm(text)) event.preventDefault();
        if(!event.defaultPrevented) {
            event.target.setAttribute('aria-busy','true');
            if(event.submitter) event.submitter.classList.add('waiting');
        }
    });
    window.addEventListener('pageshow',()=>{
        all('.waiting').forEach(el=>el.classList.remove('waiting'));
    });
    const indicator=one('#connection');
    const badge=one('#unread');
    async function updateCount(){
        const res=await fetch('/Desk/Unread');
        if(res.redirected || !res.ok) return;
        const count=await res.json();
        badge.textContent=count||'';
    }
    async function refresh(id){
        await updateCount();
        if(one("#dispatch")) { window.dispatchEvent(new CustomEvent("delivery-changed",{detail:id})); return; }
        const chat=one('#conversation');
        if(chat && Number(chat.dataset.order)===id){
            const res=await fetch(location.href);
            const fresh=new DOMParser().parseFromString(await res.text(),'text/html').querySelector('#conversation');
            if(fresh) chat.replaceChildren(...fresh.childNodes);
            chat.scrollTop=chat.scrollHeight;
            return;
        }
        const auto=['/Driver/Dashboard','/Client/Dashboard','/Driver/TaskManagement','/Client/TrackOrder','/Desk/Inbox','/Admin/Dashboards','/Admin/Deliveries'];
        if(auto.includes(path) && !dirty && !one('form:focus-within,details[open],form[aria-busy]')) location.reload();
        else notice.hidden=false;
    }
    let dirty=false;
    document.addEventListener('input',()=>dirty=true);
    const hub=new signalR.HubConnectionBuilder().withUrl('/delivery-events')
        .withAutomaticReconnect().configureLogging(signalR.LogLevel.Warning).build();
    hub.on('Changed',refresh);
    if(path==='/Client/TrackOrder'){
        async function checkOrders(){
            try{
                if(one('form[aria-busy]'))return;
                const response=await fetch('/Client/OrderVersions',{cache:'no-store'});
                if(!response.ok||response.redirected)return;
                const latest=await response.json();
                const previous=new Map(all('.order').map(o=>[Number(o.dataset.orderId),o.dataset.version]));
                if(latest.length!==previous.size||latest.some(o=>previous.get(o.id)!==o.version)){
                    if(!one('form:focus-within,form[aria-busy]'))location.reload();
                    else notice.hidden=false;
                }
            }catch{}
        }
        setInterval(checkOrders,5000);
    }
    let lastLocation=0;
    window.deliveryLocation=point=>{
        if(hub.state==='Connected' && Date.now()-lastLocation>=3000){lastLocation=Date.now();hub.invoke('Location',point).catch(()=>{});}
    };
    hub.on('CurrentLocation',point=>window.dispatchEvent(new CustomEvent('driver-position',{detail:point})));
    hub.on('DriverLocation',(id,point)=>{
        const order=[...document.querySelectorAll('.order')].find(x=>Number(x.dataset.orderId)===id);
        if(!order)return;
        let node=order.querySelector('.driver-live-location');
        if(!node){node=document.createElement('p');node.className='driver-live-location';order.append(node);}
        node.textContent='Driver location updated · '+new Date().toLocaleTimeString();
        order.dataset.driverPosition=JSON.stringify(point); order.dispatchEvent(new CustomEvent('driver-location',{detail:point}));
    });
    const ready=()=>{indicator.textContent='Live';updateCount();};
    hub.onreconnected(ready);
    hub.onreconnecting(()=>indicator.textContent='Reconnecting');
    hub.onclose(()=>indicator.textContent='Offline');
    hub.start().then(ready).catch(()=>indicator.textContent='Offline');
    if(one('#period')) one('#period').onchange=e=>{
        one('#week').hidden=e.target.value!=='week';
        one('#month').hidden=e.target.value!=='month';
    };

    function initializeTrip(item){
        if(item.dataset.mapInitialized)return;
        item.dataset.mapInitialized='1';
        let map,routeSet,driverMarker,markers=[],roads=[],roadMarkers=[];
        const container=item.querySelector('.roadmap');
        const status=item.querySelector('.trip-status');
        const choices=item.querySelector('.trip-alternatives');
        const points=[{lat:Number(item.dataset.pickupLat),lng:Number(item.dataset.pickupLng)},{lat:Number(item.dataset.dropoffLat),lng:Number(item.dataset.dropoffLng)}];
        function update(p){if(!map||!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lng))return;if(driverMarker)driverMarker.setPosition(p);else driverMarker=GoogleDeliveryMap.marker(map,p,GoogleDeliveryMap.colors.driver,'•')}
        function render(index){
            const road=roads[index];if(!road)return;
            const colors=GoogleDeliveryMap.colors,bounds=[...points];
            roadMarkers.forEach(m=>m.setMap(null));roadMarkers=[];
            const warnings=[];
            for(const [label,endpoint,color] of [['A',road.start,colors.pickup],['B',road.end,colors.dropoff]]){
                if(endpoint.offsetMeters<=25)continue;
                roadMarkers.push(GoogleDeliveryMap.accessMarker(map,endpoint,color,label));
                bounds.push(endpoint.roadPoint);warnings.push(label+' road access '+endpoint.offsetMeters+' m away');
            }
            routeSet.render(roads,index,render);
            GoogleDeliveryMap.routeChoices(choices,roads,index,render);
            GoogleDeliveryMap.fit(map,bounds,road.geometry);
            status.textContent=road.km.toFixed(2)+' km · '+road.minutes+' min'+(warnings.length?' · '+warnings.join(' · ')+' · Dashed connectors are off-road access.':'');
        }
        async function open(){
            if(item.dataset.loading==='1'||item.dataset.loaded==='1')return;
            item.dataset.loading='1';status.textContent='Calculating driving route…';
            try{
                await GoogleDeliveryMap.load();
                if(!map){
                    map=GoogleDeliveryMap.create(container);routeSet=GoogleDeliveryMap.routeSet(map);
                    markers=[GoogleDeliveryMap.marker(map,points[0],GoogleDeliveryMap.colors.pickup,'A'),GoogleDeliveryMap.marker(map,points[1],GoogleDeliveryMap.colors.dropoff,'B')];
                    const order=item.closest('.order');order?.addEventListener('driver-location',event=>update(event.detail));
                    const saved=order?.dataset.driverPosition||order?.querySelector('[data-last-location]')?.dataset.lastLocation||item.dataset.driverPosition;
                    if(saved)update(JSON.parse(saved));
                    GoogleDeliveryMap.fit(map,points);
                }
                const r=await fetch('/Desk/TrackingRoute/'+item.dataset.id);
                if(!r.ok)throw Error(r.status===429?'Today’s Google Maps quota is exhausted.':'Driving route unavailable.');
                const road=await r.json();
                roads=[road,...(road.alternatives||[])];render(0);item.dataset.loaded='1';
            }catch(e){status.textContent=e.message;item.querySelector('.trip-retry').hidden=false;}
            finally{item.dataset.loading='0';}
        }
        item.addEventListener('toggle',()=>{if(item.open)open()});
        item.querySelector('.trip-retry').onclick=()=>{item.querySelector('.trip-retry').hidden=true;open()};
    }
    for(const item of all('details.trip'))initializeTrip(item);
    document.addEventListener('toggle',event=>{
        const item=event.target;
        if(item.matches?.('details.trip')&&item.open&&!item.dataset.mapInitialized){
            initializeTrip(item);
            item.dispatchEvent(new Event('toggle'));
        }
    },true);
    function paginate(rows,container,controls,select){
        if(!rows.length) return;
        const nav=document.createElement('div');
        nav.className='pages';
        nav.innerHTML='<button type="button">Previous</button><span aria-live="polite"></span><button type="button">Next</button>';
        container.after(nav);
        let page=0;
        const limit=8;
        function render(){
            const filtered=select(rows);
            const count=filtered.length;
            page=Math.max(0,Math.min(page,Math.ceil(count/limit)-1));
            rows.forEach(row=>row.hidden=true);
            filtered.slice(page*limit,page*limit+limit).forEach(row=>row.hidden=false);
            nav.firstChild.disabled=page===0;
            nav.lastChild.disabled=(page+1)*limit>=count;
            nav.querySelector('span').textContent=count?(page*limit+1)+'–'+Math.min(count,(page+1)*limit)+' of '+count:'No matching results';
            nav.hidden=rows.length<=limit && count>0;
        }
        for(const control of controls) control.addEventListener('input',()=>{page=0;render();});
        nav.firstChild.onclick=()=>{page--;render();};
        nav.lastChild.onclick=()=>{page++;render();};
        render();
    }

    if(one('#market')){
        const rows=all('tbody tr');
        paginate(rows,one('.table-responsive'),all('#market input,#market select'),items=>{
            const query=one('#market input').value.toLowerCase();
            const sort=one('#sort').value;
            const filtered=items.filter(r=>r.textContent.toLowerCase().includes(query) &&
                (!one('#vehicle').value || r.dataset.vehicle===one('#vehicle').value) &&
                (!one('#liked').checked || r.dataset.liked==='yes'));
            filtered.sort((a,b)=>sort==='name'?a.dataset.name.localeCompare(b.dataset.name):
                sort==='stars'?b.dataset.stars-a.dataset.stars:a.dataset.fee-b.dataset.fee);
            filtered.forEach(r=>r.parentElement.append(r));
            return filtered;
        });
    }
    if(one('#orderSearch')){
        const orders=all('.order');
        paginate(orders,orders.at(-1),all('#orderSearch,#orderState,#schedule'),items=>{
            const state=one('#orderState')?.value;
            const date=one('#schedule')?.value;
            return items.filter(r=>(!date || date===r.dataset.day) &&
                (!state || [r.dataset.state,r.dataset.money].includes(state)) &&
                r.textContent.toLowerCase().includes(one('#orderSearch').value.toLowerCase()));
        });
    }
    if(['/Admin/Drivers','/Admin/Clients','/Admin/Deliveries','/Admin/Report'].includes(path)){
        const table=one('.table-responsive');
        if(!table) return;
        const input=document.createElement('input');
        input.className='form-control mb-3';
        input.type='search';
        input.placeholder='Search this table';
        input.setAttribute('aria-label',input.placeholder);
        table.before(input);
        paginate([...table.querySelectorAll('tbody tr')],table,[input],rows=>
            rows.filter(row=>row.textContent.toLowerCase().includes(input.value.toLowerCase())));
    }
})();







