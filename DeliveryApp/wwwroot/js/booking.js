(() => {
 const form=document.querySelector('#booking'),get=id=>document.getElementById(id);
 const token=form.querySelector('[name=__RequestVerificationToken]').value;
 const stops=[...form.querySelectorAll('[data-stop]')],points={},markers={},versions={Pickup:0,Dropoff:0},timers={};
 let selected='Pickup',map,routeSet,routeVersion=0,routeTimer,routeRequest,latestRoute;
 let routes=[],selectedRouteIndex=0;
 const roadMarkers=[];
 const feedback=text=>get('route-feedback').textContent=text;
 async function send(action,body,signal){
  const headers={RequestVerificationToken:token};
  if(typeof body==='string')headers['Content-Type']='application/json';
  const response=await fetch('/Client/'+action,{method:'POST',headers,body,signal});
  if(!response.ok){
   if(response.status===429)throw Error('Today’s Google Maps quota is exhausted. You can still request a driver.');
   if(action==='RoutePreview'&&[400,422].includes(response.status))throw Error('No verified driving route found. Try moving a pin closer to an accessible road.');
   throw Error('Location or mapping service unavailable.');
  }
  return response.json();
 }
 function choose(key){selected=key;stops.forEach(e=>e.querySelector('.pin-mode').setAttribute('aria-pressed',String(e.dataset.stop===key)));form.querySelector('.locate span').textContent=key==='Pickup'?'pickup':'drop-off'}
 function clearRoute(){
  routeVersion++;
  clearTimeout(routeTimer);
  routeRequest?.abort();
  routeRequest=null;
  latestRoute=null;
  routeSet?.clear();routes=[];selectedRouteIndex=0;
  roadMarkers.splice(0).forEach(marker=>marker.setMap(null));
  get('booking-alternatives').replaceChildren();get('road-suggestions').replaceChildren();get('retry-route').hidden=true;
  get('km').textContent=get('duration').textContent='—';
  feedback('');
 }
 function reset(key){
  versions[key]++;clearTimeout(timers[key]);clearRoute();
  delete points[key];get(key+'Latitude').value=get(key+'Longitude').value='';
  markers[key]?.setMap(null);delete markers[key];
  get('book').disabled=true;
  return versions[key];
 }
 function marker(key){
  if(!map||!points[key])return;
  markers[key]?.setMap(null);
  const colors=GoogleDeliveryMap.colors;
  const m=GoogleDeliveryMap.marker(map,points[key],key==='Pickup'?colors.pickup:colors.dropoff,key==='Pickup'?'A':'B',true);
  m.addListener('dragstart',()=>{
   clearRoute();versions[key]++;
   delete points[key];get(key+'Latitude').value=get(key+'Longitude').value='';
   get('book').disabled=true;
   feedback('Moving location…');
  });
  m.addListener('dragend',e=>put(key,{lat:e.latLng.lat(),lng:e.latLng.lng()}));markers[key]=m;
 }
 function samePoint(a,b){return a&&b&&Math.abs(a.lat-b.lat)<1e-8&&Math.abs(a.lng-b.lng)<1e-8}
 function renderRoute(index){
  const q=routes[index];if(!q)return;
  selectedRouteIndex=index;
  const colors=GoogleDeliveryMap.colors,warnings=[],fitPoints=[points.Pickup,points.Dropoff];
  roadMarkers.splice(0).forEach(marker=>marker.setMap(null));
  get('road-suggestions').replaceChildren();
  for(const [key,label,endpoint,color] of [['Pickup','A',q.start,colors.pickup],['Dropoff','B',q.end,colors.dropoff]]){
   if(endpoint.offsetMeters<=25)continue;
   warnings.push((key==='Pickup'?'Pickup A':'Drop-off B')+': nearest drivable point is '+endpoint.offsetMeters+' m away.');
   if(map)roadMarkers.push(GoogleDeliveryMap.accessMarker(map,endpoint,color,label));
   fitPoints.push(endpoint.roadPoint);
   const button=document.createElement('button');button.className='btn btn-sm btn-outline-primary';button.type='button';
   button.textContent='Use road point for '+label;
   button.onclick=()=>put(key,{lat:endpoint.roadPoint.lat,lng:endpoint.roadPoint.lng});
   get('road-suggestions').append(button);
  }
  if(warnings.length)warnings.push('Dashed connectors show off-road access. Distance and time cover the blue driving route only.');
  get('km').textContent=q.km.toFixed(2)+' km';get('duration').textContent=q.minutes+' min';
  feedback(warnings.join(' '));
  GoogleDeliveryMap.routeChoices(get('booking-alternatives'),routes,index,renderRoute);
  if(map){routeSet.render(routes,index,renderRoute);GoogleDeliveryMap.fit(map,fitPoints,q.geometry);}
 }
 async function preview(){
  const version=routeVersion;
  if(!points.Pickup||!points.Dropoff)return;
  const pickup={...points.Pickup},dropoff={...points.Dropoff};
  if(samePoint(pickup,dropoff)){get('book').disabled=true;feedback('Select distinct locations.');return;}
  get('book').disabled=false;feedback('Calculating route…');
  routeRequest?.abort();
  const request=new AbortController();routeRequest=request;
  try{
   const q=await send('RoutePreview',JSON.stringify({pickup,dropoff}),request.signal);
   if(version!==routeVersion||request.signal.aborted)return;
   if(!samePoint(q.start.requested,pickup)||!samePoint(q.end.requested,dropoff)||!samePoint(points.Pickup,pickup)||!samePoint(points.Dropoff,dropoff))
    throw Error('The route does not match your selected locations. Please recalculate.');
   latestRoute=q;
   routes=[q,...(q.alternatives||[])].filter(r=>samePoint(r.start.requested,pickup)&&samePoint(r.end.requested,dropoff));
   renderRoute(0);get('retry-route').hidden=true;
  }catch(error){if(version===routeVersion&&!request.signal.aborted){routeSet?.clear();feedback(error.message==='Location or mapping service unavailable.'?'Route estimate unavailable. You can still request a driver.':error.message);get('retry-route').hidden=false;}}
  finally{if(routeRequest===request)routeRequest=null;}
 }
 async function put(key,p,typedLabel){
  const version=reset(key),section=get(key).closest('section'),info=section.querySelector('.pin-coords');
  info.textContent='Checking location…';section.querySelector('.places').replaceChildren();
  try{
   const area=await send('Locate',JSON.stringify(p));if(version!==versions[key])return;
   points[key]=p;get(key+'Latitude').value=p.lat;get(key+'Longitude').value=p.lng;
   section.querySelector('.manual-lat').value=p.lat;section.querySelector('.manual-lng').value=p.lng;
   get(key).value=(typedLabel||area.city).slice(0,180);info.textContent=[area.city,area.district,area.governorate].filter((v,i,a)=>a.indexOf(v)===i).join(' · ');
   marker(key);if(map){if(points.Pickup&&points.Dropoff){const b=new google.maps.LatLngBounds();b.extend(points.Pickup);b.extend(points.Dropoff);map.fitBounds(b)}else{map.setCenter(p);map.setZoom(14)}}
   if(key==='Pickup'&&!points.Dropoff)choose('Dropoff');
   if(points.Pickup&&points.Dropoff){get('book').disabled=false;routeTimer=setTimeout(preview,400);}
   send('Street',JSON.stringify(p)).then(a=>{if(version===versions[key]&&a.street&&!typedLabel)info.textContent=a.street;}).catch(()=>{});
  }catch{if(version===versions[key])info.textContent='Choose a valid location within Lebanon.';}
 }
 GoogleDeliveryMap.load().then(()=>{
  map=GoogleDeliveryMap.create(get('route-map'));routeSet=GoogleDeliveryMap.routeSet(map);
  map.addListener('click',e=>put(selected,{lat:e.latLng.lat(),lng:e.latLng.lng()}));
  Object.keys(points).forEach(marker);if(latestRoute&&points.Pickup&&points.Dropoff)renderRoute(selectedRouteIndex);
 }).catch(e=>{get('map-status').textContent=e.message+' Use saved locations, current location, or manual coordinates.';});
 for(const section of stops){
  const key=section.dataset.stop,input=get(key),results=section.querySelector('.places');
  section.querySelector('.pin-mode').onclick=()=>choose(key);
  input.onfocus=()=>choose(key);
  async function search(){
   const query=input.value.trim(),version=versions[key];results.replaceChildren();if(query.length<3)return;
   try{const options=await send('Autocomplete',new URLSearchParams({query}));if(version!==versions[key])return;
    for(const option of options){
     const b=document.createElement('button');b.type='button';b.textContent=option.label;
     b.onclick=async()=>{
      const selectionVersion=reset(key);
      results.replaceChildren();
      try{
       const place=await send('PlaceDetails',new URLSearchParams({id:option.id}));
       if(selectionVersion===versions[key])put(key,place.point,option.label||input.value.trim());
      }catch(error){if(selectionVersion===versions[key])feedback(error.message);}
     };
     results.append(b);
    }
    if(!options.length)results.textContent='No addresses found.';
   }catch{if(version===versions[key])results.textContent='Address search unavailable. Set coordinates or use current location.';}
  }
  input.oninput=()=>{reset(key);results.replaceChildren();timers[key]=setTimeout(search,500)};
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(timers[key]);search()}};
  section.querySelector('.search').onclick=()=>{clearTimeout(timers[key]);search()};
  section.querySelector('.manual-location').onclick=()=>{const lat=section.querySelector('.manual-lat'),lng=section.querySelector('.manual-lng');if(lat.value&&lng.value)put(key,{lat:Number(lat.value),lng:Number(lng.value)},input.value)};
 }
 form.querySelector('.locate').onclick=()=>{const key=selected,version=reset(key);navigator.geolocation?.getCurrentPosition(p=>{if(version===versions[key])put(key,{lat:p.coords.latitude,lng:p.coords.longitude})},()=>feedback('Location unavailable. Enter coordinates or choose an address.'),{timeout:10000})};
 get('saved')?.addEventListener('change',e=>{const o=e.target.selectedOptions[0];if(o.value)put(selected,{lat:Number(o.dataset.lat),lng:Number(o.dataset.lng)},o.textContent);e.target.value=''});
 const schedule=get('Scheduled');
 get('retry-route').onclick=()=>{get('retry-route').hidden=true;preview();};
 document.querySelectorAll('[name=pickupMode]').forEach(r=>r.onchange=()=>{if(r.checked){const show=r.value==='scheduled';get('schedule-field').hidden=!show;schedule.required=show;if(!show)schedule.value=''}});
 if(schedule.value){document.querySelector('[name=pickupMode][value=scheduled]').checked=true;get('schedule-field').hidden=false;schedule.required=true}
 for(const key of ['Pickup','Dropoff']){const lat=get(key+'Latitude').value,lng=get(key+'Longitude').value;if(lat&&lng)put(key,{lat:Number(lat),lng:Number(lng)},get(key).value)}
 form.addEventListener('submit',e=>{if(!points.Pickup||!points.Dropoff){e.preventDefault();return;}get('book').disabled=true});
})();
