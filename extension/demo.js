(() => {
  // Local records only. Each row holds section, teacher, meeting, capacity and optional location.
  const sports='体育分项', basic='学科基础专业课程', general='通识课程';
  const data=[
    {code:'31100120',name:'乒乓球(4)',credits:'1.0',type:sports,rows:[
      ['15','林老师','星期四第6-7节{1-16周}','0/30']]},
    {code:'32000120',name:'毛泽东思想和中国特色社会主义理论体系概论',type:basic,sample:true,rows:[
      ['01','周老师','星期二第11-13节{1-16周}','31/40']]},
    {code:'31100040',name:'篮球(4)',credits:'1.0',type:sports,rows:[
      ['13','黄峰','星期四第6-7节{1-16周}','0/30'],['07','柏杨','星期四第6-7节{1-16周}','0/30']]},
    {code:'12101010',name:'模拟电子技术实验',term:'2026-2027-1',credits:'0.5',type:basic,rows:[
      ['01','一','3-4'],['10','四','3-4','14/50'],['12','四','6-7'],['08','二','1-2'],
      ['03','二','8-9'],['06','四','1-2','49/50'],['14','五','8-9'],['11','二','3-4','39/50'],
      ['02','三','3-4','45/50'],['07','五','6-7'],['04','一','1-2'],['09','二','6-7'],
      ['13','三','6-7'],['05','四','8-9']
    ].map(([id,day,period,n])=>[id,'黄松','星期'+day+'第'+period+'节{10-18周}',n||'已满','公共实验楼'+(id==='13'?'306':'305')+'室'])},
    {code:'39850000',name:'科学与工程伦理',term:'2026-2027-1',credits:'1.0',type:general,sample:true,rows:[
      ['03','陈老师','星期二第6-8节','12/40'],['07','陈老师','星期二第11-13节{3-18周}','39/40']]}
  ];
  if (typeof personalCourses!=='undefined') {
    const codes=new Set(personalCourses.map(c=>c.code));
    const other=data.filter(c=>!codes.has(c.code));
    data.splice(0,data.length,...personalCourses,...other);
    document.querySelector('.note').textContent='离线演练仅展示部分教学班。点“演练我的三门”，再点“定时选课”可模拟跨分类选择，所有余量和选退课结果仅供练习。';
  }
  const find=s=>document.querySelector(s);
  const format=t=>new Date(t+8*3600000).toISOString().slice(0,19).replace('T',' ');
  find('#period').textContent='模拟轮次（选课时间：'+format(Date.now()-60000)+' - '+format(Date.now()+3600000)+'）';
  const compact=s=>s.normalize('NFKC').replace(/\s/g,'');
  let queries=0, clicks=0, category=basic, pending;
  const count=()=>{
    find('#count').textContent='查询 '+queries+' 次 · 选课 '+clicks+' 次';
    find('#selected b').textContent=records.childElementCount;
  };
  const filters={};
  for(const [key,name,values] of [
    ['day','上课星期',Array.from('一二三四五六日',d=>'星期'+d)],
    ['period','上课节次',Array.from({length:13},(_,i)=>String(i+1))],
    ['space','有无余量',['有','无']],['retake','是否重修',['是','否']]
  ]){
    const group=document.createElement('div');
    group.innerHTML='<b>'+name+'：</b>';
    for(const value of values){
      const choice=document.createElement('button');
      choice.textContent=value;
      choice.onclick=()=>{
        filters[key]=filters[key]===value?'':value;
        for(const b of group.querySelectorAll('button'))b.classList.toggle('active',b.textContent===filters[key]);
        render();
      };
      group.append(choice);
    }
    find('#more').append(group);
  }
  find('#expand').onclick=e=>{
    const expanded=find('#more').hidden;
    find('#more').hidden=!expanded;
    e.currentTarget.textContent=expanded?'收起':'展开';
    e.currentTarget.setAttribute('aria-expanded',String(expanded));
  };
  function makePanel(course){
    const panel=document.createElement('div');
    panel.className='panel';
    panel.dataset.code=course.code;
    const credit=course.credits?' - '+course.credits+' 学分':'';
    panel.innerHTML='<div class="panel-heading kc_head"><h4 class="panel-title">'+
      '<span class="course-name">('+course.code+')<span>'+course.name+'</span>'+credit+'</span>'+
      '<span>教学班个数：<span class="total"></span></span><span>状态：<b>未选</b></span>'+
      (course.sample?'<span class="tag">模拟排课</span>':'')+
      '<a class="expand_close expand1" href="#" title="展开关闭" aria-label="展开关闭" aria-expanded="false"></a></h4></div>'+
      '<div class="scroll"><table hidden><thead><tr><th>教学班</th><th>上课教师</th><th>上课时间</th><th>教学地点</th><th class="college">开课学院</th><th>课程归属</th><th>课程性质</th><th class="mode">教学模式</th><th>已选/<br>容量</th><th>操作</th></tr></thead><tbody></tbody></table></div>';
    const head=panel.querySelector('.panel-heading'),table=panel.querySelector('table');
    const arrow=head.querySelector('a');
    let loaded=false;
    head.onclick=e=>{
      e.preventDefault();
      table.hidden=!table.hidden;
      arrow.className='expand_close '+(table.hidden?'expand1':'close1');
      arrow.setAttribute('aria-expanded',String(!table.hidden));
      if(table.hidden || loaded)return;
      loaded=true;
      // Reveal instructor names after the class list is visible.
      setTimeout(()=>{
        course.rows.forEach(([,teacher],i)=>{
          const cell=table.tBodies[0].rows[i].cells[1];
          cell.innerHTML='【<a>'+teacher+'</a>】'+(course.code==='12101010'?'<br>实验师':'');
          cell.dataset.loaded='after-expand';
        });
      },650);
      if(course.type===sports)setTimeout(()=>{
        for(const btn of table.querySelectorAll('[data-blocked]')){
          btn.textContent='选课'; btn.disabled=false; delete btn.dataset.blocked;
        }
      },1400);
    };
    for(const [id,teacher,meeting,seats,place] of course.rows){
      const tr=table.tBodies[0].insertRow();
      const section='('+(course.term||'2026-2027-2')+')-'+course.code+'-'+id;
      const lab=course.code==='12101010';
      const kind=lab?(id==='09'?'专业课程':id==='08'?'学科基础课程,专业课程':'学科基础课程'):'—';
      tr.innerHTML='<td class="jxbmc">'+section+'</td><td class="jsxmzc">加载中…</td><td class="sksj">'+meeting+
        '</td><td>'+(place||'—')+'</td><td class="college">'+(lab?'公共实验中心':'—')+
        '</td><td>—</td><td>'+kind+'</td><td class="mode">—</td><td class="rsxx">'+seats+'</td><td class="an"><button>选课</button></td>';
      const btn=tr.querySelector('button');
      if(course.type===sports){
        btn.textContent='禁选';btn.disabled=true;btn.dataset.blocked='1';
      }
      let line;
      function applyChoice(){
        const result=find('#result');
        result.hidden=false;
        if(btn.textContent==='退选' && line?.isConnected){
          line.remove();
          head.querySelector('b').textContent='未选';
          head.classList.remove('chosen');
          tr.querySelector('.rsxx').textContent=seats;
          btn.textContent='选课';
          btn.classList.remove('withdraw');
          result.textContent='模拟退选成功 · '+course.name+' · '+id+' 班';
          count();
          return;
        }
        const currentSeats=tr.querySelector('.rsxx').textContent;
        if(currentSeats==='已满'||head.classList.contains('chosen')){
          result.textContent=currentSeats==='已满'?'该班已满，未选课。':'该课程已在模拟已选列表中。';
          return;
        }
        head.querySelector('b').textContent='已选';
        head.classList.add('chosen');
        const [taken,total]=currentSeats.split('/').map(Number);
        tr.querySelector('.rsxx').textContent=(taken+1===total)?'已满':(taken+1)+'/'+total;
        clicks++;
        btn.textContent='退选';btn.classList.add('withdraw');
        line=document.createElement('div');
        line.textContent='模拟已选 · '+section+' · '+course.name+' · '+teacher+' · '+meeting;
        records.append(line);
        count();
        result.textContent='模拟选课成功 · '+course.name+' · '+id+' 班 · '+teacher;
      }
      btn.onclick=()=>{
        if(find('#demoPrompt'))return;
        if(!find('#simulateConfirm').checked)return applyChoice();
        const box=document.createElement('div');
        box.id='demoPrompt';
        box.setAttribute('role','dialog');
        const action=btn.textContent;
        const question=action==='退选'?'您确定要退掉该课程吗?':'您确定要选择该课程吗？';
        box.innerHTML='<h3>确认提示</h3><p>'+question+'</p><div><button>确 认</button> <button>取 消</button></div>';
        const [ok,cancel]=box.querySelectorAll('button');
        cancel.onclick=()=>box.remove();
        ok.onclick=()=>{
          if(!box.isConnected)return;
          box.remove();
          if(btn.textContent===action)applyChoice();
        };
        document.body.append(box);
      };
    }
    find('#courses').append(panel);
    course.panel=panel;
  }
  data.forEach(makePanel);
  const records=document.createElement('div');
  records.id='records';records.hidden=true;
  find('#result').after(records);
  find('#selected').onclick=()=>{
    if(!records.childElementCount){find('#result').hidden=false;find('#result').textContent='暂时没有模拟已选课程。';find('#result').scrollIntoView({block:'nearest'});return;}
    records.hidden=!records.hidden;
    if(!records.hidden)records.scrollIntoView({block:'nearest'});
  };
  for(const type of [basic,general,sports]){
    const tab=document.createElement('button');
    tab.setAttribute('role','tab');
    tab.textContent=type;
    tab.onclick=()=>{category=type;reset()};
    find('.tabs').append(tab);
  }
  function render(){
    clearTimeout(pending);
    const keyword=compact(find('#keyword').value);
    let shown=0;
    for(const tab of document.querySelectorAll('.tabs button')){
      tab.classList.toggle('active',tab.textContent===category);
      tab.setAttribute('aria-selected',String(tab.textContent===category));
    }
    for(const course of data){
      const {panel}=course;
      const rows=panel.querySelectorAll('tbody tr');
      let n=0;
      course.rows.forEach(([,teacher,meeting],i)=>{
        const tr=rows[i];
        const [,lo,hi]=meeting.match(/第(\d+)-(\d+)节/);
        const match=[course.name,tr.cells[0].textContent,teacher].some(s=>compact(s).includes(keyword));
        const hasSpace=tr.querySelector('.rsxx').textContent!=='已满';
        tr.hidden=!match || filters.retake==='是' || (!!filters.day&&!meeting.includes(filters.day)) ||
          (!!filters.period && (+filters.period<+lo||+filters.period>+hi)) ||
          (!!filters.space&&(filters.space==='有')!==hasSpace);
        if(!tr.hidden)n++;
      });
      panel.querySelector('.total').textContent=n;
      panel.hidden=!n || course.type!==category;
      if(!panel.hidden)shown++;
    }
    find('#empty').textContent='该类型无可选课程！';
    find('#empty').hidden=!!shown;
    find('#end').hidden=!shown;
  }
  function reset(){
    find('#keyword').value='';
    for(const key of Object.keys(filters))delete filters[key];
    document.querySelectorAll('#more .active').forEach(b=>b.classList.remove('active'));
    render();
  }
  function clearResults(text){
    for(const course of data)course.panel.hidden=true;
    find('#empty').hidden=false;find('#empty').textContent=text;
    find('#end').hidden=true;
  }
  find('#reset').onclick=reset;
  find('#query').onclick=()=>{
    queries++;count();
    clearResults('正在查询…');
    clearTimeout(pending);
    pending=setTimeout(()=>{
      const demo=find('#courses').dataset;
      if(+demo.release>0 && category===basic && find('#keyword').value==='12101010'){
        demo.release=String(+demo.release-1);
        const row=find('[data-code="12101010"] tbody tr');
        if(!row.querySelector('.withdraw')) row.querySelector('.rsxx').textContent=+demo.release?'已满':'49/50';
      }
      render();
    },300);
  };
  find('#keyword').onkeydown=e=>{if(e.key==='Enter')find('#query').click()};
  find('#restart').onclick=()=>sessionStorage.removeItem('usst.demo.queue.v4');
  render();
  // A scheduled refresh rehearses the blank course list seen before opening.
  if(sessionStorage.getItem('usst.demo.queue.v4') || location.hostname==='course-sandbox.test')
    clearResults('该类型无可选课程！');
})();
