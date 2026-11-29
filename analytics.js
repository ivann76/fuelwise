/* Read-only analytics: never modifies records or browser storage. */
(function(root){
 const standard=['Petronas','Shell','Petron','Caltex','BHPetrol'];
 const key=s=>String(s||'').trim().toLowerCase();
 function analyse(records,grade){
  const brands=new Map(standard.map(b=>[key(b),b]));
  for(const r of records) if(key(r.brand)&&!brands.has(key(r.brand))) brands.set(key(r.brand),r.brand.trim());
  const rows=[...brands].map(([id,brand])=>({id,brand,count:0,km:0,litres:0,active:0,samples:[]}));
  const lookup=new Map(rows.map(r=>[r.id,r]));
  for(const r of records){if(r.grade!==grade)continue;const a=lookup.get(key(r.brand));if(!a)continue;
   if(r.status==='active'){a.active++;continue;}
   if(r.status!=='complete'||!Number.isFinite(r.km)||r.km<=0||!Number.isFinite(r.litres)||r.litres<=0)continue;
   a.count++;a.km+=r.km;a.litres+=r.litres;a.samples.push(r.km/r.litres);
  }
  const total=rows.reduce((s,r)=>s+r.count,0),litres=rows.reduce((s,r)=>s+r.litres,0),km=rows.reduce((s,r)=>s+r.km,0),baseline=litres?km/litres:null,priorLitres=total?2*litres/total:0;
  for(const r of rows){r.eff=r.count?r.km/r.litres:null;r.score=r.count?(r.km+baseline*priorLitres)/(r.litres+priorLitres):null;r.level=r.count===0?'No data':r.count<3?'Limited':r.count<5?'Building':'Better sampled';}
  rows.sort((a,b)=>(b.score??-1)-(a.score??-1)||b.count-a.count||a.brand.localeCompare(b.brand));
  const eligible=rows.filter(r=>r.count>=3),leader=eligible[0]||null;
  const pending=rows.filter(r=>r.active>0);
  const next=[...rows].filter(r=>!r.active).sort((a,b)=>a.count-b.count||a.brand.localeCompare(b.brand))[0]||null;
  return {rows,total,baseline,leader,next,pending,balanced:rows.every(r=>r.count>=5)};
 }
 root.FuelAnalytics={analyse};
 if(typeof module!=='undefined')module.exports={analyse};
})(typeof globalThis!=='undefined'?globalThis:this);
