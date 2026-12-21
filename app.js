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

const $=id=>document.getElementById(id);let records=[];try{records=JSON.parse(localStorage.getItem('bp-records-v1')||'[]');if(!Array.isArray(records))records=[]}catch{}let objectURL;let secondObjectURL;let pendingSecondPhoto=false;let recordHighlightTimer=null;let editingRecordId=null;let photoRevision=0;let recordsPage=0;let chartPeriod="all";let selectedChartDay=now().slice(0,10);var chartTracks=[],chartMetas=[],timelinePosition=0;

function sessionAverage(readings){return Object.fromEntries(['sys','dia','pulse'].map(key=>[key,Math.round(readings.reduce((sum,r)=>sum+r[key],0)/readings.length)]))}
function sessionReadings(record){return [{sys:record.sys,dia:record.dia,pulse:record.pulse}]}
function readingValues(suffix=''){return Object.fromEntries(['sys','dia','pulse'].map(key=>[key,$(key+suffix).value===''?NaN:Number($(key+suffix).value)]))}
function validReading(r){return Number.isFinite(r.sys)&&Number.isFinite(r.dia)&&Number.isFinite(r.pulse)&&r.sys>r.dia&&r.dia>0&&r.sys<=400&&r.dia<=300&&r.pulse>0&&r.pulse<=300}
function updateSessionSummary(){const readings=[readingValues()];if(!$('second-reading').hidden)readings.push(readingValues('-second'));const valid=readings.every(validReading),avg=valid?sessionAverage(readings):null,day=$('measurement-day').value,time=$('measurement-time').value,period=document.querySelector('input[name=period]:checked');const node=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e};$('save').hidden=!valid;$('session-summary-date').textContent=day?formatDateLabel(day)+'（'+['日','一','二','三','四','五','六'][new Date(day+'T12:00').getDay()]+'）':'日期未設定';$('session-summary-heading').replaceChildren(node('span','selected-day-period',period&&period.value==='evening'?'睡前':'起床'),node('span','selected-day-time',time||'—'));if(avg)$('session-summary-heading').append(gradeBadge(avg.sys,avg.dia));$('session-summary-label').textContent='2 次平均';$('session-summary-label').hidden=readings.length!==2||!valid;$('session-summary-values').replaceChildren();for(const [label,value]of [['血壓',avg?avg.sys+' / '+avg.dia:'— / —'],['心跳',avg?String(avg.pulse):'—']]){const group=node('span','selected-day-measure','');group.append(node('small','',label),node('strong','',value));$('session-summary-values').append(group)}const note=$('wellbeing').value.trim();$('session-summary-note').textContent=note;$('session-summary-note').hidden=!note;const pending=readings.map((r,i)=>validReading(r)?null:i+1).filter(Boolean);$('session-summary-hint').textContent=valid?'':readings.length===2?'第 '+pending.join('、')+' 次待補齊，尚未計算兩次平均。':'';for(const suffix of ['','-second'])if(validReading(readingValues(suffix)))$('reading-notice'+suffix).hidden=true;checkHighReadings(readings)}

function syncPhotoLabel(){const any=Boolean(objectURL||secondObjectURL);$('photo-label').textContent='拍照或選擇照片';$('batch-photo-upload').hidden=any;$('add-photo').hidden=Boolean(objectURL)||!any;$('add-photo-second').hidden=Boolean(secondObjectURL)}

function setSecondReading(show){$('second-reading').hidden=!show;$('add-second-reading').hidden=show;for(const key of ['sys','dia','pulse']){const input=$(key+'-second');input.disabled=!show;if(!show)input.value=''}if(!show)clearReadingPhoto('-second');$('photo-second').disabled=!show;updateSessionSummary()}
function resetReadings(){pendingSecondPhoto=false;for(const key of ['sys','dia','pulse'])$(key).value='';setSecondReading(false)}
$('add-second-reading').onclick=()=>{setSecondReading(true);pendingSecondPhoto=true};$('remove-second-reading').onclick=()=>setSecondReading(false);for(const suffix of ['','-second'])for(const key of ['sys','dia','pulse'])$(key+suffix).addEventListener('input',updateSessionSummary);

function hasHighReading(r){return Number.isFinite(r.sys)&&Number.isFinite(r.dia)&&r.sys>r.dia&&r.dia>0&&(r.sys>=180||r.dia>=120)}
function checkHighReadings(readings){const warning=$('session-high-warning'),high=readings.some(hasHighReading);warning.hidden=!high;warning.textContent=high?'其中一次量測達高風險範圍。'+bloodPressureGrade(180,120).hint:''}
for(const suffix of ['','-second'])for(const key of ['sys','dia','pulse'])$(key+suffix).addEventListener('change',updateSessionSummary);

function inferredPeriod(date){return Number(String(date).slice(11,13))<12?'morning':'evening'}
function recordPeriod(r){return ['morning','evening'].includes(r.period)?r.period:inferredPeriod(r.date)}
function periodLabel(r){return recordPeriod(r)==='morning'?'起床':'睡前'}
function selectPeriod(date){const choice=document.querySelector('input[name=period][value='+inferredPeriod(date)+']');if(choice)choice.checked=true}
function setDateTime(value){$('date').value=value;const [day,time]=value.split('T');$('measurement-day').value=day;$('measurement-time').value=time;refreshDateLabels();updateSessionSummary()}
function syncDateTime(){const day=$('measurement-day').value,time=$('measurement-time').value;$('date').value=day&&time?day+'T'+time:'';refreshDateLabels();updateSessionSummary()}
$('measurement-day').oninput=$('measurement-time').oninput=syncDateTime;$('measurement-day').onchange=$('measurement-time').onchange=syncDateTime;$('set-now').onclick=()=>setDateTime(now());
function now(){const d=new Date();return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}setDateTime(now());
function recordDays(){
 const measured=records.map(r=>r.date.slice(0,10)).filter(day=>/^\d{4}-\d{2}-\d{2}$/.test(day)).sort(),today=now().slice(0,10),latest=measured.length&&measured[measured.length-1]>today?measured[measured.length-1]:today,earliest=measured[0]||today,days=[],cursor=new Date(latest+'T12:00');
 do{days.push(new Date(cursor-cursor.getTimezoneOffset()*60000).toISOString().slice(0,10));cursor.setDate(cursor.getDate()-1)}while(days.length%7!==0||days[days.length-1]>earliest);
 return days;
}
function pageRecords(){const days=recordDays(),pages=Math.max(1,Math.ceil(days.length/7));recordsPage=Math.max(0,Math.min(recordsPage,pages-1));const selected=new Set(days.slice(recordsPage*7,recordsPage*7+7));return records.filter(r=>selected.has(r.date.slice(0,10)))}
function bloodPressureGrade(sys,dia){sys=Number(sys);dia=Number(dia);if(!Number.isFinite(sys)||!Number.isFinite(dia)||sys<=0||dia<=0||sys<=dia)return {key:'unknown',label:'待確認',hint:'請核對量測數值。'};if(sys>=180||dia>=120)return {key:'urgent',label:'高風險',hint:'請再次量測並立即聯絡醫療人員；若伴隨胸痛、呼吸困難、視力改變或肢體無力，請立即就醫。'};if(sys>=140||dia>=90)return {key:'stage2',label:'過高',hint:'達第二期高血壓分級範圍，請就醫評估。'};if(sys>=130||dia>=80)return {key:'stage1',label:'過高',hint:'達第一期高血壓分級範圍，持續量測並由醫師評估。'};if(sys<90||dia<60)return {key:'low',label:'偏低',hint:'血壓偏低；若有頭暈或不適，請諮詢醫療人員。'};if(sys>=120)return {key:'elevated',label:'偏高',hint:'收縮壓120–129且舒張壓低於80，持續量測並調整生活習慣。'};return {key:'normal',label:'正常',hint:'收縮壓低於120且舒張壓低於80；持續定期量測。'}}
function gradeBadge(sys,dia){const grade=bloodPressureGrade(sys,dia),badge=document.createElement('span');badge.className='bp-grade '+grade.key;badge.textContent=grade.label;badge.title=grade.hint;badge.setAttribute('aria-label','量測分級：'+grade.label+'。'+grade.hint);return badge}
function updateAverageGrade(){const target=$('average-grade');if(!target)return;target.replaceChildren();const rows=dashboardRecords().filter(r=>chartPeriod==='all'||recordPeriod(r)===chartPeriod);if(!rows.length)return;const avg=k=>Math.round(rows.reduce((sum,r)=>sum+Number(r[k]),0)/rows.length);target.append(gradeBadge(avg('sys'),avg('dia')))}
function renderTodayRecords(){const target=$('today-completion');if(!target)return;const today=now().slice(0,10);target.replaceChildren();const title=document.createElement('span');title.textContent='今日';target.append(title);for(const period of ['morning','evening']){const done=records.some(r=>r.date.slice(0,10)===today&&recordPeriod(r)===period),span=document.createElement('span');span.className=done?'done':'';span.textContent=(period==='morning'?'起床':'睡前')+(done?'已量測':'未量測');target.append(span)}syncTodayButton()}
function syncTodayButton(){const button=$('view-today');if(button){button.textContent=selectedChartDay?'查看平均':'查看今日';button.setAttribute('aria-pressed',String(Boolean(selectedChartDay)))}}
function render(skipCharts=false){renderTodayRecords();const visible=records.filter(r=>chartPeriod==='all'||recordPeriod(r)===chartPeriod),days=recordDays(),pages=Math.max(1,Math.ceil(days.length/7)),pageDays=days.slice(recordsPage*7,recordsPage*7+7);renderPagination(pages,pageDays);const ordered=[...visible].sort((a,b)=>b.date.localeCompare(a.date));$('records').replaceChildren();let previousDay=null,groupRows=null;for(const r of ordered){const day=r.date.slice(0,10);if(day!==previousDay){previousDay=day;const group=document.createElement('section'),dateHeading=document.createElement('h3'),table=document.createElement('table');group.className='record-day-group';dateHeading.className='record-date-heading';dateHeading.id='record-day-'+day;dateHeading.textContent=formatDateLabel(day)+'（'+['日','一','二','三','四','五','六'][new Date(day+'T12:00').getDay()]+'）';group.setAttribute('aria-labelledby',dateHeading.id);table.className='record-day-table';table.setAttribute('aria-label',formatDateLabel(day)+'的量測紀錄');groupRows=document.createElement('tbody');groupRows.className='record-day-rows';table.append(groupRows);group.append(dateHeading,table);$('records').append(group)}
 const tr=document.createElement('tr');tr.dataset.recordId=r.id;const cell=document.createElement('td');cell.className='record-swipe-cell';const body=document.createElement('div');body.className='record-list-body';body.tabIndex=-1;body.setAttribute('aria-label',formatRecordDate(r.date)+' '+periodLabel(r)+'，血壓 '+r.sys+' / '+r.dia+'，心跳 '+r.pulse+'');
 const heading=document.createElement('div');heading.className='list-record-heading';for(const [cls,text]of [['record-time',periodLabel(r)+' '+r.date.slice(11,16)]]){const span=document.createElement('span');span.className=cls;span.textContent=text;heading.append(span)}heading.append(gradeBadge(r.sys,r.dia));
 const readings=document.createElement('div');readings.className='list-readings';for(const [label,value,unitText]of [['血壓',r.sys+' / '+r.dia,'mmHg'],['心跳',String(r.pulse),'次/分']]){const group=document.createElement('span');group.className='list-measure';const name=document.createElement('span');name.className='measure-label';name.textContent=label;const valueNode=document.createElement('strong');valueNode.textContent=value;const unit=document.createElement('small');unit.textContent=unitText;group.append(name,valueNode,unit);readings.append(group)}if(r.note){const note=document.createElement('span');note.className='record-note';note.textContent=r.note;note.title=r.note;readings.append(note)};body.append(heading,readings);
 const pencil=document.createElement('button');pencil.className='record-edit-pencil';pencil.type='button';pencil.setAttribute('aria-label','編輯 '+r.date+' 的紀錄');const pencilSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');pencilSvg.setAttribute('viewBox','0 0 24 24');pencilSvg.setAttribute('fill','none');pencilSvg.setAttribute('stroke','currentColor');pencilSvg.setAttribute('stroke-width','1.5');pencilSvg.setAttribute('stroke-linecap','round');pencilSvg.setAttribute('stroke-linejoin','round');pencilSvg.setAttribute('aria-hidden','true');const pencilPath=document.createElementNS('http://www.w3.org/2000/svg','path');pencilPath.setAttribute('d','M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15zM14.6 4.4l4 4');pencilSvg.append(pencilPath);pencil.append(pencilSvg);pencil.onclick=()=>editRecord(r.id);body.append(pencil);
 const button=document.createElement('button');button.className='record-edit-delete';button.type='button';const removeIcon=document.createElementNS('http://www.w3.org/2000/svg','svg');removeIcon.setAttribute('viewBox','0 0 24 24');removeIcon.setAttribute('fill','none');removeIcon.setAttribute('stroke','currentColor');removeIcon.setAttribute('stroke-width','1.5');removeIcon.setAttribute('stroke-linecap','round');removeIcon.setAttribute('stroke-linejoin','round');removeIcon.setAttribute('aria-hidden','true');const removePath=document.createElementNS('http://www.w3.org/2000/svg','path');removePath.setAttribute('d','M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l.9 13.1A2 2 0 0 0 7.9 21h8.2a2 2 0 0 0 2-1.9L19 6M10 10v7M14 10v7');removeIcon.append(removePath);button.append(removeIcon);button.setAttribute('aria-label','刪除 '+r.date+' 的紀錄');button.onclick=()=>{if(!confirm('刪除這筆紀錄？'))return;if(persist(records.filter(x=>x.id!==r.id))){if(editingRecordId===r.id)cancelRecordEditing();render()}};body.append(button);cell.append(body);tr.append(cell);groupRows.append(tr);
 }$('table').hidden=!visible.length;$('empty').hidden=!!visible.length;if(!visible.length){$('empty').querySelector('strong').textContent=records.length?'此期間尚無'+(chartPeriod==='morning'?'起床':chartPeriod==='evening'?'睡前':'')+'的紀錄':'從第一筆紀錄開始';$('empty').querySelector('p').textContent=records.length?'可以切換時段查看其他紀錄。':'上傳一張照片，或手動輸入量測數值。'}$('count').textContent='共 '+visible.length+' 筆';if($('records-total'))$('records-total').textContent='共 '+visible.length+' 筆';if(!skipCharts)renderDashboard()}
function persist(next){try{const averagedRecords=next.map(({measurements,...record})=>record);localStorage.setItem('bp-records-v1',JSON.stringify(averagedRecords));records=averagedRecords;return true}catch{$('status').textContent='無法儲存，請檢查瀏覽器儲存空間或隱私設定。';return false}}
function parse(text){const pick=re=>{const m=text.match(re);return m?Number(m[1]):null};return {sys:pick(/(?:SYS|SYSTOLIC)[^\d]{0,20}(\d{2,3})/i),dia:pick(/(?:DIA|DIASTOLIC)[^\d]{0,20}(\d{2,3})/i),pulse:pick(/(?:PUL|PULSE|BPM|PR)[^\d]{0,20}(\d{2,3})/i)}}
async function readDisplay(file,revision){const img=new Image();img.src=URL.createObjectURL(file);try{await img.decode();const scale=Math.min(1,1000/Math.max(img.naturalWidth,img.naturalHeight)),w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);const votes=new Map();const angles=[0,6,-6,12,-12];for(let n=0;n<angles.length;n++){if(revision!==photoRevision)return null;const angle=angles[n]*Math.PI/180,c=document.createElement('canvas');c.width=Math.ceil(Math.abs(w*Math.cos(angle))+Math.abs(h*Math.sin(angle)));c.height=Math.ceil(Math.abs(h*Math.cos(angle))+Math.abs(w*Math.sin(angle)));const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.translate(c.width/2,c.height/2);ctx.rotate(angle);ctx.drawImage(img,-w/2,-h/2,w,h);const rgba=ctx.getImageData(0,0,c.width,c.height).data,gray=new Uint8Array(c.width*c.height);for(let i=0;i<gray.length;i++)gray[i]=Math.round(rgba[i*4]*.299+rgba[i*4+1]*.587+rgba[i*4+2]*.114);const coarse=[25,40,55,70,85,100,115,130,145,160,175,190,205,220];const thresholds=new Set(coarse);for(const threshold of thresholds){const detection=SevenSegment.detect(gray,c.width,c.height,threshold);if(coarse.includes(threshold)&&detection.rows.some(row=>row.error<.8&&row.h>Math.max(c.width,c.height)*.04)){thresholds.add(threshold-5);thresholds.add(threshold+5)}const result=detection.result;if(!result||result.error>1.65)continue;const key=[result.sys,result.dia,result.pulse].join('/');let vote=votes.get(key);if(!vote){vote={result,angles:new Set()};votes.set(key,vote)}vote.angles.add(angles[n]);if(result.error<vote.result.error)vote.result=result}c.width=c.height=1;$('status').textContent='正在辨識血壓與心跳… '+Math.round((n+1)/angles.length*100)+'%';await new Promise(resolve=>setTimeout(resolve,0))}const best=[...votes.values()].filter(v=>v.angles.size>=2).sort((a,b)=>b.angles.size-a.angles.size||a.result.error-b.result.error)[0];return best?{sys:best.result.sys,dia:best.result.dia,pulse:best.result.pulse}:null}finally{URL.revokeObjectURL(img.src)}}
if(records.some(record=>Object.hasOwn(record,'measurements')))persist(records);
function clearReadingPhoto(suffix=''){const url=suffix?secondObjectURL:objectURL;if(url)URL.revokeObjectURL(url);if(suffix)secondObjectURL=null;else objectURL=null;$('preview'+suffix).removeAttribute('src');$('preview'+suffix).hidden=true;$('photo-preview'+suffix).hidden=true;$('reading-notice'+suffix).hidden=true;$('replace-photo'+suffix).hidden=true;syncPhotoLabel()}
function showReadingPhoto(file,suffix=''){clearReadingPhoto(suffix);const url=URL.createObjectURL(file);if(suffix)secondObjectURL=url;else objectURL=url;$('preview'+suffix).src=url;$('preview'+suffix).hidden=false;$('photo-preview'+suffix).hidden=false;$('replace-photo'+suffix).hidden=false;syncPhotoLabel()}
function setPhotoBusy(busy){for(const id of ['camera','photo','add-second-reading','remove-second-reading','remove-photo','remove-photo-second','replace-photo','replace-photo-second','photo-first','add-photo','add-photo-second','save'])$(id).disabled=busy;$('photo-second').disabled=busy||$('second-reading').hidden}
async function recognizeReadingPhoto(file,suffix,revision){let worker;try{let result=await readDisplay(file,revision);if(revision!==photoRevision)return false;if(!result&&window.Tesseract){$('status').textContent='正在嘗試另一種辨識方式…';worker=await Tesseract.createWorker('eng',1);if(revision!==photoRevision)return false;await worker.setParameters({tessedit_pageseg_mode:'11'});const {data}=await worker.recognize(file);if(revision!==photoRevision)return false;const labeled=parse(data.text);if(validReading(labeled))result=labeled}if(result){for(const key of ['sys','dia','pulse'])$(key+suffix).value=result[key];updateSessionSummary();return true}return false}catch{return false}finally{if(worker)await worker.terminate().catch(()=>{})}}
$('camera').onchange=$('photo').onchange=$('photo-second').onchange=$('photo-first').onchange=async e=>{const input=e.target,files=Array.from(input.files||[]);if(!files.length)return;if(files.length>2||(['photo-first','photo-second'].includes(input.id)&&files.length>1)){$('status').textContent='一次最多選擇 2 張照片，請選同一天、同一時段的量測。';input.value='';return}if(files.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type))){$('status').textContent='請選擇 JPG、PNG 或 WebP 照片。';input.value='';return}if(files.some(f=>f.size>20*1024*1024)){$('status').textContent='每張照片請小於 20 MB。';input.value='';return}const secondOnly=input.id==='photo-second'||(pendingSecondPhoto&&files.length===1),revision=++photoRevision;pendingSecondPhoto=false;if(input.id==='photo'&&!secondOnly)setSecondReading(files.length===2);if(secondOnly)setSecondReading(true);const jobs=files.map((file,i)=>({file,suffix:secondOnly||i===1?'-second':''}));for(const job of jobs){showReadingPhoto(job.file,job.suffix);for(const key of ['sys','dia','pulse'])$(key+job.suffix).value=''}updateSessionSummary();if(!secondOnly&&!editingRecordId&&input.id!=='photo-first')setDateTime(now());setPhotoBusy(true);const failed=[];try{for(let i=0;i<jobs.length;i++){if(revision!==photoRevision)return;const job=jobs[i];$('status').textContent='正在辨識第 '+(job.suffix?'2':'1')+' 次量測…';const ok=await recognizeReadingPhoto(job.file,job.suffix,revision);if(!ok){failed.push(job.suffix?'2':'1');$('reading-notice'+job.suffix).textContent='這張照片無法辨識，請手動填入數值或重新選取照片';$('reading-notice'+job.suffix).hidden=false;$('replace-photo'+job.suffix).hidden=false}}if(revision!==photoRevision)return;$('status').textContent=failed.length?'':files.length===2?'':''}finally{if(revision===photoRevision)setPhotoBusy(false);input.value=''}};

function duplicateRecords(entry){return records.filter(r=>r.id!==entry.id&&r.date.slice(0,10)===entry.date.slice(0,10)&&recordPeriod(r)===entry.period)}
function askDuplicate(entry,matches){return new Promise(resolve=>{const dialog=$('duplicate-dialog');$('duplicate-message').textContent=formatDateLabel(entry.date.slice(0,10))+'的「'+(entry.period==='morning'?'起床':'睡前')+'」已有 '+matches.length+' 筆紀錄。你可以先查看，確認後再新增。';dialog.returnValue='cancel';dialog.addEventListener('close',()=>resolve(dialog.returnValue),{once:true});dialog.showModal()})}
function viewDuplicateRecords(matches){clearTimeout(recordHighlightTimer);$('records-view').classList.remove('editing-records');$('edit-records').textContent='編輯';$('edit-records').setAttribute('aria-pressed','false');setRecordsMode('full');showView('records');requestAnimationFrame(()=>{const ids=new Set(matches.map(r=>r.id));let first;for(const row of $('records').querySelectorAll('tr[data-record-id]')){const match=ids.has(row.dataset.recordId);row.classList.toggle('duplicate-match',match);if(match&&!first)first=row}if(first){first.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});first.querySelector('.record-list-body').focus({preventScroll:true});recordHighlightTimer=setTimeout(()=>{for(const row of $('records').querySelectorAll('tr[data-record-id]'))row.classList.remove('duplicate-match')},7000)}})}

let duplicatePromptPending=false;
$('form').onsubmit=async e=>{e.preventDefault();if(duplicatePromptPending)return;const measurements=[readingValues()];if(!$('second-reading').hidden)measurements.push(readingValues('-second'));if(!measurements.every(validReading)){$('status').textContent='請填妥每次量測的三個數值，並確認收縮壓高於舒張壓。';return}checkHighReadings(measurements);const average=sessionAverage(measurements);const r={id:editingRecordId||crypto.randomUUID(),date:$('date').value,...average,note:$('wellbeing').value.trim(),period:document.querySelector('input[name=period]:checked').value};if(r.sys<=r.dia){$('status').textContent='收縮壓應高於舒張壓，請確認是否填反。';return}const matches=duplicateRecords(r);if(matches.length){duplicatePromptPending=true;let action;try{action=await askDuplicate(r,matches)}finally{duplicatePromptPending=false}if(action==='view'){viewDuplicateRecords(matches);return}if(action!=='save')return}if(editingRecordId&&!records.some(x=>x.id===editingRecordId)){$('status').textContent='原紀錄已不存在，請取消編輯後重新新增。';return}const wasEditing=Boolean(editingRecordId),next=wasEditing?records.map(x=>x.id===editingRecordId?r:x):[...records,r];if(persist(next)){finishRecordEditing();recordsPage=0;selectedChartDay=recordDays()[0];render();$('wellbeing').value='';syncWellbeingChoices();resetReadings();clearReadingPhoto();clearReadingPhoto('-second');setDateTime(now());$('preview').hidden=true;$('photo-preview').hidden=true;if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}$('preview').removeAttribute('src');$('photo').value='';$('camera').value='';$('status').textContent=wasEditing?'已更新這筆紀錄。':'已儲存這筆紀錄。';if(wasEditing)viewDuplicateRecords([r]);else showView('records')}};
render();

document.querySelector('.upload').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('photo').click()}};

function showView(name){for(const key of ['upload','records']){const active=key===name;$(key+'-view').hidden=!active;$(key+'-tab').setAttribute('aria-selected',String(active));$(key+'-tab').tabIndex=active?0:-1}window.scrollTo({top:0,behavior:'instant'});if(name==='records')requestAnimationFrame(()=>{for(const track of chartTracks)track.scrollLeft=timelinePosition*track.clientWidth;syncChartTextSizes()})}for(const key of ['upload','records']){$(key+'-tab').onclick=()=>showView(key);$(key+'-tab').onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?'upload':e.key==='End'?'records':key==='upload'?'records':'upload';showView(next);$(next+'-tab').focus()}}}

for(const suffix of ['','-second'])$('remove-photo'+suffix).onclick=()=>{clearReadingPhoto(suffix);$('status').textContent='';$(suffix?'add-photo-second':objectURL||secondObjectURL?'add-photo':'batch-photo-upload').focus()};
for(const label of document.querySelectorAll('label[for=photo]'))label.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$(label.htmlFor).click()}};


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
 $('chart-average-count').textContent=selected.length?new Set(selected.map(r=>r.date.slice(0,10))).size+' 天 · '+selected.length+' 筆'+(chartPeriod==='all'?'':chartPeriod==='morning'?' · 起床':' · 睡前'):'此期間尚無量測';
 $('pulse-average-count').textContent=$('chart-average-count').textContent;
 const series=[{label:'收縮壓',color:'#ad5475',unit:'mmHg'},{label:'舒張壓',color:'#37658d',unit:'mmHg'},{label:'心跳',color:'#185c50',unit:'次/分',dot:true}];
 $('chart-legend').replaceChildren();for(const item of series){const label=document.createElement('span'),swatch=document.createElement('i');if(item.dot){swatch.className='pulse-legend-dot';swatch.style.background='transparent';const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 8 8');icon.setAttribute('width','8');icon.setAttribute('height','8');icon.setAttribute('aria-hidden','true');const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');dot.setAttribute('cx','4');dot.setAttribute('cy','4');dot.setAttribute('r','3');dot.setAttribute('fill',item.color);icon.append(dot);swatch.append(icon)}else swatch.style.background=item.color;label.append(swatch,document.createTextNode(item.label));$('chart-legend').append(label)}
 const container=$('trend-chart');container.replaceChildren($('chart-legend'));
 const ns='http://www.w3.org/2000/svg',days=recordDays().slice(recordsPage*7,recordsPage*7+7),slotDay=368/7;
 const positions=selected.map((r,i)=>{const peers=selected.map((v,index)=>({v,index})).filter(({v})=>v.date.slice(0,10)===r.date.slice(0,10)&&(chartPeriod!=='all'||recordPeriod(v)===recordPeriod(r)));const segment=slotDay/(chartPeriod==='all'?2:1),slot=segment/peers.length;const center=16+(days.indexOf(r.date.slice(0,10))+.5)*slotDay,local=slot*(peers.findIndex(p=>p.index===i)+.5)-segment/2;return {slot:chartPeriod==='all'?slot*.72:slot,x:center+(chartPeriod==='all'?(recordPeriod(r)==='evening'?9:-9)+local*.72:local)}});
 const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 400 182');svg.setAttribute('role','group');svg.setAttribute('aria-label','血壓區間柱圖'+'，共 '+selected.length+' 筆');container.append(svg);
 const make=(name,attrs,text)=>{const node=document.createElementNS(ns,name);for(const [k,v]of Object.entries(attrs))node.setAttribute(k,String(v));if(text!==undefined)node.textContent=text;svg.append(node);return node};
 for(let i=0;i<days.length;i++)make('rect',{x:16+i*slotDay,y:24,width:slotDay,height:150,fill:days[i]===selectedChartDay?'var(--selection-background)':'transparent','data-day-shade':days[i]});
 const min=50,top=150,step=20,y=v=>174-(Math.max(min,Math.min(top,v))-min)*1.5;
 for(const v of [min,top]){const yy=y(v);make('line',{x1:16,x2:384,y1:yy,y2:yy,stroke:'#f3f5f4','stroke-width':1});}
 for(let i=0;i<=days.length;i++){const left=16+i*slotDay;make('line',{class:i===0||i===days.length?'timeline-edge':'',x1:left,x2:left,y1:24,y2:174,stroke:'#f3f5f4','stroke-width':1})}
 for(let i=0;i<selected.length;i++){const r=selected[i],x=positions[i].x,w=Math.min(chartPeriod==='all'?12:18,positions[i].slot*.6),font=12;
 {const barGroup=document.createElementNS(ns,'g');barGroup.setAttribute('class','bp-bar-shadow');make('rect',{x:x-w/2,y:y(Number(r.sys)),width:w,height:Math.max(0,y(Number(r.dia))-y(Number(r.sys))),fill:'#f3f4f3'});barGroup.append(svg.lastChild);for(const [key,color,offset]of [['sys','#ad5475',-8],['dia','#37658d',15]]){const py=y(Number(r[key]));make('rect',{x:x-w/2,y:py-2,width:w,height:4,fill:color});barGroup.append(svg.lastChild);}svg.append(barGroup);}
 }
 const pulseContainer=$('pulse-chart');pulseContainer.replaceChildren();
 const pulseSvg=document.createElementNS(ns,'svg');pulseSvg.setAttribute('viewBox','0 0 400 195');pulseSvg.setAttribute('role','img');pulseSvg.setAttribute('aria-label','心跳點圖，下方起床／睡前、日期及星期與血壓圖共用，共 '+selected.length+' 筆');pulseContainer.append(pulseSvg);
 const pmake=(name,attrs,text)=>{const node=document.createElementNS(ns,name);for(const [k,v]of Object.entries(attrs))node.setAttribute(k,String(v));if(text!==undefined)node.textContent=text;pulseSvg.append(node);return node};
 const pmin=40,pmax=100,pstep=20,pixelsPerUnit=1.5,pulseHeight=(pmax-pmin)*pixelsPerUnit,pulseBottom=24+pulseHeight,py=v=>pulseBottom-(v-pmin)*pixelsPerUnit;
 pulseSvg.setAttribute('viewBox','0 0 400 '+pulseBottom);
 for(let i=0;i<days.length;i++)pmake('rect',{x:16+i*slotDay,y:24,width:slotDay,height:pulseHeight,fill:days[i]===selectedChartDay?'var(--selection-background)':'transparent','data-day-shade':days[i]});
 for(const v of [pmax]){const yy=py(v);pmake('line',{x1:16,x2:384,y1:yy,y2:yy,stroke:'#f3f5f4','stroke-width':1});}
 for(let i=0;i<=days.length;i++){const left=16+i*slotDay;pmake('line',{class:i===0||i===days.length?'timeline-edge':'',x1:left,x2:left,y1:24,y2:pulseBottom,stroke:'#f3f5f4','stroke-width':1})}
 const axisContainer=$('shared-chart-axis');axisContainer.replaceChildren();const axisSvg=document.createElementNS(ns,'svg');axisSvg.setAttribute('viewBox','0 0 400 38');axisContainer.append(axisSvg);
 const axisText=(x,y,value,size,color)=>{const text=document.createElementNS(ns,'text');text.setAttribute('x',x);text.setAttribute('y',y);text.setAttribute('text-anchor','middle');text.setAttribute('fill',color);text.setAttribute('font-size',size);text.textContent=value;axisSvg.append(text)};
 for(let i=0;i<days.length;i++){const center=16+(i+.5)*slotDay,d=new Date(days[i]+'T12:00'),group=document.createElementNS(ns,'g');group.setAttribute('role','button');group.setAttribute('tabindex','0');group.setAttribute('aria-label','查看'+formatDateLabel(days[i])+'的起床與睡前數值');group.setAttribute('data-select-day',days[i]);const shade=document.createElementNS(ns,'rect');for(const [key,value]of Object.entries({x:16+i*slotDay,y:0,width:slotDay,height:38,fill:days[i]===selectedChartDay?'var(--selection-background)':'transparent','data-day-shade':days[i]}))shade.setAttribute(key,String(value));group.append(shade);axisSvg.append(group);for(const [x,y,text]of [[center,24,(d.getMonth()+1)+'/'+d.getDate()]]){axisText(x,y,text,12,'#185c50');group.append(axisSvg.lastChild)}}
 const axisBoundary=document.createElementNS(ns,'line');for(const [key,value]of Object.entries({x1:16,x2:384,y1:.5,y2:.5,stroke:'#f3f5f4','stroke-width':1}))axisBoundary.setAttribute(key,String(value));axisSvg.append(axisBoundary);

 const points=selected.map((r,i)=>({x:positions[i].x,y:py(Number(r.pulse)),value:r.pulse,font:12,labelOffset:chartPeriod==='all'&&recordPeriod(r)==='evening'?23:9})).sort((a,b)=>a.x-b.x);
 for(const point of points){pmake('circle',{cx:point.x,cy:point.y,r:2.5,fill:'#185c50',class:'pulse-dot-shadow'});}

 for(let i=0;i<days.length;i++){make('rect',{x:16+i*slotDay,y:0,width:slotDay,height:182,fill:'transparent','data-select-day':days[i]});pmake('rect',{x:16+i*slotDay,y:0,width:slotDay,height:pulseBottom,fill:'transparent','data-select-day':days[i]})}
}
function applyChartMeta(index){for(const [id,label]of [['chart-average-value','血壓平均'],['chart-average-pulse','心跳平均']]){const e=$(id);e.classList.remove('daily-values');e.closest('.chart-summary').querySelector('h3').firstChild.textContent=label}const meta=chartMetas[index];if(!meta)return;const days=recordDays().slice(index*7,index*7+7);const start=days[days.length-1],end=days[0];$('chart-date-range').textContent=formatDateLabel(start)+'–'+(start.slice(0,4)===end.slice(0,4)?formatDateLabel(end).replace(/^\d+年/,''):formatDateLabel(end));for(const id of ['chart-average-value','chart-average-pulse'])$(id).replaceChildren(...meta[id].map(n=>n.cloneNode(true)));$('chart-average-count').textContent=meta.count;$('pulse-average-count').textContent=meta.count;updateAverageGrade();if(selectedChartDay)showDaySummary(selectedChartDay);else{syncTodayButton();renderDayDetail()}}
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
function syncTimeline(source){if(source!==chartTracks[0]||!source.clientWidth)return;const position=source.scrollLeft/source.clientWidth;timelinePosition=position;$('chart-swipe').classList.toggle('between-dates',Math.abs(position-Math.round(position))>.005);for(const track of chartTracks)if(track!==source&&Math.abs(track.scrollLeft-position*track.clientWidth)>1)track.scrollLeft=position*track.clientWidth;const next=Math.max(0,Math.min(chartMetas.length-1,Math.round(position)));if(next!==recordsPage){recordsPage=next;selectedChartDay=recordDays()[next*7];applyChartMeta(next);render(true)}}
for(const button of document.querySelectorAll('[data-period-filter]'))button.onclick=()=>{chartPeriod=button.dataset.periodFilter;for(const option of document.querySelectorAll('[data-period-filter]'))option.setAttribute('aria-pressed',String(option.dataset.periodFilter===chartPeriod));render()};

function changePage(page){resetTimelineDrag();const next=Math.max(0,Math.min(chartMetas.length-1,page));const track=chartTracks[0];if(track)track.scrollTo({left:next*track.clientWidth,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}
function renderPagination(pages,pageDays){$('chart-page-prev').disabled=recordsPage===0;$('chart-page-next').disabled=recordsPage>=pages-1;if($('chart-page-first'))$('chart-page-first').disabled=recordsPage===0;if($('chart-page-last'))$('chart-page-last').disabled=recordsPage>=pages-1}
const swipe=$('chart-swipe');let timelineDrag=null;
function resetTimelineDrag(){const active=timelineDrag;timelineDrag=null;swipe.classList.remove('is-dragging');if(active&&swipe.hasPointerCapture(active.id))swipe.releasePointerCapture(active.id)}
swipe.onpointerdown=e=>{if(e.button!==0||!e.target.closest('.chart-card')||e.target.closest('button,a,summary,input,select,textarea'))return;resetTimelineDrag();const track=chartTracks[0];if(!track)return;timelineDrag={x:e.clientX,y:e.clientY,left:track.scrollLeft,id:e.pointerId,horizontal:false};swipe.setPointerCapture(e.pointerId)};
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

function renderDayDetail(){const target=$('selected-day-detail');if(!target)return;target.replaceChildren();target.hidden=!selectedChartDay;if(!selectedChartDay)return;const node=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;return e};target.append(node('h3','selected-day-title',formatDateLabel(selectedChartDay)+'（'+['日','一','二','三','四','五','六'][new Date(selectedChartDay+'T12:00').getDay()]+'）'));for(const period of ['morning','evening']){const rows=records.filter(r=>r.date.slice(0,10)===selectedChartDay&&recordPeriod(r)===period).sort((a,b)=>a.date.localeCompare(b.date)),row=node('div','selected-day-row'),heading=node('div','selected-day-heading'),readings=node('div','selected-day-readings');const avg=k=>Math.round(rows.reduce((sum,r)=>sum+Number(r[k]),0)/rows.length);heading.append(node('span','selected-day-period',period==='morning'?'起床':'睡前'));if(rows.length){const times=rows.map(r=>r.date.slice(11,16));heading.append(node('span','selected-day-time',times[0]+(times[times.length-1]!==times[0]?'–'+times[times.length-1]:'')),gradeBadge(avg('sys'),avg('dia')))}else heading.append(node('span','selected-day-empty','未量測'));for(const [label,value]of [['血壓',rows.length?avg('sys')+' / '+avg('dia'):'—'],['心跳',rows.length?String(avg('pulse')):'—']]){const group=node('span','selected-day-measure');group.append(node('small','',label),node('strong','',value));readings.append(group)}for(const record of rows){if(record.note&&record.note.trim()){const note=node('span','selected-day-note',(rows.length>1?record.date.slice(11,16)+' ':'')+record.note.trim());readings.append(note)}}row.append(heading,readings);if(rows.length>1)row.append(node('span','selected-day-count',rows.length+' 筆平均'));if(rows.length&&bloodPressureGrade(avg('sys'),avg('dia')).key==='urgent')row.append(node('p','grade-alert',bloodPressureGrade(avg('sys'),avg('dia')).hint));target.append(row)}}

function showDaySummary(day){selectedChartDay=day;syncTodayButton();for(const shade of document.querySelectorAll('[data-day-shade]'))shade.setAttribute('fill',shade.dataset.dayShade===day?'var(--selection-background)':'transparent');renderDayDetail()}
function clearDaySelection(){selectedChartDay=null;syncTodayButton();for(const shade of document.querySelectorAll('[data-day-shade]'))shade.setAttribute('fill','transparent');renderDayDetail()}

function refreshDateLabels(){for(const input of document.querySelectorAll('input[type=date]')){const text=input.parentElement.querySelector('.date-display');if(text)text.textContent=input.value?formatDateLabel(input.value):'選擇日期'}const time=$('measurement-time'),display=time.parentElement.querySelector('.time-display');if(display)display.textContent=time.value?time.value.slice(0,5):'選擇時間'}
for(const input of document.querySelectorAll('input[type=date]')){const wrapper=document.createElement('span');wrapper.className='date-input-wrap';input.before(wrapper);wrapper.append(input);const text=document.createElement('span');text.className='date-display';text.setAttribute('aria-hidden','true');wrapper.append(text);input.addEventListener('input',refreshDateLabels);input.addEventListener('change',refreshDateLabels)}refreshDateLabels();

$('chart-page-prev').onclick=()=>changePage(recordsPage-1);$('chart-page-next').onclick=()=>changePage(recordsPage+1);

if($('view-today'))$('view-today').onclick=()=>{if(selectedChartDay){clearDaySelection();return}const today=now().slice(0,10),index=recordDays().indexOf(today);if(index<0)return;resetTimelineDrag();recordsPage=Math.floor(index/7);timelinePosition=recordsPage;for(const track of chartTracks)track.scrollLeft=recordsPage*track.clientWidth;selectedChartDay=null;applyChartMeta(recordsPage);render(true);showDaySummary(today)};

$('shared-chart-axis').addEventListener('keydown',e=>{const day=e.target.closest('[data-select-day]');if(day&&['Enter',' '].includes(e.key)){e.preventDefault();if(selectedChartDay===day.dataset.selectDay)clearDaySelection();else showDaySummary(day.dataset.selectDay)}});

function setRecordsMode(mode){const overview=$('records-overview-tab');if(!overview)return;const full=mode==='full',modeChanged=(overview.getAttribute('aria-selected')==='true')===full;const toolbar=document.querySelector('.records-sticky-header .records-edit-heading');if(toolbar)toolbar.hidden=!full;for(const [id,active]of [['records-overview',!full],['records-full',full]]){const button=$(id+'-tab');button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;$(id+'-panel').hidden=!active}if(modeChanged&&!$('records-view').hidden){const pageTop=$('records-view').getBoundingClientRect().top+window.scrollY;if(window.scrollY>pageTop)window.scrollTo({top:pageTop,behavior:'instant'})}if(!full){$('records-view').classList.remove('editing-records');$('edit-records').textContent='編輯';$('edit-records').setAttribute('aria-pressed','false');requestAnimationFrame(()=>{for(const track of chartTracks)track.scrollLeft=timelinePosition*track.clientWidth;syncChartTextSizes()})}}
function setAllRecordsOpen(open){setRecordsMode(open?'full':'overview')}
for(const [id,mode]of [['records-overview-tab','overview'],['records-full-tab','full']]){const button=$(id);if(!button)continue;button.onclick=()=>setRecordsMode(mode);button.onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const full=e.key==='End'||(e.key!=='Home'&&mode==='overview');setRecordsMode(full?'full':'overview');$(full?'records-full-tab':'records-overview-tab').focus()}}}




function wellbeingTokens(value){return value.split(/[、，,\n]+/).map(s=>s.trim()).filter(Boolean)}
function syncWellbeingChoices(){const tokens=wellbeingTokens($('wellbeing').value),presets=new Set(Array.from(document.querySelectorAll('[data-wellbeing]'),button=>button.dataset.wellbeing));for(const button of document.querySelectorAll('[data-wellbeing]')){const selected=tokens.includes(button.dataset.wellbeing);button.setAttribute('aria-pressed',String(selected));let icon=button.querySelector('.wellbeing-remove-icon');if(!icon){icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.classList.add('wellbeing-remove-icon');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-width','1.6');icon.setAttribute('aria-hidden','true');const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M6 6l12 12M18 6 6 18');icon.append(path);button.append(icon)}icon.style.display=selected?'block':'none'}for(const chip of document.querySelectorAll('[data-custom-wellbeing]'))chip.remove();const anchor=$('wellbeing-other-toggle');for(const value of Array.from(new Set(tokens.filter(token=>!presets.has(token))))){const chip=document.createElement('button');chip.type='button';chip.className='custom-wellbeing-chip';chip.dataset.customWellbeing=value;chip.setAttribute('aria-pressed','true');chip.setAttribute('aria-label','移除身體狀況：'+value);const text=document.createElement('span');text.textContent=value;const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('fill','none');icon.setAttribute('stroke','currentColor');icon.setAttribute('stroke-width','1.6');icon.setAttribute('aria-hidden','true');const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M6 6l12 12M18 6 6 18');icon.append(path);chip.append(text,icon);chip.onclick=()=>{$('wellbeing').value=wellbeingTokens($('wellbeing').value).filter(token=>token!==value).join('、');syncWellbeingChoices();updateSessionSummary()};anchor.before(chip)}}
for(const button of document.querySelectorAll('[data-wellbeing]'))button.onclick=()=>{const value=button.dataset.wellbeing,tokens=wellbeingTokens($('wellbeing').value),index=tokens.indexOf(value);if(index>=0)tokens.splice(index,1);else tokens.push(value);const text=tokens.join('、');if(text.length>$('wellbeing').maxLength)return;$('wellbeing').value=text;syncWellbeingChoices()};
$('wellbeing').addEventListener('input',syncWellbeingChoices);syncWellbeingChoices();

function jumpChartPage(page){resetTimelineDrag();recordsPage=Math.max(0,Math.min(chartMetas.length-1,page));timelinePosition=recordsPage;selectedChartDay=recordDays()[recordsPage*7];for(const track of chartTracks)track.scrollTo({left:recordsPage*track.clientWidth,behavior:'instant'});applyChartMeta(recordsPage);render(true)}
if($('chart-page-first'))$('chart-page-first').onclick=()=>jumpChartPage(0);
if($('chart-page-last'))$('chart-page-last').onclick=()=>jumpChartPage(chartMetas.length-1);

function finishRecordEditing(){resetWellbeingEditor();pendingSecondPhoto=false;editingRecordId=null;if($('upload-title'))$('upload-title').textContent='新增一筆紀錄';if($('save-label'))$('save-label').textContent='確認並儲存';if($('cancel-record-edit'))$('cancel-record-edit').hidden=true;if($('cancel-record-edit-bottom'))$('cancel-record-edit-bottom').hidden=true}
function clearPhotoForEditing(){photoRevision++;clearReadingPhoto();clearReadingPhoto('-second');setPhotoBusy(false);if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}$('preview').removeAttribute('src');$('preview').hidden=true;$('photo-preview').hidden=true;for(const id of ['camera','photo']){$(id).value='';$(id).disabled=false}$('save').disabled=false}
function editRecord(id){resetWellbeingEditor();const record=records.find(r=>r.id===id);if(!record)return;clearPhotoForEditing();editingRecordId=id;const readings=sessionReadings(record);setSecondReading(readings.length>1);for(const key of ['sys','dia','pulse']){$(key).value=readings[0][key];if(readings[1])$(key+'-second').value=readings[1][key]}updateSessionSummary();setDateTime(record.date);const radio=document.querySelector('input[name=period][value='+recordPeriod(record)+']');if(radio)radio.checked=true;$('wellbeing').value=record.note||'';syncWellbeingChoices();if($('upload-title'))$('upload-title').textContent='編輯紀錄';if($('save-label'))$('save-label').textContent='儲存修改';if($('cancel-record-edit'))$('cancel-record-edit').hidden=false;if($('cancel-record-edit-bottom'))$('cancel-record-edit-bottom').hidden=false;$('status').textContent='修改後儲存，將更新這筆紀錄。';updateSessionSummary();showView('upload')}
function cancelRecordEditing(){finishRecordEditing();clearPhotoForEditing();resetReadings();$('wellbeing').value='';syncWellbeingChoices();setDateTime(now());$('status').textContent='';setRecordsMode('full');showView('records')}
if($('cancel-record-edit'))$('cancel-record-edit').onclick=cancelRecordEditing;

const recordsStickyHeader=document.querySelector('.records-sticky-header');if(recordsStickyHeader){let stickyTick=false;const updateStickyHeader=()=>{stickyTick=false;if($('records-view').hidden)return;const top=recordsStickyHeader.getBoundingClientRect().top;recordsStickyHeader.classList.toggle('is-stuck',window.scrollY>0&&top<=0)};window.addEventListener('scroll',()=>{if(!stickyTick){stickyTick=true;requestAnimationFrame(updateStickyHeader)}},{passive:true});window.addEventListener('resize',updateStickyHeader);updateStickyHeader()}

if($('cancel-record-edit-bottom'))$('cancel-record-edit-bottom').onclick=cancelRecordEditing;

updateSessionSummary();

$('photo').addEventListener('cancel',()=>{pendingSecondPhoto=false});

$('replace-photo').onclick=()=>{pendingSecondPhoto=false;$('photo-first').click()};$('replace-photo-second').onclick=()=>{pendingSecondPhoto=false;$('photo-second').click()};

$('add-photo').onclick=()=>{pendingSecondPhoto=false;$('photo-first').click()};$('add-photo-second').onclick=()=>{pendingSecondPhoto=false;$('photo-second').click()};syncPhotoLabel();

$('wellbeing').addEventListener('input',updateSessionSummary);for(const input of document.querySelectorAll('input[name=period]'))input.addEventListener('change',updateSessionSummary);for(const button of document.querySelectorAll('[data-wellbeing]'))button.addEventListener('click',updateSessionSummary);

function customWellbeingTokens(){const presets=new Set(Array.from(document.querySelectorAll('[data-wellbeing]'),button=>button.dataset.wellbeing));return wellbeingTokens($('wellbeing').value).filter(token=>!presets.has(token))}
function resetWellbeingEditor(){$('wellbeing-other-editor').hidden=true;$('wellbeing-other-toggle').hidden=false;$('wellbeing-other-toggle').setAttribute('aria-expanded','false');$('wellbeing-other-value').value=''}
$('wellbeing-other-toggle').onclick=()=>{if(!$('wellbeing-other-editor').hidden){resetWellbeingEditor();return}$('wellbeing-other-value').value=customWellbeingTokens().join('、');$('wellbeing-other-editor').hidden=false;$('wellbeing-other-toggle').hidden=true;$('wellbeing-other-toggle').setAttribute('aria-expanded','true');$('wellbeing-other-value').focus()};
function applyCustomWellbeing(){const custom=wellbeingTokens($('wellbeing-other-value').value),presets=new Set(Array.from(document.querySelectorAll('[data-wellbeing]'),button=>button.dataset.wellbeing)),selected=wellbeingTokens($('wellbeing').value).filter(token=>presets.has(token)),text=Array.from(new Set([...selected,...custom])).join('、');if(text.length>$('wellbeing').maxLength){$('wellbeing-other-value').setCustomValidity('身體狀況合計請勿超過 1000 字。');$('wellbeing-other-value').reportValidity();return}$('wellbeing-other-value').setCustomValidity('');$('wellbeing').value=text;syncWellbeingChoices();updateSessionSummary();resetWellbeingEditor()}
$('wellbeing-other-apply').onclick=applyCustomWellbeing;$('wellbeing-other-cancel').onclick=resetWellbeingEditor;$('wellbeing-other-value').addEventListener('input',()=>{$('wellbeing-other-value').setCustomValidity('')});$('wellbeing-other-value').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();applyCustomWellbeing()}});

{const input=$('measurement-time'),wrap=document.createElement('span');wrap.className='time-input-wrap';input.before(wrap);wrap.append(input);const display=document.createElement('span');display.className='time-display';display.setAttribute('aria-hidden','true');wrap.append(display);refreshDateLabels()}

{const header=document.querySelector('.chart-date-navigation'),card=document.querySelector('.chart-card');if(header&&card){const syncHeaderEdge=()=>{const height=header.getBoundingClientRect().height;if(height)card.style.setProperty('--chart-header-height',height+'px')};if(window.ResizeObserver)new ResizeObserver(syncHeaderEdge).observe(header);window.addEventListener('resize',syncHeaderEdge);syncHeaderEdge()}}

$('wellbeing-other-value').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();resetWellbeingEditor();$('wellbeing-other-toggle').focus()}});$('wellbeing-other-editor').addEventListener('focusout',e=>{if($('wellbeing-other-editor').hidden||$('wellbeing-other-editor').contains(e.relatedTarget))return;if($('wellbeing-other-value').value.trim())applyCustomWellbeing();else resetWellbeingEditor()});

// Display-only spacing; stored dates, numeric values and user input stay unchanged.
function spaceUiNumbers(text){return String(text).replace(/([\p{L}])([0-9])/gu,'$1 $2').replace(/([0-9])([\p{L}])/gu,'$1 $2').replace(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/g,'$1年$2月$3日').replace(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/g,'$1月$2日')}
{const skip='script,style,input,textarea,select,option,[contenteditable=true]',attributes=['aria-label','title','placeholder','alt'];function formatText(node){if(!node.parentElement||node.parentElement.closest(skip))return;const value=spaceUiNumbers(node.data);if(value!==node.data)node.data=value}function formatElement(element){if(element.closest(skip)&&!element.matches('input,textarea,select'))return;for(const name of attributes){const current=element.getAttribute(name);if(current!==null){const value=spaceUiNumbers(current);if(value!==current)element.setAttribute(name,value)}}}function formatTree(root){if(root.nodeType===Node.TEXT_NODE){formatText(root);return}if(root.nodeType!==Node.ELEMENT_NODE)return;formatElement(root);const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);for(let node;(node=walker.nextNode());){if(node.nodeType===Node.TEXT_NODE)formatText(node);else formatElement(node)}}formatTree(document.body);new MutationObserver(changes=>{for(const change of changes){if(change.type==='characterData')formatText(change.target);else if(change.type==='attributes')formatElement(change.target);else for(const node of change.addedNodes)formatTree(node)}}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attributes})}

$('brand-refresh').onclick=()=>window.location.reload();

// Match the floating save action to the actual navigation height, including safe areas.
const bottomNavForSave=document.querySelector('.bottom-nav');if(bottomNavForSave&&typeof ResizeObserver!=='undefined'){new ResizeObserver(entries=>{document.documentElement.style.setProperty('--bottom-nav-height',entries[0].target.getBoundingClientRect().height+'px')}).observe(bottomNavForSave)}
