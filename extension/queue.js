const CourseQueue = (() => {
  const demo=['file:','chrome-extension:'].includes(location.protocol);
  const key='usst.demo.queue.v4';
  // Real tasks use extension-only session storage. The demo runs without an extension.
  async function state(op,plan) {
    if (demo) {
      if (op==='read') return JSON.parse(sessionStorage.getItem(key));
      if (plan) sessionStorage.setItem(key,JSON.stringify(plan));
      else sessionStorage.removeItem(key);
      return;
    }
    const result=await chrome.runtime.sendMessage({op,plan});
    if (!result?.ok) throw Error('storage');
    return result.plan;
  }
  function create(ui) {
    let active=null, timer, cancelRun, leaving=false;
    function halt() {
      clearTimeout(timer);
      active=null;
      cancelRun?.();
      cancelRun=null;
    }
    window.addEventListener('pagehide',()=>{leaving=true;halt()});
    window.addEventListener('pageshow',e=>{
      if (!e.persisted) return;
      leaving=false;
      ui.finish('页面已从历史记录恢复，请核对课程后重新设置任务。',true);
      state('save',null).catch(fail);
    });
    function fail() {
      halt();
      ui.finish('无法保存或读取任务，已停止。请核对已选课程，关闭此标签页后重试。',true);
    }
    async function save(p) {
      if (!p.dry && !p.watch) await state('save',p);
      return active===p && !leaving;
    }
    // An interrupted login may recover form values only, never a runnable task.
    function draft(p) {
      return {draft:true,items:p.items,category:p.category,reloadAtStart:p.reloadAtStart};
    }
    async function expired(p) {
      if (active!==p || leaving) return;
      halt();
      await state('save',draft(p));
      if (active || leaving) return;
      ui.finish('登录失效，任务已停止。请完成认证并核对已选课程后再启动。',true);
      ui.authenticate?.();
    }
    async function end(p,message,warn=false) {
      if (active!==p) return;
      halt();
      if (!demo || (!p.dry && (!p.watch || p.watchHandoff))) await state('save',null);
      ui.finish(message,warn);
    }
    function later(p,ms) {
      timer=setTimeout(()=>advance(p).catch(fail),ms);
    }
    async function advance(p) {
      if (active!==p || leaving) return;
      if (CoursePicker.loginExpired()) return expired(p);
      const wait=p.when-Date.now();
      if (wait>0) {
        ui.note((p.watch?'余量监控 · ':'')+'共 '+p.items.length+' 门 · 距开始 '+Math.ceil(wait/1000)+' 秒');
        return later(p,Math.min(wait,500));
      }
      if (Date.now()-p.due>=30000)
        return end(p,'恢复已超时，停止后续操作。请检查列表后重新安排。',true);
      const warning=CoursePicker.timeWarning(p.when,CoursePicker.period());
      if (!p.dry && warning) return end(p,warning,true);
      if (p.reload) {
        p.reload=false;
        // Consume the pending refresh before navigating. Only persist a watch
        // for this one handoff, never while polling or waiting for opening.
        if (p.watch) {
          p.watchHandoff=true;
          if (demo) p.demoRelease=document.querySelector('#courses')?.dataset.release;
          await state('save',p);
          if (active!==p || leaving) return;
        } else if (!await save(p)) return;
        ui.note('正在刷新一次，刷新后自动恢复…');
        location.reload();
        return;
      }
      // Keep original row numbers stable when a course has to be checked again.
      const n=p.order[p.index], item=p.items[n];
      // Unspecified rows always refer to the tab at start, never the previous row's tab.
      const category=item.category || p.category || '';
      const target={...item,category,queryInCategory:!!item.category};
      const note=msg=>ui.note([p.watch?'余量监控':'',((n+1)+'/'+p.items.length),category,item.course,msg].filter(Boolean).join(' · '));
      note('正在查找课程…');
      const checkpoint=async()=>{
        if (active!==p || leaving) throw Error('cancelled');
        // Persist the no-retry marker BEFORE the click, including in a navigating handler.
        p.pending=true;
        if (!await save(p)) throw Error('cancelled');
      };
      const done=async(msg,pause,choices,defer,retry,abortQueue)=>{
        if (active!==p || leaving) return;
        cancelRun=null;
        p.results[n]=msg;
        ui.result(n,msg);
        if (abortQueue==='expired') return expired(p);
        if (abortQueue) return end(p,msg,true);
        if(p.watch){
          if (pause) return end(p,msg,true);
          p.pending=false;
          p.order.shift();
          if(retry) p.order.push(n);
          if(!p.order.length) return end(p,'余量监控已结束，请逐项核对结果。');
          p.due=Date.now();
          later(p,50);
          return;
        }
        if (choices?.length && !p.dry) {
          p.options=choices;
          if (await save(p)) ui.choose(choices);
          return;
        }
        if (defer) {
          p.order.push(n);
          p.deferredAt[n]=p.due;
        }
        p.index++;
        p.pending=false;
        p.due=Date.now();
        if (p.index===p.order.length) return end(p,p.items.length===1?msg:'已处理 '+p.items.length+' 门，请逐项核对下方结果。',pause);
        if (pause) {
          p.paused=true;
          if (await save(p)) ui.pause(msg);
          return;
        }
        if (await save(p)) later(p,400);
      };
      const due=p.deferredAt[n] ?? p.due;
      if (Date.now()-due>=30000) return done('此前禁选，等待已超时，未提交。');
      const canDefer=!p.watch && p.index<p.items.length && p.index+1<p.order.length;
      // Pace actual queries across the entire list. Never overlap two requests.
      const paceQuery=()=>{
        const now=Date.now();
        if(now<p.nextQuery) return p.nextQuery-now;
        p.nextQuery=now+1000;
        return 0;
      };
      cancelRun=CoursePicker.run(target,due,p.dry,note,(...args)=>done(...args).catch(fail),checkpoint,canDefer,p.watch?paceQuery:null);
    }
    async function start(items,when,dry,reload,watch=false) {
      if (active) return;
      const p={items,when,dry,watch,nextQuery:0,reloadAtStart:reload,reload:reload&&!dry,category:CoursePicker.category(),
        results:[],index:0,order:items.map((_,i)=>i),deferredAt:{},due:when,pending:false,paused:false};
      active=p;
      ui.begin(p);
      try {
        if (!demo && (watch || dry)) await state('save',draft(p));
        if (active===p && !leaving && await save(p)) later(p,0);
      } catch {fail()}
    }
    async function restore() {
      try {
        const p=await state('read');
        if (!p || active || leaving) return;
        // Ordinary navigation (including a login redirect) must not silently arm a task.
        if (p.draft || performance.getEntriesByType('navigation')[0]?.type!=='reload') {
          await state('save',null);
          if (active || leaving) return;
          ui.draft?.(draft(p));
          ui.finish('页面已重新打开，仅恢复清单。请核对账号、已选课程和开抢时间，再手动启动。',true);
          return;
        }
        if (p.watch) {
          await state('save',null);
          if (active || leaving || !p.watchHandoff || p.reload || p.pending) return;
          delete p.watchHandoff;
          if (!demo) await state('save',draft(p));
          if (active || leaving) return;
          if (demo && p.demoRelease) document.querySelector('#courses').dataset.release=p.demoRelease;
        }
        p.order ??= p.items.map((_,i)=>i);
        p.deferredAt ??= {};
        active=p;
        ui.begin(p,true);
        p.results.forEach((msg,n)=>ui.result(n,msg));
        if (p.pending) {
          const msg='刷新发生在提交阶段，结果待核对。此项不会重试。';
          const n=p.order[p.index];
          p.results[n]=msg;
          ui.result(n,msg);
          p.pending=false;
          p.paused=true;
          p.index++;
          if (p.index>=p.order.length) return await end(p,msg,true);
          if (!await save(p)) return;
        }
        if (p.paused) return ui.pause(p.results[p.order[p.index-1]]);
        if (p.options) return ui.choose(p.options);
        later(p,0);
      } catch {fail()}
    }
    async function resume(section) {
      const p=active;
      if (!p || (!p.paused && !p.options)) return;
      if (p.options) {
        const n=p.order[p.index];
        if (section && !p.options.some(o=>o.id===section && !o.disabled)) return;
        if (section) p.items[n].section=section;
        else {
          p.results[n]='手动跳过';
          ui.result(n,'手动跳过');
          p.index++;
        }
        delete p.options;
      }
      p.paused=false;
      p.due=Date.now();
      try {
        if (p.index===p.order.length) return await end(p,'清单已处理，请核对各门结果。');
        if (await save(p)) later(p,0);
      } catch {fail()}
    }
    return {start,restore,resume,cancel(){
      if (active) end(active,active.pending?'已停止，点击结果请手动核对。':'任务已取消。',true).catch(fail);
    }};
  }
  return {create};
})();
