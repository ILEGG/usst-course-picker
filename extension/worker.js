// Keep plans out of the site's local/session storage. One scope per tab and frame.
const keyFor=(tab,frame)=>'picker:'+tab+':'+frame;
chrome.runtime.onMessage.addListener((request,sender,reply)=>{
  if (sender.id!==chrome.runtime.id || !sender.tab || !['read','save'].includes(request.op)) return;
  const key=keyFor(sender.tab.id,sender.frameId);
  const store=chrome.storage.session;
  const job=request.op==='read' ? store.get(key).then(item=>item[key] || null) :
    request.plan ? store.set({[key]:request.plan}) : store.remove(key);
  job.then(plan=>reply({ok:true,plan}),()=>reply({ok:false}));
  return true;
});
chrome.tabs.onRemoved.addListener(async tab=>{
  const keys=Object.keys(await chrome.storage.session.get(null));
  await chrome.storage.session.remove(keys.filter(k=>k.startsWith('picker:'+tab+':')));
});
