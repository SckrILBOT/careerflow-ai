// Visual layer for the existing Outbox; no extra triggers.
const DIANA2_PREFIX='DIANA2:';
const DIANA2_TEMPLATES=Object.freeze({
  vacancy:['🔎','Новые вакансии','Подборка'],application:['📨','Отправленные отклики','Подтверждённые отправки'],
  employer_reply:['💬','Ответ работодателя','Что ответили'],interview:['📅','Собеседование','Когда и где'],
  questionnaire:['📝','Анкета','Что заполнить'],test:['🧪','Тестовое задание','Что нужно сдать'],
  kwork_order:['💼','Перспективный заказ Kwork','Задача и условия'],client_reply:['💬','Ответ заказчика','Сообщение'],
  daily:['📊','Карьерная сводка','Итоги дня'],weekly:['📈','Отчёт за неделю','Итоги и следующие шаги'],
  monthly:['🗓','Месячная аналитика','Изменения за месяц'],skills:['🧩','Матрица компетенций','Подтверждённые навыки'],
  learning:['🎓','Учебный прогресс','Что подтверждено'],reminder:['⏰','Напоминание','Действие и срок'],
  technical:['⚙️','Техническое уведомление','Что произошло'],crm:['📌','CRM HeadHunter','Главные действия']
});
const DIANA2_STATUS={urgent:'🔴 Срочно',action:'🟠 Требуется действие',waiting:'🔵 Ожидание',done:'🟢 Выполнено',unknown:'⚪ Не подтверждено'};
const DIANA2_CRM={top:'Три главные задачи',reply:'Кому ответить',forms:'Анкеты',tests:'Тестовые задания',doing:'В работе',submitted:'Отправлено',waiting:'Ждём ответ',interviews:'Собеседования',deadlines:'Сроки'};
const DIANA2_CHARTS={applications:['Динамика откликов','line','Отклики'],employer_replies:['Ответы работодателей','line','Ответы'],conversion:['Конверсия откликов','line','%'],interviews:['Собеседования','line','Собеседования'],funnel:['Воронка трудоустройства','bar','Вакансии'],demand:['Востребованность навыков','bar','Упоминания'],learning_progress:['Прогресс обучения','line','Уроки'],learning_activity:['Учебная активность','line','Минуты'],competencies:['Динамика компетенций','line','Уровень'],freelance_income:['Доход от фриланса','line','₽'],kwork_results:['Результативность предложений Kwork','line','%'],technical:['Проверка доставки','bar','Подтверждено']};

function dianaText_(v,max) {const s=typeof v==='string'?v.replace(/\r/g,'').trim():''; return Array.from(s).slice(0,max).join('');}
function dianaEscape_(v) {return String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function dianaLink_(v) {
  if(typeof v!=='string'||v.length>350||/[\s<>"'\\]/.test(v))return null;
  if(/^https:\/\/(?:[a-z]+\.)?hh\.ru\/(?:vacancy\/\d+|chat\/\d+|applicant\/negotiations)(?:\?[a-zA-Z0-9_=&.%+-]+)?$/.test(v))return v;
  if(/^https:\/\/kwork\.ru\/(?:projects?\/\d+(?:\/[a-zA-Z0-9_-]+)?|projects|inbox)(?:\?[a-zA-Z0-9_=&.%+-]+)?\/?$/.test(v))return v;
  if(/^https:\/\/chatgpt\.com\/(?:space\/page_[a-zA-Z0-9_-]+|c\/[a-fA-F0-9-]+)$/.test(v))return v;
  return null;
}
function dianaButtonLabel_(u){return /\/vacancy\//.test(u)?'Открыть вакансию':/\/chat\//.test(u)?'Открыть переписку':/kwork\.ru\/.+\/\d+/.test(u)?'Открыть заказ':'Подробнее';}
function dianaMetric_(v){return typeof v==='number'&&Number.isFinite(v)?String(v):dianaText_(v,80);}

function dianaNormalize_(raw,kind) {
  const isJson=raw.startsWith(DIANA2_PREFIX);
  let o;
  if(isJson){try{o=JSON.parse(raw.slice(DIANA2_PREFIX.length));}catch(_){return null;}}
  if(!o||Array.isArray(o)||typeof o!=='object'){
    if(isJson)return null;
    const map={report:'daily',employer_reply:'employer_reply',client_reply:'client_reply',reminder:'reminder',crm:'crm',smoke:'technical'};
    const template=kind==='report'&&/kwork|фриланс/i.test(raw.slice(0,110))?'kwork_order':kind==='report'&&/недел/i.test(raw.slice(0,110))?'weekly':map[kind]||'technical';
    const urls=raw.match(/https:\/\/[^\s<>()"\]]+/g)||[];
    o={template,sections:[{text:raw}],links:urls.map(url=>({url:url.replace(/[.,;:]+$/,'')}))};
  }
  const template=Object.prototype.hasOwnProperty.call(DIANA2_TEMPLATES,o.template)?o.template:'technical';
  const states=Object.keys(DIANA2_STATUS);
  const row=(x)=>Array.isArray(x)&&x.length>=2?[dianaText_(x[0],110),dianaMetric_(x[1])]:null;
  let metrics=(Array.isArray(o.metrics)?o.metrics:[]).slice(0,8).map(row).filter(x=>x&&x[0]&&x[1]!=='');
  let sections=(Array.isArray(o.sections)?o.sections:[]).slice(0,8).filter(x=>x&&typeof x==='object').map(x=>({heading:dianaText_(x.heading,80),text:dianaText_(x.text,isJson?3150:3900)})).filter(s=>s.text);
  if(template==='crm'&&o.crm&&typeof o.crm==='object'){
    sections=Object.keys(DIANA2_CRM).map(k=>({heading:DIANA2_CRM[k],text:(Array.isArray(o.crm[k])?o.crm[k]:[]).slice(0,k==='top'?3:4).map(x=>{
      if(!x||!dianaText_(x.text,240))return '';
      return (states.includes(x.status)?DIANA2_STATUS[x.status]:DIANA2_STATUS.unknown)+' · '+dianaText_(x.text,240);
    }).filter(Boolean).join('\n')})).filter(s=>s.text);
  }
  let remaining=isJson?2400:3900;
  sections=sections.map(s=>{const t=dianaText_(s.text,Math.max(0,remaining));remaining-=Array.from(t).length+Array.from(s.heading).length;return {heading:s.heading,text:t};}).filter(s=>s.text);
  const seen=new Set(); const links=(Array.isArray(o.links)?o.links:[]).slice(0,20).map(x=>{
    const u=dianaLink_(typeof x==='string'?x:x&&x.url); if(!u||seen.has(u))return null;seen.add(u);
    const label=dianaText_(x.label,32);
    return {text:['Открыть вакансию','Открыть переписку','Открыть заказ','Посмотреть сопроводительное письмо','Подробнее'].includes(label)?label:dianaButtonLabel_(u),url:u};
  }).filter(Boolean).slice(0,3);
  const progress=o.progress&&Number.isFinite(o.progress.done)&&Number.isFinite(o.progress.total)&&o.progress.total>0&&o.progress.done>=0&&o.progress.done<=o.progress.total?{done:o.progress.done,total:o.progress.total,label:dianaText_(o.progress.label,50)}:null;
  const d={template,subtitle:dianaText_(o.subtitle,120),status:states.includes(o.status)?DIANA2_STATUS[o.status]:'',metrics,sections,details:dianaText_(o.details,Math.min(540,Math.max(0,remaining))),links,progress,chart:dianaChartData_(o.chart)};
  return d.sections.length||d.metrics.length||d.chart||d.details?d:null;
}
function dianaChartData_(q){
  if(!q||!Object.prototype.hasOwnProperty.call(DIANA2_CHARTS,q.metric)||!Array.isArray(q.points))return null;
  const [title,type,unit]=DIANA2_CHARTS[q.metric];
  const points=q.points.slice(0,12).filter(p=>Array.isArray(p)&&dianaText_(p[0],36)&&typeof p[1]==='number'&&Number.isFinite(p[1])&&(q.metric==='freelance_income'||p[1]>=0)&&(unit!=='%'||p[1]<=100)).map(p=>[dianaText_(p[0],36),p[1]]);
  const basis=dianaText_(q.basis,140);
  if(!basis||points.length<2||new Set(points.map(p=>p[0])).size!==points.length)return null;
  return {title,type,unit,points,basis};
}

function dianaRender_(d,rich) {
  const esc=dianaEscape_, line=s=>esc(s).replace(/\n/g,rich?'<br>':'\n');
  const [icon,title,defaultSection]=DIANA2_TEMPLATES[d.template];
  const a=[];
  a.push(rich?'<h2>'+esc(icon+' DIANA AI · '+title)+'</h2>':'<b>'+esc(icon+' DIANA AI · '+title)+'</b>');
  if(d.subtitle||d.status){const x=esc([d.subtitle,d.status].filter(Boolean).join(' · '));a.push(rich?'<p>'+x+'</p>':'<i>'+x+'</i>');}
  if(d.metrics.length){
    if(rich)a.push('<table compact bordered><tr><th>Показатель</th><th>Значение</th></tr>'+d.metrics.map(([k,v])=>'<tr><td>'+line(k)+'</td><td><b>'+line(v)+'</b></td></tr>').join('')+'</table>');
    else a.push(d.metrics.map(([k,v])=>'• '+line(k)+' · <b>'+line(v)+'</b>').join('\n'));
  }
  if(d.progress){const x=d.progress,n=Math.round(8*x.done/x.total);const val=esc((x.label||'Прогресс')+' '+x.done+'/'+x.total+'  '+'▰'.repeat(n)+'▱'.repeat(8-n));a.push(rich?'<p>'+val+'</p>':val);}
  if(d.sections.length&&(d.metrics.length||d.sections.length>1))a.push(rich?'<hr/>':'────────');
  d.sections.forEach((s,i)=>{const h=s.heading||(d.sections.length===1&&s.text.length<220?defaultSection:'');a.push(rich?(h?'<h3>'+esc(h)+'</h3>':'')+'<p>'+line(s.text)+'</p>':(h?'<b>'+esc(h)+'</b>\n':'')+line(s.text));});
  if(d.details)a.push(rich?'<details><summary>Подробности</summary><p>'+line(d.details)+'</p></details>':'<blockquote expandable>Подробности\n'+line(d.details)+'</blockquote>');
  return a.join(rich?'':'\n\n');
}

function dianaRichPayload_(c,d,mid,quiet){
  const x={chat_id:c.chat,rich_message:{html:dianaRender_(d,true)}};
  if(mid)x.message_id=Number(mid);else x.disable_notification=quiet;
  if(d.links.length)x.reply_markup={inline_keyboard:d.links.map(b=>[b])};
  return x;
}
function dianaHtmlPayload_(c,d,mid,quiet){
  const x=body_(c,dianaRender_(d,false),mid?undefined:quiet);x.parse_mode='HTML';
  if(mid)x.message_id=Number(mid);
  if(d.links.length)x.reply_markup={inline_keyboard:d.links.map(b=>[b])};
  return x;
}
function dianaFallback_(r){return r&&r.kind==='reject'&&[400,404,415].includes(r.code);}
function dianaChartBlob_(q){
  const t=Charts.newDataTable().addColumn(Charts.ColumnType.STRING,'Период').addColumn(Charts.ColumnType.NUMBER,q.unit);
  q.points.forEach(p=>t.addRow(p));
  const chart=(q.type==='line'?Charts.newLineChart():Charts.newBarChart()).setDataTable(t.build()).setTitle(q.title).setDimensions(840,490).setColors(['#6057c8']).setLegendPosition(Charts.Position.NONE).build();
  return chart.getAs('image/png').setName('diana-chart.png');
}
function dianaPhoto_(c,d,quiet){
  let blob;try{blob=dianaChartBlob_(d.chart);}catch(_){return {kind:'local_chart_error'};}
  try{
    const q=d.chart,caption='<b>DIANA AI · '+dianaEscape_(q.title)+'</b>\n'+dianaEscape_(q.basis);
    const payload={chat_id:c.chat,photo:blob,caption,parse_mode:'HTML',disable_notification:quiet?'true':'false'};
    if(d.links.length)payload.reply_markup=JSON.stringify({inline_keyboard:d.links.map(b=>[b])});
    const response=UrlFetchApp.fetch('https://api.telegram.org/bot'+c.token+'/sendPhoto',{method:'post',payload,muteHttpExceptions:true,followRedirects:false});
    const code=response.getResponseCode();let j;
    try {j=JSON.parse(response.getContentText());}catch(_){return {kind:'unknown',code};}
    if(code===200&&j.ok===true)return {kind:'ok',data:j.result,format:'PNG'};
    if(code===429)return {kind:'rate',code,seconds:Number(j.parameters&&j.parameters.retry_after)||300};
    return {kind:code>=400&&code<500?'reject':'unknown',code};
  }catch(_){return {kind:'unknown'};}
}
function dianaSend_(c,d,mid,quiet,chartOnly,forceHtml){
  if(chartOnly&&d.chart&&!mid){const p=dianaPhoto_(c,d,quiet);if(!dianaFallback_(p)&&p.kind!=='local_chart_error')return p;
    const q=d.chart;d=Object.assign({},d,{metrics:[],sections:[{heading:q.title,text:q.points.map(x=>x[0]+': '+x[1]+' '+q.unit).join('\n')+'\n'+q.basis}],details:''});
    const h=api_(c,'sendMessage',dianaHtmlPayload_(c,d,null,quiet));h.format='HTML вместо PNG';return h;
  }
  if(!forceHtml){const a=api_(c,mid?'editMessageText':'sendRichMessage',dianaRichPayload_(c,d,mid,quiet));a.format='Rich';
  if(!dianaFallback_(a))return a;}
  const b=api_(c,mid?'editMessageText':'sendMessage',dianaHtmlPayload_(c,d,mid,quiet));b.format='HTML';return b;
}
function dianaDispatch_(c,kind,old,raw,p){
  const mid=kind==='crm'?old.message_id:null;
  if(p.getProperty('DIANA_FORMAT_V2')!=='1') {
    if(raw.startsWith(DIANA2_PREFIX))return {kind:'format_disabled',code:'format_disabled'};
    return api_(c,mid?'editMessageText':'sendMessage',old);
  }
  const d=dianaNormalize_(raw,kind);
  if(!d)return raw.startsWith(DIANA2_PREFIX)?{kind:'invalid_data',code:'invalid_data'}:api_(c,mid?'editMessageText':'sendMessage',old);
  return dianaSend_(c,d,mid,old.disable_notification===true,d.chart!==null&&kind==='report',['employer_reply','client_reply','reminder'].includes(kind));
}

// Manual smoke test. Private link removed in the public copy.
// Requires a separate test channel and the two technical Outbox records described in README.
function testDianaStudio(){
  return locked_(function(){
    const p=PropertiesService.getScriptProperties(), c=config_(p), liveId=p.getProperty('TELEGRAM_CRM_MESSAGE_ID');
    const before=ok_(api_(c,'getChat',{chat_id:c.chat}),'getChat');
    if(before.type!=='channel'||before.username||!before.pinned_message||String(before.pinned_message.message_id)!==liveId)throw Error('Рабочий закреп не подтверждён; проверку не запустили.');
    const preview={template:'daily',subtitle:'Тест оформления · не дневная статистика',metrics:[['Сквозной тест доставки','Подтверждён'],['Обновление закрепа','Подтверждено']],sections:[{heading:'Следующий шаг',text:'Проверь таблицу, разделитель и кнопку на телефоне. Рабочий закреп этим тестом не меняется.'}],details:'Тестовые сообщения не меняют задачи и расписание.',links:[{label:'Подробнее',url:'https://hh.ru/applicant/negotiations'}]};
    const d=dianaNormalize_(DIANA2_PREFIX+JSON.stringify(preview),'report');
    const report=dianaTestPost_(p,'DIANA2_TEST_REPORT',c,()=>dianaSend_(c,d,null,true,false));
    const later=Object.assign({},d,{subtitle:'Тест оформления · проверено редактирование'});
    const edit=dianaSend_(c,later,report.id,true,false);
    const editok=edit.kind==='same'||edit.kind==='ok'&&validMessage_(edit.data,c,report.id);
    if(!editok)throw Error('Не подтвердилось редактирование тестового сообщения ('+edit.kind+').');
    const rows=openQueue_(p,false).getRange(2,1,2,11).getDisplayValues();
    const a=rows.find(x=>x[0]==='smoke:bridge:2026-12-07'&&x[5]==='delivered'&&x[7]);
    const b=rows.find(x=>x[0]==='crm:initial:2026-12-07'&&x[5]==='delivered'&&String(x[7])===liveId);
    if(!a||!b)throw Error('Нет двух подтверждённых технических записей для тестового графика.');
    const cd=dianaNormalize_(DIANA2_PREFIX+JSON.stringify({template:'technical',chart:{metric:'technical',basis:'Две подтверждённые записи очереди: тест сообщения и обновление закрепа. Это не карьерная статистика.',points:[['Сообщение',1],['Обновление закрепа',1]]}}),'report');
    const photo=dianaTestPost_(p,'DIANA2_TEST_CHART',c,()=>dianaSend_(c,cd,null,true,true));
    const after=ok_(api_(c,'getChat',{chat_id:c.chat}),'getChat');
    if(!after.pinned_message||String(after.pinned_message.message_id)!==liveId)throw Error('Закреп изменился во время проверки.');
    p.setProperty('DIANA2_TEST_COMPLETE','1');
    console.log('DIANA TEST OK | отчёт: '+report.format+' #'+report.id+' | правка теста: '+edit.format+' | график: '+photo.format+' #'+photo.id+' | рабочий закреп без изменений #'+liveId);
  });
}
function dianaTestPost_(p,key,c,send){
  const saved=p.getProperty(key);
  if(saved==='pending')throw Error('Исход предыдущего теста неизвестен. Сначала сверить канал, не повторять вслепую.');
  if(saved)return JSON.parse(saved);
  p.setProperty(key,'pending');
  const r=send();
  if(r.kind==='ok'&&validMessage_(r.data,c)){
    const v={id:r.data.message_id,format:r.format}; if(r.format==='PNG'&&!(Array.isArray(r.data.photo)&&r.data.photo.length))v.format='изображение не подтверждено';
    p.setProperty(key,JSON.stringify(v));return v;
  }
  if(r.kind!=='unknown'&&r.kind!=='ok')p.deleteProperty(key);
  throw Error('Тест не подтверждён ('+r.kind+(r.code?', HTTP '+r.code:'')+').');
}
function enableDianaFormatting(){
  const p=PropertiesService.getScriptProperties();
  if(p.getProperty('DIANA2_TEST_COMPLETE')!=='1')throw Error('Сначала завершите testDianaStudio.');
  p.setProperty('DIANA_FORMAT_V2','1');
  console.log('DIANA FORMATTING ON');
}
function disableDianaFormatting(){PropertiesService.getScriptProperties().deleteProperty('DIANA_FORMAT_V2');}
