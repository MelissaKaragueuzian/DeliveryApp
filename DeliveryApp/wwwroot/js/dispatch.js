(() => {
 const el=id=>document.getElementById(id);
 let map,routeLine,routeSet;
 const markers=[],planMarkers=[],roadAccess=[];
 GoogleDeliveryMap.load().then(()=>{
  map=GoogleDeliveryMap.create(el('dispatch-map'));routeSet=GoogleDeliveryMap.routeSet(map);
  signature='';
  refresh();
 }).catch(e=>el('dispatch-map-status').textContent=e.message);
 el('full-map').onclick=()=>document.fullscreenElement?document.exitFullscreen():el('dispatch').requestFullscreen(); const token=el('dispatch-token').querySelector('[name=__RequestVerificationToken]').value;
 const declined=new Set();
 let orders=[],position,blue,signature='',planVersion=0,selected=Number(sessionStorage.getItem('dispatch-selected'))||null,routeRequest;
 let navigation=null,navigationRoads=[],navigationStage='',navigationProgress=null,lastRouteRequest=0,lastRouteOrigin=null,offRouteCount=0,retryTimer;
 const point=(o,drop)=>({lat:drop?o.dropoffLatitude:o.pickupLatitude,lng:drop?o.dropoffLongitude:o.pickupLongitude});
 const valid=p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng);
 const km=(a,b)=>{const rad=x=>x*Math.PI/180;const x=Math.sin(rad(b.lat-a.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lng-a.lng)/2)**2;return 12742*Math.asin(Math.sqrt(Math.min(1,x)))};
 function button(text,handler,style='btn-outline-primary'){const b=document.createElement('button');b.type='button';b.className='btn '+style;b.textContent=text;b.onclick=handler;return b}
 function show(o,updateRoute=true){
  const changed=selected!==o.id;
  selected=o.id;
  sessionStorage.setItem('dispatch-selected',String(o.id));
  if(updateRoute&&(changed||(!navigation&&!routeRequest))){drawMarkers();selectedRoute(o);}
  const panel=el('dispatch-detail');panel.replaceChildren();
  const heading=document.createElement('h3');heading.textContent='#'+o.id+' · '+o.currentStatus;panel.append(heading);
  const details=document.createElement('p');details.textContent=o.pickup+' → '+o.dropoff+' · '+o.category+(o.currentStatus==='Available'||o.currentStatus==='Awaiting price'?' · Price to propose':o.currentStatus==='Awaiting customer confirmation'?' · Offer $'+o.proposedPrice.toFixed(2):' · $'+o.amount.toFixed(2))+' · '+(o.drivingMinutes??'—')+' min · '+o.deliveryDetails;panel.append(details);
  if(o.hasPhoto){const link=document.createElement('a');link.href='/Desk/RequestPhoto/'+o.id;link.target='_blank';link.rel='noopener';link.textContent='View package photo';panel.append(link)}
  if(o.currentStatus==='Awaiting price'){
   const form=document.createElement('form');
   form.innerHTML='<label>Proposed price (USD)<input name=price type=number min=0.50 max=10000 step=0.01 required class=form-control></label><label>Pickup ETA (minutes)<input name=eta type=number min=1 max=1440 required class=form-control></label><button class="btn btn-primary" type=submit>Send offer</button>';
   form.onsubmit=async e=>{e.preventDefault();const body=new URLSearchParams(new FormData(form));body.set('id',o.id);const result=await fetch('/Driver/ProposePrice',{method:'POST',headers:{RequestVerificationToken:token},body});el('dispatch-feedback').textContent=result.ok?'Offer sent. Waiting for customer confirmation.':'Offer could not be sent. Check the reservation and amount.';await refresh();if(result.ok){const updated=orders.find(x=>x.id===o.id);if(updated)show(updated)}};
   panel.append(form)
  }
  if(o.currentStatus!=='Available'&&o.currentStatus!=='Awaiting price'&&o.currentStatus!=='Awaiting customer confirmation'){const b=button('Manage status',()=>{if(document.fullscreenElement)document.exitFullscreen();const history=document.querySelector('.dispatch-history');history.open=true;const order=[...history.querySelectorAll('.order')].find(x=>x.querySelector('[name=id]')?.value===String(o.id));(order||history).scrollIntoView({behavior:'smooth'})});panel.append(b);const dest=point(o,['Picked up','Out for delivery','Arrived at destination','In Progress'].includes(o.currentStatus));if(valid(dest)){const nav=document.createElement('a');nav.className='btn btn-outline-primary';nav.href='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(dest.lat+','+dest.lng)+'&travelmode=driving';nav.target='_blank';nav.rel='noopener';nav.textContent='Navigate';panel.append(nav)}}
 }
 function marker(o,drop){const p=point(o,drop);if(!map||!valid(p))return;const m=GoogleDeliveryMap.marker(map,p,drop?GoogleDeliveryMap.colors.dropoff:GoogleDeliveryMap.colors.pickup,drop?'B':'A');m.addListener('click',()=>show(o));markers.push(m);}
 function drawMarkers(){
  markers.forEach(m=>m.setMap(null));markers.length=0;
  const visible=selected==null?orders.filter(o=>!declined.has(o.id)):orders.filter(o=>o.id===selected);
  for(const o of visible){marker(o,false);marker(o,true);}
 }
 function clearRoutes(){
  planVersion++;routeRequest?.abort();routeRequest=null;
  clearTimeout(retryTimer);retryTimer=null;
  navigation=null;navigationRoads=[];navigationProgress=null;offRouteCount=0;
  el('navigation-guide').hidden=true;
  routeSet?.clear();
  roadAccess.splice(0).forEach(m=>m.setMap(null));
  routeLine?.setMap(null);routeLine=null;
  planMarkers.forEach(m=>m.setMap(null));planMarkers.length=0;
 }
 function fitRoute(geometry){
  if(!map)return;
  const bounds=new google.maps.LatLngBounds();
  markers.forEach(m=>bounds.extend(m.getPosition()));
  if(position&&valid(position))bounds.extend(position);
  geometry?.coordinates.forEach(([lng,lat])=>bounds.extend({lat,lng}));
  if(!bounds.isEmpty())map.fitBounds(bounds,{top:80,right:35,bottom:Math.min(260,el('dispatch').clientHeight*.38),left:35});
 }
 const same=(a,b)=>a&&b&&Math.abs(a.lat-b.lat)<1e-8&&Math.abs(a.lng-b.lng)<1e-8;
 function selectNavigation(index){
  const road=navigationRoads[index];
  if(!road)return;
  routeLine?.setMap(null);routeSet?.clear();
  roadAccess.splice(0).forEach(m=>m.setMap(null));
  navigation=DeliveryNavigation.create(road);navigationProgress=null;offRouteCount=0;
  GoogleDeliveryMap.routeChoices(el('navigation-alternatives'),navigationRoads,index,selectNavigation);
  if(map){
   routeSet.render(navigationRoads,index,selectNavigation);fitRoute(road.geometry);
   const colors=GoogleDeliveryMap.colors;
   for(const [i,endpoint] of road.waypoints.entries()){
    if(endpoint.offsetMeters<=25)continue;
    const label=i===0?(navigationStage==='Preview'?'A':'Driver'):(navigationStage==='To pickup'?'A':'B');
    const color=label==='A'?colors.pickup:label==='B'?colors.dropoff:colors.driver;
    roadAccess.push(GoogleDeliveryMap.accessMarker(map,endpoint,color,label));
   }
  }
  el('navigation-stage').textContent=navigationStage;
  el('navigation-guide').hidden=false;
  updateProgress(position);
 }
 function updateProgress(gps){
  if(!navigation)return;
  const progress=gps?DeliveryNavigation.progress(navigation,gps,navigationProgress):null;
  if(progress&&progress.distance<80)navigationProgress=progress.along;
  const matched=progress&&progress.distance<80;
  el('navigation-metrics').textContent=(matched?progress.km:navigation.road.km).toFixed(2)+' km · '+(matched?progress.minutes:navigation.road.minutes)+' min'+(matched?' remaining':'');
  const instruction=matched?progress.instruction:navigation.steps.find(s=>s.instruction)?.instruction;
  el('navigation-instruction').textContent=(matched&&progress.instructionMeters!=null?'In '+(progress.instructionMeters>=1000?(progress.instructionMeters/1000).toFixed(1)+' km':progress.instructionMeters+' m')+' · ':'')+(instruction||'Follow the highlighted road route.');
  return progress;
 }
 function rerouteIfNeeded(gps,accuracy){
  if(!navigation||selected==null||navigationStage==='Preview'||routeRequest)return;
  const progress=updateProgress(gps);
  if(!progress)return;
  const threshold=Math.max(60,Math.min(120,accuracy||0)+20);
  if(progress.distance>threshold)offRouteCount++;else offRouteCount=0;
  const departed=progress.distance>150||offRouteCount>=2;
  const refreshTraffic=Date.now()-lastRouteRequest>120000&&lastRouteOrigin&&km(lastRouteOrigin,gps)>.5;
  if(!departed&&!refreshTraffic){
   clearTimeout(retryTimer);retryTimer=null;
   if(el('dispatch-route-status').textContent.startsWith('Off route'))el('dispatch-route-status').textContent='Driving navigation';
   return;
  }
  const recalculate=()=>{
   retryTimer=null;
   const order=orders.find(o=>o.id===selected);
   if(order&&position&&!routeRequest)selectedRoute(order);
  };
  if(departed)el('dispatch-route-status').textContent='Off route. Recalculating when available…';
  if(!retryTimer){const delay=Math.max(0,20000-(Date.now()-lastRouteRequest));retryTimer=setTimeout(recalculate,delay);}
 }
 async function selectedRoute(o){
  clearRoutes();
  const version=planVersion,status=el('dispatch-route-status');
  const pickup=point(o,false),dropoff=point(o,true),origin=position&&valid(position)?{...position}:null;
  if(!valid(pickup)||!valid(dropoff)){status.textContent='This booking has no verified map coordinates.';return;}
  fitRoute();
  status.textContent='Calculating driving route…';
  lastRouteRequest=Date.now();lastRouteOrigin=origin;
  const controller=new AbortController();routeRequest=controller;
  try{
   const r=await fetch('/Driver/BookingRoute',{method:'POST',headers:{'Content-Type':'application/json',RequestVerificationToken:token},body:JSON.stringify({id:o.id,origin}),signal:controller.signal});
   if(!r.ok)throw Error(r.status===429?'Today’s Google Maps quota is exhausted. Try again later.':'Driving route unavailable. Try again later.');
   const q=await r.json();
   if(version!==planVersion||selected!==o.id||controller.signal.aborted)return;
   if(q.orderId!==o.id||!same(q.pickup,pickup)||!same(q.dropoff,dropoff))
    throw Error('The returned route does not match this booking.');
   if(q.arrived){status.textContent='You are near the '+(q.stage==='To pickup'?'pickup':'destination')+'. Verify the delivery status.';return;}
   navigationStage=q.stage;
   const expectedTarget=q.stage==='To pickup'?pickup:dropoff;
   if(!same(q.points[0],origin||pickup)||!same(q.points.at(-1),expectedTarget))throw Error('The returned route does not match this navigation stage.');
   navigationRoads=[q.road,...(q.alternatives||[])].filter(road=>same(road.start.requested,q.points[0])&&same(road.end.requested,q.points.at(-1))&&!road.waypoints.some(p=>p.offsetMeters>1000));
   const far=!navigationRoads.length;
   const access=q.road.waypoints.some(p=>p.offsetMeters>25);
   if(!far)selectNavigation(0);
   status.textContent=far?'A selected point is too far from an accessible road.':(origin?'Driving navigation':'Pickup to destination. Share location to navigate.');
   if(access&&!far)status.textContent+=' · Dashed connectors show off-road access. Driving time covers the blue route only.';
  }catch(e){if(version===planVersion&&!controller.signal.aborted)status.textContent=e.message;}
  finally{if(routeRequest===controller)routeRequest=null;}
 }
 async function accept(id){const r=await fetch('/Driver/AcceptRequest',{method:'POST',headers:{RequestVerificationToken:token},body:new URLSearchParams({id})});el('dispatch-feedback').textContent=r.ok?'Reserved. Enter your proposed price and pickup time.':r.status===409?'This order has already been accepted.':'Unable to accept request.';if(r.ok)selected=id;await refresh()}
 async function plan(){
  if(selected!=null){const order=orders.find(o=>o.id===selected);if(order)await selectedRoute(order);return;}
  clearRoutes();
  const version=planVersion;
  const active=orders.filter(o=>['Accepted','Confirmed','Heading to pickup','Arrived at pickup','Picked up','Out for delivery','Arrived at destination','In Progress'].includes(o.currentStatus)&&valid(point(o,false))&&valid(point(o,true)));
  const sequence=el('dispatch-sequence');sequence.replaceChildren();
  el('dispatch-route-status').textContent='';
  for(const o of active)sequence.append(button('#'+o.id+' · '+o.currentStatus,()=>show(o)));
  if(!position||!active.length)return;
  sequence.append(document.createTextNode(' Optimizing route…'));
  try{
   const r=await fetch('/Driver/Optimize',{method:'POST',headers:{'Content-Type':'application/json',RequestVerificationToken:token},body:JSON.stringify(position)});
   if(!r.ok)throw Error('Route optimization unavailable.');
   const q=await r.json();if(version!==planVersion)return;
   sequence.replaceChildren();
   if(q.message)sequence.append(document.createTextNode(q.message+' '));
   if(q.km!=null)sequence.append(document.createTextNode(q.km.toFixed(2)+' km · '+q.minutes+' min '));
   for(const [i,s] of q.stops.entries()){
    const o=orders.find(o=>o.id===s.id);if(!o)continue;
    sequence.append(button((i+1)+'. '+(s.drop?'Drop-off':'Pickup')+' #'+s.id,()=>show(o)));
    if(map){const m=GoogleDeliveryMap.marker(map,s.point,s.drop?GoogleDeliveryMap.colors.dropoff:GoogleDeliveryMap.colors.pickup,String(i+1));m.addListener('click',()=>show(o));planMarkers.push(m);}
   }
   if(map&&q.geometry){routeLine=GoogleDeliveryMap.line(map,q.geometry);fitRoute(q.geometry)}
  }catch{if(version===planVersion){sequence.replaceChildren();for(const o of active)sequence.append(button('#'+o.id+' · '+o.currentStatus,()=>show(o)));sequence.append(document.createTextNode(' Route optimization unavailable.'));}}
 }
 let lastNearby=0,lastPlanPosition,watch;
 const nearbySeen=new Set(JSON.parse(sessionStorage.getItem("nearbySeen")||"[]"));
 async function nearby(){
  if(!position||Date.now()-lastNearby<120000)return;lastNearby=Date.now();
  try{
   const r=await fetch('/Driver/Nearby',{method:'POST',headers:{'Content-Type':'application/json',RequestVerificationToken:token},body:JSON.stringify(position)});
   if(!r.ok)return;
   for(const o of await r.json()){
    if(nearbySeen.has(o.id)||declined.has(o.id))continue;
    nearbySeen.add(o.id);sessionStorage.setItem("nearbySeen",JSON.stringify([...nearbySeen].slice(-500)));
    const card=document.createElement('div');card.className='dispatch-request';card.dataset.nearbyId=o.id;
    const text=document.createElement('span');text.textContent='Nearby · '+o.pickup+' → '+o.dropoff+' · '+o.deliveryDetails+' · '+(o.pickupKm!=null?o.pickupKm+' km by road':o.directKm+' km direct')+(o.additionalMinutes!=null?' · '+o.additionalMinutes+' min extra':'')+(o.alongRoute?' · Near current route':'')+' · Review when safely parked.';
    card.append(text,button('Accept',()=>accept(o.id),'btn-primary'),button('Decline',()=>{declined.add(o.id);card.remove();refresh()}));el('dispatch-nearby').append(card);
   }
  }catch{}
 } async function refresh(){
  const r=await fetch('/Driver/Dispatch',{cache:'no-store'});if(!r.ok)return;orders=await r.json();
  const incoming=el('dispatch-incoming');incoming.replaceChildren();el('dispatch-nearby').querySelectorAll('[data-nearby-id]').forEach(card=>{if(!orders.some(o=>o.id===Number(card.dataset.nearbyId)&&o.currentStatus==='Available'))card.remove()});
  const available=orders.filter(o=>o.currentStatus==='Available'&&!declined.has(o.id));
  el('dispatch-count').textContent=available.length+' available · '+orders.filter(o=>o.currentStatus!=='Available').length+' assigned';
  const reserved=el('dispatch-reserved');reserved.replaceChildren();
  for(const o of orders.filter(o=>['Awaiting price','Awaiting customer confirmation'].includes(o.currentStatus))){
   reserved.append(button('#'+o.id+' · '+o.currentStatus,()=>show(o)));
  }
  for(const o of available){const row=document.createElement('div');row.className='dispatch-request';const info=document.createElement('span');info.textContent=o.pickup+' → '+o.dropoff+' · '+o.deliveryDetails+' · #'+o.id+(o.currentStatus==='Available'||o.currentStatus==='Awaiting price'?' · Price to propose':o.currentStatus==='Awaiting customer confirmation'?' · Offer $'+o.proposedPrice.toFixed(2):' · $'+o.amount.toFixed(2))+' · '+(o.drivingMinutes??'—')+' min'+(position&&valid(point(o,false))?' · '+km(position,point(o,false)).toFixed(1)+' km to pickup (direct)':' · Share location for pickup distance');info.onclick=()=>show(o);row.append(info,button('Details',()=>show(o)),button('Accept',()=>accept(o.id),'btn-primary'),button('Decline',()=>{declined.add(o.id);refresh()}));incoming.append(row)}
  if(selected){const o=orders.find(x=>x.id===selected);if(o){if(!el('dispatch-detail').querySelector('form:focus-within'))show(o,false);}else{selected=null;sessionStorage.removeItem('dispatch-selected');clearRoutes();el('dispatch-detail').replaceChildren()}}
  drawMarkers();
  const next=JSON.stringify(orders.map(o=>[o.id,o.currentStatus]));if(next!==signature){signature=next;const history=document.querySelector('.dispatch-history');if(!history.querySelector('form:focus-within,form[aria-busy]')){fetch(location.href).then(r=>r.text()).then(html=>{const fresh=new DOMParser().parseFromString(html,'text/html').querySelector('.dispatch-history');if(fresh&&!history.querySelector('form:focus-within,form[aria-busy]'))history.replaceChildren(...fresh.childNodes)})}plan();if(selected==null&&!position)fitRoute()}
 }
 function updateBlue(p){if(!map)return;if(blue)blue.setPosition(p);else blue=GoogleDeliveryMap.marker(map,p,GoogleDeliveryMap.colors.driver,'•');}
 el('locate-driver').onclick=()=>{
  if(watch!=null){navigator.geolocation.clearWatch(watch);watch=null;position=null;sessionStorage.removeItem('dispatch-sharing');blue?.setMap(null);blue=null;el('locate-driver').textContent='Share location';plan();return}
  if(!navigator.geolocation)return;
  watch=navigator.geolocation.watchPosition(p=>{
   const latest={lat:p.coords.latitude,lng:p.coords.longitude};
   updateBlue(latest);const first=!position;position=latest;window.deliveryLocation?.(position);
   if(first){lastPlanPosition=position;plan();nearby();}
   else if(selected!=null){rerouteIfNeeded(position,p.coords.accuracy);nearby();}
   else if(!lastPlanPosition||km(lastPlanPosition,position)>.5){lastPlanPosition=position;plan();nearby();}
  },()=>{if(watch!=null)navigator.geolocation.clearWatch(watch);el('dispatch-feedback').textContent='Location unavailable. Your last update is retained.';watch=null;sessionStorage.removeItem('dispatch-sharing');el('locate-driver').textContent='Share location';},{enableHighAccuracy:true,maximumAge:5000});
  sessionStorage.setItem('dispatch-sharing','1');
  el('locate-driver').textContent='Stop sharing';
 };
 window.addEventListener('delivery-changed',event=>{if(event.detail===0)declined.clear();refresh()});
 window.addEventListener('driver-position',event=>updateBlue(event.detail)); refresh();setInterval(refresh,15000);
 el('show-all-routes').onclick=()=>{selected=null;sessionStorage.removeItem('dispatch-selected');el('dispatch-detail').replaceChildren();drawMarkers();fitRoute();plan()};
 if(sessionStorage.getItem('dispatch-sharing')==='1'&&!el('locate-driver').disabled)el('locate-driver').click();
})();









