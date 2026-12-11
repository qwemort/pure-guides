window.render = (t) => {
  slam($('l1'), t, 0.2);
  wipe($('l2'), t, 0.5, 0.2, 4);
  show($('cmd'), t >= 0.95);
  typed($('sl'), '/protect', t, 1.0, 14);
  [['o1', 1.75], ['o2', 2.15], ['o3', 2.55]].forEach(([id, t0]) => {
    const el = $(id); show(el, t >= t0);
    el.style.borderColor = t >= t0 && frame(t - t0) === 0 ? '#F5C518' : '';
    el.style.transform = t >= t0 && frame(t - t0) === 0 ? 'translateY(-8px)' : 'none';
  });
  slam($('stamp'), t, 3.0, 160);
  if (t >= 3.0) { const d = frame(t - 3.0); $('stamp').style.transform = d === 0 ? 'translateX(160px) rotate(-14deg)' : d === 1 ? 'translateX(40px) rotate(-10deg)' : 'rotate(-6deg)'; }
  shake(t, 3.0, 0.2, 9);
  show($('row'), t >= 3.5);
};
