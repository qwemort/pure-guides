/* /extension/: проба на настоящем коде плашки расширения (ms-plate.js) и кнопка «отправить ссылку на компьютер». Ничего никуда не отправляет. */
(function(){
 'use strict';
 var P=window.SS_PLATE,feed=document.querySelector('.x-feed'),big=[];
 document.querySelectorAll('.x-send').forEach(function(a){a.addEventListener('click',function(e){
  if(!navigator.share)return;e.preventDefault();navigator.share({title:a.dataset.t,url:a.dataset.url}).catch(function(){})})});
 if(!P||!feed)return;
 document.querySelectorAll('.x-mute').forEach(function(b){var r=b.attachShadow({mode:'open'}),s=P.mute(b.dataset.mood);s.style.cssText='display:block;width:100%;height:100%;overflow:visible';P.dress(r,P.FACE_CSS+'@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}');r.append(s);if(b.dataset.mood==='look')big.push(s)});
 // глаза следят за мышью
 if(matchMedia('(hover:hover)').matches&&!matchMedia('(prefers-reduced-motion:reduce)').matches){var q=0,ex,ey;addEventListener('pointermove',function(e){ex=e.clientX;ey=e.clientY;if(q)return;q=requestAnimationFrame(function(){q=0;big.forEach(function(s){var r=s.getBoundingClientRect(),x=ex-(r.left+r.width/2),y=ey-(r.top+r.height*.43),d=Math.hypot(x,y)||1,k=Math.min(1,d/90);s.style.setProperty('--px',(x/d*k).toFixed(2));s.style.setProperty('--py',(y/d*k).toFixed(2))})})},{passive:true})}
 var W=JSON.parse(feed.dataset.plate),armed=new Map();
 function text(el){var ep=el.dataset.ep;return{title:el.dataset.title,full:ep?W.ep:W.show,short:W.short,seen:ep?W.seen:'',sure:W.sure,sureS:W.sureS,again:W.again}}
 function cover(list){list.forEach(function(el){el.classList.add('x-on');el.setAttribute('role','button');el.tabIndex=0;el.setAttribute('aria-label',el.dataset.title+'. '+W.show)});P.mount(list.map(function(el){return{el:el,rect:el.getBoundingClientRect(),o:text(el)}}))}
 function calm(el){clearTimeout(armed.get(el));armed.delete(el);P.state(el,false)}
 function reveal(el,mood){clearTimeout(armed.get(el));armed.delete(el);el.classList.remove('x-on');el.removeAttribute('role');el.removeAttribute('aria-label');el.removeAttribute('tabindex');
  P.open(el,mood);big.forEach(function(s){s.dataset.mood=mood||'cover';setTimeout(function(){s.dataset.mood='look'},1400)});P.undo(el,W.back,false,function(){cover([el])})}
 function press(el,e){
  var path=e.composedPath?e.composedPath():[],t=path[0];
  if(path.some(function(n){return n.localName==='pss-undo'})){P.back(el);return}
  if(!el.classList.contains('x-on'))return;
  if(t&&t.classList&&t.classList.contains('b')){reveal(el,'happy');return}
  if(armed.has(el)){reveal(el);return}
  armed.forEach(function(v,k){calm(k)});P.state(el,true);el.setAttribute('aria-label',W.sure+' '+W.sureS);armed.set(el,setTimeout(function(){calm(el)},4000));
 }
 var cards=[].slice.call(feed.querySelectorAll('.x-on'));cover(cards);
 cards.forEach(function(el){el.addEventListener('click',function(e){press(el,e)});el.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();press(el,e)}})});
})();
