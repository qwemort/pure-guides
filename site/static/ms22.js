// Дизайн 22 (04.12.2026): меню шапки при наведении, Copy list, кнопка магазина под браузер, «N» досчитывает за 0,7 с.
(function(){
var reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
var h=document.querySelector('[data-h22]');
if(h){
  var tabs=[].slice.call(h.querySelectorAll('.h22-tab')),open=null,timer=null,hover=window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  function set(k){clearTimeout(timer);open=k;
    tabs.forEach(function(t){var on=t.getAttribute('data-m')===k;t.setAttribute('aria-expanded',on?'true':'false');
      var p=document.getElementById(t.getAttribute('aria-controls'));if(p)p.classList.toggle('open',on)});
    document.body.classList.toggle('h22-on',!!k)}
  function later(){clearTimeout(timer);timer=setTimeout(function(){set(null)},150)}
  tabs.forEach(function(t){var k=t.getAttribute('data-m');
    if(hover)t.addEventListener('mouseenter',function(){set(k)});
    t.addEventListener('click',function(){set(open===k&&!hover?null:k)});
    t.addEventListener('keydown',function(e){if(e.key==='ArrowDown'){e.preventDefault();set(k);var p=document.getElementById(t.getAttribute('aria-controls')),a=p&&p.querySelector('a,button');if(a)a.focus()}})});
  h.addEventListener('mouseleave',function(){if(hover)later()});
  h.addEventListener('mouseenter',function(){if(open)clearTimeout(timer)});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&open){var t=h.querySelector('.h22-tab[data-m="'+open+'"]');set(null);if(t)t.focus()}});
  document.addEventListener('click',function(e){if(open&&!h.contains(e.target))set(null)});
  h.addEventListener('focusout',function(e){if(open&&e.relatedTarget&&!h.contains(e.relatedTarget))set(null)});
  // в Firefox жёлтая кнопка ведёт в магазин Firefox
  if(/Firefox\//.test(navigator.userAgent)){var g=h.querySelector('.h22-get');if(g&&g.getAttribute('data-ff-href')){g.href=g.getAttribute('data-ff-href');g.textContent=g.getAttribute('data-ff-label')}}
}
document.querySelectorAll('.h22-copy').forEach(function(b){b.addEventListener('click',function(){
  if(!navigator.clipboard)return;var o=b.textContent;
  navigator.clipboard.writeText(b.getAttribute('data-copy')).then(function(){b.textContent=b.getAttribute('data-done');setTimeout(function(){b.textContent=o},1400)},function(){})})});
// «N spoiler days»: число уже стоит в HTML; без «меньше движения» досчитываем от 0 за 0,7 с
var n=document.querySelector('.g-n[data-n]');
if(n&&!reduce&&window.requestAnimationFrame){var to=+n.getAttribute('data-n'),t0=null;
  if(to>0){n.textContent='0';requestAnimationFrame(function step(ts){if(t0===null)t0=ts;var k=Math.min(1,(ts-t0)/700),e=1-Math.pow(1-k,3);n.textContent=String(Math.round(to*e));if(k<1)requestAnimationFrame(step)})}}
})();
