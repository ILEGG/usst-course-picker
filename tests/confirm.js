(async()=>{
  const out=document.createElement('pre');
  out.id='tests';document.body.append(out);
  const el=s=>document.querySelector(s),ui=s=>window.ui.querySelector(s);
  const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
  const check=(v,name)=>{if(!v)throw Error(name);out.textContent+='✓ '+name+'\n'};
  const selected=()=>el('#records').textContent;
  const start=()=>{ui('#swapRisk').click();ui('#swapStart').click()};
  const lab=el('[data-code="12101010"]');
  const old=lab.querySelector('tbody tr:nth-child(2) button');
  const seats=lab.querySelector('tbody tr:nth-child(6) .rsxx');
  const popup=()=>el('#demoPrompt');
  const target={course:'12101010',section:'10',teacher:''};
  const run=()=>new Promise(resolve=>CoursePicker.run(target,Date.now(),false,()=>{},resolve));
  let confirmed=0, clicks=0;
  document.addEventListener('click',e=>{
    if(e.target.matches('#demoPrompt button:first-child'))confirmed++;
    if(e.target===old)clicks++;
  },true);
  try{
    await sleep(200);
    el('#simulateConfirm').checked=true;
    const show=old.onclick;
    old.onclick=()=>{show();popup().querySelector('p').textContent='您确定要退掉该课程吗？'};
    await run();
    check(popup() && !confirmed && !selected(),'withdrawal question during enrollment is untouched');
    const before=clicks;
    await run();
    check(before===clicks && !confirmed,'preexisting modal blocks the submit');
    popup().remove();
    for(const extra of ['<input>','请先核对冲突','<button>确 认</button>']){
      old.onclick=()=>{show();popup().insertAdjacentHTML('beforeend',extra)};
      await run();
      check(popup() && !confirmed && !selected(),'additional text or controls prevent confirmation');
      popup().remove();
    }
    old.onclick=()=>{
      show();
      const box=popup(), content=document.createElement('div');
      box.className='modal fade in';content.className='modal-content';
      content.append(...box.childNodes);box.append(content);
      content.insertAdjacentHTML('afterbegin','<button>×</button>');
    };
    await run();
    check(!popup() && confirmed===1 && selected().includes('12101010-10'),'ordinary enrollment confirms once');
    old.onclick=show;
    el('#simulateConfirm').checked=false;old.click();
    el('#simulateConfirm').checked=true;
    ui('#swapTab').click();ui('#swapSame').click();
    check(!popup() && selected().includes('12101010-10'),'fixture remains usable');
    old.onclick=()=>{show();seats.textContent='已满'};
    start();await sleep(5000);
    check(popup() && confirmed===1 && selected().includes('12101010-10'),'seat lost before confirmation preserves original');
    popup().remove();seats.textContent='49/50';
    old.onclick=()=>{show();ui('#swapStop').click()};
    start();await sleep(5000);
    check(popup() && confirmed===1 && selected().includes('12101010-10'),'stop cancels pending confirmation');
    popup().remove();old.onclick=show;
    start();await sleep(5500);
    check(!popup() && confirmed===3 && selected().includes('12101010-06') &&
      !selected().includes('12101010-10') && ui('#swapStatus').textContent.includes('已换至'),
      'withdraw then enroll with exactly one confirmation per action');
    out.textContent+='PASS';
  }catch(e){out.textContent+='FAILED '+e.message+' '+ui('#swapStatus').textContent+' '+e.stack}
})();
