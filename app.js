/* Local seven-segment display recognition. No image leaves the browser. */
(function (root) {
  function integral(pixels, w, h) {
    const out = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += pixels[y * w + x];
        out[(y + 1) * (w + 1) + x + 1] = out[y * (w + 1) + x + 1] + row;
      }
    }
    return out;
  }
  function sum(ii, w, x0, y0, x1, y1) {
    return ii[y1 * (w + 1) + x1] - ii[y0 * (w + 1) + x1] - ii[y1 * (w + 1) + x0] + ii[y0 * (w + 1) + x0];
  }
  function detect(gray, w, h, threshold, dilationRadius) {
    const ii = integral(gray, w, h), mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 40), x1 = Math.min(w, x + 41), y0 = Math.max(0, y - 40), y1 = Math.min(h, y + 41);
      mask[y * w + x] = gray[y * w + x] < (threshold || sum(ii, w, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0)) - 10) ? 1 : 0;
    }
    // Remove the large LCD outline before connecting the small gaps between segments.
    const visited = new Uint8Array(w * h), outlineQueue = new Int32Array(w * h);
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || visited[i]) continue;
      let head=0,tail=1,x0=w,x1=0,y0=h,y1=0;outlineQueue[0]=i;visited[i]=1;
      while(head<tail){const p=outlineQueue[head++],x=p%w,y=Math.floor(p/w);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
        for(const n of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1])if(n>=0&&!visited[n]&&mask[n]){visited[n]=1;outlineQueue[tail++]=n;}
      }
      if(y1-y0>h*.25&&x1-x0>w*.2)for(let j=0;j<tail;j++)mask[outlineQueue[j]]=0;
    }
    const mi = integral(mask, w, h), dilated = new Uint8Array(w * h), seen = new Uint8Array(w * h), queue = new Int32Array(w * h);
    const radius = dilationRadius ?? Math.max(2, Math.round(Math.max(w, h) / 500));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      dilated[y * w + x] = sum(mi, w, Math.max(0, x - radius), Math.max(0, y - radius), Math.min(w, x + radius + 1), Math.min(h, y + radius + 1)) > 0 ? 1 : 0;
    }
    const components = [];
    for (let i = 0; i < dilated.length; i++) {
      if (!dilated[i] || seen[i]) continue;
      let head = 0, tail = 1, x0 = w, y0 = h, x1 = 0, y1 = 0;
      queue[0] = i; seen[i] = 1;
      while (head < tail) {
        const p = queue[head++], x = p % w, y = Math.floor(p / w);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
          if (n >= 0 && !seen[n] && dilated[n]) { seen[n] = 1; queue[tail++] = n; }
        }
      }
      x0 += radius; x1 -= radius; y0 += radius; y1 -= radius;
      const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
      if (ch < h * .028 || ch > h * .18 || cw < 5 || cw / ch > 1.05 || cw / ch < .1) continue;
      components.push({x0, x1, y0, y1, w: cw, h: ch});
    }
    const patterns = ['1110111','0010010','1011101','1011011','0111010','1101011','1101111','1010010','1111111','1111011'];
    const zones = [[.3,0,.7,.18],[0,.18,.3,.42],[.7,.18,1,.42],[.25,.42,.75,.58],[0,.58,.3,.82],[.7,.58,1,.82],[.3,.82,.7,1]];
    for (const c of components) {
      if (c.w / c.h < .32) { c.digit = 1; c.error = 0; continue; }
      const densities = zones.map(z => {
        const x0 = Math.max(0, Math.floor(c.x0 + z[0] * c.w)), x1 = Math.min(w, Math.ceil(c.x0 + z[2] * c.w));
        const y0 = Math.max(0, Math.floor(c.y0 + z[1] * c.h)), y1 = Math.min(h, Math.ceil(c.y0 + z[3] * c.h));
        return sum(mi, w, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
      });
      c.bits = densities.map(v => v > .28 ? '1' : '0').join('');
      const errors = patterns.map(p => densities.reduce((err, v, i) => err + (p[i] === '1' ? Math.max(0, .45 - v) : Math.max(0, v - .15)), 0));
      c.error = Math.min(...errors); c.digit = errors.indexOf(c.error);
    }
    const candidates = components.filter(c => c.error < .7), rows = [];
    for (const c of candidates.sort((a, b) => a.y0 - b.y0)) {
      const cy = (c.y0 + c.y1) / 2;
      let row = rows.find(r => Math.abs(r.cy - cy) < Math.max(c.h, r.h) * .38 && Math.min(c.h,r.h) / Math.max(c.h,r.h) > .75 && Math.min(...r.digits.map(d=>Math.max(0,c.x0-d.x1,d.x0-c.x1))) < Math.max(c.h,r.h)*.8);
      if (!row) { row = {cy, h:c.h, digits:[]}; rows.push(row); }
      row.digits.push(c);
    }
    const valid = rows.map(row => {
      const ds = row.digits.sort((a,b)=>a.x0-b.x0);
      return {...row, digits:ds, value:Number(ds.map(c=>c.digit).join('')), error:ds.reduce((v,c)=>v+c.error,0)};
    }).filter(r=>r.digits.length>=2&&r.digits.length<=3&&r.value>0&&r.value<=400);
    const triples=[];
    for(let i=0;i<valid.length;i++)for(let j=i+1;j<valid.length;j++)for(let k=j+1;k<valid.length;k++){
      const a=valid[i],b=valid[j],c=valid[k],right=r=>r.digits[r.digits.length-1].x1;
      if(a.value<=b.value||b.value>300||c.value>300||b.h/a.h<.7||b.h/a.h>1.3||c.h/b.h<.4||c.h/b.h>1.2)continue;
      if(b.cy-a.cy<a.h*.7||b.cy-a.cy>a.h*2.2||c.cy-b.cy<b.h*.6||c.cy-b.cy>b.h*2.2)continue;
      if(Math.abs(right(a)-right(b))>a.h*.5||Math.abs(right(b)-right(c))>b.h*.5)continue;
      triples.push({sys:a.value,dia:b.value,pulse:c.value,error:a.error+b.error+c.error,rows:[a,b,c]});
    }
    triples.sort((a,b)=>a.error-b.error);
    return {components, rows:valid, result:triples[0]||null};
  }
  root.SevenSegment = {detect};
  if (typeof module !== 'undefined') module.exports = {detect};
})(typeof window !== 'undefined' ? window : globalThis);

const $=id=>document.getElementById(id);let records=[];try{records=JSON.parse(localStorage.getItem('bp-records-v1')||'[]');if(!Array.isArray(records))records=[]}catch{}let objectURL;let photoRevision=0;let recordsPage=0;let chartPeriod="all";let selectedChartDay=null;var chartTracks=[],chartMetas=[],timelinePosition=0;
function inferredPeriod(date){return Number(String(date).slice(11,13))<12?'morning':'evening'}
function recordPeriod(r){return ['morning','evening'].includes(r.period)?r.period:inferredPeriod(r.date)}
function periodLabel(r){return recordPeriod(r)==='morning'?'早':'晚'}
function selectPeriod(date){const choice=document.querySelector('input[name=period][value='+inferredPeriod(date)+']');if(choice)choice.checked=true}
function setDateTime(value){$('date').value=value;const [day,time]=value.split('T');$('measurement-day').value=day;$('measurement-time').value=time;selectPeriod(value);refreshDateLabels()}
function syncDateTime(){const day=$('measurement-day').value,time=$('measurement-time').value;$('date').value=day&&time?day+'T'+time:'';if(time)selectPeriod(day+'T'+time);refreshDateLabels()}
$('measurement-day').oninput=$('measurement-time').oninput=syncDateTime;$('measurement-day').onchange=$('measurement-time').onchange=syncDateTime;$('set-now').onclick=()=>setDateTime(now());
function now(){const d=new Date();return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}setDateTime(now());
function recordDays(){
 const measured=records.map(r=>r.date.slice(0,10)).filter(day=>/^\d{4}-\d{2}-\d{2}$/.test(day)).sort(),today=now().slice(0,10),latest=measured.length&&measured[measured.length-1]>today?measured[measured.length-1]:today,earliest=measured[0]||today,days=[],cursor=new Date(latest+'T12:00');
 do{days.push(new Date(cursor-cursor.getTimezoneOffset()*60000).toISOString().slice(0,10));cursor.setDate(cursor.getDate()-1)}while(days.length%7!==0||days[days.length-1]>earliest);
 return days;
}
function pageRecords(){const days=recordDays(),pages=Math.max(1,Math.ceil(days.length/7));recordsPage=Math.max(0,Math.min(recordsPage,pages-1));const selected=new Set(days.slice(recordsPage*7,recordsPage*7+7));return records.filter(r=>selected.has(r.date.slice(0,10)))}
function render(skipCharts=false){const visible=records.filter(r=>chartPeriod==='all'||recordPeriod(r)===chartPeriod),days=recordDays(),pages=Math.max(1,Math.ceil(days.length/7)),pageDays=days.slice(recordsPage*7,recordsPage*7+7);renderPagination(pages,pageDays);const ordered=[...visible].sort((a,b)=>b.date.localeCompare(a.date));$('records').replaceChildren();for(const r of ordered){
 const tr=document.createElement('tr'),cell=document.createElement('td');cell.className='record-swipe-cell';const body=document.createElement('div');body.className='record-list-body';body.tabIndex=-1;body.setAttribute('aria-label',formatRecordDate(r.date)+' '+periodLabel(r)+'，血壓 '+r.sys+' / '+r.dia+'，心跳 '+r.pulse+'');
 const heading=document.createElement('div');heading.className='list-record-heading';for(const [cls,text]of [['record-time',formatRecordDate(r.date)]]){const span=document.createElement('span');span.className=cls;span.textContent=text;heading.append(span)}
 const readings=document.createElement('div');readings.className='list-readings';for(const [label,value,unitText]of [['血壓',r.sys+' / '+r.dia,'mmHg'],['心跳',String(r.pulse),'次/分']]){const group=document.createElement('span');group.className='list-measure';const name=document.createElement('span');name.className='measure-label';name.textContent=label;const valueNode=document.createElement('strong');valueNode.textContent=value;const unit=document.createElement('small');unit.textContent=unitText;group.append(name,valueNode,unit);readings.append(group)}if(r.note){const note=document.createElement('span');note.className='record-note';note.textContent=r.note;note.title=r.note;readings.append(note)};body.append(heading,readings);
 const button=document.createElement('button');button.className='record-edit-delete';button.type='button';const removeIcon=document.createElementNS('http://www.w3.org/2000/svg','svg');removeIcon.setAttribute('viewBox','0 0 24 24');removeIcon.setAttribute('fill','none');removeIcon.setAttribute('stroke','currentColor');removeIcon.setAttribute('stroke-width','1.5');removeIcon.setAttribute('aria-hidden','true');const removePath=document.createElementNS('http://www.w3.org/2000/svg','path');removePath.setAttribute('d','M6 6l12 12M18 6L6 18');removeIcon.append(removePath);button.append(removeIcon);button.setAttribute('aria-label','刪除 '+r.date+' 的紀錄');button.onclick=()=>{if(!confirm('刪除這筆紀錄？'))return;if(persist(records.filter(x=>x.id!==r.id)))render()};body.append(button);cell.append(body);tr.append(cell);$('records').append(tr);
 }$('table').hidden=!visible.length;$('empty').hidden=!!visible.length;if(!visible.length){$('empty').querySelector('strong').textContent=records.length?'此期間尚無'+(chartPeriod==='morning'?'早':chartPeriod==='evening'?'晚':'')+'的紀錄':'從第一筆紀錄開始';$('empty').querySelector('p').textContent=records.length?'可以切換時段查看其他紀錄。':'上傳一張照片，或手動輸入量測數值。'}$('count').textContent='共 '+visible.length+' 筆';if(!skipCharts)renderDashboard()}
function persist(next){try{localStorage.setItem('bp-records-v1',JSON.stringify(next));records=next;return true}catch{$('status').textContent='無法儲存，請檢查瀏覽器儲存空間或隱私設定。';return false}}
function parse(text){const pick=re=>{const m=text.match(re);return m?Number(m[1]):null};return {sys:pick(/(?:SYS|SYSTOLIC)[^\d]{0,20}(\d{2,3})/i),dia:pick(/(?:DIA|DIASTOLIC)[^\d]{0,20}(\d{2,3})/i),pulse:pick(/(?:PUL|PULSE|BPM|PR)[^\d]{0,20}(\d{2,3})/i)}}
async function readDisplay(file,revision){const img=new Image();img.src=URL.createObjectURL(file);try{await img.decode();const scale=Math.min(1,1000/Math.max(img.naturalWidth,img.naturalHeight)),w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);const votes=new Map();const angles=[0,6,-6,12,-12];for(let n=0;n<angles.length;n++){if(revision!==photoRevision)return null;const angle=angles[n]*Math.PI/180,c=document.createElement('canvas');c.width=Math.ceil(Math.abs(w*Math.cos(angle))+Math.abs(h*Math.sin(angle)));c.height=Math.ceil(Math.abs(h*Math.cos(angle))+Math.abs(w*Math.sin(angle)));const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.translate(c.width/2,c.height/2);ctx.rotate(angle);ctx.drawImage(img,-w/2,-h/2,w,h);const rgba=ctx.getImageData(0,0,c.width,c.height).data,gray=new Uint8Array(c.width*c.height);for(let i=0;i<gray.length;i++)gray[i]=Math.round(rgba[i*4]*.299+rgba[i*4+1]*.587+rgba[i*4+2]*.114);const coarse=[25,40,55,70,85,100,115,130,145,160,175,190,205,220];const thresholds=new Set(coarse);for(const threshold of thresholds){const detection=SevenSegment.detect(gray,c.width,c.height,threshold);if(coarse.includes(threshold)&&detection.rows.some(row=>row.error<.8&&row.h>Math.max(c.width,c.height)*.04)){thresholds.add(threshold-5);thresholds.add(threshold+5)}const result=detection.result;if(!result||result.error>1.65)continue;const key=[result.sys,result.dia,result.pulse].join('/');let vote=votes.get(key);if(!vote){vote={result,angles:new Set()};votes.set(key,vote)}vote.angles.add(angles[n]);if(result.error<vote.result.error)vote.result=result}c.width=c.height=1;$('status').textContent='正在辨識血壓與心跳… '+Math.round((n+1)/angles.length*100)+'%';await new Promise(resolve=>setTimeout(resolve,0))}const best=[...votes.values()].filter(v=>v.angles.size>=2).sort((a,b)=>b.angles.size-a.angles.size||a.result.error-b.result.error)[0];return best?{sys:best.result.sys,dia:best.result.dia,pulse:best.result.pulse}:null}finally{URL.revokeObjectURL(img.src)}}
$('camera').onchange=$('photo').onchange=async e=>{const f=e.target.files[0];if(!f)return;if(!['image/jpeg','image/png','image/webp'].includes(f.type)){$('status').textContent='請選擇 JPG、PNG 或 WebP 照片。';e.target.value='';return}if(f.size>20*1024*1024){$('status').textContent='照片請小於 20 MB。';e.target.value='';return}const revision=++photoRevision;if(objectURL)URL.revokeObjectURL(objectURL);objectURL=URL.createObjectURL(f);$('preview').src=objectURL;$('preview').hidden=false;$('photo-preview').hidden=false;for(const k of ['sys','dia','pulse'])$(k).value='';setDateTime(now());$('camera').disabled=true;$('photo').disabled=true;$('save').disabled=true;let worker;try{$('status').textContent='正在辨識血壓與心跳…';await new Promise(resolve=>setTimeout(resolve,30));let result=await readDisplay(f,revision);if(revision!==photoRevision)return;if(!result&&window.Tesseract){$('status').textContent='正在嘗試另一種辨識方式…';worker=await Tesseract.createWorker('eng',1);if(revision!==photoRevision)return;await worker.setParameters({tessedit_pageseg_mode:'11'});const {data}=await worker.recognize(f);if(revision!==photoRevision)return;const labeled=parse(data.text);if(labeled.sys&&labeled.dia&&labeled.pulse&&labeled.sys>labeled.dia&&labeled.sys<=400&&labeled.dia<=300&&labeled.pulse<=300)result=labeled}if(result){for(const k of ['sys','dia','pulse'])$(k).value=result[k];$('status').textContent='已讀取血壓與心跳，請核對後儲存。'}else{$('status').textContent='無法可靠辨識，請正面拍清楚螢幕後重試，或手動輸入。'}}catch{if(revision!==photoRevision)return;$('status').textContent='照片無法讀取，請重新選取 JPG、PNG 或 WebP，或手動輸入。'}finally{if(worker)await worker.terminate().catch(()=>{});if(revision!==photoRevision)return;$('camera').disabled=false;$('photo').disabled=false;$('save').disabled=false;e.target.value=''}};
$('form').onsubmit=e=>{e.preventDefault();const r={id:crypto.randomUUID(),date:$('date').value,sys:Number($('sys').value),dia:Number($('dia').value),pulse:Number($('pulse').value),note:$('wellbeing').value.trim(),period:document.querySelector('input[name=period]:checked').value};if(r.sys<=r.dia){$('status').textContent='收縮壓應高於舒張壓，請確認是否填反。';return}if(persist([...records,r])){recordsPage=0;render();$('wellbeing').value='';for(const k of ['sys','dia','pulse'])$(k).value='';setDateTime(now());$('preview').hidden=true;$('photo-preview').hidden=true;if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}$('preview').removeAttribute('src');$('photo').value='';$('camera').value='';$('status').textContent='已儲存這筆紀錄。';showView('records')}};
render();

document.querySelector('.album').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('photo').click()}};

function showView(name){for(const key of ['upload','records']){const active=key===name;$(key+'-view').hidden=!active;$(key+'-tab').setAttribute('aria-selected',String(active));$(key+'-tab').tabIndex=active?0:-1}window.scrollTo({top:0,behavior:'instant'});if(name==='records')requestAnimationFrame(()=>{for(const track of chartTracks)track.scrollLeft=timelinePosition*track.clientWidth;syncChartTextSizes()})}for(const key of ['upload','records']){$(key+'-tab').onclick=()=>showView(key);$(key+'-tab').onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?'upload':e.key==='End'?'records':key==='upload'?'records':'upload';showView(next);$(next+'-tab').focus()}}}

$('remove-photo').onclick=()=>{photoRevision++;if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}$('preview').removeAttribute('src');$('preview').hidden=true;$('photo-preview').hidden=true;for(const k of ['sys','dia','pulse'])$(k).value='';setDateTime(now());$('status').textContent='';for(const id of ['camera','photo']){$(id).value='';$(id).disabled=false}$('save').disabled=false;document.querySelector('.album').focus()};

function formatDateLabel(value){const parts=String(value).slice(0,10).split('-');return parts.length===3?parts[0]+'年'+Number(parts[1])+'月'+Number(parts[2])+'日':String(value)}
function formatRecordDate(value){return formatDateLabel(value)+(String(value).includes('T')?' '+String(value).slice(11,16):'')}
function dashboardRecords(){
  return pageRecords().filter(r=>Number.isFinite(new Date(r.date).getTime())&&['sys','dia','pulse'].every(k=>Number.isFinite(Number(r[k]))&&Number(r[k])>0)).sort((a,b)=>b.date.localeCompare(a.date));
}
function renderChartPage(){
 const selected=dashboardRecords().filter(r=>chartPeriod==='all'||recordPeriod(r)===chartPeriod);
 const average=key=>Math.round(selected.reduce((sum,r)=>sum+Number(r[key]),0)/selected.length);
 const setAverage=(id,value,unit)=>{const target=$(id);target.replaceChildren(document.createTextNode(value));if(selected.length){const label=document.createElement('span');label.className='average-unit';label.textContent=unit;target.append(label)}};
 setAverage('chart-average-value',selected.length?average('sys')+' / '+average('dia'):'—','mmHg');
 setAverage('chart-average-pulse',selected.length?String(average('pulse')):'—','次/分');
 $('chart-average-count').textContent=selected.length?new Set(selected.map(r=>r.date.slice(0,10))).size+' 天 · '+selected.length+' 筆'+(chartPeriod==='all'?'':chartPeriod==='morning'?' · 早':' · 晚'):'此期間尚無量測';
 $('pulse-average-count').textContent=$('chart-average-count').textContent;
 const series=[{label:'收縮壓',color:'#ad5475',unit:'mmHg'},{label:'舒張壓',color:'#37658d',unit:'mmHg'},{label:'心跳',color:'#185c50',unit:'次/分',dot:true}];
 $('chart-legend').replaceChildren();for(const item of series){const label=document.createElement('span'),swatch=document.createElement('i');if(item.dot){swatch.className='pulse-legend-dot';swatch.style.background='transparent';const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 8 8');icon.setAttribute('width','8');icon.setAttribute('height','8');icon.setAttribute('aria-hidden','true');const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');dot.setAttribute('cx','4');dot.setAttribute('cy','4');dot.setAttribute('r','3');dot.setAttribute('fill',item.color);icon.append(dot);swatch.append(icon)}else swatch.style.background=item.color;label.append(swatch,document.createTextNode(item.label));$('chart-legend').append(label)}
 const container=$('trend-chart');container.replaceChildren($('chart-legend'));
 const ns='http://www.w3.org/2000/svg',days=recordDays().slice(recordsPage*7,recordsPage*7+7),slotDay=368/7;
 const positions=selected.map((r,i)=>{const peers=selected.map((v,index)=>({v,index})).filter(({v})=>v.date.slice(0,10)===r.date.slice(0,10)&&(chartPeriod!=='all'||recordPeriod(v)===recordPeriod(r)));const segment=slotDay/(chartPeriod==='all'?2:1),slot=segment/peers.length;const center=16+(days.indexOf(r.date.slice(0,10))+.5)*slotDay,local=slot*(peers.findIndex(p=>p.index===i)+.5)-segment/2;return {slot:chartPeriod==='all'?slot*.72:slot,x:center+(chartPeriod==='all'?(recordPeriod(r)==='evening'?9:-9)+local*.72:local)}});
 const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 400 182');svg.setAttribute('role','group');svg.setAttribute('aria-label','血壓區間柱圖'+'，共 '+selected.length+' 筆');container.append(svg);
 const make=(name,attrs,text)=>{const node=document.createElementNS(ns,name);for(const [k,v]of Object.entries(attrs))node.setAttribute(k,String(v));if(text!==undefined)node.textContent=text;svg.append(node);return node};
 for(let i=0;i<days.length;i++)make('rect',{x:16+i*slotDay,y:24,width:slotDay,height:150,fill:days[i]===selectedChartDay?'#185c5010':'transparent','data-day-shade':days[i]});
 const min=50,top=150,step=20,y=v=>174-(Math.max(min,Math.min(top,v))-min)*1.5;
 for(const v of [min,top]){const yy=y(v);make('line',{x1:16,x2:384,y1:yy,y2:yy,stroke:'#e7eee9','stroke-width':1});}
 for(let i=0;i<=days.length;i++){const left=16+i*slotDay;make('line',{class:i===0||i===days.length?'timeline-edge':'',x1:left,x2:left,y1:24,y2:174,stroke:'#e7eee9','stroke-width':1})}
 for(let i=0;i<selected.length;i++){const r=selected[i],x=positions[i].x,w=Math.min(chartPeriod==='all'?12:18,positions[i].slot*.6),font=12;
 {make('rect',{x:x-w/2,y:y(Number(r.sys)),width:w,height:Math.max(0,y(Number(r.dia))-y(Number(r.sys))),fill:'#d6d9d7'});for(const [key,color,offset]of [['sys','#ad5475',-8],['dia','#37658d',15]]){const py=y(Number(r[key]));make('rect',{x:x-w/2,y:py-2,width:w,height:4,fill:color});}}
 }
 const pulseContainer=$('pulse-chart');pulseContainer.replaceChildren();
 const pulseSvg=document.createElementNS(ns,'svg');pulseSvg.setAttribute('viewBox','0 0 400 195');pulseSvg.setAttribute('role','img');pulseSvg.setAttribute('aria-label','心跳點圖，下方早晚、日期及星期與血壓圖共用，共 '+selected.length+' 筆');pulseContainer.append(pulseSvg);
 const pmake=(name,attrs,text)=>{const node=document.createElementNS(ns,name);for(const [k,v]of Object.entries(attrs))node.setAttribute(k,String(v));if(text!==undefined)node.textContent=text;pulseSvg.append(node);return node};
 const pmin=40,pmax=100,pstep=20,pixelsPerUnit=1.5,pulseHeight=(pmax-pmin)*pixelsPerUnit,pulseBottom=24+pulseHeight,py=v=>pulseBottom-(v-pmin)*pixelsPerUnit;
 pulseSvg.setAttribute('viewBox','0 0 400 '+(pulseBottom+24));
 for(let i=0;i<days.length;i++)pmake('rect',{x:16+i*slotDay,y:24,width:slotDay,height:pulseHeight,fill:days[i]===selectedChartDay?'#185c5010':'transparent','data-day-shade':days[i]});
 for(const v of [pmin,pmax]){const yy=py(v);pmake('line',{x1:16,x2:384,y1:yy,y2:yy,stroke:'#e7eee9','stroke-width':1});}
 for(let i=0;i<=days.length;i++){const left=16+i*slotDay;pmake('line',{class:i===0||i===days.length?'timeline-edge':'',x1:left,x2:left,y1:24,y2:pulseBottom,stroke:'#e7eee9','stroke-width':1})}
 const axisContainer=$('shared-chart-axis');axisContainer.replaceChildren();const axisSvg=document.createElementNS(ns,'svg');axisSvg.setAttribute('viewBox','0 0 400 45');axisContainer.append(axisSvg);
 const axisText=(x,y,value,size,color)=>{const text=document.createElementNS(ns,'text');text.setAttribute('x',x);text.setAttribute('y',y);text.setAttribute('text-anchor','middle');text.setAttribute('fill',color);text.setAttribute('font-size',size);text.textContent=value;axisSvg.append(text)};
 for(let i=0;i<days.length;i++){const center=16+(i+.5)*slotDay,d=new Date(days[i]+'T12:00');if(chartPeriod==='all'){axisText(center-9,14,'早',12,'#718278');axisText(center+9,14,'晚',12,'#718278')}axisText(center,35,(d.getMonth()+1)+'/'+d.getDate()+'('+['日','一','二','三','四','五','六'][d.getDay()]+')',12,'#526c62')}

 const points=selected.map((r,i)=>({x:positions[i].x,y:py(Number(r.pulse)),value:r.pulse,font:12,labelOffset:chartPeriod==='all'&&recordPeriod(r)==='evening'?23:9})).sort((a,b)=>a.x-b.x);
 for(const point of points){pmake('circle',{cx:point.x,cy:point.y,r:2.5,fill:'#185c50',stroke:'#fff','stroke-width':.8});}

 for(let i=0;i<days.length;i++){make('rect',{x:16+i*slotDay,y:0,width:slotDay,height:182,fill:'transparent','data-select-day':days[i]});pmake('rect',{x:16+i*slotDay,y:0,width:slotDay,height:pulseBottom+24,fill:'transparent','data-select-day':days[i]})}
}
function applyChartMeta(index){for(const [id,label]of [['chart-average-value','血壓平均'],['chart-average-pulse','心跳平均']]){const e=$(id);e.classList.remove('daily-values');e.closest('.chart-summary').querySelector('h3').textContent=label}const meta=chartMetas[index];if(!meta)return;const days=recordDays().slice(index*7,index*7+7);$('chart-date-range').textContent=formatDateLabel(days[days.length-1])+'–'+formatDateLabel(days[0]);for(const id of ['chart-average-value','chart-average-pulse'])$(id).replaceChildren(...meta[id].map(n=>n.cloneNode(true)));$('chart-average-count').textContent=meta.count;$('pulse-average-count').textContent=meta.count;if(selectedChartDay)showDaySummary(selectedChartDay)}
function renderDashboard(){
 const original=recordsPage,total=Math.ceil(recordDays().length/7),pages=[];chartMetas=[];
 for(let i=0;i<total;i++){recordsPage=i;renderChartPage();const blood=$('trend-chart').querySelector(':scope > svg'),pulse=$('pulse-chart').querySelector('svg'),axis=$('shared-chart-axis').querySelector('svg');pages.push({blood,pulse,axis});chartMetas.push({'chart-average-value':[...$('chart-average-value').childNodes].map(n=>n.cloneNode(true)),'chart-average-pulse':[...$('chart-average-pulse').childNodes].map(n=>n.cloneNode(true)),count:$('chart-average-count').textContent})}
 recordsPage=original;chartTracks=[];
 for(const [key,id]of [['blood','trend-chart'],['pulse','pulse-chart'],['axis','shared-chart-axis']]){
  const container=$(id),legend=key==='blood'?$('chart-legend'):null;container.replaceChildren(...(legend?[legend]:[]));const viewport=document.createElement('div');viewport.className='timeline-viewport';const track=document.createElement('div');track.className='timeline-track';track.setAttribute('aria-label',key==='axis'?'連續日期軸':key==='blood'?'連續血壓圖':'連續心跳圖');viewport.append(track);container.append(viewport);
  let overlay;
  pages.forEach((page,i)=>{const svg=page[key],panel=document.createElement('div');panel.className='timeline-panel';const box=svg.getAttribute('viewBox').split(' ');svg.setAttribute('viewBox','16 0 368 '+box[3]);if(key!=='axis'){const labels=[...svg.querySelectorAll('text')].filter(n=>n.getAttribute('text-anchor')==='start');if(i===0){overlay=document.createElementNS('http://www.w3.org/2000/svg','svg');overlay.setAttribute('viewBox',svg.getAttribute('viewBox'));overlay.setAttribute('class','timeline-scale');overlay.setAttribute('aria-hidden','true');for(const label of labels)overlay.append(label.cloneNode(true))}for(const label of labels)label.remove()}panel.append(svg);track.append(panel)});
  if(overlay)viewport.append(overlay);chartTracks.push(track);
 }
 applyChartMeta(original);timelinePosition=original;
 for(const track of chartTracks)track.scrollLeft=original*track.clientWidth;chartTracks[0].addEventListener('scroll',()=>syncTimeline(chartTracks[0]),{passive:true});requestAnimationFrame(syncChartTextSizes);
}
function syncTimeline(source){if(source!==chartTracks[0]||!source.clientWidth)return;const position=source.scrollLeft/source.clientWidth;timelinePosition=position;$('chart-swipe').classList.toggle('between-dates',Math.abs(position-Math.round(position))>.005);for(const track of chartTracks)if(track!==source&&Math.abs(track.scrollLeft-position*track.clientWidth)>1)track.scrollLeft=position*track.clientWidth;const next=Math.max(0,Math.min(chartMetas.length-1,Math.round(position)));if(next!==recordsPage){recordsPage=next;selectedChartDay=null;applyChartMeta(next);render(true)}}
for(const button of document.querySelectorAll('[data-period-filter]'))button.onclick=()=>{chartPeriod=button.dataset.periodFilter;for(const option of document.querySelectorAll('[data-period-filter]'))option.setAttribute('aria-pressed',String(option.dataset.periodFilter===chartPeriod));render()};

function changePage(page){resetTimelineDrag();const next=Math.max(0,Math.min(chartMetas.length-1,page));const track=chartTracks[0];if(track)track.scrollTo({left:next*track.clientWidth,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}
function renderPagination(pages,pageDays){$('chart-page-number').textContent='第 '+(recordsPage+1)+' 頁';$('chart-page-prev').disabled=recordsPage===0;$('chart-page-next').disabled=recordsPage>=pages-1;
 const dots=$('page-dots');if(dots.children.length===pages){for(let i=0;i<pages;i++){const button=dots.children[i];if(i===recordsPage)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current')}return}dots.replaceChildren();for(let i=0;i<pages;i++){const button=document.createElement('button');button.type='button';button.setAttribute('aria-label','第 '+(i+1)+' 頁，共 '+pages+' 頁');if(i===recordsPage)button.setAttribute('aria-current','page');const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 10 10');svg.setAttribute('aria-hidden','true');const circle=document.createElementNS('http://www.w3.org/2000/svg','circle');circle.setAttribute('cx','5');circle.setAttribute('cy','5');circle.setAttribute('r','4');circle.setAttribute('fill','currentColor');svg.append(circle);button.append(svg);button.onclick=()=>changePage(i);dots.append(button)}

}
const swipe=$('chart-swipe');let timelineDrag=null;
function resetTimelineDrag(){const active=timelineDrag;timelineDrag=null;swipe.classList.remove('is-dragging');if(active&&swipe.hasPointerCapture(active.id))swipe.releasePointerCapture(active.id)}
swipe.onpointerdown=e=>{if(e.button!==0||!e.target.closest('.chart-card'))return;resetTimelineDrag();const track=chartTracks[0];if(!track)return;timelineDrag={x:e.clientX,y:e.clientY,left:track.scrollLeft,id:e.pointerId,horizontal:false};swipe.setPointerCapture(e.pointerId)};
swipe.onpointermove=e=>{if(!timelineDrag||timelineDrag.id!==e.pointerId)return;const dx=e.clientX-timelineDrag.x,dy=e.clientY-timelineDrag.y;if(Math.abs(dx)>8&&Math.abs(dx)>Math.abs(dy)*1.2)timelineDrag.horizontal=true;if(timelineDrag.horizontal){chartTracks[0].scrollLeft=timelineDrag.left-dx;syncTimeline(chartTracks[0]);swipe.classList.add('is-dragging')}};
swipe.onpointerup=e=>{const tap=timelineDrag&&!timelineDrag.horizontal&&Math.abs(e.clientX-timelineDrag.x)<8&&Math.abs(e.clientY-timelineDrag.y)<8;resetTimelineDrag();if(tap){const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-select-day]');if(target){if(selectedChartDay===target.dataset.selectDay)clearDaySelection();else showDaySummary(target.dataset.selectDay)}}};swipe.onpointercancel=swipe.onlostpointercapture=resetTimelineDrag;
swipe.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();changePage(recordsPage+(e.key==='ArrowRight'?1:-1))}};
// Explicit preview action: add a clearly marked sample batch only when requested in the URL.
if(new URLSearchParams(location.search).get('demo')==='10'){
 const batch=crypto.randomUUID(),sample=[];
 for(let i=0;i<10;i++){const d=new Date();d.setDate(d.getDate()-i);const morning=i%2===0;d.setHours(morning?7:20,30,0,0);sample.push({id:crypto.randomUUID(),date:new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16),sys:[118,124,116,128,122,119,126,120,117,123][i],dia:[72,76,70,78,74,71,75,73,69,74][i],pulse:[66,70,64,72,68,65,71,67,63,69][i],period:morning?'morning':'evening',note:'範例資料',demoBatch:batch})}
 if(persist([...records,...sample])){recordsPage=0;render();showView('records');history.replaceState(null,'',location.pathname)}
}






$('edit-records').onclick=()=>{const editing=$('records-view').classList.toggle('editing-records');$('edit-records').textContent=editing?'完成':'編輯';$('edit-records').setAttribute('aria-pressed',String(editing))};


function syncChartTextSizes(){for(const svg of document.querySelectorAll('.timeline-panel>svg,.timeline-scale')){const matrix=svg.getScreenCTM(),scale=matrix?Math.hypot(matrix.a,matrix.b):0;if(!scale)continue;for(const text of svg.querySelectorAll('text'))text.setAttribute('font-size',String(12/scale))}}
window.addEventListener('resize',syncChartTextSizes);

function showDaySummary(day){selectedChartDay=day;for(const shade of document.querySelectorAll('[data-day-shade]'))shade.setAttribute('fill',shade.dataset.dayShade===day?'#185c5010':'transparent');$('chart-date-range').textContent=formatDateLabel(day);
 for(const [id,kind,unit]of [['chart-average-value','bp','mmHg'],['chart-average-pulse','pulse','次/分']]){const target=$(id);target.replaceChildren();target.closest('.chart-summary').querySelector('h3').textContent=kind==='bp'?'血壓':'心跳';target.classList.add('daily-values');for(const period of ['morning','evening']){const rows=records.filter(r=>r.date.slice(0,10)===day&&recordPeriod(r)===period),avg=key=>Math.round(rows.reduce((sum,r)=>sum+Number(r[key]),0)/rows.length),row=document.createElement('span');row.className='daily-value-row';const label=document.createElement('small');label.textContent=period==='morning'?'早':'晚';const value=document.createElement('span');value.textContent=rows.length?(kind==='bp'?avg('sys')+' / '+avg('dia'):String(avg('pulse'))):'—';const u=document.createElement('small');u.textContent=unit;row.append(label,value,u);target.append(row)}}
}
function clearDaySelection(){selectedChartDay=null;for(const shade of document.querySelectorAll('[data-day-shade]'))shade.setAttribute('fill','transparent');applyChartMeta(recordsPage)}

function refreshDateLabels(){for(const input of document.querySelectorAll('input[type=date]')){const text=input.parentElement.querySelector('.date-display');if(text)text.textContent=input.value?formatDateLabel(input.value):'選擇日期'}}
for(const input of document.querySelectorAll('input[type=date]')){const wrapper=document.createElement('span');wrapper.className='date-input-wrap';input.before(wrapper);wrapper.append(input);const text=document.createElement('span');text.className='date-display';text.setAttribute('aria-hidden','true');wrapper.append(text);input.addEventListener('input',refreshDateLabels);input.addEventListener('change',refreshDateLabels)}refreshDateLabels();

$('chart-page-prev').onclick=()=>changePage(recordsPage-1);$('chart-page-next').onclick=()=>changePage(recordsPage+1);
