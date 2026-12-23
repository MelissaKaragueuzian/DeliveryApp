// Local progress tracking along an actual Google route. Distances used for
// matching GPS positions are geographic; displayed estimates come from Google.
(() => {
 const radius=6371000, rad=v=>v*Math.PI/180;
 function measure(path){
  const points=path.map(([lng,lat])=>({lat,lng}));
  const cumulative=[0];
  for(let i=1;i<points.length;i++) {
   const a=points[i-1],b=points[i],x=rad(b.lng-a.lng)*Math.cos(rad((a.lat+b.lat)/2)),y=rad(b.lat-a.lat);
   cumulative.push(cumulative[i-1]+radius*Math.hypot(x,y));
  }
  return {points,cumulative,total:cumulative.at(-1)||0};
 }
 function project(route,position,previous=null){
  const {points,cumulative}=route,scale=Math.cos(rad(position.lat))*radius;
  const xy=p=>[rad(p.lng-position.lng)*scale,rad(p.lat-position.lat)*radius];
  let best=null,near=null;
  for(let i=1;i<points.length;i++){
   const [ax,ay]=xy(points[i-1]),[bx,by]=xy(points[i]),dx=bx-ax,dy=by-ay;
   const length=dx*dx+dy*dy;
   const t=length?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/length)):0;
   const distance=Math.hypot(ax+t*dx,ay+t*dy);
   const along=cumulative[i-1]+t*(cumulative[i]-cumulative[i-1]);
   const candidate={distance,along};
   if(!best||distance<best.distance)best=candidate;
   if(previous!=null&&Math.abs(along-previous)<500&&(!near||distance<near.distance))near=candidate;
  }
  return near&&near.distance<=Math.max(35,best?.distance??0)+15?near:best;
 }
 function create(road){
  const route=measure(road.geometry.coordinates);
  let last=0;
  const steps=(road.steps||[]).map(step=>{
   const start=last;
   const end=project(route,step.end,last)?.along??last;
   last=Math.max(last,end);
   return {...step,startAlong:start,along:last};
  });
  return {...route,road,steps};
 }
 function progress(route,position,previous=null){
  const match=project(route,position,previous);
  if(!match)return null;
  const fraction=route.total>0?Math.min(1,Math.max(0,match.along/route.total)):0;
  const step=route.steps.find(s=>s.startAlong>match.along+12&&s.instruction);
  const current=route.steps.find(s=>s.along>match.along&&s.instruction);
  return {...match,km:route.road.km*(1-fraction),minutes:Math.ceil(route.road.minutes*(1-fraction)),
   instruction:step?.instruction||current?.instruction||'',instructionMeters:step?Math.round(Math.max(0,step.startAlong-match.along)):null};
 }
 window.DeliveryNavigation={create,progress};
})();
