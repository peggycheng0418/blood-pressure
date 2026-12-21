function formatRecordDate(value){return String(value).replace('T',' ').replace(/-/g,'/')}
function dashboardRecords(){
  return records.filter(r=>Number.isFinite(new Date(r.date).getTime())&&['sys','dia','pulse'].every(k=>Number.isFinite(Number(r[k]))&&Number(r[k])>0)).sort((a,b)=>a.date.localeCompare(b.date));
}
function renderDashboard(){
  const selected=dashboardRecords(),pulse=$('chart-type').value==='pulse';
  const series=pulse?[{key:'pulse',label:'心跳',color:'#91653f'}]:[{key:'sys',label:'收縮壓',color:'#185c50'},{key:'dia',label:'舒張壓',color:'#5b7baf'}];
  $('chart-legend').replaceChildren();
  for(const item of series){const label=document.createElement('span'),swatch=document.createElement('i');swatch.style.background=item.color;label.append(swatch,document.createTextNode(item.label+' · '+(pulse?'次 / 分':'mmHg')));$('chart-legend').append(label)}
  const container=$('trend-chart');container.replaceChildren();$('chart-detail').textContent='';
  if(!selected.length){const empty=document.createElement('p');empty.className='chart-empty';empty.textContent='尚無量測紀錄，新增後就會顯示長條圖。';container.append(empty);return}
  const ns='http://www.w3.org/2000/svg',width=Math.max(400,selected.length*76+60),plotWidth=width-60,slot=plotWidth/selected.length;
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 '+width+' 280');svg.style.setProperty('--chart-width',width+'px');svg.setAttribute('role','group');svg.setAttribute('aria-label',(pulse?'心跳':'血壓')+'長條圖，每組代表一筆量測，共 '+selected.length+' 筆');container.append(svg);
  const make=(name,attrs,text)=>{const node=document.createElementNS(ns,name);for(const [key,value]of Object.entries(attrs))node.setAttribute(key,String(value));if(text!==undefined)node.textContent=text;svg.append(node);return node};
  const maxValue=selected.reduce((max,r)=>Math.max(max,...series.map(s=>Number(r[s.key]))),0),step=Math.max(10,Math.ceil(maxValue/4/10)*10),max=step*4;
  const x=i=>44+slot*(i+.5),y=value=>204-value/max*180;
  for(let i=0;i<=4;i++){const value=step*i,py=y(value);make('line',{x1:44,x2:width-16,y1:py,y2:py,stroke:'#e7eee9','stroke-width':1});make('text',{x:36,y:py+5,'text-anchor':'end',fill:'#718278','font-size':14},value)}
  const describe=i=>{const r=selected[i];$('chart-detail').textContent=formatRecordDate(r.date)+' · 血壓 '+r.sys+'/'+r.dia+' mmHg · 心跳 '+r.pulse+' 次/分'+(r.note?' · '+r.note:'')};
  const barWidth=Math.min(24,(slot-20)/series.length),gap=4;
  for(let i=0;i<selected.length;i++){
    for(let j=0;j<series.length;j++){const item=series[j],value=Number(selected[i][item.key]),bar=make('rect',{x:x(i)-(series.length*barWidth+(series.length-1)*gap)/2+j*(barWidth+gap),y:y(value),width:barWidth,height:204-y(value),fill:item.color});const title=document.createElementNS(ns,'title');title.textContent=formatRecordDate(selected[i].date)+' '+item.label+' '+value;bar.append(title)}
    const d=new Date(selected[i].date);make('text',{x:x(i),y:230,'text-anchor':'middle',fill:'#718278','font-size':13},(d.getMonth()+1)+'/'+d.getDate());make('text',{x:x(i),y:250,'text-anchor':'middle',fill:'#718278','font-size':13},selected[i].date.slice(11,16));
    const zone=make('rect',{x:x(i)-slot/2,y:16,width:slot,height:244,fill:'transparent',tabindex:0,role:'button','aria-label':formatRecordDate(selected[i].date)+'，血壓 '+selected[i].sys+'/'+selected[i].dia+'，心跳 '+selected[i].pulse});zone.onclick=()=>describe(i);zone.onfocus=()=>describe(i);zone.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();describe(i)}};
  }
  $('chart-detail').textContent='每組長條代表一筆量測，點選查看數值與身體狀況。'+(width>400?' 可左右滑動查看更多。':'');
}
$('chart-type').onchange=renderDashboard;
