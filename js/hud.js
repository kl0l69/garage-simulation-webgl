// hud.js
// Keeps the DOM in sync with the simulation and forwards button presses.

export class Hud {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    const byId = (id) => document.getElementById(id);

    this.nodes = {
      free: byId('stat-free'),
      inside: byId('stat-inside'),
      parked: byId('stat-parked'),
      waiting: byId('stat-waiting'),
      exited: byId('stat-exited'),
      capacityFill: byId('capacity-fill'),
      capacityText: byId('capacity-text'),
      time: byId('stat-time'),
      fps: byId('stat-fps'),
    };

    this.buttons = {
      pause: byId('button-pause'),
      speed: byId('button-speed'),
      spawn: byId('button-spawn'),
      orbit: byId('button-orbit'),
      shadows: byId('button-shadows'),
    };

    this.viewButtons = [...document.querySelectorAll('#view-buttons button')];

    for (const button of this.viewButtons) {
      button.addEventListener('click', () => {
        for (const other of this.viewButtons) other.classList.toggle('active', other === button);
        callbacks.onView?.(button.dataset.view);
      });
    }

    this.buttons.pause.addEventListener('click', () => callbacks.onPause?.());
    this.buttons.speed.addEventListener('click', () => callbacks.onSpeed?.());
    this.buttons.spawn.addEventListener('click', () => callbacks.onSpawn?.());
    this.buttons.orbit.addEventListener('click', () => callbacks.onOrbit?.());
    this.buttons.shadows.addEventListener('click', () => callbacks.onShadows?.());
  }

  setStats(stats, simTime) {
    const { free, inside, parked, waiting, exited, capacity } = stats;
    this.nodes.free.textContent = String(free);
    this.nodes.inside.textContent = String(inside);
    this.nodes.parked.textContent = String(parked);
    this.nodes.waiting.textContent = String(waiting);
    this.nodes.exited.textContent = String(exited);

    const used = capacity - free;
    this.nodes.capacityFill.style.width = `${(used / capacity) * 100}%`;
    this.nodes.capacityText.textContent = `${used} / ${capacity} bays used`;
    this.nodes.time.textContent = formatClock(simTime);
  }

  setFps(fps) {
    this.nodes.fps.textContent = `${Math.round(fps)} fps`;
  }

  setPaused(paused) {
    this.buttons.pause.textContent = paused ? 'Resume' : 'Pause';
    this.buttons.pause.classList.toggle('active', paused);
  }

  setSpeed(speed) {
    this.buttons.speed.textContent = `${speed}× speed`;
    this.buttons.speed.classList.toggle('active', speed !== 1);
  }

  setOrbit(enabled) {
    this.buttons.orbit.classList.toggle('active', enabled);
  }

  setShadows(enabled) {
    this.buttons.shadows.classList.toggle('active', enabled);
  }
}

function formatClock(seconds) {
  const total = Math.floor(seconds);
  const minutes = String(Math.floor(total / 60) % 60).padStart(2, '0');
  const secs = String(total % 60).padStart(2, '0');
  return `${minutes}:${secs}`;
}
