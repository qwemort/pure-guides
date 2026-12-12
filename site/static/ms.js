// mutespoilers: вкладки соцсетей, очередь слов для X/Bluesky (галочки в localStorage), копирование строкой, ссылка на список.
(function(){
var copied=document.documentElement.getAttribute('data-copied')||'Copied';
function copy(t,b){if(!navigator.clipboard)return;navigator.clipboard.writeText(t).then(function(){if(!b)return;var o=b.textContent;b.textContent=copied;setTimeout(function(){b.textContent=o},1200)},function(){})}
// вкладки (клавиши влево/вправо)
// 12.12: на Android есть Firefox с нашим расширением — показываем кнопку только там
if(/Android/i.test(navigator.userAgent))document.querySelectorAll('.ms-ff-android').forEach(function(a){a.hidden=false});
document.querySelectorAll('.ms-tabs').forEach(function(bar){
  var tabs=[].slice.call(bar.querySelectorAll('[role=tab]'));
  function sel(t,focus){tabs.forEach(function(x){var on=x===t;x.setAttribute('aria-selected',on);x.tabIndex=on?0:-1;document.getElementById(x.getAttribute('aria-controls')).hidden=!on});if(focus)t.focus()}
  tabs.forEach(function(t,i){t.addEventListener('click',function(){sel(t)});t.addEventListener('keydown',function(e){var d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(d){e.preventDefault();sel(tabs[(i+d+tabs.length)%tabs.length],true)}})});
});
// якоря: ссылка #credits, #where, #faq и т.п. открывает нужную вкладку; на телефоне без якоря первой идёт вкладка «Слова» (её ставит и встроенный скрипт, чтобы не мигало)
function reveal(el){var p=el&&el.closest('[role=tabpanel][hidden]');while(p){var t=document.querySelector('[aria-controls="'+p.id+'"]');if(t)t.click();p=p.parentElement&&p.parentElement.closest('[role=tabpanel][hidden]')}}
function toHash(){if(!location.hash)return;var e;try{e=document.getElementById(decodeURIComponent(location.hash.slice(1)))}catch(x){return}if(e){reveal(e);e.scrollIntoView()}}
window.addEventListener('hashchange',toHash);toHash();
// «следующая серия»: пересчёт по часам человека (зеркало site/episodes.py state()); сервер дал версию по UTC, тут она уточняется
document.querySelectorAll('.ms-ep[data-ep]').forEach(function(box){
  var d;try{d=JSON.parse(box.getAttribute('data-ep'))}catch(e){return}
  var K=d.k,now=new Date(),H=36e5,D=864e5;
  var eps=d.e.map(function(x){return[x[0],new Date(x[1]*1000)]});
  function day(x){return x.getFullYear()*400+x.getMonth()*32+x.getDate()}
  function dd(a,b){return Math.round((new Date(a.getFullYear(),a.getMonth(),a.getDate())-new Date(b.getFullYear(),b.getMonth(),b.getDate()))/D)}
  function fmt(x){try{return new Intl.DateTimeFormat(d.l,x.getFullYear()!==now.getFullYear()?{day:'numeric',month:'short',year:'numeric'}:{day:'numeric',month:'short'}).format(x)}catch(e){return x.toDateString()}}
  function rel(x){var k=dd(x,now);return k<=0?K.ep_today:k===1?K.ep_tom:K.ep_days.replace('{d}',k)}
  function f(t,o){return t.replace('{n}',o.n).replace('{rel}',o.rel||'')}
  var aired=eps.filter(function(e){return e[1]<=now}),up=eps.filter(function(e){return e[1]>now});
  var last=aired[aired.length-1],nxt=up[0],v,sub;
  if(last&&!nxt){
    var drop=aired.filter(function(e){return day(e[1])===day(last[1])}),age=(now-last[1])/D;
    if(drop.length>=3&&age<=14&&(!d.t||drop.length>=d.t)){v=f(K.ep_all,{n:drop.length});sub=fmt(last[1])}
    else if(age<=3){v=f(K.ep_out,{n:last[0]});sub=fmt(last[1])}
    else if(d.t&&last[0]>=d.t){v=K.ep_done;sub=K.ep_done_s.replace('{d}',fmt(last[1]))}
    else{box.remove();return}
  }else if(nxt){
    var brk=last&&(nxt[1]-last[1])/D>10;
    if(last&&(day(last[1])===day(now)||(now-last[1])<20*H)){v=f(K.ep_out,{n:last[0]});sub=f(K.ep_next,{n:nxt[0],rel:rel(nxt[1])})}
    else if(!last&&(nxt[1]-now)/D>70){box.remove();return}
    else{v=f(d.t&&nxt[0]>=d.t?K.ep_fin:K.ep_n,{n:nxt[0]});sub=rel(nxt[1])+' · '+fmt(nxt[1])+(brk?' · '+K.ep_break:'')}
  }else{box.remove();return}
  box.querySelector('.ms-vv').textContent=v;box.querySelector('.ms-vs').textContent=sub;
});
// неделя: если 7 дней не влезают — прокрутка и стрелки ←/→, слова не переносятся; сегодня всегда в кадре (Антон 01.12: «лучше стрелочка»)
document.querySelectorAll('.wk1-row').forEach(function(w){
  var ol=w.querySelector('.wk1-days'),pv=w.querySelector('.wk1-prev'),nx=w.querySelector('.wk1-next');if(!ol||!nx||!pv)return;
  function upd(){var x=ol.scrollLeft,m=ol.scrollWidth-ol.clientWidth;pv.hidden=x<8;nx.hidden=m-x<8}
  pv.addEventListener('click',function(){ol.scrollBy({left:-ol.clientWidth*0.8})});
  nx.addEventListener('click',function(){ol.scrollBy({left:ol.clientWidth*0.8})});
  ol.addEventListener('scroll',upd,{passive:true});window.addEventListener('resize',upd);
  var now=ol.querySelector('.now');if(now&&now.offsetLeft+now.offsetWidth>ol.clientWidth)ol.scrollLeft=now.offsetLeft-8;
  upd();
  // вкладка могла быть скрыта при загрузке (телефон): пересчитать, когда её откроют
  document.querySelectorAll('[role=tab]').forEach(function(t){t.addEventListener('click',function(){setTimeout(upd,0)})});
});
// очередь: тап копирует слово и ставит галочку
document.querySelectorAll('.ms-queue').forEach(function(q){
  var key=q.getAttribute('data-key'),chips=[].slice.call(q.querySelectorAll('.chip.q')),cnt=q.querySelector('.ms-count'),tpl=q.getAttribute('data-done');
  var done={};try{done=JSON.parse(localStorage.getItem(key)||'{}')}catch(e){}
  function draw(){var k=0;chips.forEach(function(c){var on=!!done[c.textContent];c.setAttribute('aria-pressed',on);if(on)k++});cnt.textContent=tpl.replace('{k}',k).replace('{n}',chips.length)}
  function save(){try{localStorage.setItem(key,JSON.stringify(done))}catch(e){}}
  chips.forEach(function(c){c.addEventListener('click',function(e){e.stopPropagation();copy(c.textContent);done[c.textContent]=1;save();draw()})});
  q.querySelector('.ms-reset').addEventListener('click',function(){done={};save();draw()});
  draw();
});
document.querySelectorAll('.ms-copyline').forEach(function(b){b.addEventListener('click',function(e){e.stopPropagation();copy(b.getAttribute('data-text'),b)})});
document.querySelectorAll('.ms-share').forEach(function(b){b.addEventListener('click',function(){copy(location.origin+location.pathname+'#mute-words',b)})});
})();
