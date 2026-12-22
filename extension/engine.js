/* Runs in the extension's isolated world. Uses only the current document. */
const CoursePicker = (() => {
  const controls = 'button,a,input[type=button],input[type=submit],[role=button],.btn';
  const heading = '.panel-heading,.panel-title,.course-heading,[data-course-title],summary';
  const group = '.panel,details,[data-course],.course-item';
  const row = 'tr,[role=row],.teaching-class';
  const fields = 'td,th,[role=cell],.kcmc,.jxbmc,.jsxm,.kch,[data-field]';
  const clean = s => String(s || '').normalize('NFKC').replace(/\s+/g,' ').trim();
  const label = el => clean(el.tagName === 'INPUT' ? el.value : el.innerText).replace(/\s/g,'');
  const visible = el => el.getClientRects().length > 0 &&
    !el.closest('[hidden],[inert],[aria-hidden=true]') &&
    (el.checkVisibility ? el.checkVisibility({opacityProperty:true,visibilityProperty:true}) :
      getComputedStyle(el).visibility === 'visible');
  const available = el => visible(el) &&
    !el.closest(':disabled,[disabled],.disabled,[aria-disabled=true]') &&
    getComputedStyle(el).pointerEvents !== 'none';
  const find = (root, css) => Array.from(root.querySelectorAll(css)).filter(visible);

  // Match complete fields or separated tokens. A-01 must never select A-010.
  function contains(text, key) {
    const s = clean(text);
    if (!key || s === key) return true;
    const chars = /[\p{L}\p{N}_.+-]/u;
    for (let i = s.indexOf(key); i >= 0; i = s.indexOf(key, i + 1)) {
      if (!chars.test(s[i-1] || '') && !chars.test(s[i+key.length] || '')) return true;
    }
    return false;
  }
  function match(el, key) {
    if (!key || contains(el.innerText, key)) return true;
    return find(el, fields + ',span,strong').some(n => clean(n.innerText) === key);
  }

  // The two screens show "(code)name - credits 学分 ... 状态:已选/未选".
  const compact = text => clean(text).replace(/\s/g,'');
  const courseId = text => compact(text).match(/^(?:【有预修课】|\[有预修课\])?\(([\w]+)\)(.+?)-\d+(?:\.\d+)?学分/);
  const classId = text => compact(text).match(/^(?:\(\d{4}-\d{4}-\d+\)-)?([A-Za-z0-9]+)-(\d+)$/);
  const selected = el => el && /状态:?已选/.test(label(el));
  const isChosen = a => ['退选','退课','已选','已选课'].includes(label(a));
  function headings() {
    const standard = find(document,heading).filter(h=>!h.parentElement.closest(heading));
    const extra = [...document.querySelectorAll('div,h3,h4,li,summary,button,a')].filter(h=>{
      if (!h.textContent.includes('学分') || h.textContent.length>320 || h.closest(heading) ||
          h.querySelector('table,'+heading) || !visible(h)) return false;
      const text=label(h);
      return text.includes('教学班个数') && text.includes('状态') && courseId(text);
    });
    return standard.concat(extra.filter(h=>!extra.some(other=>other!==h && h.contains(other))));
  }
  function matchesTitle(h,key) {
    const parts=courseId(h.innerText);
    return parts ? [parts[1],parts[2]].includes(compact(key)) : match(h,key);
  }
  function column(r, pattern) {
    const table=r.closest('table');
    if (!table || !r.cells) return null;
    const head=table.tHead?.rows[0] || table.querySelector('tr:has(th)') || table.rows[0];
    if (!head || head===r || head.cells.length!==r.cells.length) return null;
    const idx=[...head.cells].findIndex(c=>pattern.test(label(c)));
    return idx<0 ? null : r.cells[idx];
  }
  function blocked(r) {
    const action=find(r,'.an')[0] || column(r,/^操作$/);
    return /禁选|禁止选课|不可选/.test(label(action || r));
  }
  function capacity(r) {
    const cell=find(r,'.rsxx')[0] || column(r,/^已选(?:人数)?\/容量$/);
    if (blocked(r))
      return '教务页显示禁选，未点击选课。'+(cell ? '已选/容量 '+label(cell) : '');
    if (/(已满|满员|无余量)/.test(label(r))) return '目标班已满，未点击选课。';
    const ratio=cell && label(cell).match(/^(\d+)\/(\d+)$/);
    if (!ratio) return '无法确认已选人数和容量，未点击选课。';
    if (+ratio[1]>=+ratio[2]) return '目标班已满，未点击选课。';
    return '';
  }
  function firstOpen(rows) {
    return rows.find(({r,section,actions})=>section && actions.length===1 &&
      label(actions[0])==='选课' && available(actions[0]) && !capacity(r) &&
      rows.filter(row=>row.section===section).length===1);
  }
  // A class can meet more than once. Every meeting has to fit the requested slot.
  function fitsTime(text,target) {
    if (!target.day && !target.hours) return true;
    const s=compact(text).replace(/[－–—~至]/g,'-').replace(/天/g,'日');
    const days=s.match(/(?:星期|周|礼拜)[一二三四五六日]/g) || [];
    const meetings=[...s.matchAll(/(?:星期|周|礼拜)([一二三四五六日])第?(\d{1,2}(?:[-、,]\d{1,2})*)节/g)];
    if (!meetings.length || days.length!==meetings.length || meetings.length!==(s.match(/节/g)||[]).length) return false;
    const [lo,hi]=(target.hours || '1-13').split('-').map(Number);
    return meetings.every(([,day,parts])=>
      (!target.day || target.day===day) &&
      parts.split(/[-、,]/).every(n=>+n>=lo && +n<=hi));
  }
  function inspect(target) {
    const titles=headings().filter(h=>matchesTitle(h,target.course));
    const rows=[];
    const expected=Number(titles.length===1 && label(titles[0]).match(/教学班个数:?(\d+)/)?.[1]);
    let loaded=0, detailsPending=false;
    const pending=cell=>!cell || !visible(cell) || /^(?:[-—.。…]+|加载中[.。…]*|【】)?$/.test(label(cell));
    let enrolled=titles.some(selected);
    for (const r of find(document,row)) {
      if (r.querySelector(row)) continue;
      const section=find(r,'.jxbmc,[data-field="jxbmc"]')[0] ||
        column(r,/^(教学班|教学班名称|教学班号|教学班名|班级名称)$/);
      if (!section || !visible(section)) continue;
      const id=classId(section.innerText);
      const parent=r.closest(group);
      const h=parent?.querySelector(heading) || titles.find(t=>parent && parent.contains(t));
      const demoCode=['file:','chrome-extension:'].includes(location.protocol) && parent?.dataset.code;
      const code=(h && courseId(h.innerText)?.[1]) || courseId(titles[0]?.innerText)?.[1] || demoCode || target.course;
      if (h && (!visible(h) || !matchesTitle(h,target.course))) continue;
      if (id && id[1]!==code) continue;
      if (!h && !id) continue;
      loaded++;
      const actions=find(r,controls).filter(a=>a.closest(row)===r && (isChosen(a)||label(a)==='选课'));
      if (actions.some(isChosen)) enrolled=true;
      if (target.section) {
        const requested=compact(target.section);
        if (/^\d+$/.test(requested)) {
          if (!id || id[2]!==requested) continue;
        } else if (compact(section.innerText)!==requested) continue;
      }
      const time=find(r,'.sksj')[0] || column(r,/^(上课时间|上课节次|教学时间)$/);
      const teacher=find(r,'.jsxmzc,.jsxm,.jsxx,[data-field="jsxm"]')[0] ||
        column(r,/^(教师|上课教师|教师姓名|任课教师|授课教师|老师)$/);
      if ((target.day || target.hours) && pending(time)) {
        detailsPending=true;
        continue;
      }
      if (!fitsTime(time && visible(time) ? time.innerText : '',target)) continue;
      if (target.teacher) {
        if (pending(teacher)) {
          detailsPending=true;
          continue;
        }
        const names=[...clean(teacher.innerText).matchAll(/[【\[]([^】\]]+)[】\]]/g)];
        if (names.length ? !names.some(m=>m[1].split(/[、,，;；\s]+/).includes(target.teacher)) :
            !find(teacher,'a').some(a=>clean(a.innerText)===target.teacher) && !match(teacher,target.teacher)) continue;
      }
      rows.push({r,actions,section:compact(section.innerText),time:clean(time?.innerText),
        teacher:clean(teacher?.innerText)});
    }
    return {titles,rows,enrolled,detailsPending,incomplete:expected>loaded,complete:expected>0 && expected===loaded && !detailsPending};
  }


  function searchBoxes() {
    return find(document,'input[placeholder]').filter(el=>
      ['text','search'].includes(el.type) &&
      /课程(号|代码)/.test(compact(el.placeholder)) &&
      /课程名(称)?/.test(compact(el.placeholder)));
  }
  const categories=['学科基础专业课程','通识课程','体育分项'];
  // Shared by all courses, including separate monitor passes in this document.
  let nextTabClick=0;
  const tabInterval=1000;
  function frequencyWarning() {
    return /(?:切换|操作|访问|请求|查询|点击).{0,16}频繁|频繁.{0,10}(?:切换|操作|访问|请求|查询|点击)|请勿快速切换/.test(document.body.innerText);
  }
  function loginExpired() {
    // Inspect visible status text only. Never read authentication fields.
    return document.documentElement.dataset.usstLoginExpired==='1' ||
      /(?:登录(?:状态|信息)?|会话|身份认证|session)(?:已|已经)?(?:过期|失效|超时|超期|无效)|(?:请|需要)(?:您)?(?:重新|先)登录|未登录|尚未登录/i.test(
      document.body.innerText.replace(/[ \t]/g,''));
  }
  const categoryName=s=>s==='学科基础课程' ? categories[0] : categories.includes(s) ? s : '';
  function categoryTabs() {
    const selector='[role=tab],[data-toggle=tab],[data-bs-toggle=tab],.nav-tabs li,.nav-pills li,.tabs li,li.active,[role=tablist] button,[role=tablist] a,.nav-tabs a,.nav-tabs button,.tabs button';
    const nodes=find(document,selector).filter(el=>categoryName(label(el)) && !el.closest('table,.panel-heading'));
    return nodes.filter(el=>!nodes.some(other=>other!==el && el.contains(other))).map(el=>{
      const li=el.closest('li');
      const active=[el,li].some(n=>n && n.matches('[aria-selected=true],[aria-current=page],.active,.selected'));
      return {el,name:categoryName(label(el)),active};
    });
  }
  function category(tabs=categoryTabs()) {
    const active=tabs.filter(t=>t.active);
    return active.length===1 ? active[0].name : '';
  }
  function switchable(el) {
    const link=el.closest('a');
    return available(el) && !el.matches('button[type=submit],input[type=submit]') &&
      !(el.matches('button') && el.form && el.type==='submit') &&
      (!link || /^(?:#|javascript:|$)/i.test((link.getAttribute('href')||'').trim()));
  }
  function period() {
    const text=compact(document.body.innerText);
    const stamp='(\\d{4}-\\d{2}-\\d{2})(\\d{2}:\\d{2}:\\d{2})';
    const periods=[...text.matchAll(new RegExp('选课时间:?'+stamp+'[-~至—～]'+stamp,'g'))];
    if (periods.length!==1) return null;
    const [,d1,t1,d2,t2]=periods[0];
    const start=Date.parse(d1+'T'+t1+'+08:00'), end=Date.parse(d2+'T'+t2+'+08:00');
    if (!(start<end)) return null;
    return {start,end,description:d1+' '+t1+' 至 '+d2+' '+t2};
  }
  function timeWarning(when,slot) {
    if (!slot) return '';
    if (Date.now()>=slot.end) return '页面显示本轮已结束，请核对学期和轮次。';
    if (when<slot.start || when>=slot.end) return '设定时间不在本轮选课时间内。'+slot.description;
    return '';
  }
  function diagnose() {
    const count=s=>find(document,controls).filter(a=>label(a)===s).length;
    const tables=find(document,'table').filter(t=>t.rows.length && [...t.rows[0].cells].some(c=>label(c)==='教学班'));
    const capacityTables=tables.filter(t=>[...t.rows[0].cells].some(c=>/^已选(?:人数)?\/容量$/.test(label(c))));
    const slot=period();
    const tabs=categoryTabs();
    return (category(tabs)||'未识别当前类别')+' · 可见分类 '+(tabs.map(t=>t.name).join('、')||'无')+' · '+(slot ? slot.description : '未识别选课时段')+
      '。课程搜索框 '+searchBoxes().length+' 个，查询按钮 '+count('查询')+' 个，课程标题 '+headings().length+
      ' 个，教学班表格 '+tables.length+' 个，其中含容量列 '+capacityTables.length+' 个，选课按钮 '+count('选课')+' 个。';
  }
  function expand(h) {
    const parent = h.closest(group);
    if (parent && find(parent,row).some(r => r.querySelector('td,[role=cell]'))) return false;
    const links = find(h,'[data-toggle=collapse],[data-bs-toggle=collapse],a,button,[role=button]');
    const arrows=links.filter(a=>a.classList.contains('expand_close'));
    if (arrows.length>1 || arrows[0]?.classList.contains('close1')) return false;
    if (h.matches('.kc_head') && !arrows.length) return false;
    const toggle = arrows.length ? arrows[0] : h.matches(controls) ? h :
      links.find(a => a.matches('[data-toggle=collapse],[data-bs-toggle=collapse]')) ||
      (links.length === 1 ? links[0] : links.length === 0 ? h : null);
    if (!toggle || !available(toggle) || toggle.getAttribute('aria-expanded') === 'true' ||
        (toggle.matches('a') && !/^(#|javascript:|$)/i.test(toggle.getAttribute('href') || '')) ||
        /退选|退课|删除|提交|^选课$|确认选课/.test(label(toggle)) ||
        toggle.matches('input[type=submit],button[type=submit]')) return false;
    toggle.click();
    return true;
  }

  // Exchanges require a unique row, a complete class ID, and an explicit
  // course status. Never infer withdrawal from a row disappearing.
  function exchangeRow(target) {
    if (category()!==target.category) return null;
    const {titles,rows,enrolled}=inspect(target);
    if (titles.length!==1 || rows.length!==1) return null;
    const h=titles[0], item=rows[0];
    const id=classId(item.section);
    if (!id || id[1]!==target.course || id[2]!==target.section ||
        ![item.teacher,item.time].every(v=>v && !/加载中|^[-—.…]+$/.test(v))) return null;
    const button=item.actions.length===1 ? item.actions[0] : null;
    const action=button && available(button) ? label(button) : '';
    const waitingForButton=button && label(button)==='选课' && !action;
    const chosen=selected(h), unchosen=/状态:?未选/.test(label(h)) && !enrolled;
    const seats=find(item.r,'.rsxx')[0] || column(item.r,/^已选(?:人数)?\/容量$/);
    return {section:item.section,teacher:item.teacher,time:item.time,
      name:courseId(h.innerText)?.[2]||target.course,chosen,unchosen,button,
      canDrop:chosen && ['退选','退课'].includes(action),
      canAdd:action==='选课' && !capacity(item.r),action,waitingForButton,
      seats:seats ? label(seats) : '',warning:capacity(item.r)};
  }
  // The school's confirmation contains no class ID. Only the submitter may
  // confirm, while it still owns the original row and is polling its result.
  const dialogSelector='.modal,.modal-content,dialog[open],[role=dialog],[role=alertdialog],.layui-layer,.ui-dialog,.jbox';
  function dialogs(){
    const boxes=find(document,dialogSelector);
    // Bootstrap can give a single dialog multiple matching wrappers.
    return boxes.filter(box=>!boxes.some(other=>other!==box && other.contains(box)));
  }
  let inputRevision=0;
  for(const type of ['pointerdown','keydown','click','pagehide']){
    window.addEventListener(type,e=>{if(e.isTrusted)inputRevision++},true);
  }
  function confirmationButton(box,drop){
    if(box.querySelector('input:not([type=hidden]),select,textarea,iframe,[contenteditable],canvas'))return null;
    const buttons=find(box,controls).filter(b=>!['×','关闭'].includes(label(b)));
    if(buttons.length!==2 || label(buttons[1])!=='取消' ||
       !['确认','确定'].includes(label(buttons[0])) || !buttons.every(available))return null;
    const message=label(box).match(/^×?确认提示(.+?)(?:确认|确定)取消$/)?.[1];
    const matches=drop ? /^您确定要退掉该课程吗\?$/ :
      /^(?:您确定要选(?:择)?该课程吗|您确定要选课吗|是否确认选课)\?$/;
    return message && matches.test(message) ? buttons[0] : null;
  }
  function submit(button,verify,started,report){
    if(dialogs().length)throw Error('已有弹窗，未提交。请先核对页面。');
    const action=label(button), input=inputRevision, url=location.href;
    if(!['退选','退课','选课'].includes(action) || !available(button))throw Error('提交按钮已变化。');
    const deadline=performance.now()+3000;
    let confirmed=null;
    started();
    button.click();
    return function checkDialog(){
      const boxes=dialogs();
      if(!boxes.length)return false;
      if(confirmed && boxes.length===1 && boxes[0]===confirmed)return true;
      const ok=boxes.length===1 && confirmationButton(boxes[0],action!=='选课');
      if(confirmed || !ok || performance.now()>deadline || input!==inputRevision ||
         location.href!==url || !button.isConnected || label(button)!==action ||
         !available(button) || !verify())
        throw Error('未自动确认，请手动核对弹窗与教学班。');
      confirmed=boxes[0];
      ok.click();
      report('已自动确认'+action+'，等待页面更新。');
      return true;
    };
  }
  function run(target, when, dry, report, done, beforeClick, canDefer=false, paceQuery=null, exchange=null) {
    let checkDialog;
    let timer, finished = false, queried = false, expanded = false, clickedAt = 0;
    const watch=!!paceQuery && !dry;
    let submittedSection='', awaitingList=false, listObserver;
    let blockedSince=null;
    let last = '', candidate = null, filled = null;
    const requested=target.category || '';
    const initialCategory=requested || category();
    let switched=false, confirmed=!requested, switchStarted=0;
    let slot=period();
    function note(msg) {
      if (last !== msg) report(last = msg);
    }
    function stop(msg, pause=false, options, defer=false, retry=false, abortQueue=false) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      listObserver?.disconnect();
      window.removeEventListener('pagehide', cancel);
      document.removeEventListener('click', manual, true);
      done(msg,pause,options,defer,retry,abortQueue);
    }
    const stopForLimit=()=>stop('页面提示操作频繁，已停止全部任务。请按学校提示等待。'+
      (clickedAt?'上次选课结果请手动核对。':''),true,null,false,false,true);
    const revisit=msg=>stop(msg,false,null,false,true);
    function observeList() {
      // Ignore changes in the assistant, clock and search box. Require the results to update.
      awaitingList=true;
      const results='.panel,.panel-heading,[data-course],.course-item,.teaching-class,.jxbmc,.rsxx,.an,#empty';
      listObserver=new MutationObserver(records=>{
        const changed=records.some(m=>{
          const el=m.target.nodeType===1 ? m.target : m.target.parentElement;
          if (el?.closest(results)) return true;
          return [...m.addedNodes,...m.removedNodes].some(n=>
            n.nodeType===1 && (n.matches(results) || n.querySelector(results) ||
              n.textContent.includes('该类型无可选课程')));
        });
        if(changed){awaitingList=false;listObserver.disconnect();}
      });
      listObserver.observe(document.body,{childList:true,subtree:true,characterData:true,
        attributes:true,attributeFilter:['hidden','class','style','aria-hidden']});
    }
    function cancel() {
      stop(clickedAt ? '已点击，停止检查。请在教务页核对结果。' : '任务已取消。',true);
    }
    function manual(e) {
      if (!e.isTrusted) return;
      if (categoryTabs().some(t=>t.el.contains(e.target))) {
        stop('检测到手动切换分类，任务已停止。请重新核对清单。',true);
        return;
      }
      const btn = e.target.closest?.(controls);
      if (btn && ['选课','退选','退课'].includes(label(btn))) stop('检测到手动操作，定时任务已停止。',true);
    }
    async function step() {
      const now = Date.now();
      if (now < when) {
        note('距开始 ' + Math.ceil((when-now)/1000) + ' 秒');
        return Math.min(500,when-now);
      }
      if (frequencyWarning()) return stopForLimit();
      if (loginExpired()) return stop('登录已失效，任务停止。请核对已选课程。',true,null,false,false,'expired');
      if (watch && !clickedAt && now-when>=30000)
        return stop('查询或教学班加载超时，已停止监控。请核对登录和页面提示。',true);
      if (!clickedAt && now - when >= 30000 && blockedSince!==null)
        return stop('等待超时，禁选状态未变为可用的选课按钮，未提交。');
      if (!clickedAt && now - when >= 30000 && queried && document.body.innerText.includes('该类型无可选课程'))
        return stop('查询后仍无可选课程，未提交。请核对轮次、课程类别和筛选条件。');
      if (!clickedAt && now - when >= 30000)
        return stop('等待超时，未点击选课。请检查登录、查询条件和教学班名称。');
      if (!clickedAt) {
        if (!dry) {
          if (!queried || candidate) slot=period() || slot;
          const warning=timeWarning(when,slot);
          if (warning) return stop(warning,true);
        }
        const tabs=categoryTabs(), current=category(tabs);
        if (!confirmed) {
          const matches=tabs.filter(t=>t.name===requested);
          if (matches.length>1) return stop('发现多个“'+requested+'”标签，未查询。请核对页面。');
          if (current===requested && matches.length===1) {
            confirmed=true;
            note('已确认分类 · '+requested);
          } else {
            const remaining=nextTabClick-performance.now();
            if (!switched && remaining>0) {
              note('等待分类切换间隔 · '+Math.ceil(remaining/1000)+' 秒');
              return Math.min(250,Math.ceil(remaining));
            }
            if (!switchStarted) switchStarted=now;
            if (switched && now-switchStarted>=6000)
              return stop('分类切换未生效，已停止全部任务。请检查页面提示。',true,null,false,false,true);
            if (now-switchStarted>=6000)
              return stop('未能确认“'+requested+'”分类，已跳过本门，未查询或提交。');
            if (!switched && matches.length===1 && !matches[0].active && switchable(matches[0].el)) {
              switched=true;
              note('正在切换到'+requested+'…');
              switchStarted=Date.now();
              matches[0].el.click();
              nextTabClick=performance.now()+tabInterval;
            } else note('等待“'+requested+'”分类可用…');
            return 120;
          }
        }
        if (initialCategory && current && current!==initialCategory)
          return stop('课程类别已切换，已停止。请重新核对目标。',true);
        if (requested && (!current || tabs.filter(t=>t.name===requested).length!==1)) {
          candidate=null;
          note('等待页面重新确认“'+requested+'”分类…');
          return 150;
        }
      }
      // A tab can turn active before the previous results disappear. Query the newly selected tab first.
      if (awaitingList) return 120;
      const needsQuery=!queried && target.autoFill!==false && (switched || target.queryInCategory || watch);
      const {titles,rows,enrolled,incomplete,complete,detailsPending} = needsQuery ? {titles:[],rows:[]} : inspect(target);
      if (clickedAt) {
        if (now - clickedAt > 8000)
          return stop('已点击一次，结果未确认。请查看教务提示或已选课程。',true);
        try {
          if (checkDialog()) return 150;
        } catch(e) {return stop(e.message,true)}
        const submitted=rows.filter(row=>row.section===submittedSection);
        if (submitted.length===1 && submitted[0].actions.some(isChosen))
          return stop('页面显示已选，请在已选课程中复核。'+(watch?' · '+submittedSection:''));
        return 250;
      }
      if (enrolled && !dry) return stop('该课程已选，未执行操作。不会自动换班或退选。');
      if (titles.length>1 || (rows.length>1 && target.section))
        return stop('匹配到多个课程或教学班，未提交。请缩小查询范围或补全条件。');
      if (detailsPending) {
        candidate=null;
        note('已展开，等待教学班的教师或上课时间加载…');
        return 150;
      }
      if (rows.length && !target.section && incomplete) {
        candidate=null;
        note('教学班还没全部显示，无法确认教师是否只带一个班。建议填写班号。');
        return 150;
      }
      const openRow=watch && firstOpen(rows);
      if (watch && rows.length && !openRow) {
        if (rows.some(({r})=>blocked(r))) return revisit('当前禁选，等待开放');
        if (rows.every(({r})=>capacity(r).includes('已满'))) return revisit('符合条件的班已满，等待余量');
        return revisit('暂无可确认余量且能选的班，继续检查');
      }
      // Observe UI changes only. Never enable the control or click through a restriction.
      if (!dry && rows.length && rows.some(({r})=>blocked(r)) &&
          rows.every(({r,actions})=>blocked(r) || capacity(r) || !actions.some(available))) {
        candidate=null;
        if (blockedSince===null) blockedSince=now;
        if (canDefer && now-blockedSince>=1000)
          return stop('暂时禁选，先处理其他课程，稍后再检查。',false,null,true);
        note('当前禁选，等待页面显示可用的“选课”按钮…');
        return 150;
      }
      if (rows.length>1 && !watch) {
        const options=rows.map(({r,actions,section,time,teacher})=>({
          id:section,time:[teacher,time].filter(Boolean).join(' · '),
          disabled:!!capacity(r) || actions.length!==1 || !available(actions[0]) || label(actions[0])!=='选课'
        }));
        const list=options.map(o=>o.id+' '+o.time+(o.disabled?'（不可选）':'')).join('、');
        return stop('匹配到多个教学班，未提交。'+list,false,
          options.some(o=>!o.disabled) ? options : null);
      }
      if (!queried && !titles.length && !rows.length) {
        const qs = find(document, controls).filter(a => label(a) === '查询');
        if (qs.length > 1) return stop('有多个查询按钮，无法确定目标，已停止。');
        if (!qs.length || !available(qs[0])) {
          note('等待“查询”按钮可用…');
          return 150;
        }
        if (target.autoFill!==false) {
          const boxes=searchBoxes();
          if (boxes.length>1) return stop('找到多个课程搜索框，请手动填写并关闭自动填入。');
          const box=boxes[0];
          if (!box || box.readOnly || !available(box)) {
            note('等待课程搜索框。如已手填，请取消并关闭自动填入。');
            return 150;
          }
          if (filled && (box!==filled || clean(box.value)!==target.course))
            return stop('搜索框已变化，未查询。请手动填写并关闭自动填入。');
          if (clean(box.value)!==target.course) {
            filled=box;
            box.value=target.course;
            box.dispatchEvent(new Event('input',{bubbles:true}));
            box.dispatchEvent(new Event('change',{bubbles:true}));
            note('已填入课程，正在核对查询条件…');
            return 80;
          }
        }
        if(watch || exchange) {
          const delay=paceQuery();
          if(delay>0) return delay;
          observeList();
        }
        queried = true;
        note('已发起一次查询，等待课程列表…');
        qs[0].click();
        return 120;
      }
      queried = true;
      if (!rows.length) {
        candidate = null;
        if (watch && complete) return revisit('没有符合所填条件的教学班');
        if (watch && !titles.length && document.body.innerText.includes('该类型无可选课程'))
          return revisit('本次查询无可选课程');
        if (complete) return stop('教学班已展开，没有同时符合班号、教师和上课时间的班。');
        if (titles.length === 1 && !expanded) {
          expanded = true;
          note(expand(titles[0]) ? '已尝试展开，等待教学班…' : '请手动展开目标课程，正在等待教学班…');
        }
        return 150;
      }
      if (dry && exchange) {
        if (!exchangeRow(target)) {
          note('等待唯一教学班的教师、时间和班号…');
          return 150;
        }
        exchange();
        return stop('已定位教学班。');
      }
      const {actions,r,section} = openRow || rows[0];
      const summary = clean(r.innerText).slice(0,140);
      if (blockedSince!==null && !actions.length) {
        candidate=null;
        return 150;
      }
      const warning = capacity(r);
      if (dry && enrolled) return stop('课程已选，预检未提交 · '+summary);
      if (dry && warning) return stop('预检匹配，未提交 · '+summary+' · '+warning);
      if (warning) return stop(warning);
      if (!actions.length) return stop('已找到目标班，但未识别到选课按钮。');
      if (actions.length !== 1) return stop('同一行有多个操作，已停止。');
      const btn = actions[0];
      if (label(btn) !== '选课') return stop('目标行显示已选，未执行操作。');
      if (!available(btn)) {
        candidate = null;
        note('已定位，等待“选课”按钮可用…');
        return 150;
      }
      // Re-check after rendering so an asynchronously added second row can veto the click.
      if (candidate !== btn) {
        candidate = btn;
        return 150;
      }
      if (dry) return stop('预检匹配，未提交 · ' + summary);
      if (dialogs().length) return stop('已有弹窗，未提交。请先核对页面。',true);
      if (beforeClick) {
        await beforeClick();
        if (finished) return;
        if (frequencyWarning()) return stopForLimit();
        if (loginExpired()) return stop('登录已失效，未点击选课。',true,null,false,false,'expired');
        const check=inspect(target);
        const verified=watch ? firstOpen(check.rows) : check.rows.length===1 && check.rows[0];
        if ((initialCategory && category()!==initialCategory) ||
            check.enrolled || check.detailsPending || check.titles.length>1 || !verified ||
            verified.section!==section || verified.actions.length!==1 || verified.actions[0]!==btn ||
            (!target.section && check.incomplete) || label(btn)!=='选课' ||
            !available(btn) || capacity(verified.r) || timeWarning(when,period() || slot))
          return stop('提交前页面状态发生变化，未点击。',true);
      }
      if (Date.now() - when >= 30000) return stop('页面响应超时，未提交。');
      const pinned=openRow || rows[0];
      checkDialog=submit(btn,()=>{
        const check=inspect(target), current=period();
        const matches=check.rows.filter(item=>item.section===section);
        return !finished && category()===initialCategory && !!classId(section) &&
          !check.enrolled && !check.detailsPending && check.titles.length===1 &&
          matches.length===1 && matches[0].r===r && matches[0].teacher===pinned.teacher &&
          matches[0].time===pinned.time && matches[0].actions.length===1 &&
          matches[0].actions[0]===btn && !capacity(r) && !timeWarning(when,current) &&
          current?.start===slot?.start && current?.end===slot?.end;
      },()=>{
        submittedSection=section;
        clickedAt=Date.now();
        note('已点击一次“选课”，等待页面更新。');
      },note);
      return 200;
    }
    async function tick() {
      if (finished) return;
      try {
        const delay = await step();
        if (!finished) timer = setTimeout(tick,delay);
      } catch {
        stop(clickedAt ? '点击后页面异常，请手动核对结果。' : '页面或进度保存异常，已停止。',true);
      }
    }
    window.addEventListener('pagehide',cancel);
    document.addEventListener('click',manual,true);
    timer = setTimeout(tick,0);
    return cancel;
  }
  return {clean,run,inspect,diagnose,category,categories,period,timeWarning,fitsTime,loginExpired,frequencyWarning,exchangeRow,submit};
})();
