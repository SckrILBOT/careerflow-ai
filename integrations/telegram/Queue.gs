// Public copy of the Telegram delivery module. Configuration stays in Script Properties.
// TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.
const HEAD = ['event_id','kind','priority','not_before_utc','text','status','attempts','telegram_message_id','checked_at_utc','next_retry_utc','result'];
const TYPES = ['report','employer_reply','client_reply','reminder','crm','smoke'];
const QUEUE = 'Outbox';

// Manual setup; live delivery remains disabled until verified.
function setupTelegram() {
  return locked_(function () {
    const p = PropertiesService.getScriptProperties();
    const c = config_(p);
    const bot = ok_(api_(c,'getMe',{}),'getMe');
    const chat = ok_(api_(c,'getChat',{chat_id:c.chat}),'getChat');
    if (chat.type !== 'channel' || String(chat.id) !== c.chat || chat.username || (chat.active_usernames||[]).length) throw Error('Нужен закрытый канал без публичного имени.');
    const member = ok_(api_(c,'getChatMember',{chat_id:c.chat,user_id:bot.id}),'getChatMember');
    if (member.status !== 'administrator' || !member.can_post_messages || !member.can_edit_messages) throw Error('Боту нужны права публикации и редактирования в канале.');
    const sh = openQueue_(p,true);
    let mid = p.getProperty('TELEGRAM_CRM_MESSAGE_ID');
    if (mid && p.getProperty('TELEGRAM_CRM_CHAT_ID') !== c.chat) throw Error('Закреплённое сообщение относится к другому каналу.');
    if (!mid) {
      if (p.getProperty('DIANA_SMOKE_UNCERTAIN')) throw Error('Первый тест мог быть опубликован. Проверьте канал; скрипт не пошлёт дубликат.');
      p.setProperty('DIANA_SMOKE_UNCERTAIN','1');
      const sent = api_(c,'sendMessage', body_(c,'Диана · техническая проверка канала. Личных данных в сообщении нет.',true));
      if (sent.kind !== 'ok' && sent.kind !== 'unknown') p.deleteProperty('DIANA_SMOKE_UNCERTAIN');
      const m = ok_(sent,'sendMessage');
      if (!validMessage_(m,c)) throw Error('Ответ Telegram не подтвердил id сообщения в нужном канале.');
      mid = String(m.message_id);
      p.setProperties({TELEGRAM_CRM_MESSAGE_ID:mid,TELEGRAM_CRM_CHAT_ID:c.chat});
      p.deleteProperty('DIANA_SMOKE_UNCERTAIN');
    }
    if (p.getProperty('DIANA_SETUP_VERIFIED') !== '1') {
      if (ok_(api_(c,'pinChatMessage',{chat_id:c.chat,message_id:Number(mid),disable_notification:true}),'pinChatMessage') !== true) throw Error('Telegram не подтвердил закрепление.');
      const edited = api_(c,'editMessageText',Object.assign(body_(c,'Диана · техническая проверка пройдена. Здесь будет сводка CRM.'),{message_id:Number(mid)}));
      if (edited.kind !== 'same' && !validMessage_(ok_(edited,'editMessageText'),c,mid)) throw Error('Telegram не подтвердил правку нужного сообщения.');
      const after = ok_(api_(c,'getChat',{chat_id:c.chat}),'getChat');
      if (!after.pinned_message || String(after.pinned_message.message_id) !== mid) throw Error('Закреплённое тестовое сообщение не подтверждено.');
      p.setProperty('DIANA_SETUP_VERIFIED','1');
    }
    if (!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='drainTelegram')) ScriptApp.newTrigger('drainTelegram').timeBased().everyMinutes(5).create();
    console.log('Telegram test OK. Outbox: '+sh.getParent().getUrl());
  });
}

function enableLiveTelegram() {
  const p = PropertiesService.getScriptProperties();
  if(p.getProperty('DIANA_SETUP_VERIFIED') !== '1') throw Error('Сначала завершите setupTelegram.');
  p.setProperty('TELEGRAM_LIVE','1');
}
function pauseLiveTelegram() { PropertiesService.getScriptProperties().deleteProperty('TELEGRAM_LIVE'); }

function drainTelegram() {
  return locked_(function () {
    const p=PropertiesService.getScriptProperties();
    if (p.getProperty('DIANA_SETUP_VERIFIED') !== '1') return;
    const c=config_(p), live=p.getProperty('TELEGRAM_LIVE')==='1';
    const sh=openQueue_(p,false), count=sh.getLastRow()-1;
    if (count<1) return;
    const rows=sh.getRange(2,1,count,HEAD.length).getDisplayValues().map((v,i)=>({v,row:i+2}));
    const first=new Map();
    rows.forEach(r=>{const key=r.v[0].trim();if(key&&!first.has(key)) first.set(key,r.row);});
    const now=Date.now();
    const due=rows.filter(r=>{
      const v=r.v;
      if (v[1]!=='smoke'&&!live) return false;
      if (v[5]==='sending') return true;
      if (!['ready','retry'].includes(v[5])) return false;
      return invalidOrDue_(v[3],now) && invalidOrDue_(v[9],now);
    }).sort((a,b)=>(rank_(a.v[2])-rank_(b.v[2]))||(a.row-b.row));
    const lastCrm=rows.reduce((max,r)=>r.v[1]==='crm'&&['ready','retry','sending','delivered'].includes(r.v[5])&&validDate_(r.v[3])&&invalidOrDue_(r.v[3],now)&&r.v[4].trim()&&Array.from(r.v[4]).length<=3900&&first.get(r.v[0].trim())===r.row?Math.max(max,r.row):max,0);
    let sent=0;
    for (const r of due) {
      if (sent>=12) break;
      const v=r.v, key=v[0].trim(), type=v[1];
      const tries=Number(v[6])||0;
      if (!key || !TYPES.includes(type) || !v[4].trim() || Array.from(v[4]).length>3900 || !validDate_(v[3]) || !validDate_(v[9])) { state_(sh,r.row,'error',tries,'','','Некорректная запись'); continue; }
      if (first.get(key)!==r.row) { state_(sh,r.row,'duplicate',tries,'','','Повтор event_id'); continue; }
      if (type==='crm' && r.row!==lastCrm) { state_(sh,r.row,'superseded',tries,'','','Есть более свежая сводка'); continue; }
      if (v[5]==='sending' && type!=='crm') { state_(sh,r.row,'uncertain',tries,'','','Прошлый запуск прервался; вручную сверить канал'); continue; }
      if(tries>=5) { state_(sh,r.row,'error',tries,'','','Лимит попыток'); continue; }
      const mid=p.getProperty('TELEGRAM_CRM_MESSAGE_ID');
      if(type==='crm'&&(!mid||p.getProperty('TELEGRAM_CRM_CHAT_ID')!==c.chat)) { state_(sh,r.row,'error',tries,'','','Не подтверждён закреплённый пост'); continue; }
      const quiet=type==='report'||type==='crm'||type==='smoke';
      const payload=body_(c,v[4],type==='crm'?undefined:quiet);
      if (type==='crm') payload.message_id=Number(mid);
      state_(sh,r.row,'sending',tries+1,'','','Начата отправка');
      SpreadsheetApp.flush();
      const response=dianaDispatch_(c,type,payload,v[4],p);
      ++sent;
      if ((type==='crm'&&response.kind==='same') || (response.kind==='ok'&&validMessage_(response.data,c,type==='crm'?mid:null))) {
        state_(sh,r.row,'delivered',tries+1,type==='crm'?mid:response.data.message_id,'','Telegram подтвердил'+(response.format?' · '+response.format:''));
      } else if (response.kind==='rate' || (type==='crm'&&response.kind==='unknown')) {
        const delay=response.kind==='rate'?Math.max(60,response.seconds):300;
        state_(sh,r.row,'retry',tries+1,'',new Date(Date.now()+delay*1000).toISOString(),'Отложено: '+response.kind);
        if(response.kind==='rate') break;
      } else if (response.kind==='unknown'||response.kind==='ok') {
        state_(sh,r.row,'uncertain',tries+1,'','','Не подтверждено; не повторять без сверки канала');
      } else state_(sh,r.row,'error',tries+1,'','','Telegram отклонил запрос: HTTP '+response.code);
      SpreadsheetApp.flush();
    }
  });
}

function openQueue_(p,create) {
  const id=p.getProperty('TELEGRAM_OUTBOX_ID');
  if (id) {
    const sh=SpreadsheetApp.openById(id).getSheetByName(QUEUE);
    if(!sh||sh.getRange(1,1,1,HEAD.length).getDisplayValues()[0].join('|')!==HEAD.join('|')) throw Error('Заголовки очереди не совпадают со схемой.');
    return sh;
  }
  if(!create) throw Error('Очередь не настроена.');
  const book=SpreadsheetApp.create('Диана · очередь Telegram');
  book.setSpreadsheetTimeZone('Etc/UTC');
  const sh=book.getSheets()[0].setName(QUEUE);
  sh.getRange('A:K').setNumberFormat('@');
  sh.getRange(1,1,1,HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#e4edf5');
  sh.setFrozenRows(1);
  sh.setColumnWidth(1,210); sh.setColumnWidth(5,430); sh.setColumnWidth(11,280);
  p.setProperty('TELEGRAM_OUTBOX_ID',book.getId());
  return sh;
}
function locked_(fn) { const l=LockService.getScriptLock(); if(!l.tryLock(5000)) return; try{return fn();}finally{SpreadsheetApp.flush();l.releaseLock();} }
function config_(p) {
  const token=(p.getProperty('TELEGRAM_BOT_TOKEN')||'').trim(),chat=(p.getProperty('TELEGRAM_CHAT_ID')||'').trim();
  if(!/^\d{5,}:[\w-]{25,}$/.test(token)||!/^\-100\d+$/.test(chat)) throw Error('Проверьте TELEGRAM_BOT_TOKEN и отрицательный TELEGRAM_CHAT_ID в свойствах проекта.');
  return {token,chat};
}
function body_(c,text,quiet){const x={chat_id:c.chat,text,link_preview_options:{is_disabled:true}};if(quiet!==undefined)x.disable_notification=quiet;return x;}
function validMessage_(m,c,mid){return !!m&&Number.isInteger(m.message_id)&&String(m.chat&&m.chat.id)===c.chat&&(!mid||String(m.message_id)===String(mid));}
function validDate_(x){return !x||(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(x)&&Number.isFinite(Date.parse(x)));}
function invalidOrDue_(x,now){return !validDate_(x)||!x||Date.parse(x)<=now;}
function rank_(x){return x==='urgent'?0:x==='normal'?1:2;}
function state_(sh,i,s,n,mid,next,result){sh.getRange(i,6,1,6).setValues([[s,String(n),String(mid),new Date().toISOString(),next,result]]);}
function ok_(r,action){if(r.kind!=='ok')throw Error('Не выполнено: '+action+' ('+r.kind+(r.code?', HTTP '+r.code:'')+').');return r.data;}
function api_(c,method,payload) {
  try {
    const r=UrlFetchApp.fetch('https://api.telegram.org/bot'+c.token+'/'+method,{method:'post',contentType:'application/json',payload:JSON.stringify(payload),muteHttpExceptions:true,followRedirects:false});
    const code=r.getResponseCode();
    if (code>=500||code<200||code>=300&&code<400) return {kind:'unknown',code};
    let json; try{json=JSON.parse(r.getContentText());}catch(_){return {kind:'unknown',code};}
    if (code===200&&json.ok===true) return {kind:'ok',data:json.result};
    if (code===429) return {kind:'rate',code,seconds:Number(json.parameters&&json.parameters.retry_after)||300};
    if (code===400&&method==='editMessageText'&&/message is not modified/i.test(String(json.description))) return {kind:'same',code};
    return {kind:'reject',code};
  } catch(_) { return {kind:'unknown'}; }
}
