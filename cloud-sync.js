/* Google sign-in and per-account record sync. Images never enter this module. */
const $=id=>document.getElementById(id),store=window.BPStorage;
const button=$('google-account'),status=$('cloud-status'),importButton=$('import-local');
const config=window.BP_FIREBASE_CONFIG;
let auth,db,api,stopSnapshot,user=null,busy=false,ready=false;
function message(text){status.textContent=text}
function refresh(){button.textContent=user?'登出':'Google 登入';button.disabled=!ready;importButton.hidden=!user||!store.guest().length}
function errorMessage(error){const messages={'auth/unauthorized-domain':'這個網址尚未啟用登入，請完成專案的網域設定。','auth/popup-blocked':'登入視窗被阻擋，請允許彈出視窗後重試。','auth/popup-closed-by-user':'登入已取消。','permission-denied':'目前無法同步，請檢查資料存取權限。','unavailable':'暫時無法連線，紀錄仍保留於這台裝置，連線後會重試。'};return messages[error.code]||'暫時無法完成同步，紀錄仍保留於這台裝置。'}
function clean(record){const value={id:String(record.id),date:String(record.date),sys:Number(record.sys),dia:Number(record.dia),pulse:Number(record.pulse),note:String(record.note||'').slice(0,2000),period:record.period||(+String(record.date).slice(11,13)<12?'morning':'evening')};if(!/^[A-Za-z0-9_-]{1,128}$/.test(value.id)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value.date)||value.sys<=value.dia||value.dia<=0||value.sys>400||value.pulse<=0||value.pulse>300)throw Error('Invalid record');return value}
async function flush(){if(busy||!user||!db)return;busy=true;const uid=user.uid;try{while(user?.uid===uid){const pending=store.pending(),entries=Object.entries(pending);if(!entries.length)break;message('正在同步…');for(const [id,item]of entries){if(user?.uid!==uid)return;const value=item.value?{...clean(item.value),deleted:false}:{id,deleted:true};await api.setDoc(api.doc(db,'users',uid,'records',id),value);store.ack(uid,id,item.version)}}if(user?.uid===uid)message(navigator.onLine?'已同步至此 Google 帳號':'離線中，紀錄保留於此裝置')}catch(error){message(errorMessage(error))}finally{busy=false;if(user?.uid!==uid&&user)flush()}}
button.onclick=async()=>{if(!ready)return;button.disabled=true;try{if(user)await api.signOut(auth);else await api.signInWithPopup(auth,new api.GoogleAuthProvider())}catch(error){message(errorMessage(error))}finally{refresh()}};
importButton.onclick=()=>{try{store.importGuest();importButton.hidden=true;flush()}catch{message('無法匯入，請檢查這台裝置的可用儲存空間。')}};
window.addEventListener('bp-store-change',()=>{if(user)flush()});window.addEventListener('online',flush);
async function start(){if(!config?.apiKey||!config?.projectId||!config?.authDomain){message('雲端同步尚未啟用，本機紀錄可照常使用');refresh();return}try{
 const version='13.5.1';const [app,authentication,firestore]=await Promise.all([import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`),import(`https://www.gstatic.com/firebasejs/${version}/firebase-auth.js`),import(`https://www.gstatic.com/firebasejs/${version}/firebase-firestore.js`)]);
 api={...authentication,...firestore};const instance=app.initializeApp(config);auth=api.getAuth(instance);db=api.getFirestore(instance);ready=true;
 api.onAuthStateChanged(auth,next=>{if(stopSnapshot){stopSnapshot();stopSnapshot=null}user=next;try{store.activate(next?.uid||null)}catch{message('這台裝置的紀錄無法讀取，請先保留瀏覽器資料。');return}refresh();if(!next){message('未登入 · 紀錄保存在此裝置');return}message('正在讀取雲端紀錄…');const uid=next.uid;stopSnapshot=api.onSnapshot(api.collection(db,'users',uid,'records'),snapshot=>{if(user?.uid!==uid)return;try{const records=snapshot.docs.filter(d=>!d.data().deleted).map(d=>clean({...d.data(),id:d.id}));store.applyRemote(uid,records);message(Object.keys(store.pending()).length?'正在同步…':'已同步至此 Google 帳號');flush()}catch{message('部分紀錄無法讀取，請稍後重試。')}},error=>message(errorMessage(error)));flush()});
 }catch{message('登入服務載入失敗，本機紀錄可照常使用');ready=false;refresh()}}
start();
