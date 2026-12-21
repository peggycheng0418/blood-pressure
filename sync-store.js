/* Account-scoped local cache and durable pending writes. No network access here. */
(function(root){
 const GUEST='bp-records-v1',PREFIX='bp-cloud-v1:';
 function createStore(storage,notify=()=>{}){
  let scope=null;
  const key=()=>scope?PREFIX+scope:GUEST;
  const empty=()=>({records:[],pending:{}});
  function readEnvelope(){const raw=storage.getItem(key());if(!raw)return empty();const data=JSON.parse(raw);if(!scope)return {records:Array.isArray(data)?data:[],pending:{}};if(!data||!Array.isArray(data.records)||typeof data.pending!=='object'||data.pending===null)throw Error('Invalid local cache');return data}
  function write(data){storage.setItem(key(),JSON.stringify(scope?data:data.records))}
  function changed(){notify()}
  const api={
   get scope(){return scope},
   read(){return readEnvelope().records},
   guest(){const data=JSON.parse(storage.getItem(GUEST)||'[]');return Array.isArray(data)?data:[]},
   activate(uid){scope=uid||null;changed()},
   save(next){const data=readEnvelope();if(scope){const before=new Map(data.records.map(r=>[r.id,r])),after=new Map(next.map(r=>[r.id,r]));for(const id of new Set([...before.keys(),...after.keys()])){if(JSON.stringify(before.get(id))!==JSON.stringify(after.get(id)))data.pending[id]={value:after.get(id)||null,version:root.crypto.randomUUID()}}data.records=next;write(data);changed()},
   pending(){return readEnvelope().pending},
   applyRemote(uid,remote){if(scope!==uid)return;const data=readEnvelope(),map=new Map(remote.map(r=>[r.id,r]));for(const [id,item]of Object.entries(data.pending)){if(item.value)map.set(id,item.value);else map.delete(id)}data.records=[...map.values()];write(data);changed()},
   ack(uid,id,version){if(scope!==uid)return;const data=readEnvelope();if(data.pending[id]?.version===version){delete data.pending[id];write(data)}},
   importGuest(){if(!scope)throw Error('Sign in first');const map=new Map(api.read().map(r=>[r.id,r]));for(const r of api.guest())if(!map.has(r.id))map.set(r.id,r);api.save([...map.values()])}
  };return api;
 }
 if(typeof module!=='undefined')module.exports={createStore};
 if(root.document)root.BPStorage=createStore(root.localStorage,()=>root.dispatchEvent(new Event('bp-store-change')));
})(typeof window!=='undefined'?window:globalThis);
