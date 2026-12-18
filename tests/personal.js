(async()=>{
  const out=document.createElement('pre');
  out.id='tests';
  document.body.append(out);
  const ui=s=>window.ui.querySelector(s), el=s=>document.querySelector(s);
  const sleep=t=>new Promise(ok=>setTimeout(ok,t));
  const check=(ok,name)=>{if(!ok)throw Error(name);out.textContent+='✓ '+name+'\n'};
  try{
    if(location.protocol!=='file:') throw Error('offline only');
    const cards=[...window.ui.querySelectorAll('.card')];
    const read=(i,k)=>cards[i].querySelector('[data-key="'+k+'"]').value;
    check(cards.length===3 && read(0,'course')==='31100120' && read(0,'category')==='体育分项','three presets with sports first');
    check(read(1,'category')==='通识课程' && read(1,'course')==='32000120' && read(1,'section')==='08' && read(1,'day')==='二' && read(1,'hours')==='11-13','Tuesday evening 08');
    check(read(2,'course')==='15004980' && read(2,'section')==='04' && read(2,'day')==='三' && read(2,'hours')==='custom' && cards[2].querySelector('.range').value==='1-2','Wednesday periods 1-2');
    check(read(2,'category')==='通识课程','English assigned to general courses');
    if (!sessionStorage.getItem('exercise')){
      const middle=cards[1].querySelector('[data-key=category]');
      middle.value='学科基础专业课程';
      middle.dispatchEvent(new Event('change',{bubbles:true}));
      check(read(0,'category')==='体育分项' && read(1,'category')==='学科基础专业课程' && read(2,'category')==='通识课程','changing one category keeps the others intact');
      cards[1].querySelector('.up').click();
      check(ui('[data-key=course]').value==='32000120' && ui('[data-key=category]').value==='学科基础专业课程','category travels with its course on reorder');
      sessionStorage.setItem('exercise','1');
      ui('#example').click();
      ui('#start').click();
      await sleep(9000);
      throw Error('No reload');
    }
    await sleep(8000);
    check(ui('#reload').checked,'next task still defaults to refresh after scheduled reload');
    ui('#reload').checked=false; // retain the simulated Friday / Tuesday seat state
    const records=el('#records');
    const classes=[...records.children].map(n=>n.textContent.match(/\d{8}-\d{2}/)?.[0]);
    check(classes.join(',')==='31100120-15,32000120-08,15004980-04','all three exact simulated selections in order after reload');
    check(records.textContent.includes('金朝晖') && records.textContent.includes('赵文东') && records.textContent.includes('张琼'),'teachers checked');
    const mao=el('[data-code="32000120"]');
    mao.querySelector('.withdraw').click();
    const rows=mao.querySelectorAll('tbody tr');
    rows[1].querySelector('.rsxx').textContent='已满';
    ui('#watch').click();
    await sleep(6500);
    check(!ui('#cancel').hidden && !mao.querySelector('.withdraw') && records.childElementCount===2,'Tuesday full, Friday available but not selected');
    rows[1].querySelector('.rsxx').textContent='164/165';
    await sleep(2500);
    check(ui('#cancel').hidden && rows[1].querySelector('.withdraw') && !rows[0].querySelector('.withdraw') && records.childElementCount===3,'new Tuesday seat accepted once');
    out.textContent+='PASS';
  }catch(e){out.textContent+='FAILED '+e.message+' '+ui('#status').textContent+' '+el('#count').textContent}
})();
