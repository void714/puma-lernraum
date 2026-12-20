'use strict'
let approved=new Map()
function validPath(path){
 return typeof path==='string'&&path.trim()!==''&&!/[\\\x00-\x1f]/.test(path)&&path.split('/').every(x=>x&&x!=='.'&&x!=='..')
}
function lessonIndex(subjects){
 const result=new Map()
 for(const [s,units] of Object.entries(subjects))for(const [l,unit] of Object.entries(units)){
  const key=s+' / '+l
  if(result.has(key)||s.includes('/')||![...unit.original,...unit.goodnotes].every(validPath))throw Error('Uneindeutige Vorlesung oder Dateipfad.')
  result.set(key,{s,unit})
 }
 return result
}
function validateGuides(subjects,x,prior){
 const index=lessonIndex(subjects)
 if(prior?.oralVersion===9&&x?.oralVersion!==9)throw Error('Mündlicher Lernbestand würde fehlen.')
 if(x?.oralVersion!==9)return
 const guides=x.guides
 if(!guides||!vals(guides).some(v=>v?.oral?.length))throw Error('Keine vollständigen Leitfragen.')
 for(const [k,v] of Object.entries(prior?.guides||{})){
  if(v.oral&&(!guides[k]?.oral||v.oral.length>guides[k].oral.length))throw Error('Vorhandene Vorlesung oder Leitfragen fehlen.')
 }
 const rules=legacyRules(x)
 const known=new Set()
 for(const [k,v] of Object.entries(guides)){
  if(!v.oral)continue
  if(!index.has(k)||!v.oral.length&&!v.orientation&&!v.limited)throw Error('Leitfragen ohne passende Vorlesung.')
  if(v.path&&!allPaths(index.get(k).unit).includes(v.path))throw Error('Quellenverweis außerhalb der Vorlesung.')
  if(!v.path&&!v.limited&&!v.orientation)throw Error('Originalquelle fehlt.')
  if(v.sourcePaths&&!explicitPaths(v,index.get(k).unit))throw Error('Ungültige Quellenliste.')
  if(v.oral.some(t=>!t.q.trim()||!t.ref.trim()))throw Error('Leere Frage oder Fundstelle.')
  known.add(fingerprint(k))
 }
 if(x.edition==='10e'&&vals(guides).reduce((n,v)=>n+(v.oral?.length||0),0)!==182)throw Error('Leitfragenbestand 10e unvollständig.')
 if(rules&&keys(rules).some(k=>!known.has(k)))throw Error('Vorlesungen der angegebenen Edition fehlen.')
 for(const [k,a] of Object.entries(x.pilots||{}))if(!guides[k]?.oral||!a||typeof a!=='object')throw Error('Podcast ohne Vorlesung.')
 for(const [k,d] of Object.entries(x.depth||{})){
  if(!index.has(k)||!d||!Array.isArray(d.books||[])||!Array.isArray(d.videos||[]))throw Error('Ungültige Vertiefung.')
  for(const b of d.books||[])if(!validPath(b.path)||!b.path.startsWith(index.get(k).s+'/')||!Number.isInteger(b.a)||b.a<1||!Number.isInteger(b.b)||b.b<b.a)throw Error('Literatur oder Seitenbereich ungültig.')
 }
}
function legacyRules(x){
 return x.edition==='10e'?rules122:x.edition==='10d'?rules12:['10b','10c'].includes(x.edition)?guideRules:null
}
const allPaths=u=>[...u.original,...u.goodnotes]
function explicitPaths(v,u){
 const a=v.sourcePaths
 return Array.isArray(a)&&a.length&&a[0]?.path===v.path&&new Set(a.map(t=>base(t?.path||'').normalize())).size===a.length&&
 a.every(t=>t&&/^[a-f0-9]{64}$/.test(t.sha256)&&validPath(t.path)&&allPaths(u).includes(t.path)&&typeof t.pages==='string'&&t.pages.split(/, */).every(r=>{
  if(!/^[1-9]\d*(?:[–-][1-9]\d*)?$/.test(r))return false
  const [lo,hi]=r.split(/[–-]/).map(Number)
  return (hi??lo)>=lo&&(hi??lo)<100000
 }))
}
function binding(key,v,x,unit){
 return JSON.stringify([key,x.edition,x.contentRevision,v.path,v.page,v.evidence||[],v.oral,v.criteria,v.challenge,x.depth?.[key],v.sourcePaths,unit.questions,[...unit.original].sort(),[...unit.goodnotes].sort(),v.orientation,v.limited])
}
async function approvedSources(subjects,x){
 const index=lessonIndex(subjects),result=new Map()
 result.hashes=new Map()
 for(const [key,v] of Object.entries(x.guides||{})){
  if(!v.path||!v.oral||!index.has(key))continue
  const {s,unit}=index.get(key)
  if(!allPaths(unit).includes(v.path))continue
  const input=binding(key,v,x,unit),version=await digest(utf8.encode(input))
  let paths
  if(v.sourcePaths){
   if(explicitPaths(v,unit)&&sourceApprovals[version]===true)paths=v.sourcePaths.map(t=>[s+'/'+t.path,t.pages])
  }else{
   const rule=legacyRules(x)?.[fingerprint(key)]
   const newer=['10d','10e'].includes(x.edition)
   const check=[v.path,v.page,v.evidence||[],v.oral,...(newer?[v.criteria||'',v.challenge||'',x.depth?.[key]]:[])]
   // Never infer extra filenames from mutable positions. A reviewed mapping
   // for these legacy lessons must be supplied before enabling handoff.
   if(rule&&rule[0]===fingerprint(JSON.stringify(check))&&!rule[2].length&&
      (newer||(!v.criteria&&!v.challenge&&!x.depth?.[key])))paths=[[s+'/'+v.path,rule[1]]]
  }
  if(paths){
   for(const t of v.sourcePaths||[]){
    const k=(s+'/'+t.path).normalize(),known=result.hashes.get(k)||assetDigests[await digest(utf8.encode(k))]
    if(known&&known!==t.sha256)throw Error('Widersprüchliche Dateiprüfwerte.')
    result.hashes.set(k,t.sha256)
   }
   result.set(key,{paths,version,input})
  }
 }
 return result
}
function currentSource(){
 const entry=approved.get(id)
 if(guide!==extra.guides?.[id]||g!==data[sub]?.[lesson]||!entry||entry.input!==binding(id,guide,extra,g))return
 return entry
}
function sources103(){return currentSource()?.paths||[]}
function invalidateAttempts(){
 for(const [key,p] of Object.entries(st.oral)){
  if(p.started&&(!p.version||p.version!==approved.get(key)?.version)){
   p.started=false;p.attempt=uid();delete p.version
   if(st.returnOral?.join(' / ')===key)delete st.returnOral
  }
 }
}
function unverifiedLessons(){
 return keys(extra.guides||{}).filter(k=>{
  const v=extra.guides[k]
  return v.oral?.length&&!v.orientation&&!v.limited&&(!approved.has(k)||!v.evidence?.some(t=>t.trim()))
 }).length
}
function checkAttempt(p){
 if(lock||busy||!guide.evidence?.some(t=>t.trim())||!p.started||!p.version||p!==st.oral[id]||p.version!==currentSource()?.version)throw Error('Quellen oder Fragen geändert. Bitte Gespräch neu starten.')
}
