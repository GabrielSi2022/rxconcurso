/* ==========================================================================
   RXCONCURSO — Pure Offline SVG & Interactive Bar Charts
   ========================================================================== */

(function (global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderDonutChart(container, globalStats) {
    if (!container) return;
    const total = globalStats.totalQuestions;

    if (!total) {
      container.innerHTML = `
        <div class="empty-state">
          <strong>Sem questões registradas</strong>
          Lance sua primeira bateria para visualizar o gráfico global.
        </div>
      `;
      return;
    }

    const accPct = globalStats.accuracyPct;
    const errPct = globalStats.errorPct;
    const size = 186;
    const stroke = 20;
    const r = (size - stroke) / 2;
    const circ = 2 * Math.PI * r;
    const correctLen = (accPct / 100) * circ;
    const wrongLen = circ - correctLen;

    const accStr = global.RXAnalytics.formatPct(accPct);
    const errStr = global.RXAnalytics.formatPct(errPct);

    container.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;gap:20px;flex-wrap:wrap;width:100%;">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Gráfico de acertos globais: ${accStr}">
          <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="${stroke}" />
          <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none"
            stroke="var(--danger)" stroke-width="${stroke}"
            stroke-dasharray="${wrongLen} ${circ}"
            stroke-dashoffset="${-correctLen}"
            transform="rotate(-90 ${size / 2} ${size / 2})" />
          <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none"
            stroke="var(--success)" stroke-width="${stroke}"
            stroke-dasharray="${correctLen} ${circ}"
            stroke-linecap="${accPct > 0 && accPct < 100 ? 'butt' : 'round'}"
            transform="rotate(-90 ${size / 2} ${size / 2})" />
          <text x="50%" y="46%" text-anchor="middle" fill="var(--text)" font-size="25" font-weight="800">${esc(accStr)}</text>
          <text x="50%" y="61%" text-anchor="middle" fill="var(--text-muted)" font-size="11.5" font-weight="600">ACERTO GERAL</text>
        </svg>

        <div style="display:flex;flex-direction:column;gap:8px;min-width:110px;">
          <div>
            <div style="font-size:12px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
              <i class="swatch swatch-success"></i> Acertos
            </div>
            <strong style="font-size:17px;color:var(--success);">${globalStats.totalCorrect}</strong>
            <span style="font-size:12px;color:var(--text-muted);">(${esc(accStr)})</span>
          </div>
          <div>
            <div style="font-size:12px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
              <i class="swatch swatch-danger"></i> Erros
            </div>
            <strong style="font-size:17px;color:var(--danger);">${globalStats.totalWrong}</strong>
            <span style="font-size:12px;color:var(--text-muted);">(${esc(errStr)})</span>
          </div>
        </div>
      </div>
    `;
  }

  function renderEvolutionChart(container, dailySeries, settings) {
    if (!container) return;
    if (!dailySeries || dailySeries.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <strong>Aguardando histórico diário</strong>
          Conforme você registrar questões em diferentes datas, sua curva de evolução aparecerá aqui.
        </div>
      `;
      return;
    }

    const slice = dailySeries.slice(-14);
    const w = 520;
    const h = 196;
    const padL = 36;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const strongMin = Number(settings?.strongMin ?? 80);
    const xAt = (i) =>
      slice.length === 1 ? padL + plotW / 2 : padL + (i / (slice.length - 1)) * plotW;
    const yAt = (pct) => padT + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;

    const points = slice.map((d, i) => ({
      x: xAt(i),
      y: yAt(d.accuracyPct),
      ...d,
    }));

    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    const gridLevels = [0, 50, strongMin, 100];
    const gridSvg = gridLevels
      .map((lvl) => {
        const y = yAt(lvl);
        const isMeta = lvl === strongMin;
        return `
          <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}"
            stroke="${isMeta ? 'rgba(16,185,129,0.45)' : 'rgba(148,163,184,0.16)'}"
            stroke-dasharray="${isMeta ? '5 4' : 'none'}" stroke-width="1" />
          <text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end"
            fill="${isMeta ? 'var(--success)' : 'var(--text-soft)'}" font-size="10.5" font-weight="600">${lvl}%</text>
        `;
      })
      .join('');

    const dotsSvg = points
      .map((p) => {
        const shortDate = p.date.slice(8, 10) + '/' + p.date.slice(5, 7);
        const label = `${global.RXAnalytics.formatDateBR(p.date)}: ${global.RXAnalytics.formatPct(p.accuracyPct)} (${p.correct}/${p.total} questões)`;
        const showLabel = slice.length <= 8 || points.indexOf(p) % 2 === 0 || points.indexOf(p) === slice.length - 1;
        return `
          <g>
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="var(--primary)" stroke="var(--bg-card)" stroke-width="2">
              <title>${esc(label)}</title>
            </circle>
            ${showLabel ? `<text x="${p.x.toFixed(1)}" y="${h - 8}" text-anchor="middle" fill="var(--text-soft)" font-size="10">${esc(shortDate)}</text>` : ''}
          </g>
        `;
      })
      .join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;max-height:220px;overflow:visible;" role="img" aria-label="Evolução diária de acertos">
        <defs>
          <linearGradient id="rxAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--primary)" stop-opacity="0.32" />
            <stop offset="100%" stop-color="var(--primary)" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        ${gridSvg}
        ${areaPath ? `<path d="${areaPath}" fill="url(#rxAreaGrad)" />` : ''}
        ${points.length > 1 ? `<path d="${linePath}" fill="none" stroke="var(--primary)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` : ''}
        ${dotsSvg}
      </svg>
    `;
  }

  function renderStackedBarChart(container, items, mode, onItemClick) {
    if (!container) return;

    if (!items || items.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <strong>Nada para exibir ainda</strong>
          ${mode === 'topic' ? 'Cadastre tópicos no Edital e registre suas primeiras questões.' : 'Cadastre suas matérias na aba Edital & Dados.'}
        </div>
      `;
      return;
    }

    container.innerHTML = items
      .map((item) => {
        const hasQ = item.total > 0;
        const accPct = hasQ ? item.accuracyPct : 0;
        const errPct = hasQ ? item.errorPct : 0;
        const badgeCls = global.RXAnalytics.bandBadgeClass(item.band);
        const dotColor = mode === 'topic' ? item.subjectColor : item.color;
        const subText = mode === 'topic' ? item.subjectName : `${item.practicedTopicsCount}/${item.topicsCount} tópicos praticados`;

        return `
          <div class="bar-row" data-bar-id="${esc(item.id)}" data-bar-mode="${esc(mode)}" tabindex="0" role="button" title="Clique para registrar questões">
            <div class="bar-row-top">
              <div class="bar-row-title">
                <span class="color-dot" style="background:${esc(dotColor || '#38bdf8')}"></span>
                <div style="min-width:0;">
                  <div class="bar-label">${esc(item.name)}</div>
                  <div class="bar-sublabel">${esc(subText)}</div>
                </div>
              </div>
              <div class="bar-stats">
                <span class="text-muted">${item.total} q</span>
                <span class="badge ${badgeCls}">${hasQ ? esc(global.RXAnalytics.formatPct(accPct)) : '0 q'}</span>
              </div>
            </div>

            <div class="stacked-bar-track" aria-label="Acertos ${accPct.toFixed(1)}% e erros ${errPct.toFixed(1)}%">
              <div class="stacked-seg-correct" style="width:${accPct.toFixed(2)}%"></div>
              <div class="stacked-seg-wrong" style="width:${errPct.toFixed(2)}%"></div>
            </div>

            <div class="bar-row-bottom">
              <span class="text-success">${hasQ ? `${item.correct} acertos (${global.RXAnalytics.formatPct(accPct)})` : 'Nenhuma questão resolvida'}</span>
              <span class="text-danger">${hasQ ? `${item.wrong} erros (${global.RXAnalytics.formatPct(errPct)})` : 'Toque para lançar'}</span>
            </div>
          </div>
        `;
      })
      .join('');

    if (typeof onItemClick === 'function') {
      container.querySelectorAll('.bar-row').forEach((row) => {
        const trigger = () => onItemClick(row.dataset.barId, row.dataset.barMode);
        row.addEventListener('click', trigger);
        row.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            trigger();
          }
        });
      });
    }
  }

  global.RXCharts = {
    esc,
    renderDonutChart,
    renderEvolutionChart,
    renderStackedBarChart,
  };
})(window);
