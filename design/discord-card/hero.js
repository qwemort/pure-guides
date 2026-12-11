const T = 4.6;
const full = 'just finished. the twist in episode 9 is ';
window.render = (t) => {
  slam($('l1'), t, 0.2);
  wipe($('l2'), t, 0.55, 0.2, 4);
  show($('sub'), t >= 1.0);
  // чат
  show($('chat'), t >= 1.2);
  $('chat').style.transform = t >= 1.2 && frame(t - 1.2) === 0 ? 'scale(.94)' : 'none';
  show($('m1'), t >= 1.35);
  show($('m2'), t >= 1.9);
  typed($('typed'), full, t, 2.0, 34);
  // замазка слова: прилетает ступенями
  const red = $('red');
  if (t < 3.1) red.style.visibility = 'hidden'; else { red.style.visibility = 'inherit'; red.style.width = Math.min(150, 50 * Math.ceil((t - 3.1) / 0.07)) + 'px'; }
  // удар: сообщение «глючит» 2 кадра и исчезает, плашка бота прилетает
  const m2 = $('m2');
  const g = frame(t - 3.4);
  if (t >= 3.4 && g < 2) { m2.style.transform = `translateX(${g ? 8 : -10}px)`; m2.style.textShadow = '3px 0 #FF3B1F, -3px 0 #6FB8FF'; show(m2, true); }
  else { m2.style.transform = 'none'; m2.style.textShadow = 'none'; if (t >= 3.4 + 2 / FPS) show(m2, false); }
  slam($('note'), t, 3.55, -120);
  shake(t, 3.55, 0.2, 8);
  show($('facts'), t >= 3.9);
  if (t >= 3.9) $('facts').style.opacity = frame(t - 3.9) % 4 < 2 && t < 4.1 ? '0.2' : '1';
};
