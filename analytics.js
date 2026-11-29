/* Read-only analytics: never modifies records or browser storage. */
(function(root){
 const standard=['Petronas','Shell','Petron','Caltex','BHPetrol'];
 const key=s=>String(s||'').trim().toLowerCase();
 const minimum={count:3,litres:90,km:900},target={count:5,litres:150,km:1500};
 const progress=(r,t)=>Math.min(r.count/t.count,r.litres/t.litres,r.km/t.km);
 const validLitres=r=>Number.isFinite(r.litres)&&r.litres>0;
 function analyse(records,grade){
  const brands=new Map(standard.map(b=>[key(b),b]));
  for(const r of records) if(key(r.brand)&&!brands.has(key(r.brand))) brands.set(key(r.brand),r.brand.trim());
  const rows=[...brands].map(([id,brand])=>({id,brand,count:0,km:0,litres:0,active:0}));
  const lookup=new Map(rows.map(r=>[r.id,r]));
  for(const r of records){if(r.grade!==grade)continue;const a=lookup.get(key(r.brand));if(!a)continue;
   if(r.status==='active'){a.active++;continue;}
   if(r.status!=='complete'||!Number.isFinite(r.km)||r.km<=0||!validLitres(r))continue;
   a.count++;a.km+=r.km;a.litres+=r.litres;
  }
  const total=rows.reduce((s,r)=>s+r.count,0),litres=rows.reduce((s,r)=>s+r.litres,0),km=rows.reduce((s,r)=>s+r.km,0),baseline=litres?km/litres:null,priorLitres=total?2*litres/total:0;
  const fills=records.filter(r=>r.grade===grade&&validLitres(r)&&['active','complete'].includes(r.status));
  const averageRefill=fills.length?Math.round(fills.reduce((s,r)=>s+r.litres,0)/fills.length*100)/100:40;
  for(const r of rows){
   r.eff=r.count?r.km/r.litres:null;
   r.score=r.count?(r.km+baseline*priorLitres)/(r.litres+priorLitres):null;
   r.eligible=progress(r,minimum)>=1;r.progress=progress(r,target);
   r.level=!r.count?'No data':!r.eligible?'Limited':r.progress<1?'Building':'Better sampled';
  }
  rows.sort((a,b)=>(b.score??-1)-(a.score??-1)||b.progress-a.progress||a.brand.localeCompare(b.brand));
  const eligible=rows.filter(r=>r.eligible),leader=eligible[0]||null,runnerUp=eligible[1]||null;
  const pending=rows.filter(r=>r.active>0);
  const next=[...rows].filter(r=>!r.active).sort((a,b)=>a.progress-b.progress||a.count-b.count||a.litres-b.litres||a.km-b.km||a.brand.localeCompare(b.brand))[0]||null;
  return {rows,total,baseline,leader,runnerUp,next,pending,balanced:rows.every(r=>r.progress>=1),averageRefill,hasRefills:fills.length>0,minimum,target};
 }
 root.FuelAnalytics={analyse};
 if(typeof module!=='undefined')module.exports={analyse};
})(typeof globalThis!=='undefined'?globalThis:this);
