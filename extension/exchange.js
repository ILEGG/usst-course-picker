// Separate, non-persistent exchange. No queue restoration or implicit fallback.
const CourseExchange=(()=>{
  const C=CoursePicker;
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const describe=row=>[row.name,row.section,row.teacher,row.time,row.seats].filter(Boolean).join(' · ');
  const identity=row=>JSON.stringify([row.section,row.name,row.teacher,row.time]);
  const term=row=>row.section.match(/^\(([^)]+)\)-/)?.[1]||'';
  function mount(root,demo){
    const $=s=>root.querySelector(s);
    const view=$('#swapView'), pick=$('#pickView'), statusId='#swapStatus';
    const box=(id,title)=>`<fieldset id="${id}">
      <legend>${title}</legend>
      <label class="kind">分类<select aria-label="${title}分类"></select></label>
      <div class="row">
        <label>课程代码<input class="code" autocomplete="off" placeholder="如 12101010"></label>
        <label>教学班尾号<input class="num" autocomplete="off" placeholder="如 06" inputmode="numeric"></label>
      </div><div class="detail"></div></fieldset>`;
    view.innerHTML=`
      <style>
      #swapView fieldset{min-width:0;margin:12px 0 0;border:1px solid #d6e2f0;padding:6px 12px 11px;border-radius:12px}
      #swapView legend{padding:0 6px;font-weight:700;color:#255ab2}
      #swapView #toClass legend{color:#00705a}
      #swapView label{margin-top:4px}
      #swapView .kind{display:flex;align-items:center;gap:10px}
      #swapView .kind select{flex:1;margin:0}
      #swapView .row label:first-child{flex:1.4}
      #swapView input,#swapView select{padding:7px 8px}
      #swapView .detail{font-size:13px;color:#254c71;overflow-wrap:anywhere}
      #swapView .detail:not(:empty){padding-top:8px}
      #swapView .risk{display:flex;gap:8px;font-size:13px;line-height:1.55;margin:11px 0;color:#894114}
      #swapRisk{width:16px;height:16px;flex:none;accent-color:#1957c7;margin:2px 0}
      #swapStatus{background:#eff5ff;color:#164880;padding:11px;border-radius:10px;margin:10px 0;font-size:13px;overflow-wrap:anywhere}
      #swapStatus[data-tone=warn]{background:#fff0df;color:#8c320c}
      #swapStatus[data-tone=ok]{background:#e6f7f2;color:#00614d}
      #swapStart{background:#9c371d;color:white;flex:1.65}
      #swapStop{color:#912915;background:#ffeae6}
      #swapMonitor{background:#eff7f6;border:1px solid #cbe6df;color:#075948;border-radius:10px;
        padding:10px;margin:10px 0 0;font-size:13px;font-variant-numeric:tabular-nums}
      #swapMonitor[data-state=ended]{background:#f4f7fc;border-color:#dae4f3;color:#405c7a}
      #swapMonitor div{display:flex;justify-content:space-between;gap:4px}
      #swapMonitor div+div{margin-top:5px;font-size:12px}
      #swapDemo button{padding:5px 8px;font-size:13px}
      </style>
      <p>同课换班填相同课程代码和不同班号。跨课程可分别选择分类。请保留班号前导零。</p>
      <div id="swapDemo" hidden><button id="swapWait">演练监控换课</button> <button id="swapSame">演练换班</button> <button id="swapAcross">演练跨课</button></div>
      ${box('fromClass','原班 · 已选')}${box('toClass','目标班 · 待选')}
      <div id="swapMonitor" hidden>
        <div><strong id="swapPhase"></strong><span id="swapSeats"></span></div>
        <div><span id="swapCount"></span><span id="swapTime"></span></div>
      </div>
      <div id="swapStatus" role="status" aria-live="polite">可提前启动监控，开放后自动查询。目标班可选时退原班，确认已退后再选目标班。</div>
      <label class="risk"><input type="checkbox" id="swapRisk">我同意目标班可选后自动退旧选新，并自动确认匹配的选退课提示。新名额可能被抢走，原班也可能无法恢复。</label>
      <div class="row">
        <button id="swapCheck">只读检查</button>
        <button id="swapStart" disabled>开始监控并自动换课</button>
        <button id="swapStop" hidden>停止监控</button>
      </div>
      <p>每秒最多查询一次。退选和选课各提交一次，仅自动确认本次操作触发的标准提示。其他弹窗请手动核对。刷新或离开会停止任务。</p>`;
    let job=null,nextQuery=0,rehearseRelease=false;
    const risk=$('#swapRisk');
    const status=(msg,tone='')=>{$(statusId).textContent=msg;$(statusId).dataset.tone=tone};
    const clock=t=>new Date(t+28800000).toISOString().slice(11,19);
    function progress(j,phase,ended=false){
      if(!j.live)return;
      $('#swapPhase').textContent=phase;
      $('#swapMonitor').dataset.state=ended?'ended':'active';
      $('#swapCount').textContent='目标班已查 '+j.checks+' 次';
      $('#swapTime').textContent='上次检查 '+(j.at?clock(j.at):'—');
      $('#swapSeats').textContent='上次余量 '+(j.vacancy??'—');
      $('#open').textContent=ended?'准点选课 · 查看结果':'换课 · '+phase;
    }
    function record(j,row){
      j.checks++;
      j.at=Date.now();
      const ratio=row.seats.match(/^(\d+)\/(\d+)$/);
      j.vacancy=ratio?Math.max(0,+ratio[2]-Number(ratio[1]))+' 人':
        /已满|满员|无余量/.test(row.seats)?'0 人':'未知';
    }
    const fields=['#fromClass','#toClass'];
    for(const id of fields){
      const sel=$(id+' select');
      sel.add(new Option('选择分类',''));
      for(const title of C.categories)sel.add(new Option(title,title));
    }
    function reset(){
      rehearseRelease=false;
      $('#swapMonitor').hidden=true;
      risk.checked=false;
      $('#swapStart').disabled=true;
      for(const id of fields)$(id+' .detail').textContent='';
      status('请核对两班。只读检查不会点击退选或选课。');
    }
    view.oninput=e=>{if(e.target!==risk && !job)reset()};
    risk.onchange=()=>{$('#swapStart').disabled=!!job || !risk.checked};
    function tab(swap){
      if(job || $('#swapTab').disabled)return;
      pick.hidden=swap; view.hidden=!swap;
      $('#pickTab').setAttribute('aria-pressed',String(!swap));
      $('#swapTab').setAttribute('aria-pressed',String(swap));
      if(!swap){risk.checked=false;$('#swapStart').disabled=true;}
      $('section').scrollTop=0;
    }
    $('#swapTab').onclick=()=>tab(true);
    $('#pickTab').onclick=()=>tab(false);
    function lock(on){
      $('#pickTab').disabled=on;
      risk.parentElement.hidden=on;
      for(const el of view.querySelectorAll('input,select,#swapDemo button'))el.disabled=on;
      $('#swapCheck').hidden=$('#swapStart').hidden=on;
      $('#swapStop').hidden=!on;
      if(!on){risk.checked=false;$('#swapStart').disabled=true;}
    }
    function read(id){
      const course=C.clean($(id+' .code').value);
      const section=C.clean($(id+' .num').value);
      const category=$(id+' select').value;
      if(!category || !/^[a-zA-Z0-9]+$/.test(course) || !/^\d{2,}$/.test(section))
        throw Error('请分别选择分类，填写准确课程代码和至少两位班号，如 06。');
      return {course,section,category,queryInCategory:true,autoFill:true};
    }
    function guard(j,waiting=false){
      if(j!==job || j.cancelled)throw Error('换课已停止。');
      if(C.frequencyWarning())throw Error('页面提示操作频繁，已停止。');
      if(C.loginExpired())throw Error('登录已失效，请重新登录并核对已选课程。');
      if(j.live){
        const slot=C.period();
        if(!slot || slot.start!==j.slot?.start || slot.end!==j.slot.end)
          throw Error('无法确认相同选课轮次，已停止。');
        if(waiting && Date.now()<slot.start)return;
        const warn=C.timeWarning(Date.now(),slot);
        if(warn)throw Error(warn);
      }
    }
    const pace=()=>{
      const now=performance.now();
      if(now<nextQuery)return Math.ceil(nextQuery-now);
      nextQuery=now+1000;
      return 0;
    };
    function wait(j,ms){
      return new Promise(resolve=>{
        const done=()=>{clearTimeout(id);j.cancel=null;resolve()};
        const id=setTimeout(done,ms);
        j.cancel=done;
      });
    }
    async function lookup(j,i){
      guard(j);
      const target=j.pair[i], prefix=i?'目标班':'原班';
      let found=false;
      const reason=await new Promise(resolve=>{
        j.cancel=C.run(target,Date.now(),true,msg=>{
          if(!j.live || !j.checks || j.stage!=='before' || !i)status(prefix+' · '+msg);
        },
          msg=>{j.cancel=null;resolve(msg)},null,false,pace,()=>{found=true});
      });
      guard(j);
      if(!found)throw Error(prefix+' · '+reason);
      const row=C.exchangeRow(target);
      if(!row)throw Error(prefix+'已变化或无法唯一识别。');
      if(j.keys[i] && j.keys[i]!==identity(row))throw Error(prefix+'班号、教师或时间发生变化。');
      j.keys[i]=identity(row);
      if(i && j.live)record(j,row);
      $(fields[i]+' .detail').textContent=describe(row);
      return row;
    }
    function current(j,i){
      guard(j);
      const row=C.exchangeRow(j.pair[i]);
      if(!row || j.keys[i]!==identity(row))throw Error('教学班已变化，停止换课。');
      return row;
    }
    async function waitState(j,i,selected,checkDialog){
      const deadline=performance.now()+20000;
      while(performance.now()<deadline){
        guard(j);
        if(checkDialog()){await sleep(150);continue}
        const row=C.exchangeRow(j.pair[i]);
        if(row && identity(row)===j.keys[i] &&
           (selected ? row.canDrop : row.unchosen && row.action==='选课')) return;
        await sleep(200);
      }
      throw Error(selected?'未确认新班已选。':'未确认原班已退。');
    }
    async function execute(j){
      const [from,to]=j.pair;
      const same=from.course===to.course;
      if(j.live){
        guard(j,true);
        while(Date.now()<j.slot.start){
          guard(j,true);
          const left=j.slot.start-Date.now();
          progress(j,'等待开放');
          status('北京时间 '+j.slot.description.split(' 至 ')[0]+' 开始监控，剩余 '+Math.ceil(left/1000)+' 秒。');
          await wait(j,Math.min(1000,Math.max(0,left)));
        }
        progress(j,'核对原班');
      }
      const old=await lookup(j,0);
      if(!old.canDrop)throw Error('原班未显示已选及可用的退选按钮，已停止。');
      if(demo && rehearseRelease && j.live && to.course==='12101010' && to.section==='01'){
        j.release=document.querySelector('#courses');
        j.release.dataset.release='3';
      }
      let target;
      progress(j,'监控中');
      for(;;){
        target=await lookup(j,1);
        progress(j,'监控中');
        if(term(old)!==term(target))throw Error('两班学期不一致，请核对班号。');
        if(same ? !target.chosen : !target.unchosen)
          throw Error('目标课程的已选状态与预期不符。');
        if(target.canAdd)break;
        if(target.canDrop || (!target.warning && !target.waitingForButton && target.action!=='选课'))
          throw Error('目标班已选或无法确认选课按钮。');
        const message=target.warning || '选课按钮暂不可用。';
        if(!j.live || !/已满|禁选|按钮暂不可用/.test(message))throw Error(message);
        status((message.includes('已满')?'目标班已满':message.includes('禁选')?'目标班禁选':'选课按钮暂不可用')+'，保留原班并继续监控。');
        // Pace from the prior query, not from receipt of the response.
        await wait(j,Math.max(0,Math.ceil(nextQuery-performance.now())));
      }
      if(!j.live)return '已匹配原班和目标班，目标班当前有余量。仅检查，未退选或选课。';
      const checkedAt=performance.now();
      progress(j,'已发现余量，复核中');
      if(!same)await lookup(j,0);
      const original=current(j,0);
      if(!original.canDrop)throw Error('原班已选状态发生变化。');
      // Both rows are simultaneously visible when swapping sections.
      if(same && !current(j,1).canAdd)throw Error('目标班已不可选。');
      if(performance.now()-checkedAt>6000)throw Error('核对原班耗时过长，目标余量可能已变化。');
      const checkDrop=C.submit(original.button,()=>{
        const prior=current(j,0);
        return prior.canDrop && prior.button===original.button &&
          (!same || current(j,1).canAdd) && performance.now()-checkedAt<=6000;
      },()=>{
        j.stage='dropping';
        progress(j,'等待退选结果');
        status('已点击退选，等待原班变为未选。','warn');
      },msg=>status(msg,'warn'));
      await waitState(j,0,false,checkDrop);
      j.stage='dropped';
      progress(j,'复核目标班');
      status('原班已退，正在核对新班…','warn');
      if(!same)await lookup(j,1);
      const final=current(j,1);
      if(!final.unchosen || !final.canAdd)throw Error('新班已满、禁选或余量无法确认。');
      const checkAdd=C.submit(final.button,()=>{
        const next=current(j,1);
        return next.unchosen && next.canAdd && next.button===final.button;
      },()=>{
        j.stage='adding';
        progress(j,'等待选课结果');
        status('已点击选课，等待新班变为已选。','warn');
      },msg=>status(msg,'warn'));
      await waitState(j,1,true,checkAdd);
      return '页面显示已换至 '+final.section+'，请在已选列表中复核。';
    }
    function stop(){
      if(!job)return;
      job.cancelled=true;
      job.cancel?.();
    }
    async function start(live){
      if(job || view.hidden || $('#swapTab').disabled || (live && !risk.checked))return;
      let pair;
      try{
        pair=fields.map(read);
        const [a,b]=pair;
        if(a.course===b.course && (a.section===b.section || a.category!==b.category))
          throw Error('同一门课换班请选择相同分类、不同班号。');
      }catch(e){status(e.message,'warn');return}
      const j=job={live,pair,keys:[],stage:'before',slot:C.period(),checks:0};
      $('#swapMonitor').hidden=!live;
      $('#swapStop').textContent=live?'停止监控和换课':'停止检查';
      for(const id of fields)$(id+' .detail').textContent='';
      lock(true);
      try{
        status(await execute(j),'ok');
        progress(j,'换课完成',true);
      }catch(e){
        progress(j,'监控已停止',true);
        const impact={
          before:'未点击退选。',dropping:'已点击退选，结果待核对。不会继续选新班。',
          dropped:'原班已退，新班未选。请立即手动检查余量。',adding:'原班已退，新班选课结果待核对。'
        };
        status(impact[j.stage]+' '+e.message,'warn');
      }finally{
        if(j.release)delete j.release.dataset.release;
        job=null;
        lock(false);
        if($('#hide').closest('section').hidden)$('#open').click();
      }
    }
    $('#swapStop').onclick=stop;
    $('#swapCheck').onclick=()=>start(false);
    $('#swapStart').onclick=()=>start(true);
    window.addEventListener('pagehide',stop);
    document.addEventListener('click',e=>{
      if(!job || !e.isTrusted || e.composedPath().includes(root))return;
      const b=e.target.closest?.('button,a,[role=tab],input[type=submit],.btn');
      if(b && [...C.categories,'退选','退课','选课','查询','重置条件'].includes(C.clean(b.innerText||b.value)))stop();
    },true);
    if(demo){
      $('#swapDemo').hidden=false;
      function rehearse(across,wait=false){
        if(job)return;
        const lab=document.querySelector('[data-code="12101010"]');
        if(!lab)return;
        if(document.querySelector('#records').childElementCount){
          status('请先点页面上的“重置演练”，再开始换课示例。','warn');return;
        }
        document.querySelector('.tabs button').click();
        delete document.querySelector('#courses').dataset.release;
        const sample=[['12101010','10',0],across?['39850000','03',1]:['12101010',wait?'01':'06',0]];
        sample.forEach(([code,num,index],i)=>{
          $(fields[i]+' .code').value=code;
          $(fields[i]+' .num').value=num;
          $(fields[i]+' select').value=C.categories[index];
        });
        const button=lab.querySelector('tbody tr:nth-child(2) button');
        if(!button || C.clean(button.textContent)!=='选课')return;
        const prompt=document.querySelector('#simulateConfirm');
        const simulate=prompt.checked;
        prompt.checked=false;
        try{button.click()}finally{prompt.checked=simulate}
        reset();
        rehearseRelease=wait;
        if(wait)lab.querySelector('tbody .rsxx').textContent='已满';
        status(wait?'已模拟选中 10 班，01 班已满。启动监控后，第 3 次检查目标班时模拟放出 1 个名额。':'已模拟选中实验课 10 班。可以先只读检查，再勾选并启动监控。');
      }
      $('#swapWait').onclick=()=>rehearse(false,true);
      $('#swapSame').onclick=()=>rehearse(false);
      $('#swapAcross').onclick=()=>rehearse(true);
    }
  }
  return {mount};
})();
