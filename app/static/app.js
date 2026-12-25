let state=null,page='overview',filter='all',action=null,offset=0,toastTimer;
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=c=>(Number(c||0)/100).toLocaleString('ru-KG',{minimumFractionDigits:2,maximumFractionDigits:2})+' сом';
const date=t=>t==null?'—':new Date(t*1000).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const local=t=>{let d=new Date(t*1000);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
const now=()=>Math.floor(Date.now()/1000+offset);
const paths={
 overview:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/>',
 spaces:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16"/>',
 reservations:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h4"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5v1"/>',
 vehicles:'<path d="m4 12 2-6a2 2 0 0 1 2-1h8a2 2 0 0 1 2 1l2 6m-16 0h16a2 2 0 0 1 2 2v4H2v-4a2 2 0 0 1 2-2Zm1 6v2m14-2v2M6 15h2m8 0h2"/>',
 payments:'<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20m-16 5h4"/>',
 reports:'<path d="M4 20h16M7 17v-5m5 5V5m5 12V9"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',check:'<path d="m5 12 4 4L19 6"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
 arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
 park:'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>'
};
const icon=k=>'<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">'+(paths[k]||paths.park)+'</svg>';
const pages=[
 ['overview','Обзор','Состояние парковки и быстрые действия'],
 ['spaces','Места и зоны','Карта парковки, зоны и тарифы'],
 ['reservations','Бронирования','Управление бронями, въездом и выездом'],
 ['users','Клиенты','Зарегистрированные пользователи'],
 ['vehicles','Автомобили','Автомобили и их владельцы'],
 ['payments','Платежи','Журнал учтённых оплат'],
 ['reports','Отчёты','Выручка и результаты по зонам']
];
const statusLabels={reserved:'Бронь',active:'На парковке',paid:'Оплачено',completed:'Завершено',cancelled:'Отменено',expired:'Истекло'};
const statusClass={reserved:'held',active:'busy',paid:'free',completed:'off',cancelled:'off',expired:'off'};
const badge=s=>'<span class="badge '+(statusClass[s]||'off')+'">'+esc(statusLabels[s]||s)+'</span>';
const btn=(label,fn,cls='primary',ic='')=>'<button type="button" class="'+cls+'" onclick="'+esc(fn)+'">'+(ic?icon(ic):'')+label+'</button>';
const dialogBtn=(label,type,cls='primary')=>btn(label,'showDialog("'+type+'")',cls,'plus');
function toast(msg){$('toast').textContent=msg;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3500)}
function connected(ok){$('connection').className='connection'+(ok?'':' bad');$('connection').innerHTML='<i></i> '+(ok?'База подключена':'Нет соединения')}
async function refresh(){
 try{let r=await fetch('/api/state',{cache:'no-store'});if(!r.ok)throw Error('Не удалось загрузить данные');state=await r.json();offset=state.time-Date.now()/1000;connected(true);render()}
 catch(e){connected(false);throw e}
}
function go(p){page=p;filter='all';render();window.scrollTo({top:0,behavior:'smooth'})}
function panel(title,body,action='',sub=''){return '<div class="panel"><div class="panelhead"><div><h2>'+title+'</h2>'+(sub?'<p>'+sub+'</p>':'')+'</div>'+action+'</div>'+body+'</div>'}
function table(head,rows,empty='Записей пока нет'){return rows.length?'<div class="tablewrap"><table><thead><tr>'+head.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<div class="empty">'+empty+'</div>'}
function kind(s){return !s.enabled?'off':s.occupied?'busy':s.held?'held':'free'}
const spaceLabels={free:'Свободно',busy:'Занято',held:'Бронь',off:'Отключено'};
function map(){
 let legend='<div class="legend">'+Object.entries(spaceLabels).map(([k,v])=>'<span><i class="'+k+'"></i>'+v+'</span>').join('')+'</div>';
 return legend+state.zones.map(z=>'<div class="zonehead"><h3>'+esc(z.name)+'</h3><p>'+money(z.rate_cents)+' / час</p></div><div class="spaces">'+
 state.spaces.filter(s=>s.zone_id===z.id).map(s=>'<button type="button" class="space '+kind(s)+'" onclick="spaceClick('+s.id+')" aria-label="'+esc(s.code+' · '+spaceLabels[kind(s)])+'">'+esc(s.code)+'<small>'+spaceLabels[kind(s)]+'</small></button>').join('')+'</div>').join('');
}
function spaceClick(id){showDialog('spaceInfo',{id})}
function resActions(r){
 if(r.status==='reserved')return btn('Въезд','run("enter",'+r.id+')','mini')+btn('Отмена','run("cancel",'+r.id+')','mini');
 if(r.status==='active')return btn('Оплатить','showDialog("pay",{id:'+r.id+'})','mini');
 if(r.status==='paid')return btn('Выезд','run("exit",'+r.id+')','mini');
 return '—';
}
function resTable(rs){return table(['Бронь','Место','Автомобиль','Период','Статус','Действия'],rs.map(r=>['#'+r.id,esc(r.code),esc(r.plate),date(r.starts)+'<br><span class="hint">'+date(r.ends)+'</span>',badge(r.status),resActions(r)]),'Бронирований пока нет. Создайте первую бронь.')}
function heroArt(){return '<div class="hero-art" aria-hidden="true"><svg viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice"><defs><pattern id="grid" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M18 0H0V18" fill="none" stroke="#b7f5dc" stroke-opacity=".12"/></pattern></defs><rect width="400" height="220" fill="url(#grid)"/><g transform="translate(28 18) rotate(-9 180 95)" stroke="#b6efd6" stroke-width="1.4" fill="none"><path d="M5 19h350M5 104h350M5 119h350M5 202h350" opacity=".55"/><path d="M5 19v85m57-85v85m57-85v85m57-85v85m57-85v85m57-85v85m57-85v85M5 119v83m57-83v83m57-83v83m57-83v83m57-83v83m57-83v83m57-83v83" opacity=".65"/>'+
 [[18,29],[132,29],[246,29],[75,129],[189,129],[303,129]].map(([x,y],i)=>'<g transform="translate('+x+' '+y+')" fill="'+(i===2||i===4?'#b6efd6':'#28685e')+'"><rect width="31" height="64" rx="10"/><path d="M5 19q10-7 21 0l-3 10H8zM8 46h15l3 8q-11 5-21 0z" fill="#173e3c"/><path d="M4 32v11m23-11v11" fill="none"/></g>').join('')+
 '<path d="M29 112h285m-15-5 15 5-15 5" stroke-dasharray="5 5" opacity=".8"/></g></svg></div>'}
function guide(){
 const rs=state.reservations,active=rs.find(r=>r.status==='active'),paid=rs.find(r=>r.status==='paid'),reserved=rs.find(r=>r.status==='reserved'&&r.starts<=now()&&r.ends>now());
 let next=active?['Оплата и выезд','showDialog("pay",{id:'+active.id+'})']:paid?['Зарегистрировать выезд','run("exit",'+paid.id+')']:reserved?['Зарегистрировать въезд','run("enter",'+reserved.id+')']:['Создать бронь','showDialog("reserve")'];
 let steps=[['Клиент и авто','Добавьте данные при создании брони'],['Бронирование','Выберите место и время'],['Въезд','Отметьте прибытие автомобиля'],['Оплата и выезд','Рассчитайте стоимость и освободите место']];
 return panel('Путь клиента','<div class="steps">'+steps.map(([a,b],i)=>'<div class="step"><span class="stepnum">'+(i+1)+'</span><div><b>'+a+'</b><p>'+b+'</p></div></div>').join('')+'</div><div class="quote"><p class="hint">Следующее действие</p>'+btn(next[0],next[1],'primary','arrow')+'</div>','','Порядок работы с парковкой');
}
function overview(){
 let enabled=state.spaces.filter(s=>s.enabled),busy=enabled.filter(s=>s.occupied).length,held=enabled.filter(s=>!s.occupied&&s.held).length;
 let revenue=state.report.reduce((a,r)=>a+r.revenue,0);
 let hero='<div class="hero"><div class="hero-copy"><div class="eyebrow">РАБОЧАЯ ПАНЕЛЬ</div><h2>Парковка под контролем</h2><p>Создавайте брони, отмечайте въезд и ведите учёт оплат в одном месте.</p>'+dialogBtn('Новая бронь','reserve')+'</div>'+heroArt()+'</div>';
 let metrics=[['Свободно',enabled.length-busy-held,'spaces'],['Занято',busy,'vehicles'],['Брони сейчас',held,'reservations'],['Выручка',money(revenue),'payments']];
 return hero+'<div class="metrics">'+metrics.map(([l,n,i])=>'<div class="card"><div class="metric-top"><span class="metriclabel">'+l+'</span><span class="metric-icon">'+icon(i)+'</span></div><div class="number">'+n+'</div></div>').join('')+'</div>'+
 '<div class="dashboard-grid"><div>'+panel('Карта парковки',map(),btn('Все места','go("spaces")','quiet'),'Нажмите на место, чтобы открыть его карточку')+'</div><div>'+guide()+'</div></div>'+
 panel('Последние бронирования',resTable(state.reservations.slice(0,5)),btn('Все брони','go("reservations")','secondary','arrow'));
}
function reservationList(){
 let labels=[['all','Все'],['reserved','Брони'],['active','На парковке'],['paid','Оплачено'],['completed','Завершено']];
 return panel('Журнал бронирований','<div class="filters">'+labels.map(([k,v])=>btn(v,'setFilter("'+k+'")','mini'+(filter===k?' active':''))).join('')+'</div>'+resTable(state.reservations.filter(r=>filter==='all'||r.status===filter)));
}
function setFilter(f){filter=f;render()}
function render(){
 if(!state)return;
 let p=pages.find(x=>x[0]===page);
 $('nav').innerHTML=pages.map(([id,label])=>'<button type="button" title="'+esc(label)+'" class="'+(id===page?'active':'')+'" '+(id===page?'aria-current="page"':'')+' onclick="go(\''+id+'\')">'+icon(id)+esc(label)+'</button>').join('');
 $('title').textContent=p[1];$('crumb').textContent=p[1];$('subtitle').textContent=p[2];$('headerAction').innerHTML='';
 let c='';
 if(page==='overview')c=overview();
 if(page==='spaces'){ $('headerAction').innerHTML='<div class="row">'+dialogBtn('Новая зона','zone','secondary')+dialogBtn('Новое место','space')+'</div>';c=panel('Зоны и места',map())}
 if(page==='reservations'){ $('headerAction').innerHTML=dialogBtn('Новая бронь','reserve');c=reservationList()}
 if(page==='users'){ $('headerAction').innerHTML=dialogBtn('Добавить клиента','user');c=panel('Клиенты',table(['№','Имя','Email','Создан'],state.users.map(u=>[u.id,esc(u.name),esc(u.email),date(u.created_at)])))}
 if(page==='vehicles'){ $('headerAction').innerHTML=dialogBtn('Добавить авто','vehicle');c=panel('Автомобили',table(['№','Госномер','Модель','Владелец'],state.vehicles.map(v=>[v.id,esc(v.plate),esc(v.model),esc(v.owner)])))}
 if(page==='payments')c=panel('Журнал платежей',table(['Бронь','Авто','Место','Оплата','Способ','Сумма'],state.reservations.filter(r=>r.paid_at!=null).map(r=>['#'+r.id,esc(r.plate),esc(r.code),date(r.paid_at),r.method==='cash'?'Наличные':'Карта',money(r.amount_cents)])),'<a class="secondary" href="/api/report.csv">'+icon('download')+' CSV</a>');
 if(page==='reports')c=panel('Выручка по зонам',table(['Зона','Платежи','Выручка'],state.report.map(r=>[esc(r.zone),r.payments,money(r.revenue)])),'<a class="primary" href="/api/report.csv">'+icon('download')+' Скачать CSV</a>','За всё время')+
 '<div class="metrics"><div class="card"><div class="metriclabel">Всего платежей</div><div class="number">'+state.report.reduce((a,r)=>a+r.payments,0)+'</div></div><div class="card"><div class="metriclabel">Общая выручка</div><div class="number">'+money(state.report.reduce((a,r)=>a+r.revenue,0))+'</div></div></div>';
 $('content').innerHTML=c;
}
function field(n,l,type='text',v='',extra=''){return '<label for="f_'+n+'">'+l+'</label><input required id="f_'+n+'" name="'+n+'" type="'+type+'" value="'+esc(v)+'" '+extra+'>'}
function select(n,l,items){return '<label for="f_'+n+'">'+l+'</label><select required id="f_'+n+'" name="'+n+'"><option value="">Выберите</option>'+items.map(([v,l])=>'<option value="'+esc(v)+'">'+esc(l)+'</option>').join('')+'</select>'}
function showDialog(a,opt={}){
 if(!state)return;
 action=a;let html='',title='',submit='Сохранить';
 if(a==='user'){title='Новый клиент';html=field('name','Имя')+field('email','Email','email')}
 if(a==='vehicle'){title='Новый автомобиль';html=select('user_id','Владелец',state.users.map(u=>[u.id,u.name+' · '+u.email]))+field('plate','Госномер')+field('model','Модель')+(state.users.length?'':'<p class="hint">Сначала добавьте клиента в разделе «Клиенты».</p>')}
 if(a==='zone'){title='Новая зона';html=field('name','Название')+field('rate','Тариф, сом за час','number','150','min="0.01" step="0.01"')}
 if(a==='space'){title='Новое место';html=select('zone_id','Зона',state.zones.map(z=>[z.id,z.name]))+field('code','Код места')}
 if(a==='reserve'){
  title='Новое бронирование';submit='Создать бронь';let t=now();
  html=select('vehicle_id','Автомобиль',[...state.vehicles.map(v=>[v.id,v.plate+' · '+v.owner]),['new','+ Зарегистрировать автомобиль']])+
  '<fieldset id="newVehicle" hidden disabled><legend>Новый автомобиль</legend>'+select('user_id','Владелец',[...state.users.map(u=>[u.id,u.name+' · '+u.email]),['new','+ Зарегистрировать клиента']])+
  '<fieldset id="newOwner" hidden disabled><legend>Новый клиент</legend>'+field('name','Имя клиента')+field('email','Email','email')+'</fieldset>'+field('plate','Госномер')+field('model','Модель')+'</fieldset>'+
  select('space_id','Место',state.spaces.filter(s=>s.enabled).map(s=>[s.id,s.code+' · '+s.zone+' · '+money(s.rate_cents)+'/ч']))+
  '<label class="row"><input type="checkbox" id="startNow" checked> Начать сейчас</label><div id="startField">'+field('starts','Начало','datetime-local',local(t))+'</div>'+
  field('ends','Окончание','datetime-local',local(t+3600))+'<p class="hint">Новый клиент и автомобиль сохранятся вместе с бронью. Пересечения проверяет база данных.</p>';
 }
 if(a==='pay'){
  let r=state.reservations.find(x=>x.id===opt.id);if(!r)return;
  title='Оплата брони #'+r.id;submit='Учесть оплату';
  html='<p>Место '+esc(r.code)+' · '+esc(r.plate)+'</p><div class="quote"><p class="hint">Стоимость на текущий момент</p><strong id="quote" data-entered="'+r.entered+'" data-rate="'+r.rate_cents+'"></strong></div>'+
  select('method','Способ оплаты',[['cash','Наличные'],['card','Карта']])+'<p class="hint">Итог рассчитывается сервером в момент оплаты. После оплаты начисление прекращается.</p>';
 }
 if(a==='spaceInfo'){
  let s=state.spaces.find(x=>x.id===opt.id);title='Место '+s.code;
  html='<p>'+esc(s.zone)+' · '+money(s.rate_cents)+'/ч</p><p>Статус · '+spaceLabels[kind(s)]+'</p>';
  if(s.enabled){submit='Создать бронь';html+='<p class="hint">Доступность на выбранное время проверяется при бронировании.</p>'}
  else {submit='Включить место';html+='<p class="hint">Место отключено для бронирования.</p>'}
  if(s.enabled&&!s.occupied&&!s.held)html+=btn('Отключить место','run("toggle",'+s.id+')','quiet');
 }
 $('modalTitle').textContent=title;$('fields').innerHTML=html;$('error').textContent='';$('form').dataset.id=opt.id||'';$('submit').textContent=submit;$('submit').disabled=false;
 if(a==='reserve'){
  let vehicle=$('f_vehicle_id'),owner=$('f_user_id');
  vehicle.value=state.vehicles.length?String(state.vehicles[0].id):'new';owner.value=state.users.length?String(state.users[0].id):'new';
  function update(){let nc=vehicle.value==='new',nu=nc&&owner.value==='new';$('newVehicle').hidden=!nc;$('newVehicle').disabled=!nc;$('newOwner').hidden=!nu;$('newOwner').disabled=!nu}
  vehicle.onchange=owner.onchange=update;update();
  if(opt.spaceId)$('f_space_id').value=String(opt.spaceId);
  function timeMode(){let immediate=$('startNow').checked;$('startField').hidden=immediate;$('f_starts').disabled=immediate}
  $('startNow').onchange=timeMode;timeMode();
 }
 if(a==='pay')updateQuote();
 $('modal').showModal();
}
function updateQuote(){let q=$('quote');if(q)q.textContent=money(Math.ceil(Math.max(0,now()-Number(q.dataset.entered))*Number(q.dataset.rate)/3600))}
async function send(d){
 let r=await fetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});
 let j=await r.json();if(!r.ok)throw Error(j.error||'Операция не выполнена');
}
async function afterSave(){try{await refresh()}catch(e){toast('Сохранено. Обновите страницу для просмотра данных.');return}toast('Операция выполнена')}
async function run(a,id){
 if(a==='cancel'&&!confirm('Отменить бронирование #'+id+'?'))return;
 try{await send({action:a,id});if($('modal').open)$('modal').close();await afterSave()}catch(e){if($('modal').open)$('error').textContent=e.message;else toast(e.message)}
}
$('form').onsubmit=async e=>{
 e.preventDefault();let d=Object.fromEntries(new FormData(e.target));d.action=action;
 if(e.target.dataset.id)d.id=Number(e.target.dataset.id);
 if(action==='spaceInfo'){
  let s=state.spaces.find(x=>x.id===d.id);
  if(s.enabled){showDialog('reserve',{spaceId:s.id});return}
  d.action='toggle';
 }
 if(d.action==='zone')d.rate_cents=Math.round(Number(d.rate)*100);
 if(d.action==='reserve'){d.starts=$('startNow').checked?now():Math.floor(new Date(d.starts).getTime()/1000);d.ends=Math.floor(new Date(d.ends).getTime()/1000)}
 $('submit').disabled=true;
 try{await send(d);$('modal').close();await afterSave()}catch(err){$('error').textContent=err.message}finally{$('submit').disabled=false}
};
$('close').onclick=$('cancel').onclick=()=>$('modal').close();
function tick(){$('clock').textContent=new Date().toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'});updateQuote()}
tick();setInterval(tick,1000);refresh().catch(e=>toast(e.message));setInterval(()=>{if(!$('modal').open)refresh().catch(()=>{})},15000);
