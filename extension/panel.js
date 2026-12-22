(() => {
  const plan=typeof personalPlan==='undefined' ? null : personalPlan;
  const demo = ['file:', 'chrome-extension:'].includes(location.protocol);
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483646;bottom:18px;right:18px;';
  const root = host.attachShadow({mode:'closed'});
  root.innerHTML = `
  <style>
    *{box-sizing:border-box} [hidden]{display:none!important}
    :host{font:14px/1.5 system-ui} button,input,select{font:inherit}
    button{border:0;cursor:pointer;color:#184eb0;background:#eaf1ff;font-weight:600;
      padding:10px 12px;border-radius:9px}button:hover{filter:brightness(.95)}
    #open,section{font:14px/1.55 system-ui,"Microsoft YaHei",sans-serif;
      box-shadow:0 14px 48px #11295526,0 3px 10px #11295516}
    #open,#start{background:#1957c7;color:white;font-weight:650}
    #open{border-radius:28px;padding:12px 20px}
    section{width:min(390px,calc(100vw - 36px));max-height:calc(100vh - 36px);overflow:auto;
      padding:20px;background:white;color:#142f4e;border:1px solid #dbe4ef;border-radius:18px}
    header,.row{display:flex;align-items:center;gap:10px}
    header strong{font-size:18px;flex:1}small{color:#10725d;background:#e1f6ef;padding:3px 7px;border-radius:5px}
    #hide{padding:1px 8px;font-size:18px;color:#60748b;background:#f0f4f9}
    p{margin:11px 0;font-size:13px;color:#556a80}
    label{display:block;font-size:13px;font-weight:600;margin-top:10px}
    input,select{margin-top:5px;border:1px solid #cdd9e8;border-radius:8px;padding:9px;font-size:14px;
      color:#102b47;width:100%;font-weight:400;background:#f9fbff}
    input:focus{outline:2px solid #639bff}input:disabled{color:#557393}
    .row>*{flex:1;min-width:0} #start{flex:1.7} #cancel{background:#ffebea;color:#b23126}
    #status{background:#eef5ff;padding:11px 12px;border-radius:9px;margin:14px 0;overflow-wrap:anywhere;font-size:13px;color:#194986}
    #status[data-mode=done]{background:#e5f5ef;color:#194f48}
    #status[data-mode=warn]{background:#fff1da;color:#814006}
    #readTime,#diagnose{padding:4px 0;background:transparent;font-size:13px}
    .card{background:#f4f7fc;border-radius:12px;margin:8px 0;padding:10px}
    .card label{margin-top:5px} .card input,select{background:white;padding:7px 6px}
    .tools{display:flex;gap:5px;align-items:center;flex-wrap:wrap}.tools b{margin-right:auto}
    .card .category{display:flex;align-items:center;gap:6px;margin:7px 0 3px;color:#184788}
    .card .category select{margin:0;flex:1;min-width:0;color:#174991;background:#ebf3ff;border-color:#aac9ec;font-weight:600}
    .tools button,#add,#example,#three,#tryWatch{font-size:13px;padding:5px 7px}
    #watch{width:100%;margin-top:8px;color:white;background:#06735f}
    #watchHint{font-size:12px;margin:5px 0}
    #choices button{display:block;width:100%;margin:6px 0;text-align:left}
    #list{max-height:36vh;overflow:auto}
    #results{overflow-wrap:anywhere;font-size:13px;max-height:24vh;overflow:auto}
    #results div{padding:6px 2px;border-bottom:1px solid #dce3ef}
    button:disabled{opacity:.54;cursor:default}
    #reload,#autoFill{width:auto;margin:0 6px 0 0;vertical-align:middle;accent-color:#1957c7}
    #soon{padding:0 4px;float:right;background:transparent;font-size:13px}
    #foot{font-size:12px;margin-bottom:0}
    #modes{background:#edf2fa;display:flex;padding:4px;border-radius:10px;margin-top:12px}
    #modes button{flex:1;background:transparent;color:#52667f;padding:7px}
    #modes button[aria-pressed=true]{background:white;color:#174fac;box-shadow:0 1px 4px #12345a1a}
  </style>
  <button id="open">准点选课</button>
  <section hidden>
    <header><strong>准点选课</strong><small id="mode"></small><button id="hide" aria-label="收起">−</button></header>
    <nav id="modes" aria-label="任务类型"><button id="pickTab" aria-pressed="true">选课与监控</button><button id="swapTab" aria-pressed="false" disabled>换课</button></nav>
    <div id="pickView">
    <p>每门课可单独指定分类，按清单顺序查询，切换分类至少间隔 1 秒。班号可留空，展开后按老师和时间筛选。</p>
    <div id="list"></div>
    <button id="add">＋ 添加课程</button> <button id="example" hidden>演练两门课</button> <button id="three" hidden>演练三类</button> <button id="tryWatch" hidden>演练余量</button>
    <label><input type="checkbox" id="autoFill" checked>自动填入查询词（多门课需要）</label>
    <label><input type="checkbox" id="reload" checked>开始选课或监控时先刷新一次，再恢复清单</label>
    <button id="soon" hidden>设为 5 秒后</button>
    <label>开抢时间 · 北京时间<input id="when" type="datetime-local" step="1"></label>
    <button id="readTime">读取页面开抢时间</button>
    <div id="status" role="status" aria-live="polite">预检会立即查询并展开课程，不会点击选课。</div>
    <div id="choices"></div><div id="results"></div>
    <div class="row">
      <button id="dry">立即预检</button>
      <button id="start">定时选课</button>
      <button id="next" hidden>核对后继续</button>
      <button id="cancel" hidden>取消任务</button>
    </div>
    <button id="watch">开始余量监控 · 有余量自动选</button>
    <p id="watchHint">每秒最多查询一门，按清单轮询。空白条件不限，自动选第一个符合条件且有余量的班。</p>
    <button id="diagnose">只读检查页面</button>
    <p id="foot">请保持本页登录并置于前台。找不到指定分类时跳过该门，每门最多点击一次，自动确认匹配的选课提示。</p>
    </div>
    <div id="swapView" hidden></div>
  </section>`;
  const $ = s => root.querySelector(s);
  const open = $('#open'), panel = $('section');
  open.onclick = () => {panel.hidden=false;open.hidden=true;if(demo)document.body.classList.add('assistant');};
  $('#hide').onclick = () => {panel.hidden=true;open.hidden=false;if(demo)document.body.classList.remove('assistant');};
  $('#mode').textContent = (demo ? '离线演练' : '上理工 · 非官方') + (plan?' · 个人版':'') + ' · 0.4.18';
  const asLocal = t => new Date(t+8*3600000).toISOString().slice(0,19);
  const list=$('#list');
  const fields=['course','category','section','teacher','day','hours'];
  function numberCards(){
    [...list.children].forEach((card,i)=>{
      card.querySelector('b').textContent='第 '+(i+1)+' 门';
      card.querySelector('.up').hidden=i===0;
      card.querySelector('.remove').hidden=list.children.length===1;
    });
  }
  function addCard(t={}) {
    const card=document.createElement('div');
    card.className='card';
    card.innerHTML=`
      <div class="tools"><b></b><button class="up">↑ 上移</button><button class="remove">删除</button></div>
      <label class="category">课程分类<select data-key="category"><option value="">启动时所在分类</option></select></label>
      <label>课程代码或全名<input data-key="course" placeholder="例如 12101010"></label>
      <div class="row">
        <label>班号或完整教学班<input data-key="section" placeholder="例如 06"></label>
        <label>上课教师<input data-key="teacher" placeholder="可留空"></label>
      </div>
      <div class="row">
        <label>上课星期<select data-key="day"><option value="">不限星期</option></select></label>
        <label>时段<select data-key="hours"><option value="">不限时段</option>
          <option value="1-5">上午 1–5 节</option><option value="6-10">下午 6–10 节</option>
          <option value="11-13">晚上 11–13 节</option><option value="custom">指定节次…</option></select></label>
      </div>`;
    const custom=document.createElement('label');
    custom.innerHTML='指定节次（含起止节）<input class="range" placeholder="例如 3-4 或 6-8">';
    card.append(custom);
    const hours=card.querySelector('[data-key=hours]');
    hours.onchange=()=>{custom.hidden=hours.value!=='custom';};
    const category=card.querySelector('[data-key=category]');
    for(const name of CoursePicker.categories) category.add(new Option(name,name));
    const day=card.querySelector('[data-key=day]');
    for (const d of '一二三四五六日') day.add(new Option('周'+d,d));
    for(const key of fields) card.querySelector('[data-key="'+key+'"]').value=t[key]||'';
    if (t.hours && !hours.value) {
      hours.value='custom';
      custom.querySelector('input').value=t.hours;
    }
    hours.onchange();
    card.querySelector('.up').onclick=()=>{list.insertBefore(card,card.previousElementSibling);numberCards();};
    card.querySelector('.remove').onclick=()=>{card.remove();numberCards();};
    list.append(card);
    numberCards();
    list.scrollTop=list.scrollHeight;
  }
  function describe(t) {
    return [t.category || '启动时所在分类',t.course,t.section,t.teacher,t.day && '周'+t.day,{'1-5':'上午','6-10':'下午','11-13':'晚上'}[t.hours] || (t.hours && t.hours+' 节')].filter(Boolean).join(' / ');
  }
  const first={course:'31100120',category:'体育分项',teacher:'林老师'};
  if (plan) {
    plan.forEach(addCard);
    list.scrollTop=0;
    $('#status').textContent='已预填 '+plan.length+' 门。请逐门核对分类、老师和时段。尚未启动任务。';
    $('#example').textContent='演练我的三门';
  } else addCard(demo?first:{});
  $('#add').onclick=()=>{addCard();$('#autoFill').checked=true;};
  if (demo) $('#when').value = asLocal(Math.ceil((Date.now()+60000)/60000)*60000);
  if (demo) {
    $('#foot').textContent='仅在本机模拟。体育课展开后会从禁选变为选课。仅展示部分教学班，余量和选课结果为模拟数据。';
    $('#example').hidden=$('#three').hidden=false;
    const example=three=>{
      delete document.querySelector('#courses').dataset.release;
      list.replaceChildren();
      if (plan && !three) {
        plan.forEach(addCard);
      } else if (plan) {
        addCard(plan.find(t=>t.category==='体育分项') || first);
        addCard({course:'12101010',category:'学科基础专业课程',section:'06',teacher:'黄松'});
        addCard(plan.find(t=>t.category==='通识课程') || {});
      } else {
        addCard(first);
        addCard({course:'32000120',category:'学科基础专业课程',teacher:'周老师',day:'二',hours:'11-13'});
        if(three) addCard({course:'39850000',category:'通识课程',teacher:'陈老师',day:'二',hours:'11-13'});
      }
      list.scrollTop=0;
      $('#autoFill').checked=true;
      $('#reload').checked=true;
      $('#soon').click();
    };
    $('#example').onclick=()=>example(false);
    $('#three').onclick=()=>example(true);
    $('#tryWatch').hidden=false;
    $('#tryWatch').onclick=()=>{
      list.replaceChildren();
      addCard({course:'12101010',category:'学科基础专业课程',section:'01',teacher:'黄松'});
      $('#autoFill').checked=true;
      show('请点“开始余量监控”。实验课 01 班起初已满，第 3 次查询时模拟空出 1 个名额。');
      document.querySelector('#courses').dataset.release='3';
    };
    $('#soon').hidden=false;
    $('#soon').onclick=()=>$('#when').value=asLocal(Date.now()+5500);
    open.click();
  }
  function show(text,mode='') {
    $('#status').textContent=text;
    $('#status').dataset.mode=mode;
    open.textContent=mode ? '准点选课 · 查看结果' : text.slice(0,20);
  }
  function lock(on) {
    $('#swapTab').disabled=on;
    root.querySelectorAll('input,select,#list button,#add,#example,#three,#soon,#diagnose,#readTime').forEach(el=>el.disabled=on);
    $('#dry').hidden=$('#start').hidden=on;
    $('#watch').hidden=$('#watchHint').hidden=on;
    $('#cancel').hidden=!on;
    $('#next').hidden=true;
    $('#choices').replaceChildren();
    list.hidden=on;
    $('#add').hidden=on;
    $('#example').hidden=$('#three').hidden=$('#tryWatch').hidden=on || !demo;
  }
  const results=$('#results');
  const queue=CourseQueue.create({
    authenticate(){
      if (!demo && window===top && typeof desktopPicker!=='undefined' && desktopPicker)
        location.assign('https://jwgl.usst.edu.cn/sso/jziotlogin');
    },
    draft(p){
      list.replaceChildren();
      p.items.forEach(item=>addCard({...item,category:item.category || p.category || ''}));
      $('#when').value='';
      $('#autoFill').checked=p.items[0].autoFill;
      $('#reload').checked=p.reloadAtStart ?? true;
      results.replaceChildren();
    },
    begin(p,restored){
      $('#cancel').textContent=p.watch?'停止余量监控':'取消任务';
      if (restored) {
        list.replaceChildren();
        p.items.forEach(addCard);
        $('#when').value=asLocal(p.when);
        $('#autoFill').checked=p.items[0].autoFill;
        $('#reload').checked=p.reloadAtStart ?? true;
        open.click();
      }
      results.replaceChildren();
      p.items.forEach((t,i)=>{
        const row=document.createElement('div');
        row.textContent=(i+1)+'. '+describe(t)+' · 等待';
        results.append(row);
      });
      lock(true);
      show(restored?'刷新完成，已恢复 '+p.items.length+' 门课程。':'正在准备…');
    },
    note:show,
    result(i,msg){
      const row=results.children[i];
      row.textContent=row.textContent.split(' · ')[0]+' · '+msg;
      results.scrollTop=results.scrollHeight;
    },
    finish(msg,warn){
      lock(false);
      show(msg,warn?'warn':'done');
      open.click();
    },
    pause(msg){
      show(msg+' 核对后可继续下一门。','warn');
      $('#next').hidden=false;
      open.click();
    },
    choose(options){
      show('符合条件的班有多个，请指定一个或跳过。','warn');
      const box=$('#choices');
      for(const o of [...options,{id:'',time:'跳过这门课'}]){
        const button=document.createElement('button');
        button.disabled=!!o.disabled;
        button.textContent=o.id+' '+o.time+(o.disabled?'（不可选）':'');
        button.onclick=()=>{box.replaceChildren();queue.resume(o.id);};
        box.append(button);
      }
      open.click();
    }
  });
  $('#cancel').onclick=queue.cancel;
  $('#next').onclick=()=>{$('#next').hidden=true;queue.resume();};
  function start(dry,watch=false) {
    if ($('#pickView').hidden) return;
    const items=[],seen=new Set();
    for(const card of list.children){
      const t={autoFill:$('#autoFill').checked};
      for(const key of fields) t[key]=CoursePicker.clean(card.querySelector('[data-key="'+key+'"]').value);
      const prefix='第 '+(items.length+1)+' 门 · ';
      if (t.hours==='custom') {
        const range=CoursePicker.clean(card.querySelector('.range').value).match(/^(\d{1,2})\s*[-–至]\s*(\d{1,2})$/);
        if (!range || +range[1]<1 || +range[1]>+range[2] || +range[2]>13)
          return show(prefix+'请输入 1–13 内的起止节次，例如 3-4。','warn');
        t.hours=+range[1]+'-'+ +range[2];
      }
      if (!t.course || (!watch && !t.section && !t.teacher && !t.day && !t.hours))
        return show(prefix+'请填写课程，并指定班号、教师或上课时间。','warn');
      if (/^\d$/.test(t.section)) return show(prefix+'请保留前导零，例如 06。','warn');
      const id=t.course.replace(/\s/g,'').toLowerCase();
      if (seen.has(id)) return show(prefix+'同一门课请只列一次。','warn');
      seen.add(id);
      items.push(t);
    }
    if (items.length>1 && !$('#autoFill').checked) return show('多门课请勾选自动填入查询词。','warn');
    if (watch && !$('#autoFill').checked) return show('余量监控需要勾选自动填入查询词。','warn');
    if (items.some(t=>t.category) && items.some(t=>!t.category) && !CoursePicker.category())
      return show('当前分类无法识别，请为清单中每一门课选择分类。','warn');
    if (!$('#autoFill').checked && items.some(t=>t.category && t.category!==CoursePicker.category()))
      return show('切换分类可能清空搜索词，请勾选自动填入查询词。','warn');
    const time=$('#when').value;
    const slot=CoursePicker.period();
    if (watch) {
      const now=Date.now();
      if (slot && now>=slot.end) return show('本轮已结束，未启动监控。','warn');
      const startAt=slot && now<slot.start ? '等本轮开放后开始' : '立即开始';
      const refresh=$('#reload').checked;
      if (!demo && !window.confirm('确认'+startAt+'余量监控？'+(refresh?'开始时先刷新一次。':'直接查询。')+'\n'+items.map(describe).join('\n')+
        '\n\n整个清单每秒最多查询一门，空白条件不限。每门自动点击第一个符合条件且有余量的班，最多点击一次。'+
        '\n助手会自动确认匹配的选课提示。监控独立于定时时间。手动刷新、离开或点停止可结束。请先确认本轮允许自动查询与选课。')) return;
      queue.start(items,Math.max(Date.now(),slot?.start||0),false,refresh,true);
      return;
    }
    const when=dry ? Date.now() : Date.parse(time+'+08:00');
    if (!dry && (!time || !Number.isFinite(when) || when<=Date.now()))
      return show('请选择未来的北京时间。','warn');
    const warning=CoursePicker.timeWarning(when,CoursePicker.period());
    if (!dry && warning) return show(warning,'warn');
    if (!dry && !demo) {
      const details=($('#reload').checked?'先刷新一次':'直接查询')+'\n'+items.map(describe).join('\n');
      if (!window.confirm('确认在北京时间 '+time.replace('T',' ')+'  依次处理以下课程？每门最多点击一次，自动确认匹配的选课提示。\n\n'+details+
        '\n\n请核对教务页的筛选条件，并确认本轮允许使用此工具。')) return;
      if (when<=Date.now()) return show('确认时已过设定时间，请重新设置。','warn');
    }
    queue.start(items,when,dry,$('#reload').checked);
  }
  $('#readTime').onclick=()=>{
    const slot=CoursePicker.period();
    if (!slot) return show('未识别到唯一的选课时段，请手动填写。','warn');
    if (slot.start<=Date.now()) return show(slot.end<=Date.now()?'本轮已结束，未更改时间。':'本轮已开始，请手动指定未来时间。','warn');
    $('#when').value=asLocal(slot.start);
    show('已填入本轮开始时间，请核对。'+slot.description);
  };
  $('#diagnose').onclick=()=>show(CoursePicker.diagnose());
  $('#start').onclick=()=>start(false);
  $('#dry').onclick=()=>start(true);
  $('#watch').onclick=()=>start(false,true);
  CourseExchange.mount(root,demo);
  document.body.append(host);
  queue.restore().then(()=>{$('#swapTab').disabled=!$('#cancel').hidden;});
})();
