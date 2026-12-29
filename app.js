(function(){
  'use strict';
  var $=function(s,r){return (r||document).querySelector(s)};
  var $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};

  var hdr=$('#top');
  function onScroll(){hdr.classList.toggle('scrolled',window.scrollY>8)}
  window.addEventListener('scroll',onScroll,{passive:true});onScroll();

  var mb=$('#menu-btn'),mn=$('#site-nav');
  function closeMenu(){mn.classList.remove('open');mb.setAttribute('aria-expanded','false')}
  mb.addEventListener('click',function(){var o=mn.classList.toggle('open');mb.setAttribute('aria-expanded',o?'true':'false')});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&mn.classList.contains('open')){closeMenu();mb.focus()}});

  /* kopírovanie e-mailu */
  $$('[data-copy]').forEach(function(b){b.addEventListener('click',function(){
    if(!navigator.clipboard)return;
    navigator.clipboard.writeText(b.getAttribute('data-copy')).then(function(){b.textContent='Skopírované';setTimeout(function(){b.textContent='Kopírovať'},1800)},function(){});
  })});

  /* výpočet času */
  if($('#r1')){
    var r1=$('#r1'),r2=$('#r2'),r3=$('#r3');
    var fmtH=function(m){m=Math.round(m);if(m<60)return m+' min';var h=m/60;return (h<10?(Math.round(h*10)/10):Math.round(h)).toString().replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+' h'};
    var calc=function(){
      var t=r1.value*r2.value,save=t*r3.value/100;
      $('#o1').textContent=r1.value;$('#o2').textContent=r2.value+' min';$('#o5').textContent=r3.value+' %';
      $('#o3').textContent=fmtH(t);$('#o4').textContent=fmtH(save);$('#o6').textContent=fmtH(save*12);
      [r1,r2,r3].forEach(function(r){var q=(r.value-r.min)/(r.max-r.min)*100;r.style.background='linear-gradient(90deg,var(--teal) '+q+'%,var(--line) '+q+'%)'});
    };
    [r1,r2,r3].forEach(function(r){r.addEventListener('input',calc)});calc();
  }

  /* ---------- ukážka rozhovoru: všetko beží v prehliadači, nič sa neodosiela ---------- */
  if(!$('#demo'))return;
  var MON=['január','február','marec','apríl','máj','jún','júl','august','september','október','november','december'];
  /* rovnaké pravidlo ako v aplikácii: do 20. dňa sa zbiera minulý mesiac, potom bežiaci */
  var now=new Date(),per=new Date(now.getFullYear(),now.getMonth()-(now.getDate()<=20?1:0),1),due=new Date(per.getFullYear(),per.getMonth()+1,15);
  var PER=MON[per.getMonth()]+' '+per.getFullYear();
  var DUE='15. '+(due.getMonth()+1)+'. '+due.getFullYear();
  var TYPES={pf:'prijaté faktúry',vf:'vydané faktúry',bv:'bankový výpis',pk:'pokladničné doklady'};
  var S,timer;
  function fresh(){return {
    clients:[
      {id:'lipa',re:/lip/,n:'Kvety Lipa',mail:'kvety.lipa@example.sk',d:{pf:1,vf:1,bv:1,pk:0}},
      {id:'dub',re:/\bdub/,n:'Autoservis Dub',mail:'autoservis.dub@example.sk',d:{pf:1,vf:1,bv:0}},
      {id:'javor',re:/javor/,n:'Stavby Javor',mail:'stavby.javor@example.sk',d:{pf:0,vf:1,bv:0}},
      {id:'klas',re:/klas/,n:'Pekáreň Klas',mail:'pekaren.klas@example.sk',d:{pf:1,vf:1,bv:1,pk:1}}
    ],asked:true,pick:false,rems:[],book:['Bločky z tankovania patria k pokladničným dokladom.']}}
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function norm(s){return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')}
  function miss(c){return Object.keys(c.d).filter(function(k){return c.d[k]===0})}
  function names(ks){return ks.map(function(k){return TYPES[k]}).join(', ')}
  function plural(n,a,b,c){return n+' '+(n===1?a:n<5?b:c)}

  var log=$('#d-log');
  function add(html,me){var d=document.createElement('div');d.className='m'+(me?' me':'');d.innerHTML=html;log.appendChild(d);log.scrollTop=log.scrollHeight;return d}
  function done(t){return '<span class="done">'+esc(t)+'</span>'}

  function status(){
    var bad=S.clients.filter(function(c){return miss(c).length});
    var h=bad.length?'Za '+PER+' chýbajú podklady '+(bad.length===1?'jednému klientovi':plural(bad.length,'','klientom','klientom'))+':<ul>'+bad.map(function(c){return '<li>'+c.n+': '+names(miss(c))+'</li>'}).join('')+'</ul>':'Za '+PER+' má každý klient odovzdaný každý druh podkladu.';
    return h+(S.asked?(bad.length?'':' ')+'Jeden doklad čaká na vaše rozhodnutie.':'');
  }
  function prepare(only){
    var made=0;
    S.clients.forEach(function(c){
      if(only&&c!==only)return;
      var m=miss(c);if(!m.length||S.rems.some(function(r){return r.c===c&&r.st!=='x'}))return;
      S.rems.push({c:c,st:'k',t:'Dobrý deň,\n\nna spracovanie účtovníctva za '+PER+' nám ešte chýba:\n'+m.map(function(k){return '– '+TYPES[k]}).join('\n')+'\n\nTermín je '+DUE+'. Doklady pošlite odpoveďou na tento e-mail.\n\nÚčtovná kancelária Príklad'});made++;
    });
    return made?'Urgencie sú pripravené. Pozrite si text a schváľte ich v časti Urgencie.'+done('Pripravené koncepty urgencií: '+made):'Novú urgenciu teraz netreba pripraviť nikomu.';
  }
  function reply(q){
    var n=norm(q),c=S.clients.filter(function(x){return x.re.test(n)})[0];
    var k=/vypis/.test(n)?'bv':/vydan/.test(n)?'vf':/prijat[ae]|faktur/.test(n)?'pf':/pokladn|bloc/.test(n)?'pk':null;
    if(/zapamat/.test(n)){
      var r=q.replace(/^\s*zapam[aä]taj(te)?\s*(si)?\s*[:,]?\s*/i,'').trim();
      if(r.length<5)return 'Napíšte mi celé pravidlo, uložím si ho do pracovnej príručky.';
      r=r.charAt(0).toUpperCase()+r.slice(1);S.book.push(r);
      return 'Pravidlo mám v pracovnej príručke.'+done('Zapamätané: '+r);
    }
    if(/netreba|nemaju|nema\b/.test(n)&&c&&k){
      if(!(k in c.d))return c.n+': '+TYPES[k]+' od tohto klienta nesledujem.';
      c.d[k]=2;drop(c);return 'Rozumiem. '+TYPES[k].charAt(0).toUpperCase()+TYPES[k].slice(1)+' za '+PER+' od klienta '+c.n+' nepotrebujeme, urgovať ich nebudem.'+done(c.n+': '+TYPES[k]+' – netreba');
    }
    if(/prinies|donies|odovzdal|poslal|pris(li|la|lo|iel)/.test(n)&&c&&k){
      if(!(k in c.d))return c.n+': '+TYPES[k]+' od tohto klienta nesledujem.';
      c.d[k]=1;drop(c);return 'Zapísal som to.'+done(c.n+': '+TYPES[k]+' – prijaté');
    }
    if(/priprav|urgenci|napis klient/.test(n))return prepare(c);
    if(/rozhodn|otazk|neist/.test(n))return S.asked?'Čaká jeden doklad: faktúra od odosielateľa, ktorého nepoznám. Priraďte ju, prosím, klientovi.':'Teraz od vás nepotrebujem nič.';
    if(c&&/chyb|stav|ako|co/.test(n)){var m=miss(c);return m.length?c.n+': za '+PER+' chýba '+names(m)+'.':c.n+': za '+PER+' prišiel každý druh podkladu.'}
    if(/chyb|stav|komu|kto|prehlad/.test(n))return status();
    return 'V tejto ukážke rozumiem len niekoľkým pokynom. Vyskúšajte niektorý z tých pod rozhovorom.';
  }
  /* zmenil sa zoznam chýbajúcich podkladov: neschválený koncept už neplatí */
  function drop(c){S.rems=S.rems.filter(function(r){return !(r.c===c&&r.st==='k')})}

  function draw(){
    var q='';
    if(S.asked)q='<div class="ask">Neviem, ktorému klientovi patrí doklad od majster.peter@example.sk („Faktúra za materiál“). Priraďte ho, prosím.'+
      (S.pick?'<label>'+'<select id="d-sel" aria-label="Klient"><option value="">Vyberte klienta</option>'+S.clients.map(function(c){return '<option value="'+c.id+'">'+c.n+'</option>'}).join('')+'</select></label>':
      '<div class="acts"><button type="button" class="sb pri" data-q="pick">Priradiť klientovi</button><button type="button" class="sb" data-q="no">Nie je to doklad</button></div>')+'</div>';
    $('#d-per').textContent='Podklady za '+PER;
    $('#d-ask').innerHTML=q||'<p class="none">Nič nečaká.</p>';
    $('#d-cl').innerHTML=S.clients.map(function(c){var m=miss(c);return '<div class="cl"><b>'+c.n+'</b><span class="'+(m.length?'bad':'ok')+'">'+(m.length?'chýba '+names(m):'prišlo všetko sledované')+'</span></div>'}).join('');
    $('#d-rem').innerHTML=S.rems.length?S.rems.map(function(r,i){return '<div class="rem"><details'+(r.st==='k'?' open':'')+'><summary>'+r.c.n+'</summary><pre>'+esc(r.t)+'</pre></details>'+
      (r.st==='k'?'<div class="acts"><button type="button" class="sb pri" data-r="'+i+'">Schváliť a odoslať</button><button type="button" class="sb" data-x="'+i+'">Neposielať</button></div>':done('Schválené. V ukážke sa nič neodosiela.'))+'</div>'}).join(''):'<p class="none">Zatiaľ žiadne. Napíšte „Priprav urgencie“.</p>';
    $('#d-book').innerHTML=S.book.map(function(b){return '<li>'+esc(b)+'</li>'}).join('');
  }
  function say(q){
    q=q.trim();if(!q||timer)return;
    add(esc(q),true);
    var t=add('<span class="typing"><i></i><i></i><i></i></span>');
    timer=setTimeout(function(){timer=null;t.innerHTML=reply(q);draw();log.scrollTop=log.scrollHeight},650);
  }
  function reset(){
    clearTimeout(timer);timer=null;S=fresh();log.innerHTML='';
    add('Dobrý deň, som LessChase a starám sa o podklady od vašich klientov. Napíšte mi, čo mám urobiť.');draw();
  }
  $('#d-form').addEventListener('submit',function(e){e.preventDefault();var i=$('#d-in');if(timer)return;say(i.value);i.value=''});
  $('#d-sugg').addEventListener('click',function(e){var b=e.target.closest('button');if(b)say(b.textContent)});
  $('#d-pane').addEventListener('click',function(e){
    var b=e.target.closest('button');if(!b)return;
    if(b.dataset.q==='pick'){S.pick=true;draw();$('#d-sel').focus();return}
    if(b.dataset.q==='no'){S.asked=false;add('Rozumiem, správu som odložil. Nie je to doklad.')}
    if(b.dataset.r){var r=S.rems[+b.dataset.r];r.st='s';add('Urgencia pre klienta '+r.c.n+' je schválená. V aplikácii by teraz odišla zo schránky kancelárie, v ukážke sa nič neodosiela.')}
    if(b.dataset.x)S.rems.splice(+b.dataset.x,1);
    draw();
  });
  $('#d-pane').addEventListener('change',function(e){
    if(e.target.id!=='d-sel'||!e.target.value)return;
    var c=S.clients.filter(function(x){return x.id===e.target.value})[0];
    S.asked=false;c.d.pf=1;drop(c);
    add('Ďakujem, doklad som zaradil. Adresu odosielateľa som si k nemu zapísal.'+done(c.n+': prijaté faktúry – prijaté'));draw();
  });
  $('#d-reset').addEventListener('click',reset);
  reset();
})();
