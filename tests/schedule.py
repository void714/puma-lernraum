"""Synthetic calendar, supplements and 10f compatibility tests."""
from regression import *
from copy import deepcopy


def test_calendar(p, tmp):
    pack=package()
    lesson='01 Test'
    # Intentionally no old add-on in the new edition.
    pack['extra']['edition']='10f'
    v=pack['extra']['guides'][KEY]
    v['oral'][0].update(probeAnswer='Kontrolle',criteria='Kriterium')
    v['oralContext']='Fall 1'
    pack['subjects']['Buchführung']={lesson:deepcopy(pack['subjects']['Marketing'][lesson])}
    pack['extra']['guides']['Buchführung / '+lesson]=deepcopy(v)
    e=p.evaluate
    load(p,[archive(tmp/'future.zip',pack)])
    assert e('approved.size')==0
    e("""async()=>{for(const [k,{unit}] of lessonIndex(data)){
      const version=await digest(utf8.encode(fullBinding(k,extra.guides[k],extra,unit)))
      sourceApprovals[version]=true
    }}""")
    load(p,[archive(tmp/'future.zip',pack)])
    assert e('approved.size')==2
    assert e("""()=>{
      const a=profile(id);a.started=true;a.version=currentSource().version
      return tutorText(a,guide).includes('Fall 1')&&tutorText(a,guide).includes('Kontrolle')
    }""")
    e("""st.week=Array(7).fill(180);st.dates[M]=plus(today(),15);st.dates[B]=plus(today(),14);save()""")
    assert e("""()=>{const d=today(),p=calendarPlan()
      return same(p.days[d].items,plan(d))&&p.days[end(B)].events.length===1&&
       vals(p.days).every(day=>day.items.every(x=>day.used<=day.budget*.8))
    }""")
    e("go(0)")
    assert p.locator(".preview").count()==3
    assert e("""()=>{const rows=[...document.querySelectorAll(".calTask")]
      return rows.some(t=>t.innerText.includes("Unit 1"))&&rows.some(t=>t.innerText.includes("Vorlesung 1"))&&
       new Set(rows.map(t=>getComputedStyle(t).borderLeftColor)).size===2}
    """)
    # Three missed days with no study records and an extra blocked day.
    assert e("""()=>{const d=plus(today(),3);st.limits[d]=0
      const p=calendarPlan(d);return !p.days[d].items.length&&p.days[plus(d,1)].items.length===2
    }""")
    assert e("""()=>{const d=today();st.limits[d]=0
      const later=calendarPlan().days[plus(d,1)].items.length
      st.limits[d]=210
      return later===2&&calendarPlan().days[d].items.length===2
    }""")
    assert e("""()=>{openLesson(B,'01 Test');exerciseResult(true)
      const d=today(),p=calendarPlan()
      return p.days[d].done.length===1&&!p.days[d].items.some(x=>x.s===B)&&
       p.days[plus(d,1)].items.some(x=>x.s===B&&x.kind==='Wiederholung')
    }""")
    assert e("""()=>{st.dates[M]=plus(today(),1);st.limits[today()]=10
      const p=calendarPlan()
      return p.overflow.some(x=>x.s===M)&&!p.days[end(M)].items.some(x=>x.s===M)
    }""")
    e("go(3)")
    for view in ['Woche','Tag','Monat']:
        p.get_by_role('button',name=view,exact=True).click()
        assert p.locator('.calDay').count()==(7 if view=='Woche' else 1)
    for width in (375,390,820,1024):
        p.set_viewport_size(dict(width=width,height=890))
        for tab in range(6):
            e("i=>go(i)",tab)
            assert e("document.documentElement.scrollWidth<=innerWidth"), (width,tab)
            assert p.locator("nav [aria-current=page]").count()==1
    print('PASS calendar, missed days, advance practice, gaps, capacity and exam cutoff')


def test_notes(p,tmp):
    e=p.evaluate
    e("openLesson(M,'01 Test');st.notes[id]=' behalten';st.answers[id]='A';save()")
    def delta(raw,previous=None,bad=False):
        sha=hashlib.sha256(raw).hexdigest()
        row=dict(id='book1',lesson=KEY,title='Probe',path='Neu.pdf',
                 sha256='0'*64 if bad else sha,previous=previous)
        with zipfile.ZipFile(tmp/'delta.zip','w') as z:
            z.writestr('Aenderungen.json',json.dumps(dict(kind='puma-notes1',entries=[row])))
            z.writestr('Neu.pdf',raw)
        load(p,[tmp/'delta.zip'])
        return sha
    first=delta(pdf())
    assert not e('profile(id).started')
    delta(pdf())
    reject(lambda:delta(pdf()+b'changed'),'Reihenfolge')
    reject(lambda:delta(pdf(),first,True),'beschädigt')
    delta(pdf()+b'changed',first)
    reload(p)
    assert e("""async()=>st.noteFiles.length===2&&st.notes[id]===' behalten'&&st.answers[id]==='A'&&
     (await getBlob('notes/'+st.noteFiles[0].sha256+'.pdf')).size>0""")
    print('PASS GoodNotes revisions, duplicate, corrupt and stale delta, history preserved')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder,browser(ENGINE) as p:
        test_calendar(p,Path(folder))
        test_notes(p,Path(folder))
