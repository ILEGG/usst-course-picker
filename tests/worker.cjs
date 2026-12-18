const assert = require('node:assert/strict');
const db=new Map();
let listen,closeTab;
global.chrome={
  runtime:{id:'test',onMessage:{addListener:cb=>listen=cb}},
  tabs:{onRemoved:{addListener:cb=>closeTab=cb}},
  storage:{session:{
    async get(k){return k===null ? Object.fromEntries(db) : {[k]:db.get(k)}},
    async set(obj){for(const [k,v] of Object.entries(obj)) db.set(k,v)},
    async remove(keys){for(const k of [keys].flat()) db.delete(k)}
  }}
};
require('../extension/worker.js');
function request(tab,frameId,op='read',plan) {
  return new Promise(resolve=>listen({op,plan},{id:'test',tab:{id:tab},frameId},resolve));
}
(async()=>{
  const plan={pending:true,index:0};
  await request(10,0,'save',plan);
  assert.deepEqual((await request(10,0)).plan,plan);
  assert.equal((await request(11,0)).plan,null);
  assert.equal((await request(10,2)).plan,null);
  await request(10,2,'save',plan);
  await request(11,0,'save',plan);
  await closeTab(10);
  assert.equal(db.size,1);
  assert.deepEqual((await request(11,0)).plan,plan);
  await request(11,0,'save',null);
  assert.equal(db.size,0);
  console.log('PASS session isolation, tab cleanup and cancellation (mock)');
})();
