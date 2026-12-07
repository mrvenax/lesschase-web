(function(){
  'use strict';
  var $=function(s,r){return (r||document).querySelector(s)};
  var $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};

  /* header border */
  var hdr=$('#top');
  function onScroll(){hdr.classList.toggle('scrolled',window.scrollY>8)}
  window.addEventListener('scroll',onScroll,{passive:true});onScroll();

  /* mobile menu */
  var mb=$('#menu-btn'),mn=$('#site-nav');
  if(mb&&mn){mb.addEventListener('click',function(){var o=mn.classList.toggle('open');mb.setAttribute('aria-expanded',o?'true':'false')});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&mn.classList.contains('open')){mn.classList.remove('open');mb.setAttribute('aria-expanded','false');mb.focus()}})}

  /* reveal on scroll */
  var rv=$$('.rv');
  if('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('on');io.unobserve(e.target)}})},{rootMargin:'0px 0px -8% 0px',threshold:.08});
    rv.forEach(function(el){io.observe(el)});
  } else rv.forEach(function(el){el.classList.add('on')});

  /* promo video: autoplay muted only on larger screens, never on phones or with data saver */
  var vid=$('#promo'),vbtn=$('#promo-play');
  if(vid){
    vid.controls=false;
    var showBtn=function(){vbtn.hidden=!vid.paused};
    vid.addEventListener('play',showBtn);vid.addEventListener('pause',showBtn);
    vid.addEventListener('click',function(){if(!vid.controls)vid.controls=true});
    vbtn.addEventListener('click',function(){vid.controls=true;vid.preload='auto';var pr=vid.play();if(pr&&pr.catch)pr.catch(function(){})});
    var saveData=navigator.connection&&navigator.connection.saveData;
    var big=matchMedia('(min-width: 761px)').matches;
    var calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(big&&!calm&&!saveData&&'IntersectionObserver' in window){
      var vio=new IntersectionObserver(function(es){es.forEach(function(e){
        if(e.isIntersecting){vid.preload='auto';var pr=vid.play();if(pr&&pr.catch)pr.catch(function(){})}
        else if(!vid.controls){vid.pause()}
      })},{threshold:.4});
      vio.observe(vid);
    }
  }

  /* calculator */
  if(document.getElementById('r1')){
  var r1=$('#r1'),r2=$('#r2'),r3=$('#r3');
  function fmtH(m){m=Math.round(m);if(m<60)return m+' min';var h=m/60;return (h<10?(Math.round(h*10)/10):Math.round(h)).toString().replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+' h'}
  function calc(){
    var n=+r1.value,m=+r2.value,p=r3?+r3.value:80,t=n*m,save=t*p/100;
    $('#o1').textContent=n;$('#o2').textContent=m+' min';
    if(r3){$('#o5').textContent=p+' %';$('#o4t').textContent='odhad ušetreného času mesačne pri úspore '+p+'\u00a0%';$('#o6').textContent=fmtH(save*12)}
    $('#o3').textContent=fmtH(t);$('#o4').textContent=fmtH(save);
    [r1,r2,r3].forEach(function(r){if(!r)return;var q=(r.value-r.min)/(r.max-r.min)*100;r.style.background='linear-gradient(90deg,var(--teal) '+q+'%,var(--line) '+q+'%)'});
  }
  [r1,r2,r3].forEach(function(r){if(r)r.addEventListener('input',calc)});calc();
  }

  /* copy e-mail */
  $$('[data-copy]').forEach(function(b){b.addEventListener('click',function(){
    var v=b.getAttribute('data-copy'),done=function(){var o=b.textContent;b.textContent='Skopírované';setTimeout(function(){b.textContent=o},1800)};
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(v).then(done,function(){});
  })});

  /* ---------- interactive app demo ---------- */
  if(document.getElementById('app')){
  var ST=['chýba','prijatý','skontrolovaný','vrátený'];
  var DATA={
    uct:{firm:'Účtovná kancelária Príklad',caseLabel:'Klient a obdobie',today:'12.12.2026',sign:'S pozdravom\nÚčtovná kancelária Príklad',
      subject:'Podklady k spracovaniu účtovníctva – {pripad}',
      docs:['Prijaté faktúry','Vydané faktúry','Bankový výpis'],
      cases:[
        {t:'Pekáreň Klások – 10/2026',k:'Pekáreň Klások s. r. o.',e:'uctovnictvo@pekaren-klasok.sk',p:'Mgr. Hudáková',due:'15.11.2026',s:[2,0,0]},
        {t:'Kvetinárstvo Ruža – 11/2026',k:'Kvetinárstvo Ruža s. r. o.',e:'jana.kovacova@ruza-kvety.sk',p:'Mgr. Hudáková',due:'15.12.2026',s:[2,2,0]},
        {t:'Stolárstvo Hobľa – 11/2026',k:'Stolárstvo Hobľa',e:'hobla@stolarstvo-hobla.sk',p:'Ing. Baran',due:'15.12.2026',s:[2,3,2],ret:{1:'nečitateľný sken, chýbajú strany 2 a 3'}},
        {t:'Kaviareň Zrnko – 11/2026',k:'Kaviareň Zrnko',e:'',p:'Ing. Baran',due:'15.12.2026',s:[0,2,0]},
        {t:'Autoservis Mráz – 11/2026',k:'Autoservis Mráz s. r. o.',e:'mraz@autoservis-mraz.sk',p:'Mgr. Hudáková',due:'15.12.2026',s:[1,1,2]},
        {t:'Nový klient – 11/2026',k:'',e:'',p:'',due:'15.12.2026',s:[0,0,0]},
        {t:'Elektro Volt – 11/2026',k:'Elektro Volt s. r. o.',e:'volt@elektro-volt.sk',p:'Ing. Baran',due:'15.12.2026',s:[2,2,2]}
      ]},
    srv:{firm:'Servis Príklad s. r. o.',caseLabel:'Zákazka',today:'12.12.2026',sign:'S pozdravom\nServis Príklad s. r. o.',
      subject:'Podklady k prípadu {pripad}',
      docs:['Revízna správa','Odovzdávací protokol'],
      cases:[
        {t:'Servis ventilácie',k:'Iota výroba',e:'udrzba@iota-vyroba.sk',p:'Peter Hrnčiar',due:'05.12.2026',s:[0,0]},
        {t:'Montáž osvetlenia',k:'Alfa servis',e:'objednavky@alfa-servis.sk',p:'Marek Lipa',due:'10.12.2026',s:[2,0]},
        {t:'Oprava zásuviek',k:'Epsilon dielňa',e:'dielna@epsilon.sk',p:'',due:'14.12.2026',s:[0,0]},
        {t:'Kontrola okruhov',k:'Theta kancelárie',e:'recepcia@theta-kancelarie.sk',p:'Peter Hrnčiar',due:'18.12.2026',s:[1,0]},
        {t:'Revízia kotolne',k:'Beta montáž',e:'beta@beta-montaz.sk',p:'Marek Lipa',due:'30.12.2026',s:[2,2],valid:{0:'20.12.2026'}},
        {t:'Montáž kamery',k:'',e:'',p:'Marek Lipa',due:'22.12.2026',s:[0,0]},
        {t:'Výmena rozvádzača',k:'Gama byty',e:'spravca@gama-byty.sk',p:'Peter Hrnčiar',due:'20.11.2026',s:[2,2]}
      ]}
  };
  var tplKey='uct',state=null,view='prehlad',openIdx=null,drafts=[];
  function clone(o){return JSON.parse(JSON.stringify(o))}
  function parse(d){var p=d.split('.');return new Date(+p[2],+p[1]-1,+p[0])}
  function days(a,b){return Math.round((parse(a)-parse(b))/864e5)}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}

  function evalCase(c,T){
    var missing=[],review=[],reasons=[];
    c.s.forEach(function(st,i){if(st===0||st===3)missing.push(i);else if(st===1)review.push(i)});
    var late=missing.length&&days(T.today,c.due)>0;
    if(late)reasons.push({k:'red',m:'Po termíne'});
    if(!c.k)reasons.push({k:'amber',m:tplKey==='uct'?'Chýba klient':'Chýba klient'});
    if(tplKey==='srv'&&!c.p)reasons.push({k:'amber',m:'Chýba zodpovedný'});
    if(missing.length)reasons.push({k:'blue',m:'Chýba podklad: '+missing.map(function(i){return T.docs[i]}).join(', ')});
    if(review.length)reasons.push({k:'',m:'Čaká na kontrolu: '+review.map(function(i){return T.docs[i]}).join(', ')});
    if(c.valid){Object.keys(c.valid).forEach(function(i){var dl=days(c.valid[i],T.today);if(dl<=30)reasons.push({k:'amber',m:'Platnosť: '+T.docs[i]+' do '+c.valid[i]})})}
    var remind=missing.length>0&&days(c.due,T.today)<=7;
    return {missing:missing,review:review,reasons:reasons,late:late,field:(!c.k||(tplKey==='srv'&&!c.p)),remind:remind};
  }

  function bump(id,val){var el=$(id);if(el.textContent!==String(val)){el.textContent=val;el.classList.add('bump');setTimeout(function(){el.classList.remove('bump')},250)}}

  function render(flashIdx){
    var T=state;
    $('#firm').textContent=T.firm;$('#today').textContent=T.today;$('#th-case').textContent=T.caseLabel==='Zákazka'?'Zákazka':'Prípad';
    var k1=0,k2=0,k3=0,k4=0,k4n=0,k5=0,html='';
    T.cases.forEach(function(c,i){
      var r=evalCase(c,T);c._r=r;
      if(r.late)k1++;if(r.field)k2++;k3+=r.missing.length;if(r.remind){k4++;if(!c.e)k4n++}
      if(!r.reasons.length)return;k5++;
      html+='<tr data-i="'+i+'"'+(flashIdx===i?' class="flash"':'')+' tabindex="0"><td class="c-case">'+esc(c.t)+'</td><td class="c-contact">'+(c.k?esc(c.k):'—')+'</td><td class="c-date'+(r.late?' late':'')+'">'+c.due+'</td><td class="reason">'+r.reasons.map(function(x){return '<span class="r-'+x.k+'">'+esc(x.m)+'</span>'}).join(' · ')+'</td></tr>';
    });
    if(!k5)html='<tr><td colspan="4" class="empty"><b>Všetko je vybavené</b>Žiadny prípad nečaká na riešenie.</td></tr>';
    $('#rows').innerHTML=html;
    bump('#k1',k1);bump('#k2',k2);bump('#k3',k3);bump('#k4',k4);bump('#k5',k5);
    $('#k4n').textContent=k4n?'z toho bez e-mailu: '+k4n:'';
    $('#prep').disabled=!k4;
    var b=$('.side .badge'),mc=$('.mcount');
    if(drafts.length){b.hidden=false;b.textContent=drafts.length;mc.textContent='('+drafts.length+')'}else{b.hidden=true;mc.textContent=''}
    if(openIdx!==null)renderDrawer();
  }

  function renderDrawer(){
    var T=state,c=T.cases[openIdx],r=evalCase(c,T);
    $('#d-title').textContent=c.t;
    $('#d-sub').textContent=(c.k||'Klient nevyplnený')+' · termín '+c.due;
    var h='<div class="meta"><div><span>Klient</span><span>'+(c.k?esc(c.k):'<span class="r-amber">doplniť</span>')+'</span></div><div><span>E-mail</span><span>'+(c.e?esc(c.e):'<span class="r-amber">chýba</span>')+'</span></div><div><span>Zodpovedný</span><span>'+(c.p?esc(c.p):'<span class="r-amber">doplniť</span>')+'</span></div></div>';
    T.docs.forEach(function(d,i){
      var st=c.s[i],note='';
      if(st===3&&c.ret&&c.ret[i])note='<p>Dôvod vrátenia: '+esc(c.ret[i])+'</p>';
      if(c.valid&&c.valid[i])note+='<p>Platná do '+c.valid[i]+'</p>';
      var acts='';
      if(st===0||st===3)acts='<button type="button" class="pbtn" data-act="1" data-d="'+i+'">Prijať</button>';
      else if(st===1)acts='<button type="button" class="pbtn" data-act="2" data-d="'+i+'">Skontrolovať</button><button type="button" class="sbtn" data-act="3" data-d="'+i+'">Vrátiť</button>';
      else acts='<button type="button" class="sbtn" data-act="0" data-d="'+i+'">Označiť ako chýbajúci</button>';
      h+='<div class="doc"><div class="doc-top"><b>'+esc(d)+'</b><span class="pill s'+st+'">'+ST[st]+'</span></div>'+note+'<div class="acts">'+acts+'</div></div>';
    });
    $('#d-body').innerHTML=h;
  }

  function openDrawer(i){openIdx=i;renderDrawer();var d=$('#drawer');d.classList.add('open');d.setAttribute('aria-hidden','false');setTimeout(function(){$('#d-close').focus({preventScroll:true})},50)}
  function closeDrawer(){var i=openIdx;openIdx=null;var d=$('#drawer');d.classList.remove('open');d.setAttribute('aria-hidden','true');var row=$('#rows tr[data-i="'+i+'"]');if(row)row.focus({preventScroll:true})}

  var tt;
  function toast(m){var t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(tt);tt=setTimeout(function(){t.classList.remove('show')},2600)}

  function setView(v){
    view=v;$('#v-prehlad').hidden=v!=='prehlad';$('#v-pripomienky').hidden=v!=='pripomienky';
    $$('[data-view]').forEach(function(b){if(b.getAttribute('data-view')===v)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
    $$('.side [data-soon]').forEach(function(b){b.removeAttribute('aria-current')});
    if(v==='pripomienky')renderRems();
  }

  function buildDraft(i){
    var T=state,c=T.cases[i],r=evalCase(c,T);
    var lines=r.missing.map(function(d){var l='• '+T.docs[d];if(c.s[d]===3&&c.ret&&c.ret[d])l+=' (dôvod vrátenia: '+c.ret[d]+')';return l});
    return {i:i,to:c.e,subj:T.subject.replace('{pripad}',c.t),body:'Dobrý deň,\n\nprosíme o doplnenie podkladov k prípadu '+c.t+':\n'+lines.join('\n')+'\n\nTermín: '+c.due+'\n\n'+T.sign,sent:false};
  }

  function renderRems(){
    var h='';
    if(!drafts.length)h='<div class="panel empty"><b>Zatiaľ žiadne koncepty</b>V Prehľade kliknite na „Pripraviť pripomienky“.</div>';
    drafts.forEach(function(d,n){
      var c=state.cases[d.i];
      h+='<div class="rem"><div class="rem-h"><b>'+esc(c.t)+'</b><span class="pill '+(d.sent?'s2':'s1')+'">'+(d.sent?'otvorený v e-maile':'koncept')+'</span></div>'+
        '<div class="rem-f"><span>Komu</span><span'+(d.to?'':' class="warn"')+'>'+(d.to?esc(d.to):'Doplňte platnú e-mailovú adresu adresáta.')+'</span><span>Predmet</span><span>'+esc(d.subj)+'</span></div>'+
        '<pre>'+esc(d.body)+'</pre><div class="rem-a"><button type="button" class="pbtn" data-send="'+n+'"'+(d.to&&!d.sent?'':' disabled')+'>Otvoriť v e-maile</button></div></div>';
    });
    $('#rems').innerHTML=h;
    $('#remcount').textContent=drafts.length?(drafts.length+(drafts.length===1?' koncept':drafts.length<5?' koncepty':' konceptov')):'';
  }

  function load(k){
    tplKey=k;state=clone(DATA[k]);drafts=[];openIdx=null;$('#toast').classList.remove('show');
    var d=$('#drawer');d.classList.remove('open');d.setAttribute('aria-hidden','true');
    $$('.seg button').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-tpl')===k?'true':'false')});
    setView('prehlad');render();
  }

  $$('.seg button').forEach(function(b){b.addEventListener('click',function(){load(b.getAttribute('data-tpl'))})});
  $('#reset').addEventListener('click',function(){load(tplKey);toast('Ukážka je obnovená.')});
  $('#rows').addEventListener('click',function(e){var tr=e.target.closest('tr[data-i]');if(tr)openDrawer(+tr.getAttribute('data-i'))});
  $('#rows').addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){var tr=e.target.closest('tr[data-i]');if(tr){e.preventDefault();openDrawer(+tr.getAttribute('data-i'))}}});
  $('#d-close').addEventListener('click',closeDrawer);
  $('#app').addEventListener('keydown',function(e){if(e.key==='Escape'&&openIdx!==null)closeDrawer()});
  $('#d-body').addEventListener('click',function(e){
    var b=e.target.closest('[data-act]');if(!b)return;
    var c=state.cases[openIdx],d=+b.getAttribute('data-d'),a=+b.getAttribute('data-act');
    if(a===3){c.ret=c.ret||{};c.ret[d]='neúplný doklad'}
    c.s[d]=a;
    var msg={1:'Podklad je prijatý a zapísaný do histórie.',2:'Podklad je skontrolovaný.',3:'Podklad je vrátený. Dôvod pôjde do pripomienky.',0:'Podklad je znova medzi chýbajúcimi.'}[a];
    var i=openIdx;render(i);toast(msg);
    if(!evalCase(c,state).reasons.length){setTimeout(function(){if(openIdx===i){closeDrawer();toast('Prípad je vybavený a zmizol zo zoznamu.')}},700)}
  });
  $('#prep').addEventListener('click',function(){
    drafts=[];state.cases.forEach(function(c,i){if(evalCase(c,state).remind)drafts.push(buildDraft(i))});
    render();setView('pripomienky');toast('Pripravené koncepty: '+drafts.length+'. Skontrolujte ich pred odoslaním.');
  });
  $('#rems').addEventListener('click',function(e){
    var b=e.target.closest('[data-send]');if(!b||b.disabled)return;
    drafts[+b.getAttribute('data-send')].sent=true;renderRems();
    toast('V aplikácii sa teraz otvorí koncept vo vašom e-mailovom programe.');
  });
  $$('[data-view]').forEach(function(b){b.addEventListener('click',function(){setView(b.getAttribute('data-view'))})});
  $$('[data-soon]').forEach(function(b){b.addEventListener('click',function(){toast('V ukážke na webe sú dostupné Prehľad a Pripomienky.')})});

  load('uct');
  }
})();
