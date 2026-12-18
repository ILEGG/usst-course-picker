(async()=>{
  const out=document.createElement('pre');
  out.id='tests';
  document.body.append(out);
  const el=s=>document.querySelector(s);
  const ui=s=>window.ui.querySelector(s);
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const check=(ok,name)=>{if(!ok) throw Error(name);out.textContent+='✓ '+name+'\n';};
  const clicks=()=>[...document.querySelectorAll('tbody button')].filter(b=>b.textContent==='退选').length;
  try {
    if (!sessionStorage.getItem('testing')) {
      sessionStorage.setItem('testing','armed');
      ui('#example').click();
      ui('#start').click();
      await sleep(9000);
      throw Error('refresh did not occur');
    }
    const loads=Number(sessionStorage.getItem('loads')||0)+1;
    sessionStorage.setItem('loads',String(loads));
    if (loads===2) {
      check(sessionStorage.getItem('testing')==='verified','first reload completed two courses');
      await sleep(500);
      check(!ui('#next').hidden && clicks()===0 && el('#count').textContent.includes('查询 0 次'),'no retry after interruption at click');
      ui('#next').click();
      await sleep(3500);
      check(clicks()===1 && el('#records').innerText.includes('32000120-01'),'resume only remaining course');
      check(!sessionStorage.getItem('usst.demo.queue.v4'),'cleared after recovery');
      ui('#example').click();
      ui('#reload').checked=false;
      ui('[data-key=course]').value='12101010';
      ui('[data-key=category]').value='学科基础专业课程';
      ui('[data-key=teacher]').value='黄松';
      ui('[data-key=day]').value='四';
      ui('[data-key=hours]').value='1-5';
      ui('#soon').click();
      ui('#start').click();
      await sleep(7500);
      check(window.ui.querySelectorAll('#choices button').length===3 && clicks()===1,'pause on same teacher same morning');
      check(ui('#choices button').textContent.includes('黄松'),'show teacher after expanding');
      [...window.ui.querySelectorAll('#choices button')].find(b=>b.textContent.includes('12101010-06')).click();
      await sleep(2500);
      check(clicks()===2 && el('#records').innerText.includes('12101010-06'),'resume selected section');
      // Reuse the two local classes. Simulate delayed opening of the first course.
      document.querySelectorAll('.panel-heading').forEach(h=>{
        h.classList.remove('chosen');
        h.querySelector('b').textContent='未选';
      });
      document.querySelectorAll('tbody button').forEach(b=>{b.textContent='选课'; b.disabled=false;});
      el('#records').replaceChildren();
      const late=el('.panel tbody button');
      el('.panel .expand_close').click();
      await sleep(1600);
      late.textContent='禁选';
      ui('#example').click();
      ui('#reload').checked=false;
      ui('#start').click();
      await sleep(11500);
      check(clicks()===1 && el('#records').innerText.includes('32000120-01'),'blocked first course yields to second');
      late.textContent='选课';
      await sleep(6000);
      check(clicks()===2 && el('#records').lastElementChild.innerText.includes('31100120-15'),'deferred course handled once after opening');
      check(ui('#results').children.length===2 && [...ui('#results').children].every(r=>r.innerText.includes('页面显示已选')),'deferred result remains on original row');
      check(!sessionStorage.getItem('usst.demo.queue.v4'),'plan cleared after deferred course');
      check(CoursePicker.category()==='体育分项','deferred course switches back to sports');
      out.textContent+='PASS';
      return;
    }
    check(loads===1,'one actual reload');
    const visits=[];
    el('#query').addEventListener('click',()=>visits.push(CoursePicker.category()+'/'+el('#keyword').value));
    await sleep(8000);
    check(visits.join('|')==='体育分项/31100120|学科基础专业课程/32000120','query only inside each requested tab after reload');
    check(el('#count').textContent==='查询 2 次 · 选课 2 次','two queries and choices');
    const text=el('#records').innerText;
    check(text.includes('31100120-15') && text.includes('32000120-01'),'two classes in order, by teacher and meeting');
    check(!sessionStorage.getItem('usst.demo.queue.v4'),'completed plan removed');
    check(ui('#cancel').hidden && clicks()===2,'done');
    el('#selected').click();
    check(!el('#records').hidden && el('#selected b').textContent==='2','open simulated enrolled list');
    el('[data-code="32000120"] button.withdraw').click();
    check(clicks()===1 && el('#selected b').textContent==='1' &&
      !el('[data-code="32000120"] .chosen') && el('[data-code="32000120"] .rsxx').textContent==='31/40',
      'manual withdrawal in demo restores class and capacity');
    sessionStorage.setItem('testing','verified');
    ui('#example').click();
    ui('#reload').checked=false;
    ui('#start').click();
    await sleep(150);
    const plan=JSON.parse(sessionStorage.getItem('usst.demo.queue.v4'));
    plan.when=plan.due=Date.now();
    plan.pending=true;
    sessionStorage.setItem('usst.demo.queue.v4',JSON.stringify(plan));
    location.reload();
  } catch(e) {out.textContent+='FAILED '+e.stack+' '+ui('#status').textContent+' '+el('#count').textContent}
})();
