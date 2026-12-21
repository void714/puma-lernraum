"""Run from repository root with python tests/regression.py [webkit]."""
import hashlib
import subprocess
import json
from pathlib import Path
import shutil
import sys
import tempfile
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from check import ROOT, ASSETS, CHECK, browser, load
from playwright.sync_api import Error

ENGINE = sys.argv[1] if len(sys.argv)>1 else 'chromium'
KEY = 'Marketing / 01 Test'


def pdf():
    data = b'%PDF-1.4\n'
    offsets = []
    objects = ['<< /Type /Catalog /Pages 2 0 R >>',
               '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
               '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> >>']
    for i, obj in enumerate(objects,1):
        offsets.append(len(data))
        data += f'{i} 0 obj\n{obj}\nendobj\n'.encode()
    at = len(data)
    data += b'xref\n0 4\n0000000000 65535 f \n'
    for pos in offsets:
        data += f'{pos:010} 00000 n \n'.encode()
    return data+f'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n{at}\n%%EOF'.encode()


def package():
    u = dict(original=['a.pdf','b.pdf'],goodnotes=[],questions=['Q'])
    paths = [dict(path=n,pages='1',sha256=hashlib.sha256(pdf()).hexdigest()) for n in u['original']]
    v = dict(path='a.pdf',page=1,evidence=['Beleg A'],sourcePaths=paths,
             oral=[dict(q='Test?',answer='A',ref='a.pdf S. 1',probe='P',terms='T')])
    return dict(subjects={'Marketing':{'01 Test':u}},
                extra=dict(cards=[],oralVersion=9,edition='future',contentRevision='10',guides={KEY:v},pilots={}))


def archive(path, pack, include=True):
    with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED) as z:
        z.writestr('PuMa-06.json',json.dumps(pack))
        if include:
            for n in ['a','b']:
                z.writestr('Marketing/'+n+'.pdf',pdf())
    return path


def reject(fn, reason):
    try:
        fn()
    except Error as exc:
        assert reason in str(exc), exc
        return
    raise AssertionError('Expected rejection: '+reason)


def reload(p):
    p.reload()
    p.evaluate('async()=>{await initialIndex}')
    assert not p.evaluate('lock')


def regression(tmp):
    with browser(ENGINE) as p:
        e=p.evaluate
        errors=[]
        p.on('pageerror',lambda err:errors.append(str(err)))
        p.on('dialog',lambda d:d.accept())
        a=archive(tmp/'a.zip',package())
        load(p,[a])
        assert e('sources103()')==[]
        assert e('unverifiedLessons()')==1
        e("st.notes[id]='N';st.answers[id]='A';profile(id).text='Entwurf';save()")
        state=e('snapshot()')
        bad=package()
        bad['subjects']['Marketing']['01 Test']['questions']=['X']
        reject(lambda:load(p,[archive(tmp/'bad.zip',bad)]),'Fragenreihenfolge')
        reject(lambda:load(p,[archive(tmp/'missing.zip',package(),False)]),'unvollständig')
        f=tmp/'p.json'
        def put(pack):
            f.write_text(json.dumps(pack))
            load(p,[f])
        for kind, reason in [('empty','Leitfragen'),('path','Quellenverweis'),('version','unvollständig')]:
            x=package()
            if kind=='empty':
                x['extra']['guides']={}
            if kind=='path':
                x['extra']['guides'][KEY]['path']='other.pdf'
            if kind=='version':
                x['extra']['edition']='10e'
            reject(lambda:put(x),reason)
        f.write_text('{')
        reject(lambda:load(p,[a,f]),'unvollständig')
        corrupt=tmp/'cut.zip'
        corrupt.write_bytes(a.read_bytes()[:-30])
        reject(lambda:load(p,[corrupt]),'unvollständig')
        assert e('snapshot()')==state
        reload(p)
        assert e("async()=>await (await getBlob('Marketing/a.pdf')).slice(0,5).text()")=='%PDF-'
        print('PASS archive rollback, multi-select, incomplete data, invalid sources')

        # Faults after validation, including a simulated browser termination.
        e("""window.writeReal=writeFiles;writeFiles=async(f,u,...rest)=>{
          if(u)throw new DOMException('Full','QuotaExceededError')
          return writeReal(f,u,...rest)};void 0""")
        x=package()
        x['extra']['guides'][KEY]['note']='Änderung'
        reject(lambda:put(x),'Speicher')
        assert e('snapshot()')==state
        e("""async()=>{writeFiles=writeReal;await io('import:pending',snapshot());localStorage.puma06='{}'}""")
        reload(p)
        assert e('snapshot()')==state
        assert e('st.notes[id]')=='N'
        put(x)
        assert e("guide.note")=='Änderung'
        p.get_by_text('Einstellungen',exact=True).first.click()
        with p.expect_navigation():
            p.get_by_text('Letzten Import zurücknehmen').click()
        e("async()=>{await initialIndex}")
        assert e("snapshot()")==state
        print('PASS quota rollback, crash recovery, undo')

        # The synthetic release pin exists only in this isolated browser.
        result=e(CHECK)
        assert not result['issues'] and len(result['candidates'])==1,result
        version=result['candidates'][0]
        p.add_init_script("addEventListener('DOMContentLoaded',()=>sourceApprovals['"+version+"']=true)")
        e("sourceApprovals['"+version+"']=true")
        put(package())
        assert len(e('sources103()'))==2
        wrong=tmp/'swap.zip'
        with zipfile.ZipFile(wrong,'w') as z:
            z.writestr('PuMa-06.json',json.dumps(package()))
            z.writestr('Marketing/a.pdf',pdf()+b'changed')
            z.writestr('Marketing/b.pdf',pdf())
        reject(lambda:load(p,[wrong]),'Originalquelle')
        assert len(e('sources103()'))==2
        assert e(CHECK)['files']==2
        assert not e(CHECK)['candidates']
        x=package()
        x['subjects']['Marketing']['01 Test']['original'].reverse()
        put(x)
        assert e('sources103().map(x=>x[0])')==['Marketing/a.pdf','Marketing/b.pdf']
        x['extra']['guides'][KEY]['sourcePaths'][1]['pages']='2'
        put(x)
        assert not e('sources103()')
        assert e(CHECK)['issues']
        put(package())
        e('go(1)')
        with p.context.expect_page() as opened:
            p.locator('.pdfopen').first.click()
        assert '#page=1' in opened.value.url
        opened.value.close()
        print('PASS reviewed paths, order change, PDF page preflight and separate tab')

        def start():
            e('go(1)')
            p.get_by_text('Lerngespräch starten',exact=True).first.click()
            p.locator('#modal[open]').wait_for()
            assert e("tutorText(profile(id),guide).includes('Beleg A')")
            e("closePop()")
            return e("""JSON.stringify({id:profile(id).attempt,runde:1,werte:[3,3,3,3,3,3],feedback:'OK',luecke:''})""")
        old=start()
        x=package()
        x['extra']['guides'][KEY]['oral'][0]['q']='Anders?'
        put(x)
        reject(lambda:e('r=>report(r,profile(id))',old),'neu starten')
        put(package())
        fresh=start()
        reload(p)
        assert e("profile(id).started")
        reject(lambda:e('r=>report(r,profile(id))',old),'andere')
        e('r=>preview10(profile(id),r)',fresh)
        p.get_by_text('Bewertung übernehmen',exact=True).click()
        assert e('profile(id).history[0].next===plus(today(),1)')
        reject(lambda:e('r=>report(r,profile(id))',fresh),'neu starten')
        reject(lambda:e('importFiles([],true)'),'gesperrt')
        assert e("st.notes[id]==='N'&&st.answers[id]==='A'")
        print('PASS changed question, stale assessment, resume, interval, guarded undo')
        assert e("""()=>{st.media['media:missing']={id,type:'audio/mp4',name:'Probe',durationMin:22}
          return !soundMinutes(id)&&!audioPanel(profile(id)).includes('Anhören · Probe')&&media().includes('Datei fehlt')}""")
        put(package())
        saved=e('snapshot()')
        e('''window.realSet=Storage.prototype.setItem
        Storage.prototype.setItem=function(k,v){
          if(k==='pumaExtras'&&v.includes('Oversize'))throw new DOMException('Full','QuotaExceededError')
          return realSet.call(this,k,v)
        };void 0''')
        x=package()
        x['extra']['guides'][KEY]['note']='Oversize'
        reject(lambda:put(x),'Speicher')
        assert e('snapshot()')==saved
        e("Storage.prototype.setItem=realSet;void 0")
        copy=e("({kind:'puma-backup6',data,old,extra,st})")
        e("st.notes[id]='Changed';save()")
        put(copy)
        assert e("st.notes[id]==='N'&&profile(id).history.length===1")
        copy['st']['oral'][KEY]['history']=None
        reject(lambda:put(copy),'Verlauf')
        assert e("st.notes[id]==='N'&&profile(id).history.length===1")
        print('PASS localStorage failure and backup restore')
        assert not errors,errors
        print('PASS missing media')


def parts(tmp):
    header=json.dumps(package()).encode()
    payload=b'example'*300
    whole=header+payload
    size=len(header)+10
    parts=[whole[i:i+size] for i in range(0,len(whole),size)]
    hashes=[hashlib.sha256(chunk).hexdigest() for chunk in parts]
    paths=[]
    for i,chunk in enumerate(parts):
        meta=dict(kind='puma-parts1',size=size,index=i,hashes=hashes,
                  files=[['PuMa-06.json',0,len(header)],['Marketing/demo.txt',len(header),len(payload)]])
        path=tmp/f'{i}.zip'
        with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED) as z:
            z.writestr('Paket.json',json.dumps(meta))
            z.writestr('Daten',chunk)
        paths.append(path)
    with browser(ENGINE) as p:
        load(p,list(reversed(paths)))
        reload(p)
        assert p.evaluate("async()=>await (await getBlob('Marketing/demo.txt')).text()")==payload.decode()
        p.evaluate("async()=>{await io('part:1',new Blob(['bad']))}")
        reject(lambda:p.evaluate("getBlob('Marketing/demo.txt')"),'beschädigt')
        print('PASS multipart import and damaged part')


def individual(tmp):
    pack=package()
    guide=pack['extra']['guides'][KEY]
    for i in [2,3]:
        guide['oral'].append(dict(guide['oral'][0],q=f'Q{i}'))
    aids=[dict(question=t['q'],answer='Neue Antwort '+str(i),reference='Beleg '+str(i),
               focus='Ziel',followUp='Nachfrage',scope='KI-Lernhilfe')
          for i,t in enumerate(guide['oral'],1)]
    pack['extra']['fachhilfe20261220']={'questions':{KEY:list(reversed(aids))}}
    with browser(ENGINE) as p:
        e=p.evaluate
        def put():
            load(p,[archive(tmp/'h.zip',pack)])
        put()
        candidate=e(CHECK)['candidates'][0]
        e("v=>{sourceApprovals[v]=true}",candidate)
        put()
        result=e(CHECK)
        assert not result['issues'] and result['aidCount']==3 and result['handoffs']==1,result
        def start():
            e('go(1)')
            p.get_by_text('Lerngespräch starten',exact=True).first.click()
            p.locator('#modal[open]').wait_for()
            return e("""()=>{closePop();return JSON.parse(tutorText(profile(id),guide).split('Datenblock ').at(-1)).KI_Vergleich_und_Fragen}""")
        addon=pack['extra'].pop('fachhilfe20261220')
        put()
        assert e('!!extra.fachhilfe20261220')
        pack['extra']['fachhilfe20261220']=addon
        questions=start()
        assert [t['answer'] for t in questions]==[a['answer'] for a in aids]
        assert [t['ref'] for t in questions]==[a['reference'] for a in aids]
        def review(numbers,day=0):
            e("""([open,n])=>{
              const a=profile(id),raw=JSON.stringify({id:a.attempt,runde:1,werte:[3,3,3,3,3,3],
                offeneFragen:open,luecke:'',feedback:'Test'})
              finishOral(a,report(raw,a),plus(today(),n))
            }""",[numbers,day])
        for bad in [[0],[4],[2,2],['2'],None]:
            reject(lambda:review(bad),'Offene Leitfragen')
        review([2],-1)
        assert e("profile(id).history.at(-1).next===today()")
        assert [t['nr'] for t in start()]==[2]
        reject(lambda:review([1]),'Offene Leitfragen')
        review([])
        assert e("profile(id).history.at(-1).next===plus(today(),2)&&assessed(profile(id))===0")
        assert e('activeQuestions(profile(id),guide).length')==3
        aids[0]['question']='Q2'
        reject(put,'Mehrdeutige')
        aids[0]['question']='Test?'
        aids[0]['answer']='geändert'
        put()
        assert not e('sources103().length')
        assert e('profile(id).history.length')==2
        print('PASS individual aids, question matching, adaptive gaps and changed answer')


def offline(tmp):
    root=tmp/'web'
    root.mkdir()
    for name in ASSETS:
        shutil.copy(ROOT/name,root/name)
    # Use the actual previous release (requires Git history).
    legacy=['index.html','sw.js','app.js','style.css']
    for name in legacy:
        (root/name).write_bytes(subprocess.check_output(
            ['git','show','7d0b828853147754e1fda5461fa858d7270836de:'+name],cwd=ROOT))
    with browser(ENGINE,root) as p:
        c=p.context
        url=p.url
        p.evaluate("async()=>{await navigator.serviceWorker.ready}")
        p.evaluate("""()=>{const f=document.createElement('input');f.type='file';
          f.id='oldZip';document.body.append(f)}""")
        p.locator('#oldZip').set_input_files(archive(tmp/'old.zip',package()))
        p.evaluate("""async()=>{await importFile($('#oldZip').files[0]);
          st.notes.test='N';st.answers.test='A';profile(id).text='Draft';save()}""")
        for name in legacy:
            shutil.copy(ROOT/name,root/name)
        p.evaluate("async()=>{await (await navigator.serviceWorker.ready).update()}")
        p.evaluate("""async()=>{
          const r=await navigator.serviceWorker.ready
          await new Promise((ok,no)=>{
            const w=r.installing||r.waiting
            const done=()=>{
              if(w.state==='installed')ok()
              if(w.state==='redundant')no(Error('Installation failed'))
            }
            w.addEventListener('statechange',done)
            done()
            setTimeout(()=>no(Error('Install timeout')),15000)
          })
        }""")
        p.close()
        p=c.new_page()
        p.goto(url)
        # An installed worker may still be deleting its predecessor's cache.
        p.evaluate("""async()=>{
          const r=await navigator.serviceWorker.ready
          const worker=r.waiting||r.active
          if(worker.state==='activated')return
          await new Promise((ok,no)=>{
            worker.addEventListener('statechange',()=>{
              if(worker.state==='activated')ok()
              if(worker.state==='redundant')no(Error('Update superseded'))
            })
            setTimeout(()=>no(Error('Activation timeout')),15000)
          })
        }""")
        assert p.evaluate("async()=>await caches.keys()")==['puma-shell-0131']
        c.set_offline(True)
        reload(p)
        assert p.evaluate("profile(id).text==='Draft'&&has('Marketing/a.pdf')")
        assert p.evaluate("st.notes.test==='N'&&st.answers.test==='A'&&$('header').innerText.includes('0.13.1')")
        assert p.evaluate("!!document.querySelector('script[src=\"app.js?v=0131\"]')")
        print('PASS offline upgrade and saved note')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        regression(Path(folder))
        individual(Path(folder))
        parts(Path(folder))
        offline(Path(folder))
