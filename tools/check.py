"""Private, local preflight. Serve only application assets on loopback."""
import argparse
import contextlib
import functools
import http.server
import json
from pathlib import Path
import shutil
import threading
from playwright.sync_api import sync_playwright, Error

ROOT = Path(__file__).resolve().parents[1]
ASSETS = {'index.html','app.js','style.css','app.webmanifest','icon.png','sw.js',
          'pdf056.js','pdfworker056.js','imports.js','calendar.js','materials.js','sources.js','approvals.js'}


class Static(http.server.SimpleHTTPRequestHandler):
    def send_head(self):
        if self.path.split('?')[0] not in {'/', *('/'+p for p in ASSETS)}:
            self.send_error(404)
            return
        return super().send_head()

    def log_message(self, *args):
        pass


@contextlib.contextmanager
def browser(engine='chromium', root=ROOT):
    handler = functools.partial(Static, directory=str(root))
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            path = shutil.which('chromium') if engine == 'chromium' else None
            b = getattr(pw, engine).launch_persistent_context('',executable_path=path)
            context = b
            page = context.new_page()
            page.set_default_timeout(10000)
            page.goto('http://127.0.0.1:%s/' % server.server_port)
            page.evaluate('async()=>{await initialIndex}')
            yield page
            b.close()
        finally:
            server.shutdown()


def load(page, paths):
    page.evaluate("""()=>{const f=document.createElement('input');f.type='file';
      f.multiple=true;f.id='localCheck';document.body.append(f)}""")
    page.locator('#localCheck').set_input_files([str(Path(p).resolve()) for p in paths])
    page.evaluate("""async()=>{const f=$('#localCheck'),files=[...f.files];
      f.remove();await importFiles(files)}""")


CHECK = """async()=>{
 const issues=[], candidates=[], files=new Set(), external=[]
 const index=lessonIndex(data)
 const missing=new Set(),sizes=new Map()
 let lessons=0,questions=0,allQuestions=0,handoffs=0,aidCount=0,notes=0,targets=0
 const original={sub,lesson,oral:st.oral}
 st.oral={}
 if(!oralOn())issues.push('Kein mündliches Lernpaket')
 if(pieces&&ready.size!==pieces.hashes.length)issues.push('Materialteile fehlen')
 async function file(path,pages,expected){
  try{
   if(!has(path)){missing.add(path);return}
   const b=await getBlob(path)
   const required=expected||assetDigests[await digest(utf8.encode(path.normalize()))]
   if(!required||await digest(await b.arrayBuffer())!==required)throw Error()
   if(/\\.(pdf|pptx)$/i.test(path)){
    if(!sizes.has(path)){
     if(/\\.pptx$/i.test(path)){
      const members=await zipIndex(b)
      const count=keys(members).filter(n=>/^ppt\\/slides\\/slide[0-9]+[.]xml$/.test(n)).length
      if(!count)throw Error()
      sizes.set(path,count)
     }else{
      const lib=await import('./pdf056.js')
      lib.GlobalWorkerOptions.workerSrc=new URL('./pdfworker056.js',document.baseURI).href
      const job=lib.getDocument({data:new Uint8Array(await b.arrayBuffer()),isEvalSupported:false,useWasm:false})
      try{sizes.set(path,(await job.promise).numPages)}
      finally{await job.destroy()}
     }
    }
    if((String(pages).match(/[0-9]+/g)||[]).some(n=>+n<1||+n>sizes.get(path)))throw Error()
   }
   files.add(path)
  }catch{issues.push('Datei, Prüfwert oder Seite fehlt bzw. ungültig · '+path)}
 }
 for(const [k,v] of Object.entries(extra.guides||{})){
  if(!v.oral)continue
  allQuestions+=v.oral.length
  const eligible=!v.limited&&!v.orientation
  if(eligible){lessons++;questions+=v.oral.length}
  const aids=aidsFor(k,v,extra)
  aidCount+=aids.length
  notes+=aids.filter(a=>a.scope==='Notiz').length
  targets+=aids.filter(a=>a.scope==='Lernziel').length
  const {s,unit}=index.get(k)
  if(eligible&&!v.evidence?.some(t=>t.trim()))issues.push('Beleg fehlt · '+k)
  if(new Set(v.oral.map(q=>q.q.trim())).size!==v.oral.length)issues.push('Doppelte Leitfrage · '+k)
  const entry=approved.get(k)
  if(v.sourcePaths){
   if(!entry)candidates.push(await digest(utf8.encode(fullBinding(k,v,extra,unit))))
   for(const t of v.sourcePaths)await file(s+'/'+t.path,t.pages,t.sha256)
  }else if(entry){
   for(const [path,r] of entry.paths)await file(path,r)
  }else issues.push('Quellenfreigabe fehlt · '+k)
  if(entry&&eligible){
   try{
    sub=s;lesson=k.slice(s.length+3);selectCurrent()
    if(id!==k)throw Error()
    const p=profile(k)
    p.started=true;p.version=entry.version
    const text=tutorText(p,v)
    const payload=JSON.parse(text.slice(text.indexOf('\\nDatenblock ')+12))
    const list=payload.KI_Vergleich_und_Fragen
    if(payload.vorlesung!==k||list.length!==v.oral.length||!same(payload.auszuege,v.evidence))throw Error()
    for(const [i,t] of list.entries()){
     const a=aids[i]
     if(t.q!==v.oral[i].q||t.nr!==i+1)throw Error()
     if(a&&(a.scope!==t.scope||a.reference!==t.ref||a.focus!==t.focus||a.followUp!==t.probe||
       (a.scope==='KI-Lernhilfe'?a.answer!==t.answer:!!t.answer)))throw Error()
    }
    handoffs++
   }catch{issues.push('Lernauftrag fehlerhaft · '+k)}
  }
 }
 sub=original.sub;lesson=original.lesson;st.oral=original.oral;selectCurrent()


 for(const [k,d] of Object.entries(extra.depth||{})){
  for(const book of d.books||[])await file(book.path,book.b)
  for(const v of d.videos||[])if(!videoAllowed(v.url))issues.push('Video-URL ungültig · '+k)
  else external.push(k)
 }
 for(const [k,url] of Object.entries(extra.fachhilfe20261220?.video||{})){
  if(!index.has(k)||!videoAllowed(url))issues.push('Zusatzvideo ungültig · '+k)
  else external.push(k)
 }
 for(const [k,pilot] of Object.entries(extra.pilots||{})){
  if(pilot.notebook&&!notebook10(k))issues.push('Notebook-ID ungültig · '+k)
  if(pilot.notebook)external.push(k)
  if(pilot.audio&&!keys(st.media).some(i=>stored.has(i)&&st.media[i].id===k&&st.media[i].name===pilot.audio))issues.push('Audio fehlt · '+k)
 }
 if(!lessons)issues.push('Keine prüfbaren Vorlesungen')
 for(const path of missing)issues.push('Datei fehlt · '+path)
 return {readingHintsWithoutFile:keys(extra.fachhilfe20261220?.supplement||{}).length,lessons,questions,allQuestions,handoffs,aidCount,notes,targets,missing:missing.size,files:files.size,externalUnchecked:external.length,issues,candidates}
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('files', nargs='+', type=Path)
    parser.add_argument('--engine', choices=['chromium','webkit'], default='chromium')
    args = parser.parse_args()
    try:
        with browser(args.engine) as page:
            page.evaluate('async()=>{await navigator.serviceWorker.ready;await import("./pdf056.js")}')
            page.context.set_offline(True)
            load(page, args.files)
            result = page.evaluate(CHECK)
    except (Error, OSError) as exc:
        print('Prüfung abgebrochen.', str(exc).splitlines()[0])
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    print('Nur technische Prüfung. Externe Wiedergabe und fachliche Richtigkeit offen.')
    return int(bool(result['issues'] or result['candidates']))


if __name__ == '__main__':
    raise SystemExit(main())
