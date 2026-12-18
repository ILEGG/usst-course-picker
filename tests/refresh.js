(async()=>{
  const out=document.createElement('pre');
  out.id='tests';
  document.body.append(out);
  const el=s=>document.querySelector(s), ui=s=>window.ui.querySelector(s);
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  function check(value,name){
    if(!value) throw Error(name);
    out.textContent+='✓ '+name+'\n';
  }
  const key='usst.demo.queue.v4';
  const stage=sessionStorage.getItem('stage');
  const queries=[];
  el('#query').addEventListener('click',()=>queries.push(Date.now()));
  try {
    if (!stage) {
      check(ui('#reload').checked,'refresh enabled by default');
      ui('#tryWatch').click();
      ui('#dry').click();
      await sleep(2000);
      check(queries.length===1 && !sessionStorage.getItem(key) && ui('#cancel').hidden,'preview never arms reload');
      delete el('#courses').dataset.release;
      const local=t=>new Date(t+28800000).toISOString().slice(0,19).replace('T',' ');
      const opening=Date.now()+4200;
      el('#period').textContent='选课时间：'+local(opening)+' - '+local(opening+3600000);
      ui('#tryWatch').click();
      ui('#watch').click();
      await sleep(800);
      check(!sessionStorage.getItem(key) && queries.length===1,'no watch query or stored restart before opening');
      ui('#cancel').click();
      check(ui('#cancel').hidden,'can cancel before opening');
      ui('#watch').click();
      await sleep(700);
      check(queries.length===1,'no early query after rearming');
      sessionStorage.setItem('when',String(Math.floor(opening/1000)*1000));
      sessionStorage.setItem('stage','opening');
      sessionStorage.setItem('prior',out.textContent);
      await sleep(6000);
      throw Error('missing automatic refresh at opening');
    }
    out.textContent=sessionStorage.getItem('prior');
    if(stage==='opening'){
      check(performance.getEntriesByType('navigation')[0]?.type==='reload','actual page refresh at start');
      check(Date.now()>=Number(sessionStorage.getItem('when')),'no refresh before opening time');
      sessionStorage.setItem('stage','unexpected');
      await sleep(4600);
      check(queries.length===3 && el('#records').textContent.includes('12101010-01'),'restored monitor selects once after simulated seat release');
      check(ui('#reload').checked && !sessionStorage.getItem(key),'refresh preference retained and one-shot state consumed');
      check(ui('[data-key=category]').value==='学科基础专业课程' && ui('[data-key=section]').value==='01','category and section restored');
      el('#courses button.withdraw').click(); // reset the offline class for a second monitor
      ui('#reload').checked=false;
      ui('[data-key=section]').value='12';
      ui('#watch').click();
      await sleep(550);
      check(!ui('#cancel').hidden && !sessionStorage.getItem(key),'ordinary monitoring does not arm restart');
      sessionStorage.setItem('stage','manual');
      sessionStorage.setItem('prior',out.textContent);
      location.reload();
      return;
    }
    check(stage==='manual','no repeated automatic refresh');
    await sleep(2000);
    check(!queries.length && ui('#cancel').hidden && !sessionStorage.getItem(key),'manual reload does not resume a running monitor');
    const expired=document.createElement('div');
    expired.textContent='登录状态已失效，请重新登录';
    ui('#tryWatch').click();
    ui('#reload').checked=false;
    ui('#watch').click();
    await sleep(500);
    document.body.append(expired);
    await sleep(2300);
    const saved=JSON.parse(sessionStorage.getItem(key));
    check(queries.length===1 && ui('#cancel').hidden && ui('#status').textContent.includes('登录失效') &&
      !el('#records').children.length,'session expiry stops polling before a seat opens');
    check(saved.draft && saved.items[0].course==='12101010' && !saved.when && !saved.watch && !saved.order,
      'only inactive fields survive session expiry');
    expired.remove();
    ui('[data-key=course]').value='dummy';
    let fields,armed=false;
    await CourseQueue.create({draft:p=>{fields=p.items},begin:()=>{armed=true},finish:()=>{}}).restore();
    await sleep(1200);
    check(!armed && fields[0].section==='01' && queries.length===1 && !sessionStorage.getItem(key),
      'reauthentication cannot resume clicks or queries');
    document.documentElement.dataset.usstLoginExpired='1';
    ui('#tryWatch').click();
    ui('#watch').click();
    await sleep(600);
    check(ui('#cancel').hidden && queries.length===1 && !el('#records').children.length,
      'HTTP 401 signal stops before first query');
    delete document.documentElement.dataset.usstLoginExpired;
    out.textContent+='PASS';
  } catch(e) {out.textContent+='FAILED '+e.message+' '+ui('#status').textContent+' '+el('#count').textContent}
})();
