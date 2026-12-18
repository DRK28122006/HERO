/**
 * Bottom region bar: region choice changes camera + layers + picking
 * together (handled in main.js via onRegionChange), not camera only.
 */
export function initMapControls(containerEl, actions) {
  containerEl.innerHTML = `
    <div class="floating-controls-bar ref-controls-bar" role="group" aria-label="Region">
      <button class="gis-btn" data-region="state" title="Andhra Pradesh state view">State</button>
      <button class="gis-btn" data-region="district" title="District view">District</button>
      <button class="gis-btn active" data-region="aditya" title="Aditya / Surampalem mock region">Aditya / Surampalem • MOCK</button>
      <button class="gis-btn" data-region="kakinada" title="Kakinada city view">Kakinada</button>
      <button class="gis-btn" id="btn-toggle-2d" title="Switch between 3D and 2D view">
        <span id="label-mode-2d">2D view</span>
      </button>
      <span id="region-summary" style="font-size:11px;opacity:.85;padding:0 6px;">Aditya / Surampalem — mock region, demo data, not official</span>
    </div>
  `;
  const summary = {
    state: 'Andhra Pradesh — district boundaries',
    district: 'District — boundaries + facilities',
    aditya: 'Aditya / Surampalem — mock region, demo data, not official',
    kakinada: 'Kakinada — city buildings (water off by default)'
  };
  containerEl.querySelectorAll('[data-region]').forEach((btn) => {
    btn.addEventListener('click', () => {
      containerEl.querySelectorAll('[data-region]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const el = document.getElementById('region-summary');
      if (el) el.textContent = summary[btn.dataset.region] || '';
      actions.onRegionChange?.(btn.dataset.region);
    });
  });
  let is2DMode = false;
  const btn2D = document.getElementById('btn-toggle-2d');
  btn2D?.addEventListener('click', () => {
    is2DMode = !is2DMode;
    btn2D.classList.toggle('active', is2DMode);
    const label = document.getElementById('label-mode-2d');
    if (label) label.textContent = is2DMode ? '3D view' : '2D view';
    actions.onToggle2D?.(is2DMode);
  });
}
