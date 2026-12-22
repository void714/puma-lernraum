'use strict'
// No persistent writes during parsing. The recovery record bridges the two
// storage APIs. It disappears in the same transaction as the file changes.
const localKeys=['pumaAll','pumaExtras','puma01','puma06','pumaBeforeRestore']
const snapshot=()=>localKeys.map(k=>localStorage.getItem(k))
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
let batch=null,canUndo=false
function replaceLocal(values){
 // Free shrinking entries first so rollback also works at the quota limit.
 const entries=localKeys.map((k,i)=>[k,values[i]]).filter(([k,v])=>localStorage.getItem(k)!==v)
 for(const [k,v] of entries)if((v?.length||0)<(localStorage.getItem(k)?.length||0))localStorage.removeItem(k)
 for(const [k,v] of entries)v===null?localStorage.removeItem(k):localStorage.setItem(k,v)
}
function stage(k,v){
 if(batch.files.has(k))throw Error('Doppelter Materialeintrag. Dateien einzeln prüfen.')
 batch.files.set(k,v)
}
async function recover(){
 const previous=await io('import:pending')
 if(previous){
  replaceLocal(previous)
  await writeFiles(new Map(),null,false)
  ;[data,extra,old,st]=previous.slice(0,4).map(v=>JSON.parse(v)||{})
 }
 canUndo=(await io()).includes('import:undo')
}
async function writeFiles(files,undo,updateUndo=true){
 const d=await database()
 await new Promise((ok,no)=>{
  const t=d.transaction('files','readwrite'),os=t.objectStore('files')
  t.oncomplete=ok
  t.onabort=()=>no(t.error||Error('Materialimport abgebrochen.'))
  try{
   for(const [k,v] of files)v===undefined?os.delete(k):os.put(v,k)
   if(updateUndo)undo?os.put(undo,'import:undo'):os.delete('import:undo')
   os.delete('import:pending')
  }catch(e){t.abort();no(e)}
 })
}
async function commitImport(before,after,files,undoable){
 if(lock||!same(snapshot(),before))throw Error('Lernstand geändert. Bitte neu laden.')
 const reverse=new Map()
 if(undoable)for(const k of files.keys())reverse.set(k,await io(k))
 await io('import:pending',before)
 try{
  if(lock||!same(snapshot(),before))throw Error('Lernstand geändert. Bitte neu laden.')
  replaceLocal(after)
  await writeFiles(files,undoable?{before,after,files:reverse}:null)
  canUndo=undoable
 }catch(e){
  try{if(!lock)replaceLocal(before)
   await writeFiles(new Map(),null,false)}
  catch{lock=true;throw Error('Wiederherstellung ausstehend. Bitte neu laden, keine Daten löschen.')}
  throw e
 }
}
async function importFile(f){return importFiles([f])}
async function importFiles(files,undo=false){
 await initialIndex
 if(lock||busy||dirty)throw Error('Import nicht möglich. Erst Lernstand sichern und gegebenenfalls neu laden.')
 if(!undo&&!files.length)return
 busy=true
 document.body.inert=true
 const run=async()=>{
  const before=snapshot()
  const previous={data,extra,old,st,sub,lesson,tab,ready,pieces,approved}
  let committed=false
  try{
   if(undo){
    const last=await io('import:undo')
    if(!last||!same(last.after,before))throw Error('Lernstand seit Import geändert. Rücknahme zum Schutz neuer Einträge gesperrt.')
    if(!confirm('Letzten Import zurücknehmen und Stand unmittelbar davor wiederherstellen?'))return
    await commitImport(before,last.before,last.files,false)
    committed=true
    location.reload()
    return
   }
   batch={files:new Map(),readings:new Set(),after:before.slice(),restore:false}
   ;({data,extra,old,st,ready,pieces}=structuredClone({data,extra,old,st,ready,pieces}))
   for(const f of files)await readImport(f)
   if(batch.restore&&files.length!==1)throw Error('Sicherung bitte einzeln einlesen.')
   approved=await approvedSources(data,extra)
   // Validate every newly staged original whose digest is part of an
   // approved binding, including when metadata and ZIP arrive together.
   for(const [k,v] of batch.files){
    if(!k.startsWith('zip:'))continue
    for(const [path,hash] of approved.hashes){
     if(v.map[path]&&await digest(await (await unpack(v,path)).arrayBuffer())!==hash)
      throw Error('Datei passt nicht zur freigegebenen Originalquelle.')
    }
   }
   invalidateAttempts()
   // Exercise the same rendering paths before touching persistent state.
   selectCurrent()
   for(const render of [home,lessonView,review,planner,media,settings])render()
   batch.after[3]=JSON.stringify(st)
   const sessionOnly=new Map()
   try{await commitImport(before,batch.after,batch.files,true)}
   catch(error){
    if(lock||error.name!=='QuotaExceededError'||!batch.readings.size||
       !confirm('Nicht genug Speicher. Geprüfte Literatur-PDFs nur in diesem Tab öffnen und übrige Daten speichern?'))throw error
    for(const k of batch.readings){
     sessionOnly.set(k,batch.files.get(k))
     batch.files.delete(k)
    }
    await commitImport(before,batch.after,batch.files,true)
   }
   for(const k of batch.readings)temporary.delete(k)
   for(const [k,v] of sessionOnly)temporary.set(k,v)
   committed=true
   deck=[];shown=false
   await indexFiles()
   go(0)
   $('#save').textContent='Lokal gespeichert'
   const blocked=unverifiedLessons()
   msg('Gespeichert · '+summary()+(pieces?' · '+partStatus():'')+(temporary.size?' · '+temporaryNote:'')+(blocked?' · '+blocked+' Lerngespräche ohne bestätigte Quellen gesperrt.':''),!!blocked)
  }catch(e){
   if(!committed){
    ;({data,extra,old,st,sub,lesson,tab,ready,pieces,approved}=previous)
    selectCurrent();draw()
   }else{lock=true;throw Error('Import gespeichert. Bitte für die Anzeige neu laden.')}
   if(e.name==='QuotaExceededError')throw Error('Zu wenig Speicher. Import zurückgenommen. Vorhandene Daten behalten.')
   throw e
  }finally{batch=null}
 }
 try{await exclusive(run)}finally{busy=false;document.body.inert=false}
}
function validateBackup(p){
 const record=o=>o&&typeof o==='object'&&!Array.isArray(o)
 if(![p.old,p.st,p.extra].every(record))throw Error('Ungültige Sicherung.')
 for(const k of ['notes','answers','oral','media','draw','flow','minutes','draft']){
  if(p.st[k]!==undefined&&!record(p.st[k]))throw Error('Lernstand unvollständig.')
 }
 for(const v of vals(p.st.oral||{})){
  if(!record(v)||!Array.isArray(v.history)||!v.history.every(h=>record(h)&&typeof h.d==='string'))throw Error('Verlauf unvollständig.')
 }
 for(const [k,v] of Object.entries(p.st.media||{})){
  if(!k.startsWith('media:')||!record(v)||typeof v.name!=='string'||typeof v.type!=='string')throw Error('Medienliste ungültig.')
 }
}
function exclusive(fn){
 return navigator.locks?navigator.locks.request('puma-import',fn):fn()
}
