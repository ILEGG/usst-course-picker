(args=>{
  'use strict';
  const [phase,account,secret]=args;
  // Re-check the top-level destination inside each invocation, including after navigation.
  const endpoint='https://ids6.usst.edu.cn/authserver/login';
  if(top!==window || !isSecureContext || location.origin+location.pathname!==endpoint ||
     location.hash || location.username || location.password) return 'blocked';
  const services=new URL(location.href).searchParams.getAll('service');
  if(services.length!==1) return 'blocked';
  let service;
  try { service=new URL(services[0]); } catch { return 'blocked'; }
  if(service.username || service.password || service.hash ||
    !['http://ehall.usst.edu.cn','https://ehall.usst.edu.cn'].includes(service.origin) ||
    service.pathname!=='/amp-auth-adapter/loginSuccess') return 'blocked';
  const visible=e=>e && e.getClientRects().length>0 && getComputedStyle(e).visibility==='visible';
  const forms=document.querySelectorAll('form#casLoginForm');
  if(forms.length!==1) return 'manual';
  const f=forms[0], action=new URL(f.action,location.href);
  if(f.method!=='post' || action.origin+action.pathname!==endpoint || action.username || action.password ||
    (f.target && f.target!=='_self') || document.querySelector('base[target]')) return 'blocked';
  const fields=[...f.querySelectorAll('input:not([type=hidden])')].filter(visible);
  const u=f.querySelector('input#username[name=username]'), p=f.querySelector('input#password[name=password]');
  const buttons=[...f.querySelectorAll('button[type=submit],button:not([type])')].filter(visible);
  if(!visible(f) || !visible(u) || !visible(p) || p.type!=='password' || u.type!=='text' ||
    u.form!==f || p.form!==f || buttons.length!==1 || u.readOnly || p.readOnly ||
    fields.some(x=>x!==u && x!==p && x.type!=='checkbox')) return 'manual';
  const b=buttons[0];
  if(b.form!==f || [u,p,b].some(x=>x.matches(':disabled,[aria-disabled=true]')) ||
    ['formaction','formmethod','formtarget'].some(a=>b.hasAttribute(a)) ||
    [...document.querySelectorAll('#hidenCaptchaDiv,#captchaImg,#captchaResponse,iframe[src*="captcha"],[role=dialog],.geetest_panel,.sliderCaptcha')].some(visible) ||
    [...document.querySelectorAll('#msg,#errorMsg,.errors,[role=alert]')].some(el=>visible(el)&&el.innerText.trim()) ||
    /请输入验证码|请完成验证|请拖动滑块|密码错误|密码不正确|登录失败|账号已锁定|身份核验/.test(document.body.innerText)) return 'manual';
  if(document.activeElement===p || p.value || (u.value && u.value!==account)) return 'manual';
  if(phase==='probe') return 'ready';
  if(!account) return 'manual';
  const input=(el,value)=>{
    el.value=value;
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
  };
  if(phase==='account'){
    input(u,account);
    u.dispatchEvent(new Event('blur'));
    return 'account';
  }
  if(phase!=='submit' || u.value!==account || !secret) return 'manual';
  input(p,secret);
  if(!visible(b) || b.disabled || visible(document.getElementById('hidenCaptchaDiv')) ||
    f.action!==action.href || f.method!=='post' || !b.isConnected || b.hasAttribute('formaction')){
    p.value='';
    return 'manual';
  }
  b.click();
  return 'attempted';
})
