(() => {
 const key=document.querySelector('meta[name="google-maps-browser-key"]')?.content;
 let promise;
 const colors={pickup:'#D51036',dropoff:'#D51036',driver:'#2474df',route:'#FABEC9',routeOutline:'#F46883',alternative:'#858b95'};
 const pinPath='M 0 0 C -3 -5 -16 -18 -16 -29 C -16 -38 -9 -45 0 -45 C 9 -45 16 -38 16 -29 C 16 -18 3 -5 0 0 Z';
 window.GoogleDeliveryMap={
  load(){
   if(promise)return promise;
   promise=new Promise((resolve,reject)=>{
    if(!key){reject(Error('Google Maps is awaiting configuration.'));return;}
    window.__deliveryGoogleReady=()=>resolve(google.maps);
    window.gm_authFailure=()=>{
     const message='Google Maps could not authorize this key or the daily demo quota is exhausted. Try again later or check Settings.';
     for(const id of ['map-status','dispatch-map-status']){const el=document.getElementById(id);if(el)el.textContent=message;}
     reject(Error(message));
    };
    const script=document.createElement('script');
    script.src='https://maps.googleapis.com/maps/api/js?key='+encodeURIComponent(key)+'&v=weekly&loading=async&callback=__deliveryGoogleReady';
    script.async=true;script.onerror=()=>reject(Error('Google Maps unavailable.'));
    document.head.append(script);
   });return promise;
  },
  colors,
  create(container,options={}){
   return new google.maps.Map(container,{center:{lat:33.85,lng:35.85},zoom:8,mapTypeId:'roadmap',streetViewControl:false,mapTypeControl:false,fullscreenControl:true,gestureHandling:'cooperative',
    styles:[{featureType:'poi.business',elementType:'labels',stylers:[{visibility:'off'}]}],...options});
  },
  fit(map,points,geometry,padding=48){
   const bounds=new google.maps.LatLngBounds();
   for(const p of points||[])if(p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng))bounds.extend(p);
   for(const [lng,lat] of geometry?.coordinates||[])bounds.extend({lat,lng});
   if(!bounds.isEmpty())map.fitBounds(bounds,padding);
  },
  routeSet(map){
   let lines=[];
   return {
    clear(){lines.forEach(l=>l.setMap(null));lines=[];},
    render(roads,index,onSelect){
     this.clear();
     roads.forEach((road,i)=>{
      if(i===index)return;
      const line=GoogleDeliveryMap.line(map,road.geometry,{alternative:true});
      if(onSelect)line.addListener('click',()=>onSelect(i));lines.push(line);
     });
     if(roads[index]){const line=GoogleDeliveryMap.line(map,roads[index].geometry);lines.push(line);}
    },
    get lines(){return [...lines];}
   };
  },
  routeChoices(container,roads,index,onSelect){
   container.replaceChildren();
   roads.forEach((road,i)=>{
    const button=document.createElement('button');button.type='button';button.className='btn btn-sm '+(i===index?'btn-primary':'btn-outline-secondary');
    button.textContent=(i===0?'Fastest':'Alternative '+i)+' · '+road.km.toFixed(2)+' km · '+road.minutes+' min';
    button.setAttribute('aria-pressed',String(i===index));button.onclick=()=>onSelect(i);container.append(button);
   });
  },
  accessMarker(map,endpoint,color,label){
   const marker=new google.maps.Marker({map,position:endpoint.roadPoint,title:'Road access for '+label+' · '+endpoint.offsetMeters+' m away',
    icon:{path:google.maps.SymbolPath.CIRCLE,scale:6,fillColor:'#fff',fillOpacity:1,strokeColor:color,strokeWeight:3},zIndex:10});
   // A dashed access connector is intentionally separate from the driving geometry.
   const connector=new google.maps.Polyline({map,path:[endpoint.requested,endpoint.roadPoint],geodesic:false,strokeOpacity:0,
    strokeColor:'#59616e',strokeWeight:2,icons:[{icon:{path:'M 0,-1 0,1',strokeOpacity:1,strokeColor:'#59616e',scale:3},offset:'0',repeat:'12px'}],clickable:false,zIndex:5});
   const setMap=marker.setMap.bind(marker);
   marker.setMap=value=>{connector.setMap(value);setMap(value);};
   return marker;
  },
  point(p){return {lat:p.lat,lng:p.lng}},
  line(map,geometry,{alternative=false}={}){
   const path=geometry.coordinates.map(([lng,lat])=>({lat,lng}));
   const outline=alternative?null:new google.maps.Polyline({map,path,geodesic:false,strokeColor:colors.routeOutline,strokeOpacity:1,strokeWeight:11,clickable:false,zIndex:3});
   const line=new google.maps.Polyline({map,path,geodesic:false,strokeColor:alternative?colors.alternative:colors.route,strokeOpacity:alternative?.78:1,strokeWeight:alternative?6:7,zIndex:alternative?1:4});
   if(outline){const setMap=line.setMap.bind(line);line.setMap=value=>{outline.setMap(value);setMap(value);};}
   return line;
  },
  marker(map,point,color,label,draggable=false){
   const driver=color===colors.driver;
   return new google.maps.Marker({map,position:point,draggable,title:driver?'Driver location':label==='A'?'Pickup':label==='B'?'Drop-off':'Stop '+label,
    label:{text:label,color:'#fff',fontWeight:'700',fontSize:'13px'},
    icon:driver?{path:google.maps.SymbolPath.CIRCLE,scale:11,fillColor:color,fillOpacity:1,strokeColor:'#fff',strokeWeight:3}
      :{path:pinPath,anchor:new google.maps.Point(0,0),labelOrigin:new google.maps.Point(0,-29),scale:.95,fillColor:color,fillOpacity:1,strokeColor:'#fff',strokeOpacity:1,strokeWeight:2},
    zIndex:driver?30:20});
  }
 };
})();
