window.render = (t) => {
  slam($('l1'), t, 0.2);
  wipe($('l2'), t, 0.5, 0.2, 4);
  show($('lab1'), t >= 0.9); show($('on').parentNode.querySelector('.track'), t >= 0.9);
  // заливка тикает 12 ступенями; в конце удар
  const on = $('on');
  const steps = t < 1.0 ? 0 : Math.min(12, Math.ceil((t - 1.0) / 0.17));
  show(on, steps > 0);
  on.style.width = (steps / 12) * 78 + '%';
  on.style.left = '0';
  show($('tick2'), steps === 12); show($('lab2'), t >= 3.1);
  if (t >= 3.1) slam($('lab2'), t, 3.1, 0);
  shake(t, 3.05, 0.2, 9);
  // конец: защита снимается, полоса гаснет слева направо ступенями
  if (t >= 3.9) { const p = Math.min(1, Math.ceil((t - 3.9) / 0.1) / 4); on.style.left = (p * 78) + '%'; on.style.width = ((1 - p) * 78) + '%'; }
};
