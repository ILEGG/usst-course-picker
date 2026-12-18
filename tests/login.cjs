const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=fs.readFileSync(path.resolve(__dirname,'../desktop/login-form.js'),'utf8');
const url='https://ids6.usst.edu.cn/authserver/login';
const dest='https://ehall.usst.edu.cn/amp-auth-adapter/loginSuccess';
function fixture() {
  let clicks=0;
  const form={action:url,method:'post',target:''};
  const make=(type,shown=true)=>({type,form,value:'',shown,isConnected:true,
    getClientRects(){return this.shown?[1]:[]},matches(){return !!this.disabled},
    hasAttribute(){return false},dispatchEvent(){}});
  const u=make('text'),p=make('password'),b=make('submit'),captcha=make('text',false);
  b.click=()=>{clicks++};
  form.getClientRects=()=>[1];
  form.querySelectorAll=s=>s.startsWith('input')?[u,p]:[b];
  form.querySelector=s=>s.includes('username')?u:p;
  const doc={body:{innerText:''},querySelector:()=>null,getElementById:()=>captcha,
    querySelectorAll:s=>s.startsWith('form')?[form]:s.includes('Captcha')?[captcha]:[]};
  const win={};
  const ctx=vm.createContext({window:win,top:win,document:doc,URL,Event,isSecureContext:true,
    location:new URL(url+'?service='+encodeURIComponent(dest)),getComputedStyle:()=>({visibility:'visible'})});
  const run=(phase)=>vm.runInContext(src+'('+JSON.stringify([phase,phase==='probe'?'':'example',phase==='submit'?'dummy-only':''])+')',ctx);
  return {u,p,b,form,captcha,ctx,doc,run,clicks:()=>clicks};
}
const ok=fixture();
assert.equal(ok.run('probe'),'ready');
assert.equal(ok.run('account'),'account');
assert.equal(ok.p.value,'');
assert.equal(ok.run('submit'),'attempted');
assert.equal(ok.clicks(),1);
assert.equal(ok.run('submit'),'manual');
assert.equal(ok.clicks(),1);
for(const change of [
  x=>x.ctx.location.protocol='http:', x=>x.ctx.location.hostname='ids6.usst.edu.cn.invalid',
  x=>x.ctx.location.pathname='/other',x=>x.ctx.location.search='?service=https://example.org',
  x=>x.ctx.location.searchParams.append('service',dest),x=>x.ctx.top={},x=>x.ctx.isSecureContext=false,
  x=>x.captcha.shown=true, x=>x.b.disabled=true, x=>x.form.action='https://example.org',
  x=>x.form.method='get',x=>x.form.target='_blank',x=>x.b.hasAttribute=()=>true,
  x=>x.doc.body.innerText='密码错误',x=>x.u.value='someone-else',x=>x.p.value='manual-input',
  x=>x.doc.activeElement=x.p,x=>x.p.shown=false
]){
  const t=fixture();
  assert.equal(t.run('account'),'account');
  change(t);
  const before=t.p.value;
  assert.notEqual(t.run('submit'),'attempted');
  assert.equal(t.clicks(),0);
  assert.equal(t.p.value,before);
}
console.log('PASS offline SSO form, one click and 18 stop conditions');
