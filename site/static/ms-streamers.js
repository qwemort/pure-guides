// /streamers/: выбор тайтла, режим, копирование фильтра в формате площадки (28.11.2026). Списки не показываются на странице.
(function(){
var D=JSON.parse(document.getElementById('st-data').textContent),by={},cur,mode='spo';
D.forEach(function(t){by[t.slug]=t});
var HOW={twitch:'Twitch: Creator Dashboard > Settings > Moderation > Blocked terms and phrases. Add each line as a term.',
kick:'Kick: Creator Dashboard > chat moderation settings > Banned words. Add each line.',
youtube:'YouTube Studio > Settings > Community > Blocked words. Paste the whole line.',
discord:'Discord: Server Settings > AutoMod > Block Custom Words. Spoilers only goes into "Regex patterns", every mention into "Keywords".',
reddit:'Reddit: Mod Tools > Automations > AutoModerator. Paste below your rules.',
pin:'Pin it in chat or add it to your chat rules.',obs:'OBS: Sources > + > Browser, paste the link, width 360, height 60.',mods:'Send this link to your mods.'};
function $(s){return document.querySelectorAll(s)}
function q(){var u=new URL(location.href);return u.searchParams.get('t')}
function set(slug,push){var t=by[slug]||D[0];cur=t;
 $('[data-name]').forEach(function(e){e.textContent=t.name});
 $('[data-count]')[0].textContent=(mode=='spo'?t.nspo:t.n)+' TERMS';
 $('.st-chip').forEach(function(b){var on=b.dataset.slug==t.slug;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
 var u=$('[data-until]')[0];u.hidden=!t.until;$('[data-untilday]')[0].textContent=t.until;
 var pw=$('.st-peakwrap')[0];pw.hidden=!t.peak.length;
 $('[data-pk]').forEach(function(c,i){var p=t.peak[i]||['',''];c.children[0].textContent=p[0];c.children[1].textContent=p[1];c.classList.toggle('now',t.phase===i)});
 $('[data-page]')[0].href=t.href;
 if(push){var x=new URL(location.href);x.searchParams.set('t',t.slug);history.replaceState(null,'',x)}}
function text(k){var t=cur;if(k=='pin')return t.pin;if(k=='obs')return location.origin+'/badge/';if(k=='mods')return location.origin+'/streamers/?t='+t.slug;
 if(k=='reddit')return t.reddit;return t.f[mode][k]}
function copy(k,b){var s=text(k);var done=function(){var o=b.textContent;b.textContent='Copied';setTimeout(function(){b.textContent=o},1400);document.getElementById('st-how').textContent=HOW[k]};
 if(navigator.clipboard)navigator.clipboard.writeText(s).then(done,function(){prompt('Copy:',s)});else prompt('Copy:',s)}
document.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
 if(b.dataset.slug)set(b.dataset.slug,true);
 else if(b.dataset.mode){mode=b.dataset.mode;$('[data-mode]').forEach(function(x){var on=x==b;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on)});set(cur.slug)}
 else if(b.dataset.copy)copy(b.dataset.copy,b)});
document.getElementById('st-all').addEventListener('change',function(){if(this.value)set(this.value,true)});
set(q()||D[0].slug);
})();
