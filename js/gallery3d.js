export function initGallery3D() {
  const overlay = document.getElementById('tcgViewer');
  const card = document.getElementById('tcgCard');
  const closeBtn = document.getElementById('closeTcgViewer');

  function updateTilt(clientX, clientY) {
    card.classList.remove('resetting');
    const rect = card.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width;  // 0 a 1
    const y = (clientY - rect.top) / rect.height;  // 0 a 1

    const clampedX = Math.max(0, Math.min(1, x));
    const clampedY = Math.max(0, Math.min(1, y));

    const rotateY = (clampedX - 0.5) * 32; // -16deg a +16deg
    const rotateX = (0.5 - clampedY) * 32; // -16deg a +16deg

    card.style.setProperty('--rx', `${rotateX.toFixed(2)}deg`);
    card.style.setProperty('--ry', `${rotateY.toFixed(2)}deg`);
    card.style.setProperty('--gx', `${(clampedX * 100).toFixed(1)}%`);
    card.style.setProperty('--gy', `${(clampedY * 100).toFixed(1)}%`);
    card.style.setProperty('--px', `${(clampedX * 100).toFixed(1)}%`);
    card.style.setProperty('--py', `${(clampedY * 100).toFixed(1)}%`);
  }

  function resetTilt() {
    card.classList.add('resetting');
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
    card.style.setProperty('--gx', '50%');
    card.style.setProperty('--gy', '50%');
  }

  overlay.addEventListener('pointermove', (e) => {
    if (e.buttons > 0 || e.pointerType === 'mouse') {
      updateTilt(e.clientX, e.clientY);
    }
  });

  overlay.addEventListener('pointerdown', (e) => {
    if (e.target !== closeBtn) updateTilt(e.clientX, e.clientY);
  });

  overlay.addEventListener('pointerup', resetTilt);
  overlay.addEventListener('pointerleave', resetTilt);

  closeBtn.addEventListener('click', () => {
    resetTilt();
    overlay.classList.add('hidden');
  });

  return {
    open(pc, imageUrl) {
      document.getElementById('tcgCardImg').src = imageUrl;
      document.getElementById('tcgGroup').textContent = pc.group;
      document.getElementById('tcgArtist').textContent = pc.artist;
      document.getElementById('tcgName').textContent = pc.name;
      card.dataset.finish = pc.finish || 'holo';
      resetTilt();
      overlay.classList.remove('hidden');
    }
  };
}
