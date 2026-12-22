'use strict'
// Append-only GoodNotes revisions. Original paths and approved extracts stay immutable.
async function importNotes(z){
 const meta=JSON.parse(await (await unpack(z,'Aenderungen.json')).text())
 const entries=meta.entries
 if(meta.kind!=='puma-notes1'||!Array.isArray(entries)||!entries.length||entries.length>60)throw Error('Ungültiger Ergänzungsimport.')
 const index=lessonIndex(data),seen=new Set()
 let bytes=0
 for(const x of entries){
  if(!index.has(x.lesson)||!validPath(x.path)||!x.path.endsWith('.pdf')||!z.map[x.path]||
     !/^[a-f0-9]{64}$/.test(x.sha256)||typeof x.id!=='string'||!/^[-a-zA-Z0-9_]{1,80}$/.test(x.id)||
     typeof x.title!=='string'||!x.title.trim()||seen.has(x.id))throw Error('Notiz ohne eindeutige Zuordnung.')
  seen.add(x.id)
  bytes+=z.map[x.path][2]
  if(bytes>110000000)throw Error('Ergänzung bitte in kleinere Pakete teilen.')
  const list=(st.noteFiles??=[])
  const last=list.filter(v=>v.id===x.id).at(-1)
  if(last&&last.lesson!==x.lesson)throw Error('Fach oder Vorlesung der Notiz geändert.')
  const b=await unpack(z,x.path)
  if(await b.slice(0,5).text()!=='%PDF-'||await digest(await b.arrayBuffer())!==x.sha256)throw Error('Notiz beschädigt.')
  const key='notes/'+x.sha256+'.pdf'
  if(!batch.files.has(key))stage(key,b.slice(0,b.size,'application/pdf'))
  if(last?.sha256===x.sha256)continue
  if((x.previous??null)!==(last?.sha256??null))throw Error('Andere Notizversion vorhanden. Reihenfolge prüfen.')
  list.push({id:x.id,lesson:x.lesson,title:x.title,sha256:x.sha256})
  const p=st.oral[x.lesson]
  if(p?.started){
   p.started=false;p.attempt=uid();delete p.version
   if(st.returnOral?.join(' / ')===x.lesson)delete st.returnOral
  }
  st.miss[x.lesson]=true
 }
}
function noteShelf(k){
 const entries=(st.noteFiles||[]).filter(n=>n.lesson===k).reverse(),seen=new Set()
 if(!entries.length)return ''
 return box('GoodNotes · Ergänzungen',small('Private Mitschriften. Neue Versionen werden nicht automatisch als Lernquelle an ChatGPT übergeben.')+
 entries.map(n=>{
  const path='notes/'+n.sha256+'.pdf'
  const title=(seen.has(n.id)?'Früher · ':'')+n.title
  seen.add(n.id)
  return '<div class="item">'+E(title)+(has(path)?externalPDF(path):small('Bitte Ergänzung erneut laden.'))+'</div>'
 }).join(''))
}
function exerciseResult(error){
 const before=structuredClone(st)
 const history=currentHistory(id),last=history.at(-1),d=today()
 if(last?.d===d)return
 const minutes=last?25:45
 const entry={d,minutes,stage:error?0:Math.min(2,(last?.stage||0)+1),score:error?1:3,
  gap:error?'Rechenweg und Fehler kontrollieren':'',next:plus(d,error?1:last?4:2)}
 ;((st.practice??={})[id]??=[]).push(entry)
 st.minutes[d]=(st.minutes[d]||0)+minutes
 delete st.miss[id]
 if(!save()){st=before;throw Error('Übung nicht gespeichert.')}
 draw()
}
function exercisePanel(){
 const last=currentHistory(id).at(-1)
 return box('Eigenständig rechnen',para('Aufgabe in GoodNotes bearbeiten, Buchungssätze vergleichen und Fehler korrigieren.')+
 field('Fehler und nächster Rechenschritt',st.draft['math'+id]||'',bind(st.draft,'math'+id))+
 (last?.d===today()?small('Heute erledigt · nächster Abruf '+date(last.next)):row(primary('Geübt und geprüft',()=>exerciseResult(false))+btn('Fehler nacharbeiten',()=>exerciseResult(true)))))
}
function unitFiles(){
 const groups=new Map()
 const add=(folder,role,path,pages='')=>{
  if(!groups.has(folder))groups.set(folder,new Map())
  groups.get(folder).set(path,{role,path,pages})
 }
 for(const [l,u] of Object.entries(data[B]||{})){
  for(const name of allPaths(u)){
   const unit=name.match(/(?:^|\/)Unit\s*0*(\d+)(?:\s|\/|$)/i)
   const folder=unit?'Unit '+String(Number(unit[1])).padStart(2,'0'):l
   const role=/lösung|lösung/i.test(name)?'Lösung':u.goodnotes.includes(name)?'GoodNotes':/aufgabe|übung/i.test(name)?'Aufgabe':'Original'
   add(folder,role,B+'/'+name)
  }
  for(const [path,r] of approved.get(B+' / '+l)?.paths||[])add(l,'Leseauftrag',path,r)
 }
 for(const f of extra.accountingFolders||[]){
  for(const item of f.files)add(f.title,item.role,B+'/'+item.path,item.pages)
 }
 return box('Buchführung · Material',small('Ordner sind keine zusätzlichen Pflichttermine. Seitenzahlen verweisen auf die ungekürzten Originale.')+
 [...groups].sort(([a],[b])=>a.localeCompare(b,'de',{numeric:true})).map(([folder,entries])=>{
  let main='',solutions=''
  for(const {path,role,pages} of entries.values()){
   const page=parseInt(pages)||1
   const ui='<div class="item">'+small(role+(pages?' · S. '+pages:''))+E(base(path))+
    (has(path)?btn('Öffnen',()=>openFile(path,page))+(/\.pdf$/i.test(path)?externalPDF(path,page):''):small(needPart(path)))+'</div>'
   if(role==='Lösung'||/lösung|lösung/i.test(path))solutions+=ui
   else main+=ui
  }
  const link=lessonChoices(B).includes(folder)?btn('Zur Übung',()=>openLesson(B,folder)):''
  const more=extra.depth?.[B+' / '+folder]
  for(const v of more?.videos||[])if(videoAllowed(v.url))main+='<p><a rel="noopener noreferrer" target="_blank" href="'+E(v.url)+'">'+E(v.title)+'</a></p>'
  for(const b of more?.books||[])if(b.path.startsWith(B+'/'))main+=small(b.title)+(has(b.path)?btn('Lesen',()=>openFile(b.path,b.a)):small(needPart(b.path)))
  return fold(folder,link+main+(solutions?fold('Nach eigenem Versuch · Lösungen',solutions):''))
 }).join(''))
}
