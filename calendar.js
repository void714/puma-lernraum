'use strict'
const colors={'Buchführung':'#3876c6','Organisationspsychologie':'#8b62bc','Marketing':'#32956e','Grundlagen PuMa':'#c68a35','Zivilrecht':'#c45b60','Organisationssoziologie':'#398c9c','Schlüsselkompetenzen':'#85858b'}
let calDate='',calView='Monat'
const weekday=d=>new Date(d+'T12:00:00').getDay()
const validDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&iso(new Date(d+'T12:00:00'))===d
const total=items=>items.reduce((n,t)=>n+t.m,0)
const clockMinutes=n=>n>=60?Math.floor(n/60)+' h'+(n%60?' '+n%60+' min':''):n+' min'
const tint=s=>colors[s]||'#697582'
function dailyBudget(d){
 if(st.limits[d]!=null)return st.limits[d]
 if(st.holiday||['2026-12-25','2026-12-26'].includes(d))return 210
 return st.week[weekday(d)]??[180,195,195,60,210,120,195][weekday(d)]
}
function examInfo(s){
 const info=st.dates[s]?'Eigener Termin':extra.dates?.[s]?.[1]||''
 return {date:end(s),info,label:/Generalprobe/i.test(info)?'Generalprobe':/Konzept/i.test(info)?'Prüfung (vorläufig)':'Prüfung'}
}
function currentHistory(k){
 const a=st.oral[k]?.history||[],b=st.practice?.[k]||[]
 return [...a,...b].sort((a,b)=>a.d.localeCompare(b.d))
}
// One deterministic forecast. Future successes are simulated only in this function.
function calendarPlan(origin=today()){
 const dates=keys(data).map(end).filter(validDay).sort()
 const until=[origin,dates.at(-1)||plus(origin,42),extra.mock?.[2]].filter(validDay).sort().at(-1)
 const last=until>plus(origin,730)?plus(origin,730):until
 const days={},pending=[],overflow=[],unknown=[]
 const day=d=>days[d]??={items:[],done:[],events:[],budget:dailyBudget(d)}
 const mock=extra.mock
 const queue=(t,earliest,deadline,m,kind,step=0)=>pending.push({t,earliest,deadline,m,kind,step,s:t.s||M,name:t.s||'Marketing · Probeklausur'})
 for(const s of keys(data)){
  const exam=examInfo(s),hasDate=validDay(exam.date)
  if(hasDate)day(exam.date).events.push({s,name:exam.label,info:exam.info})
  else unknown.push(s)
  const deadline=hasDate?plus(exam.date,-1):last
  for(const [i,l] of ordered(s).entries()){
   const k=s+' / '+l,v=extra.guides[k],history=currentHistory(k),h=history.at(-1)
   const t={k,s,l,last:h,order:i,orientation:!!v.orientation,gap:!!h&&(!!h.gap||h.score<2)}
   for(const [j,x] of history.entries())if(validDay(x.d))day(x.d).done.push({t,s,m:x.minutes??(j||v.orientation?15:50),name:s,kind:'Erledigt'})
   if(v.limited||h&&v.orientation||deadline<origin)continue
   const target=s===M&&i<8&&validDay(mock?.[2])&&!st.done.mock? [deadline,plus(mock[2],-1)].sort()[0]:deadline
   t.finalDay=deadline
   if(h){
    const due=st.miss[k]?origin:whenDue(s,h)||origin
    const ready=due>deadline?deadline:due
    if(h.d<deadline)queue(t,ready<=h.d?plus(h.d,1):ready,deadline,s===B?25:15,'Wiederholung',Math.max(1,h.stage||1))
   }else{
    const earliest=s===B&&l.startsWith('05')&&!st.miss[k]?plus(deadline,-16):origin
    queue(t,earliest,target,s===B?45:initialMins(k),s===B?'Übung':'Erarbeitung')
   }
  }
 }
 if(mock&&validDay(mock[2])&&!st.done.mock&&mock[2]>=origin){
  queue('mock',mock[1],mock[2],30,'Übung')
  day(mock[2]).events.push({s:M,name:'Abgabe Probeklausur',info:'Frist · 23:59'})
 }
 const cardDays=new Set(dueCards(last).filter(c=>!st.paused[c.key]).map(c=>c.due>origin?c.due:st.done[origin]?plus(origin,1):origin))
 for(const d of cardDays)if(d<=last)pending.push({t:'review',s:'',m:10,name:'Lernkarten',kind:'Wiederholung',earliest:d,deadline:last})
 for(let d=origin;d<=last;d=plus(d,1)){
  const row=day(d),used=new Set()
  const reserve=row.events.some(e=>e.name.startsWith('Prüfung')) ? 0.5 : 0.8
  let room=Math.floor(row.budget*reserve)-(st.minutes[d]||0)
  const rank=x=>{
   if(x.t==='mock'||x.t==='review')return -5000
   if(st.picks[d]===x.t.k||st.miss[x.t.k])return -4000
   const slack=diff(x.deadline,d)-(x.step===0?5:1)
   const projected=x.step>0&&!x.t.last
   return slack-(x.t.gap?100:0)+(projected?60+x.step*4:x.step?-15:0)+(used.has(x.s)?6:0)
  }
  while(room>0){
   const pause=row.items.length?st.pause:0
   const next=pending.filter(x=>!(x.t==='review'&&row.items.some(y=>y.t==='review'))&&x.earliest<=d&&x.deadline>=d&&x.m+pause<=room)
    .sort((a,b)=>rank(a)-rank(b)||a.t.order-b.t.order)[0]
   if(!next)break
   pending.splice(pending.indexOf(next),1)
   row.items.push(next);used.add(next.s);room-=next.m+pause
   const t=next.t
   if(!t.k||t.orientation||next.step>=3||d>=t.finalDay)continue
   const step=next.step+1
   const nextDay=step===3?[plus(t.finalDay,-7),plus(d,3)].sort().at(-1):plus(d,step)
   const earliest=nextDay>t.finalDay?t.finalDay:nextDay
   if(earliest>d)queue({...t,gap:false,last:null},earliest,t.finalDay,t.s===B?25:15,'Wiederholung',step)
  }
  row.used=total(row.items)+Math.max(0,row.items.length-1)*st.pause+(st.minutes[d]||0)
  for(const x of pending.filter(t=>t.deadline<=d)){
   overflow.push(x);pending.splice(pending.indexOf(x),1)
  }
 }
 overflow.push(...pending)
 return {days,overflow,unknown,last}
}
function taskTopic(x){
 const l=x.t?.l
 if(!l)return x.t==='review'?'Fällige Karten abrufen':x.name
 const title=extra.guides[x.t.k]?.title?.trim()
 const label=l.replace(/^(\d+)\s+/,(_,n)=>(x.s===B?'Unit ':'Vorlesung ')+Number(n)+' · ')
 return title&&!label.toLowerCase().includes(title.toLowerCase())?label+' – '+title:label
}
function outlook(p,d){
 return box('Die nächsten drei Tage',[1,2,3].map(i=>{
  const k=plus(d,i),r=p.days[k],items=r?.items||[]
  const date=new Date(k+'T12:00:00').toLocaleDateString('de-DE',{weekday:'short',day:'numeric',month:'short'})
  const rows=[...(r?.events||[]),...items].map(x=>'<span style="--subject:'+tint(x.s)+'">'+E((x.s?x.s+' · ':'')+taskTopic(x))+'</span>')
  return '<button class="preview" data-b="'+act(()=>{calDate=k;calView='Tag';go(3)})+'"><b>'+E(date)+'</b><small>'+clockMinutes(total(items))+'</small>'+(rows.join('')||'<span>Keine Aufgaben geplant</span>')+'</button>'
 }).join(''))
}
function taskRows(items){
 return items.map(x=>{
  const t=x.t
  return '<button class="calTask" style="--subject:'+tint(x.s)+'" data-b="'+act(()=>start(t,x.m))+'"><span>'+E(x.kind+' · '+x.name)+'</span><b>'+E(taskTopic(x))+'</b><small>'+x.m+' min</small></button>'
 }).join('')
}
function dayAgenda(d,row){
 const tasks=row?.items||[],done=row?.done||[]
 return (row?.events||[]).map(x=>'<div class="calExam" style="--subject:'+tint(x.s)+'">'+E(x.name+' · '+x.s)+'<br>'+E(x.info)+'</div>').join('')+
 small('Lernzeit '+clockMinutes(total(tasks)+(st.minutes[d]??total(done)))+' · Budget '+clockMinutes(dailyBudget(d)))+
 (tasks.length>1&&st.pause?small('Pausen separat · '+(tasks.length-1)+' × '+st.pause+' min'):'')+
 taskRows(tasks)+(done.length?fold('Erledigt · '+done.length,taskRows(done)): '')+
 (!tasks.length&&!done.length?small('Keine Lernaufgabe eingeplant.'):'')
}
function bottleneck(p){
 return (p.unknown.length?small('Prüfungstermin fehlt · '+p.unknown.join(', ')):'')+(p.overflow.length?
 fold('Zeit fehlt · '+p.overflow.length+' Aufgaben · mindestens '+clockMinutes(total(p.overflow)),para('Bis zur jeweiligen Frist passt kein freier Block mehr. Zeitbudget oder Schwerpunkt prüfen.')+taskRows(p.overflow)): '')
}
function calendarToday(){
 const p=calendarPlan(),d=today()
 const row=p.days[d],spent=st.minutes[d]||0
 const ratio=Math.min(100,Math.round(100*spent/Math.max(1,row.budget)))
 const label=new Date(d+'T12:00:00').toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'})
 return '<article class="overview"><div><small>'+E(label)+'</small><h2>'+row.items.length+' '+(row.items.length===1?'Aufgabe':'Aufgaben')+' offen</h2>'+
 btn('Kalender öffnen',()=>{calDate=d;go(3)},'quiet')+'</div><div class="ring" style="--pct:'+ratio+'%"><b>'+spent+' min<small>von '+row.budget+'</small></b></div></article>'+
 box('Dein Tag',dayAgenda(d,row)+bottleneck(p))+outlook(p,d)
}
function calendarView(){
 const p=calendarPlan(),now=today()
 let d=calDate||now
 const month=d.slice(0,7)+'-01'
 const monday=x=>plus(x,-((weekday(x)+6)%7))
 const first=calView==='Monat'?monday(month):calView==='Woche'?monday(d):d
 const move=n=>{
  if(calView==='Monat'){
   const next=new Date(month+'T12:00:00');next.setMonth(next.getMonth()+n);calDate=iso(next)
  }else calDate=plus(d,n*(calView==='Woche'?7:1))
  draw()
 }
 const head=new Date(d+'T12:00:00').toLocaleDateString('de-DE',{month:'long',year:'numeric'})
 const controls='<div class="calControls"><div class="segments">'+['Monat','Woche','Tag'].map(x=>btn(x,()=>{calView=x;draw()},x===calView?'active':'')).join('')+'</div>'+btn('Heute',()=>{calDate=now;draw()},'quiet')+'</div>'
 const arrows='<div class="calNav">'+btn('‹',()=>move(-1))+'<b>'+E(head)+'</b>'+btn('›',()=>move(1))+'</div>'
 const dots=x=>{
  const entries=[...(x?.events||[]),...(x?.items||[]),...(x?.done||[])]
  const subjects=[...new Set(entries.map(a=>a.s))]
  return subjects.map(s=>{
   const a=entries.find(v=>v.s===s),name=taskTopic(a)
   const short=name.replace(/^Vorlesung /,'VL ').replace(/^Termin /,'')
   return '<i style="--subject:'+tint(s)+'" title="'+E(s+' · '+name)+'">'+E(short)+'</i>'
  }).join('')
 }
 const grid=calView==='Monat'?'<div class="month">'+['Mo','Di','Mi','Do','Fr','Sa','So'].map(n=>'<b>'+n+'</b>').join('')+
 Array.from({length:42},(_,i)=>{
  const k=plus(first,i),x=p.days[k],n=x?.used??st.minutes[k]??0
  return '<button aria-label="'+k+'" class="'+(k===d?'chosen ':'')+(k===now?'now ':'')+(k.slice(0,7)!==d.slice(0,7)?'outside':'')+'" data-b="'+act(()=>{calDate=k;draw()})+'">'+Number(k.slice(-2))+(x?.events.length?' •':'')+'<span>'+dots(x)+'</span><small>'+(n?Math.floor(n/60)+':'+String(n%60).padStart(2,'0'):'')+'</small></button>'
 }).join('')+'</div>':''
 const legend='<div class="legend">'+keys(data).map(s=>'<span><i style="background:'+tint(s)+'"></i>'+E(s)+'</span>').join('')+'</div>'
 const agenda=k=>'<section class="calDay"><h3>'+E(new Date(k+'T12:00:00').toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'}))+'</h3>'+dayAgenda(k,p.days[k])+
 fold('Tagesbudget ändern',field('Minuten',dailyBudget(k),v=>{st.limits[k]=Math.max(0,Math.min(480,Math.round(Number(v)||0)));save();draw()},'number')+
 row([60,180,210,240,330].map(n=>btn(clockMinutes(n),()=>{st.limits[k]=n;save();draw()})).join('')+btn('Standard',()=>{delete st.limits[k];save();draw()})))+'</section>'
 return box('Lernkalender',controls+arrows+grid+legend+small('20 % Reserve, an Prüfungstagen 50 % · Vorschau bei erfolgreichem Abruf. Prüfungen separat. 25. und 26.12. optional verlängern.')+bottleneck(p)+
 (calView==='Woche'?Array.from({length:7},(_,i)=>agenda(plus(first,i))).join(''):agenda(d)))
}
