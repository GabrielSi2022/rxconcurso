/* ==========================================================================
   RXCONCURSO — Main Application Controller
   ========================================================================== */

(function () {
  'use strict';

  const {
    SUBJECT_COLORS,
    uid,
    todayISO,
    createEmptyState,
    loadState,
    saveState,
    buildBackupPayload,
    parseBackupJson,
    mergeStates,
    createDemoState,
  } = window.RXStorage;

  const {
    bandLabel,
    bandBadgeClass,
    formatPct,
    formatDateBR,
    computeAnalytics,
    sortItems,
  } = window.RXAnalytics;

  const {
    esc,
    renderDonutChart,
    renderEvolutionChart,
    renderStackedBarChart,
  } = window.RXCharts;

  // ==================== APP STATE ====================
  let appState = createEmptyState();
  let analytics = computeAnalytics(appState);

  const ui = {
    activeTab: 'painel',
    chartMode: 'subject',      // 'subject' | 'topic'
    chartSubjectFilter: 'all',
    chartSort: 'worst',
    rankMode: 'subject',       // 'subject' | 'topic'
    rankSearch: '',
    rankSubjectFilter: 'all',
    rankStatusFilter: 'all',
    rankSort: 'worst',
    inputMode: 'total_correct', // 'total_correct' | 'correct_wrong'
    historySubjectFilter: 'all',
    openSubjectIds: new Set(),
    deferredInstallPrompt: null,
  };

  // ==================== HELPERS ====================
  const $ = (id) => document.getElementById(id);

  function toast(message, type = 'info') {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type === 'success' ? 'toast-success' : type === 'danger' ? 'toast-danger' : ''}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3000);
  }

  async function persistAndRender() {
    appState = await saveState(appState);
    analytics = computeAnalytics(appState);
    renderAll();
  }

  // ==================== THEME ====================
  function initTheme() {
    const saved = localStorage.getItem('rxconcurso_theme') || 'dark';
    applyTheme(saved);
  }

  function applyTheme(theme) {
    const t = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('rxconcurso_theme', t);
    const meta = $('metaThemeColor');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0b1020' : '#f1f5f9');
    $('iconSun').classList.toggle('hidden', t === 'light');
    $('iconMoon').classList.toggle('hidden', t === 'dark');
  }

  // ==================== NAVIGATION & MOBILE BACK BUTTON ====================
  const VALID_TABS = new Set(['painel', 'ranking', 'registrar', 'edital']);
  let ignoreNextPopState = false;

  function initHistoryNavigation() {
    const hashTab = (location.hash || '').replace('#', '');
    const initialTab = VALID_TABS.has(hashTab) ? hashTab : 'painel';
    ui.activeTab = initialTab;
    try {
      history.replaceState({ rxApp: true, tab: initialTab, layer: 'tab' }, '', `#${initialTab}`);
    } catch (_) {}

    if (initialTab !== 'painel') {
      switchTab(initialTab, true);
    }

    window.addEventListener('popstate', (event) => {
      if (ignoreNextPopState) {
        ignoreNextPopState = false;
        return;
      }

      if (!$('rxReportOverlay').classList.contains('hidden')) {
        closeReportPreview(true);
        return;
      }

      if (!$('modalBackdrop').classList.contains('hidden')) {
        closeModal(true);
        return;
      }

      const st = event.state;
      const targetTab = st && VALID_TABS.has(st.tab) ? st.tab : 'painel';
      if (targetTab !== ui.activeTab) {
        switchTab(targetTab, true);
      }
    });
  }

  function switchTab(tabName, fromPopState = false) {
    if (!VALID_TABS.has(tabName)) return;
    const changed = tabName !== ui.activeTab;
    ui.activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${tabName}`);
    });
    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (!fromPopState && changed) {
      try {
        history.pushState({ rxApp: true, tab: tabName, layer: 'tab' }, '', `#${tabName}`);
      } catch (_) {}
    }
  }

  function openQuickRegister(subjectId, topicId) {
    switchTab('registrar');
    cancelEditSession();
    if (subjectId) {
      $('regSubject').value = subjectId;
      populateRegisterTopics(subjectId);
      if (topicId) {
        $('regTopic').value = topicId;
      }
    }
    setTimeout(() => $('regFieldA').focus(), 120);
  }

  // ==================== MODAL SYSTEM ====================
  function openModal(title, htmlContent, onMount, replaceHistory = false) {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = htmlContent;
    $('modalBackdrop').classList.remove('hidden');

    try {
      const stateObj = { rxApp: true, tab: ui.activeTab, layer: 'modal' };
      if (replaceHistory) history.replaceState(stateObj, '', `#${ui.activeTab}`);
      else history.pushState(stateObj, '', `#${ui.activeTab}`);
    } catch (_) {}

    if (typeof onMount === 'function') onMount($('modalBody'));
  }

  function closeModal(fromPopState = false) {
    const isPop = fromPopState === true;
    if ($('modalBackdrop').classList.contains('hidden')) return;
    $('modalBackdrop').classList.add('hidden');
    $('modalBody').innerHTML = '';

    if (!isPop && history.state && history.state.layer === 'modal') {
      ignoreNextPopState = true;
      history.back();
    }
  }

  // ==================== RENDER ALL ====================
  function renderAll() {
    syncSubjectSelects();
    renderPainel();
    renderRanking();
    renderRegisterHistory();
    renderEdital();
    renderSettingsPanel();
  }

  function syncSubjectSelects() {
    const subjects = [...appState.subjects].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

    // Register subject select
    const regSub = $('regSubject');
    const prevRegSub = regSub.value;
    regSub.innerHTML =
      `<option value="">Selecione uma matéria...</option>` +
      subjects.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
    if (subjects.some((s) => s.id === prevRegSub)) {
      regSub.value = prevRegSub;
      populateRegisterTopics(prevRegSub, $('regTopic').value);
    } else {
      populateRegisterTopics('');
    }

    // Filter selects
    const filterTargets = [
      { el: $('chartSubjectFilter'), key: 'chartSubjectFilter' },
      { el: $('rankSubjectFilter'), key: 'rankSubjectFilter' },
      { el: $('historySubjectFilter'), key: 'historySubjectFilter' },
    ];
    filterTargets.forEach(({ el, key }) => {
      const current = ui[key];
      el.innerHTML =
        `<option value="all">Todas as matérias</option>` +
        subjects.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
      if (current === 'all' || subjects.some((s) => s.id === current)) {
        el.value = current;
      } else {
        ui[key] = 'all';
        el.value = 'all';
      }
    });
  }

  function populateRegisterTopics(subjectId, preserveTopicId = '') {
    const regTopic = $('regTopic');
    if (!subjectId) {
      regTopic.disabled = true;
      regTopic.innerHTML = `<option value="">Selecione a matéria primeiro...</option>`;
      return;
    }
    const topics = appState.topics.filter((t) => t.subjectId === subjectId);
    if (topics.length === 0) {
      regTopic.disabled = false;
      regTopic.innerHTML = `<option value="">Nenhum tópico nesta matéria — clique em "+ Novo tópico"</option>`;
      return;
    }
    regTopic.disabled = false;
    regTopic.innerHTML =
      `<option value="">Selecione o tópico...</option>` +
      topics.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
    if (preserveTopicId && topics.some((t) => t.id === preserveTopicId)) {
      regTopic.value = preserveTopicId;
    }
  }

  // ==================== TAB 1: PAINEL ====================
  function renderPainel() {
    const g = analytics.global;
    const isEmpty = g.subjectsCount === 0 && g.totalQuestions === 0;
    $('emptyOnboarding').classList.toggle('hidden', !isEmpty);

    $('kpiTotalQuestions').textContent = g.totalQuestions.toLocaleString('pt-BR');
    $('kpiSessionsCount').textContent = `${g.sessionsCount} ${g.sessionsCount === 1 ? 'bateria registrada' : 'baterias registradas'}`;

    $('kpiAccuracyPct').textContent = formatPct(g.accuracyPct);
    $('kpiAccuracyPct').className =
      'kpi-value ' +
      (g.band === 'strong' ? 'text-success' : g.band === 'warning' ? 'text-warning' : g.band === 'critical' ? 'text-danger' : '');
    $('kpiCorrectWrong').textContent = `${g.totalCorrect} acertos · ${g.totalWrong} erros`;

    $('kpiErrorPct').textContent = formatPct(g.errorPct);
    $('kpiStatusLabel').textContent = g.totalQuestions > 0 ? `Faixa atual: ${bandLabel(g.band)}` : 'Sem questões ainda';

    $('kpiCoverage').textContent = `${g.practicedTopicsCount}/${g.topicsCount}`;
    $('kpiSubjectsCount').textContent = `${g.subjectsCount} ${g.subjectsCount === 1 ? 'matéria' : 'matérias'} no edital`;

    // Insights strip (worst & best topic)
    const hasPracticed = analytics.worstTopics.length > 0;
    $('insightsStrip').classList.toggle('hidden', !hasPracticed);
    if (hasPracticed) {
      const worst = analytics.worstTopics[0];
      const best = analytics.bestTopics[0];
      $('insightWorstTopic').innerHTML = `
        <div>
          <div class="insight-name">${esc(worst.name)}</div>
          <div class="insight-meta">${esc(worst.subjectName)} · ${worst.correct}/${worst.total} questões</div>
        </div>
        <span class="badge ${bandBadgeClass(worst.band)}">${esc(formatPct(worst.accuracyPct))}</span>
      `;
      $('insightBestTopic').innerHTML = `
        <div>
          <div class="insight-name">${esc(best.name)}</div>
          <div class="insight-meta">${esc(best.subjectName)} · ${best.correct}/${best.total} questões</div>
        </div>
        <span class="badge ${bandBadgeClass(best.band)}">${esc(formatPct(best.accuracyPct))}</span>
      `;
    }

    // Donut & band counts
    renderDonutChart($('globalDonutChart'), g);
    const bc = analytics.bandCounts;
    $('bandBreakdown').innerHTML = `
      <div class="band-stat"><strong class="text-danger">${bc.critical}</strong><span>Críticos</span></div>
      <div class="band-stat"><strong class="text-warning">${bc.warning}</strong><span>Atenção</span></div>
      <div class="band-stat"><strong class="text-success">${bc.strong}</strong><span>Fortes</span></div>
      <div class="band-stat"><strong class="text-muted">${bc.unstarted}</strong><span>Pendentes</span></div>
    `;

    // Evolution chart
    const daysCount = analytics.dailySeries.length;
    $('evolutionSummary').textContent = daysCount > 0 ? `${Math.min(daysCount, 14)} ${daysCount === 1 ? 'dia' : 'dias'}` : 'Sem histórico';
    renderEvolutionChart($('evolutionChart'), analytics.dailySeries, appState.settings);

    // Main Stacked Bar Chart
    $('chartSubjectFilter').classList.toggle('hidden', ui.chartMode !== 'topic');
    let chartItems = ui.chartMode === 'subject' ? analytics.subjects : analytics.topics;
    if (ui.chartMode === 'topic' && ui.chartSubjectFilter !== 'all') {
      chartItems = chartItems.filter((t) => t.subjectId === ui.chartSubjectFilter);
    }
    chartItems = sortItems(chartItems, ui.chartSort);

    renderStackedBarChart($('performanceBarChart'), chartItems, ui.chartMode, (id, mode) => {
      if (mode === 'topic') {
        const t = analytics.topicMap.get(id);
        if (t) openQuickRegister(t.subjectId, t.id);
      } else {
        openQuickRegister(id, '');
      }
    });
  }

  // ==================== TAB 2: RANKING ====================
  function renderRanking() {
    const isTopic = ui.rankMode === 'topic';
    $('rankSubjectFilter').classList.toggle('hidden', !isTopic);
    $('hlWorstTitle').textContent = isTopic ? 'Tópicos mais abaixo' : 'Disciplinas mais abaixo';
    $('hlBestTitle').textContent = isTopic ? 'Melhores tópicos' : 'Melhores disciplinas';

    const worstSource = (isTopic ? analytics.worstTopics : analytics.worstSubjects).slice(0, 3);
    const bestSource = (isTopic ? analytics.bestTopics : analytics.bestSubjects).slice(0, 3);

    const renderMini = (list, emptyText) => {
      if (!list.length) return `<div class="empty-state">${emptyText}</div>`;
      return list
        .map(
          (item, i) => `
        <div class="mini-rank-item">
          <div class="mini-rank-left">
            <span class="rank-num">${i + 1}º</span>
            <div style="min-width:0;">
              <div class="mini-rank-name">${esc(item.name)}</div>
              <div class="mini-rank-sub">${isTopic ? esc(item.subjectName) + ' · ' : ''}${item.correct}/${item.total} acertos</div>
            </div>
          </div>
          <span class="badge ${bandBadgeClass(item.band)}">${esc(formatPct(item.accuracyPct))}</span>
        </div>
      `
        )
        .join('');
    };

    $('hlWorstList').innerHTML = renderMini(worstSource, 'Responda questões para ver o diagnóstico.');
    $('hlBestList').innerHTML = renderMini(bestSource, 'Responda questões para ver seus pontos fortes.');

    let items = isTopic ? analytics.topics : analytics.subjects;
    if (isTopic && ui.rankSubjectFilter !== 'all') {
      items = items.filter((t) => t.subjectId === ui.rankSubjectFilter);
    }
    if (ui.rankStatusFilter !== 'all') {
      items = items.filter((item) => item.band === ui.rankStatusFilter);
    }
    if (ui.rankSearch.trim()) {
      const q = ui.rankSearch.trim().toLowerCase();
      items = items.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.subjectName && item.subjectName.toLowerCase().includes(q))
      );
    }

    items = sortItems(items, ui.rankSort);

    $('rankingCountBar').textContent = `Exibindo ${items.length} ${isTopic ? (items.length === 1 ? 'tópico' : 'tópicos') : (items.length === 1 ? 'disciplina' : 'disciplinas')}`;

    const fullEl = $('rankingFullList');
    if (!items.length) {
      fullEl.innerHTML = `<div class="empty-state"><strong>Nenhum item encontrado</strong>Ajuste os filtros ou cadastre matérias e tópicos na aba Edital.</div>`;
      return;
    }

    fullEl.innerHTML = items
      .map((item, idx) => {
        const hasQ = item.total > 0;
        const accPct = hasQ ? item.accuracyPct : 0;
        const errPct = hasQ ? item.errorPct : 0;
        const dotColor = isTopic ? item.subjectColor : item.color;
        const subInfo = isTopic
          ? `${item.subjectName}${item.lastDate ? ' · Última prática: ' + formatDateBR(item.lastDate) : ''}`
          : `${item.practicedTopicsCount}/${item.topicsCount} tópicos praticados`;

        return `
          <article class="rank-card">
            <div class="rank-card-head">
              <div class="rank-card-title">
                <span class="rank-num">${idx + 1}</span>
                <span class="color-dot" style="background:${esc(dotColor || '#38bdf8')}"></span>
                <div>
                  <strong>${esc(item.name)}</strong>
                  <div class="rank-card-sub">${esc(subInfo)}</div>
                </div>
              </div>
              <span class="badge ${bandBadgeClass(item.band)}">
                ${hasQ ? `${esc(formatPct(accPct))} · ${bandLabel(item.band)}` : 'Sem questões'}
              </span>
            </div>

            <div class="stacked-bar-track">
              <div class="stacked-seg-correct" style="width:${accPct.toFixed(2)}%"></div>
              <div class="stacked-seg-wrong" style="width:${errPct.toFixed(2)}%"></div>
            </div>

            <div class="rank-card-foot">
              <div>
                <strong>${item.total}</strong> questões ·
                <span class="text-success">${item.correct} acertos (${hasQ ? formatPct(accPct) : '0%'})</span> ·
                <span class="text-danger">${item.wrong} erros (${hasQ ? formatPct(errPct) : '0%'})</span>
              </div>
              <button class="btn btn-secondary btn-sm btn-quick-log" type="button"
                data-sub="${esc(isTopic ? item.subjectId : item.id)}"
                data-top="${esc(isTopic ? item.id : '')}">
                + Registrar
              </button>
            </div>
          </article>
        `;
      })
      .join('');

    fullEl.querySelectorAll('.btn-quick-log').forEach((btn) => {
      btn.addEventListener('click', () => openQuickRegister(btn.dataset.sub, btn.dataset.top));
    });
  }

  // ==================== TAB 3: REGISTRAR & HISTÓRICO ====================
  function computeRegisterNumbers() {
    const rawA = $('regFieldA').value.trim();
    const rawB = $('regFieldB').value.trim();
    const a = parseInt(rawA, 10);
    const b = parseInt(rawB, 10);
    const valA = Number.isFinite(a) && a >= 0 ? a : 0;
    const valB = Number.isFinite(b) && b >= 0 ? b : 0;

    let total = 0;
    let correct = 0;
    let wrong = 0;
    let errorMsg = '';
    let hasPreview = false;

    if (ui.inputMode === 'total_correct') {
      total = valA;
      correct = valB;
      hasPreview = total > 0 && rawB !== '';
      if (correct > total && total > 0) {
        errorMsg = 'O número de acertos não pode ser maior que o total de questões respondidas.';
      }
      wrong = hasPreview ? Math.max(0, total - correct) : 0;
    } else {
      correct = valA;
      wrong = valB;
      total = correct + wrong;
      hasPreview = total > 0;
    }

    return { total, correct, wrong, errorMsg, hasPreview };
  }

  function updateRegisterPreview() {
    const { total, correct, wrong, errorMsg, hasPreview } = computeRegisterNumbers();
    const valid = hasPreview && !errorMsg && total > 0;
    const accPct = valid ? (correct / total) * 100 : 0;
    const errPct = valid ? (wrong / total) * 100 : 0;

    $('prevTotal').textContent = total;
    $('prevCorrect').textContent = valid ? correct : 0;
    $('prevWrong').textContent = valid ? wrong : 0;
    $('prevAccPct').textContent = valid ? formatPct(accPct) : '0%';
    $('prevErrPct').textContent = valid ? formatPct(errPct) : '0%';
    $('prevBarCorrect').style.width = valid ? `${Math.min(100, accPct).toFixed(1)}%` : '0%';
    $('prevBarWrong').style.width = valid ? `${Math.min(100, errPct).toFixed(1)}%` : '0%';

    const errEl = $('regValidationError');
    if (errorMsg) {
      errEl.textContent = errorMsg;
      errEl.classList.remove('hidden');
    } else {
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
  }

  function setInputMode(mode) {
    ui.inputMode = mode;
    $('modeTotalCorrect').classList.toggle('active', mode === 'total_correct');
    $('modeCorrectWrong').classList.toggle('active', mode === 'correct_wrong');

    if (mode === 'total_correct') {
      $('labelFieldA').textContent = 'Questões respondidas';
      $('regFieldA').placeholder = 'Ex: 10';
      $('labelFieldB').textContent = 'Acertos';
      $('regFieldB').placeholder = 'Ex: 8';
    } else {
      $('labelFieldA').textContent = 'Acertos';
      $('regFieldA').placeholder = 'Ex: 8';
      $('labelFieldB').textContent = 'Erros';
      $('regFieldB').placeholder = 'Ex: 2';
    }
    updateRegisterPreview();
  }

  function startEditSession(sessionId) {
    const ses = appState.sessions.find((s) => s.id === sessionId);
    if (!ses) return;

    $('editSessionId').value = ses.id;
    $('sessionFormTitle').textContent = 'Editar Registro';
    $('btnSaveSession').textContent = 'Atualizar Registro';
    $('btnCancelEditSession').classList.remove('hidden');

    $('regSubject').value = ses.subjectId;
    populateRegisterTopics(ses.subjectId, ses.topicId);
    setInputMode('total_correct');
    $('regFieldA').value = ses.total;
    $('regFieldB').value = ses.correct;
    $('regDate').value = ses.date;
    $('regNote').value = ses.note || '';
    updateRegisterPreview();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEditSession() {
    $('editSessionId').value = '';
    $('sessionFormTitle').textContent = 'Registrar Questões';
    $('btnSaveSession').textContent = 'Salvar Registro';
    $('btnCancelEditSession').classList.add('hidden');
    $('regFieldA').value = '';
    $('regFieldB').value = '';
    $('regDate').value = todayISO();
    $('regNote').value = '';
    updateRegisterPreview();
  }

  function renderRegisterHistory() {
    let sessions = [...appState.sessions].sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    if (ui.historySubjectFilter !== 'all') {
      sessions = sessions.filter((s) => s.subjectId === ui.historySubjectFilter);
    }

    const totalQ = sessions.reduce((acc, s) => acc + s.total, 0);
    $('historySummary').textContent = `${sessions.length} ${sessions.length === 1 ? 'registro' : 'registros'} · ${totalQ} questões`;

    const listEl = $('historyList');
    if (!sessions.length) {
      listEl.innerHTML = `<div class="empty-state"><strong>Nenhum registro ainda</strong>Preencha o formulário ao lado após resolver suas questões.</div>`;
      return;
    }

    listEl.innerHTML = sessions
      .map((ses) => {
        const sub = analytics.subjectMap.get(ses.subjectId);
        const top = analytics.topicMap.get(ses.topicId);
        const pct = ses.total > 0 ? (ses.correct / ses.total) * 100 : 0;
        const band = window.RXAnalytics.classifyBand(pct, ses.total, appState.settings);

        return `
          <div class="history-item">
            <div class="history-top">
              <div>
                <div class="history-title">${esc(top ? top.name : 'Tópico removido')}</div>
                <div class="history-sub">
                  <span class="color-dot" style="display:inline-block;width:8px;height:8px;margin-right:4px;background:${esc(sub ? sub.color : '#38bdf8')}"></span>
                  ${esc(sub ? sub.name : 'Matéria')} · ${esc(formatDateBR(ses.date))}${ses.note ? ' · ' + esc(ses.note) : ''}
                </div>
              </div>
              <span class="badge ${bandBadgeClass(band)}">${esc(formatPct(pct))}</span>
            </div>

            <div class="history-bottom">
              <div>
                <strong>${ses.total}</strong> q ·
                <span class="text-success">${ses.correct} acertos</span> ·
                <span class="text-danger">${ses.wrong} erros</span>
              </div>
              <div class="history-actions">
                <button class="btn btn-ghost btn-sm btn-edit-ses" data-id="${esc(ses.id)}" type="button">Editar</button>
                <button class="btn btn-danger-outline btn-sm btn-del-ses" data-id="${esc(ses.id)}" type="button">Excluir</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('.btn-edit-ses').forEach((btn) => {
      btn.addEventListener('click', () => startEditSession(btn.dataset.id));
    });

    listEl.querySelectorAll('.btn-del-ses').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Deseja excluir este registro de questões? Os gráficos serão recalculados automaticamente.')) return;
        const id = btn.dataset.id;
        appState.sessions = appState.sessions.filter((s) => s.id !== id);
        if ($('editSessionId').value === id) cancelEditSession();
        await persistAndRender();
        toast('Registro excluído.', 'info');
      });
    });
  }

  // ==================== TAB 4: EDITAL & DADOS ====================
  function renderEdital() {
    const container = $('subjectsContainer');
    const subjects = [...analytics.subjects].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

    if (!subjects.length) {
      container.innerHTML = `
        <div class="card empty-state">
          <strong>Seu edital ainda está vazio</strong>
          Clique em <b>+ Nova Matéria</b> ou <b>Importar Edital (Texto)</b> para começar a montar suas disciplinas e tópicos.
        </div>
      `;
      return;
    }

    container.innerHTML = subjects
      .map((sub) => {
        const isOpen = ui.openSubjectIds.has(sub.id);
        const topics = analytics.topics.filter((t) => t.subjectId === sub.id);
        const badgeCls = bandBadgeClass(sub.band);

        const topicsHtml = topics.length
          ? topics
              .map((t) => {
                const tBadge = bandBadgeClass(t.band);
                return `
                  <div class="topic-row">
                    <div class="topic-info">
                      <div class="topic-name">${esc(t.name)}</div>
                      <div class="topic-stats">
                        ${t.total > 0 ? `${t.total} questões · ${t.correct} acertos · ${t.wrong} erros` : 'Nenhuma questão registrada'}
                      </div>
                    </div>
                    <div class="topic-actions">
                      <span class="badge ${tBadge}">${t.total > 0 ? esc(formatPct(t.accuracyPct)) : '--'}</span>
                      <button class="btn btn-secondary btn-sm btn-log-topic" data-sub="${esc(sub.id)}" data-top="${esc(t.id)}" type="button" title="Lançar questões">+Q</button>
                      <button class="btn btn-ghost btn-sm btn-rename-topic" data-id="${esc(t.id)}" type="button" title="Renomear tópico">Editar</button>
                      <button class="btn btn-danger-outline btn-sm btn-del-topic" data-id="${esc(t.id)}" type="button" title="Excluir tópico">&times;</button>
                    </div>
                  </div>
                `;
              })
              .join('')
          : `<div class="empty-state">Nenhum tópico cadastrado nesta matéria. Use os botões acima para adicionar um ou colar sua lista do edital.</div>`;

        return `
          <article class="subject-card ${isOpen ? 'open' : ''}" data-sub-card="${esc(sub.id)}">
            <div class="subject-header" data-toggle-sub="${esc(sub.id)}">
              <div class="subject-head-left">
                <span class="subject-color-bar" style="background:${esc(sub.color)}"></span>
                <div>
                  <div class="subject-name">${esc(sub.name)}</div>
                  <div class="subject-meta">${sub.topicsCount} ${sub.topicsCount === 1 ? 'tópico' : 'tópicos'} · ${sub.total} questões</div>
                </div>
              </div>
              <div class="subject-head-right">
                <span class="badge ${badgeCls}">${sub.total > 0 ? esc(formatPct(sub.accuracyPct)) : 'Sem q'}</span>
                <span class="chevron">&#9662;</span>
              </div>
            </div>

            <div class="subject-body">
              <div class="subject-toolbar">
                <button class="btn btn-primary btn-sm btn-add-single-topic" data-sub="${esc(sub.id)}" type="button">+ Novo Tópico</button>
                <button class="btn btn-secondary btn-sm btn-batch-topics" data-sub="${esc(sub.id)}" type="button">Colar Lista de Tópicos</button>
                <button class="btn btn-ghost btn-sm btn-edit-subject" data-sub="${esc(sub.id)}" type="button">Editar Matéria</button>
                <button class="btn btn-danger-outline btn-sm btn-del-subject" data-sub="${esc(sub.id)}" type="button">Excluir Matéria</button>
              </div>
              <div class="topics-list">${topicsHtml}</div>
            </div>
          </article>
        `;
      })
      .join('');

    // Wire accordion toggles & buttons
    container.querySelectorAll('[data-toggle-sub]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.toggleSub;
        if (ui.openSubjectIds.has(id)) ui.openSubjectIds.delete(id);
        else ui.openSubjectIds.add(id);
        renderEdital();
      });
    });

    container.querySelectorAll('.btn-add-single-topic').forEach((btn) => {
      btn.addEventListener('click', () => openTopicModal(btn.dataset.sub));
    });
    container.querySelectorAll('.btn-batch-topics').forEach((btn) => {
      btn.addEventListener('click', () => openBatchTopicsModal(btn.dataset.sub));
    });
    container.querySelectorAll('.btn-edit-subject').forEach((btn) => {
      btn.addEventListener('click', () => openSubjectModal(btn.dataset.sub));
    });
    container.querySelectorAll('.btn-del-subject').forEach((btn) => {
      btn.addEventListener('click', () => deleteSubject(btn.dataset.sub));
    });
    container.querySelectorAll('.btn-log-topic').forEach((btn) => {
      btn.addEventListener('click', () => openQuickRegister(btn.dataset.sub, btn.dataset.top));
    });
    container.querySelectorAll('.btn-rename-topic').forEach((btn) => {
      btn.addEventListener('click', () => openRenameTopicModal(btn.dataset.id));
    });
    container.querySelectorAll('.btn-del-topic').forEach((btn) => {
      btn.addEventListener('click', () => deleteTopic(btn.dataset.id));
    });
  }

  function renderSettingsPanel() {
    const warn = appState.settings.warningMin;
    const strong = appState.settings.strongMin;
    $('settingWarningMin').value = warn;
    $('settingStrongMin').value = strong;
    updateBandPreviewLabels(warn, strong);

    const lastBk = appState.settings.lastBackupAt;
    $('lastBackupInfo').textContent = lastBk
      ? `Último backup exportado em: ${new Date(lastBk).toLocaleString('pt-BR')}`
      : 'Nenhum backup exportado ainda neste dispositivo.';
  }

  function updateBandPreviewLabels(warn, strong) {
    $('previewBandCrit').textContent = `Crítico: < ${warn}%`;
    $('previewBandWarn').textContent = `Atenção: ${warn}% – ${strong - 1}%`;
    $('previewBandStrong').textContent = `Forte: ≥ ${strong}%`;
  }

  // ==================== SUBJECT & TOPIC CRUD MODALS ====================
  function openSubjectModal(editId = '', onCreated = null) {
    const existing = editId ? appState.subjects.find((s) => s.id === editId) : null;
    let selectedColor = existing
      ? existing.color
      : SUBJECT_COLORS[appState.subjects.length % SUBJECT_COLORS.length];

    const swatchesHtml = SUBJECT_COLORS.map(
      (c) => `<button type="button" class="color-choice ${c === selectedColor ? 'selected' : ''}" data-color="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`
    ).join('');

    openModal(
      existing ? 'Editar Matéria' : 'Nova Matéria',
      `
      <form id="modalSubjectForm" class="stack-form">
        <div class="field-group">
          <label for="mSubName">Nome da Matéria</label>
          <input id="mSubName" class="input" type="text" maxlength="80" required placeholder="Ex: Língua Portuguesa" value="${esc(existing ? existing.name : '')}">
        </div>
        <div class="field-group">
          <label>Cor identificadora</label>
          <div class="color-swatches">${swatchesHtml}</div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="mCancel">Cancelar</button>
          <button type="submit" class="btn btn-primary">${existing ? 'Salvar Alterações' : 'Criar Matéria'}</button>
        </div>
      </form>
      `,
      (body) => {
        body.querySelector('#mSubName').focus();
        body.querySelector('#mCancel').addEventListener('click', closeModal);
        body.querySelectorAll('.color-choice').forEach((btn) => {
          btn.addEventListener('click', () => {
            selectedColor = btn.dataset.color;
            body.querySelectorAll('.color-choice').forEach((b) => b.classList.remove('selected'));
            btn.classList.add('selected');
          });
        });

        body.querySelector('#modalSubjectForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const name = body.querySelector('#mSubName').value.trim();
          if (!name) return;

          const dup = appState.subjects.find(
            (s) => s.name.toLowerCase() === name.toLowerCase() && s.id !== editId
          );
          if (dup) {
            toast('Já existe uma matéria com esse nome.', 'danger');
            return;
          }

          let targetId = editId;
          if (existing) {
            existing.name = name;
            existing.color = selectedColor;
          } else {
            const created = {
              id: uid('sub'),
              name,
              color: selectedColor,
              createdAt: new Date().toISOString(),
            };
            appState.subjects.push(created);
            targetId = created.id;
            ui.openSubjectIds.add(created.id);
          }

          closeModal();
          await persistAndRender();
          toast(existing ? 'Matéria atualizada!' : 'Matéria criada!', 'success');
          if (typeof onCreated === 'function') onCreated(targetId);
        });
      }
    );
  }

  function openTopicModal(subjectId, onCreated = null) {
    const sub = appState.subjects.find((s) => s.id === subjectId);
    if (!sub) {
      toast('Selecione ou crie uma matéria primeiro.', 'danger');
      return;
    }

    openModal(
      `Novo Tópico — ${sub.name}`,
      `
      <form id="modalTopicForm" class="stack-form">
        <div class="field-group">
          <label for="mTopName">Nome do Tópico</label>
          <input id="mTopName" class="input" type="text" maxlength="140" required placeholder="Ex: Interpretação de Texto">
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="mCancel">Cancelar</button>
          <button type="submit" class="btn btn-primary">Adicionar Tópico</button>
        </div>
      </form>
      `,
      (body) => {
        body.querySelector('#mTopName').focus();
        body.querySelector('#mCancel').addEventListener('click', closeModal);
        body.querySelector('#modalTopicForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const name = body.querySelector('#mTopName').value.trim();
          if (!name) return;

          const exists = appState.topics.some(
            (t) => t.subjectId === subjectId && t.name.toLowerCase() === name.toLowerCase()
          );
          if (exists) {
            toast('Esse tópico já existe nesta matéria.', 'danger');
            return;
          }

          const created = {
            id: uid('top'),
            subjectId,
            name,
            createdAt: new Date().toISOString(),
          };
          appState.topics.push(created);
          ui.openSubjectIds.add(subjectId);
          closeModal();
          await persistAndRender();
          toast('Tópico adicionado!', 'success');
          if (typeof onCreated === 'function') onCreated(created.id);
        });
      }
    );
  }

  function openBatchTopicsModal(subjectId) {
    const sub = appState.subjects.find((s) => s.id === subjectId);
    if (!sub) return;

    openModal(
      `Colar Tópicos — ${sub.name}`,
      `
      <form id="modalBatchForm" class="stack-form">
        <div class="field-group">
          <label for="mBatchText">Cole os tópicos do edital (um por linha)</label>
          <textarea id="mBatchText" class="textarea" rows="8" required placeholder="1. Compreensão e interpretação de textos&#10;2. Ortografia oficial&#10;3. Crase e regência verbal&#10;4. Concordância nominal e verbal"></textarea>
        </div>
        <label class="checkbox-row">
          <input type="checkbox" id="mStripNums" checked>
          <span>Remover numeração/marcadores do início (ex: "1.2 ", "- ", "• ")</span>
        </label>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="mCancel">Cancelar</button>
          <button type="submit" class="btn btn-primary">Adicionar Tópicos</button>
        </div>
      </form>
      `,
      (body) => {
        body.querySelector('#mBatchText').focus();
        body.querySelector('#mCancel').addEventListener('click', closeModal);
        body.querySelector('#modalBatchForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const raw = body.querySelector('#mBatchText').value;
          const strip = body.querySelector('#mStripNums').checked;
          const lines = raw.split(/\r?\n|;/).map((l) => l.trim()).filter(Boolean);

          const existingNames = new Set(
            appState.topics
              .filter((t) => t.subjectId === subjectId)
              .map((t) => t.name.toLowerCase())
          );

          let added = 0;
          lines.forEach((line) => {
            let clean = line;
            if (strip) {
              clean = clean.replace(/^(?:[-•*–—]+|\d+(?:\.\d+)*\.?\s*[-–)]?)\s*/, '').trim();
            }
            if (!clean) return;
            const key = clean.toLowerCase();
            if (existingNames.has(key)) return;
            existingNames.add(key);
            appState.topics.push({
              id: uid('top'),
              subjectId,
              name: clean.slice(0, 140),
              createdAt: new Date().toISOString(),
            });
            added += 1;
          });

          ui.openSubjectIds.add(subjectId);
          closeModal();
          await persistAndRender();
          toast(
            added > 0
              ? `${added} ${added === 1 ? 'tópico adicionado' : 'tópicos adicionados'}!`
              : 'Nenhum tópico novo (todos já existiam).',
            added > 0 ? 'success' : 'info'
          );
        });
      }
    );
  }

  function openImportFullEditalModal() {
    openModal(
      'Importar Edital Completo (Texto)',
      `
      <form id="modalFullEditalForm" class="stack-form">
        <p class="card-sub" style="margin:0;">
          Use <code># Nome da Matéria</code> para iniciar cada disciplina e coloque os tópicos nas linhas seguintes (um por linha).
        </p>
        <div class="field-group">
          <label for="mFullEdital">Texto do edital</label>
          <textarea id="mFullEdital" class="textarea" rows="10" required placeholder="# Língua Portuguesa&#10;Interpretação de Texto&#10;Crase e Regência&#10;Pontuação&#10;&#10;# Direito Constitucional&#10;Direitos Fundamentais&#10;Organização do Estado"></textarea>
        </div>
        <label class="checkbox-row">
          <input type="checkbox" id="mFullStrip" checked>
          <span>Remover numeração/marcadores dos tópicos</span>
        </label>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="mCancel">Cancelar</button>
          <button type="submit" class="btn btn-primary">Importar Edital</button>
        </div>
      </form>
      `,
      (body) => {
        body.querySelector('#mFullEdital').focus();
        body.querySelector('#mCancel').addEventListener('click', closeModal);
        body.querySelector('#modalFullEditalForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const raw = body.querySelector('#mFullEdital').value;
          const strip = body.querySelector('#mFullStrip').checked;
          const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

          let currentSub = null;
          let addedSubs = 0;
          let addedTops = 0;

          const subByName = new Map(appState.subjects.map((s) => [s.name.toLowerCase(), s]));

          lines.forEach((line) => {
            const subMatch = line.match(/^(?:#+|mat[ée]ria\s*:)\s*(.+)$/i);
            if (subMatch) {
              const sName = subMatch[1].trim().slice(0, 80);
              if (!sName) return;
              const key = sName.toLowerCase();
              if (subByName.has(key)) {
                currentSub = subByName.get(key);
              } else {
                currentSub = {
                  id: uid('sub'),
                  name: sName,
                  color: SUBJECT_COLORS[appState.subjects.length % SUBJECT_COLORS.length],
                  createdAt: new Date().toISOString(),
                };
                appState.subjects.push(currentSub);
                subByName.set(key, currentSub);
                ui.openSubjectIds.add(currentSub.id);
                addedSubs += 1;
              }
              return;
            }

            if (!currentSub) return;
            let tName = line;
            if (strip) {
              tName = tName.replace(/^(?:[-•*–—]+|\d+(?:\.\d+)*\.?\s*[-–)]?)\s*/, '').trim();
            }
            if (!tName) return;
            const exists = appState.topics.some(
              (t) => t.subjectId === currentSub.id && t.name.toLowerCase() === tName.toLowerCase()
            );
            if (!exists) {
              appState.topics.push({
                id: uid('top'),
                subjectId: currentSub.id,
                name: tName.slice(0, 140),
                createdAt: new Date().toISOString(),
              });
              addedTops += 1;
            }
          });

          if (addedSubs === 0 && addedTops === 0) {
            toast('Nenhuma matéria/tópico novo encontrado. Comece cada matéria com "# Nome".', 'danger');
            return;
          }

          closeModal();
          await persistAndRender();
          toast(`Importado: ${addedSubs} matérias e ${addedTops} tópicos!`, 'success');
        });
      }
    );
  }

  function openRenameTopicModal(topicId) {
    const topic = appState.topics.find((t) => t.id === topicId);
    if (!topic) return;

    openModal(
      'Renomear Tópico',
      `
      <form id="modalRenameTopic" class="stack-form">
        <div class="field-group">
          <label for="mRenameVal">Novo nome do tópico</label>
          <input id="mRenameVal" class="input" type="text" maxlength="140" required value="${esc(topic.name)}">
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="mCancel">Cancelar</button>
          <button type="submit" class="btn btn-primary">Salvar</button>
        </div>
      </form>
      `,
      (body) => {
        const inp = body.querySelector('#mRenameVal');
        inp.focus();
        inp.select();
        body.querySelector('#mCancel').addEventListener('click', closeModal);
        body.querySelector('#modalRenameTopic').addEventListener('submit', async (e) => {
          e.preventDefault();
          const name = inp.value.trim();
          if (!name) return;
          topic.name = name;
          closeModal();
          await persistAndRender();
          toast('Tópico renomeado!', 'success');
        });
      }
    );
  }

  async function deleteTopic(topicId) {
    const topic = appState.topics.find((t) => t.id === topicId);
    if (!topic) return;
    const linked = appState.sessions.filter((s) => s.topicId === topicId).length;
    const msg =
      linked > 0
        ? `Excluir o tópico "${topic.name}" e seus ${linked} registros de questões?`
        : `Excluir o tópico "${topic.name}"?`;
    if (!confirm(msg)) return;

    appState.topics = appState.topics.filter((t) => t.id !== topicId);
    appState.sessions = appState.sessions.filter((s) => s.topicId !== topicId);
    await persistAndRender();
    toast('Tópico excluído.', 'info');
  }

  async function deleteSubject(subjectId) {
    const sub = appState.subjects.find((s) => s.id === subjectId);
    if (!sub) return;
    const tCount = appState.topics.filter((t) => t.subjectId === subjectId).length;
    const sCount = appState.sessions.filter((s) => s.subjectId === subjectId).length;
    if (
      !confirm(
        `Excluir a matéria "${sub.name}" junto com ${tCount} tópicos e ${sCount} registros de questões?`
      )
    ) {
      return;
    }

    appState.subjects = appState.subjects.filter((s) => s.id !== subjectId);
    appState.topics = appState.topics.filter((t) => t.subjectId !== subjectId);
    appState.sessions = appState.sessions.filter((s) => s.subjectId !== subjectId);
    ui.openSubjectIds.delete(subjectId);
    await persistAndRender();
    toast('Matéria excluída.', 'info');
  }

  // ==================== BACKUP & CSV EXPORT ====================
  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportBackupJson() {
    appState.settings.lastBackupAt = new Date().toISOString();
    appState = await saveState(appState);
    const payload = buildBackupPayload(appState);
    const filename = `rxconcurso-backup-${todayISO()}.json`;
    downloadFile(filename, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    renderSettingsPanel();
    toast('Backup .json exportado com sucesso!', 'success');
  }

  // ==================== EXECUTIVE PDF REPORT ====================
  function openReportConfigModal(replaceHistory = false) {
    const months = window.RXReport.getAvailableMonths(appState);
    const defaultMonth = months[0] || todayISO().slice(0, 7);
    const savedName = appState.settings.studentName || '';
    const savedPlan = appState.settings.planName || '';
    const savedGoal = appState.settings.dailyQuestionGoal || 20;

    const monthOptions = months
      .map((ym) => `<option value="${esc(ym)}">${esc(window.RXReport.monthLabel(ym))}</option>`)
      .join('');

    openModal(
      'Gerar Relatório Raio-X (PDF)',
      `
      <form id="modalReportForm" class="stack-form">
        <p class="card-sub" style="margin:0;">
          Gera um relatório visual completo de 3 páginas A4 (visão geral e constância, desempenho por disciplina/tópico e cobertura do edital) pronto para salvar em PDF.
        </p>
        <div class="two-cols">
          <div class="field-group">
            <label for="repStudentName">Seu nome</label>
            <input id="repStudentName" class="input" type="text" maxlength="80" placeholder="Ex: Gabriel" value="${esc(savedName)}">
          </div>
          <div class="field-group">
            <label for="repPlanName">Concurso / Plano</label>
            <input id="repPlanName" class="input" type="text" maxlength="80" placeholder="Ex: Investigador PCMG" value="${esc(savedPlan)}">
          </div>
        </div>

        <div class="two-cols">
          <div class="field-group">
            <label for="repPeriodMode">Período da análise</label>
            <select id="repPeriodMode" class="select">
              <option value="month">Mês específico</option>
              <option value="all">Todo o período (acumulado)</option>
            </select>
          </div>
          <div class="field-group" id="repMonthGroup">
            <label for="repMonthKey">Mês</label>
            <select id="repMonthKey" class="select">${monthOptions}</select>
          </div>
        </div>

        <div class="field-group">
          <label for="repDailyGoal">Meta diária de questões (para o calendário de constância)</label>
          <input id="repDailyGoal" class="input" type="number" min="1" max="500" value="${savedGoal}" required>
        </div>

        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" id="mCancel">Cancelar</button>
          <button type="submit" class="btn btn-primary">Visualizar Relatório PDF</button>
        </div>
      </form>
      `,
      (body) => {
        const modeSel = body.querySelector('#repPeriodMode');
        const monthGroup = body.querySelector('#repMonthGroup');
        const monthSel = body.querySelector('#repMonthKey');
        monthSel.value = defaultMonth;

        modeSel.addEventListener('change', () => {
          monthGroup.style.opacity = modeSel.value === 'month' ? '1' : '0.45';
          monthSel.disabled = modeSel.value !== 'month';
        });

        body.querySelector('#mCancel').addEventListener('click', closeModal);
        body.querySelector('#modalReportForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const studentName = body.querySelector('#repStudentName').value.trim();
          const planName = body.querySelector('#repPlanName').value.trim();
          const periodMode = modeSel.value;
          const monthKey = monthSel.value;
          const dailyGoal = Math.max(1, Math.min(500, Number(body.querySelector('#repDailyGoal').value) || 20));

          appState.settings.studentName = studentName;
          appState.settings.planName = planName;
          appState.settings.dailyQuestionGoal = dailyGoal;
          appState = await saveState(appState);

          closeModal(true);
          openReportPreview({ studentName, planName, periodMode, monthKey, dailyGoal }, true);
        });
      },
      replaceHistory
    );
  }

  function openReportPreview(options, replaceHistory = false) {
    const rendered = window.RXReport.renderReportHtml(appState, options);
    $('rxReportPages').innerHTML = rendered.html;
    $('rxReportToolbarSub').textContent = rendered.subtitle;
    $('rxReportOverlay').classList.remove('hidden');
    $('rxReportPages').scrollTop = 0;

    try {
      const stateObj = { rxApp: true, tab: ui.activeTab, layer: 'report' };
      if (replaceHistory) history.replaceState(stateObj, '', `#${ui.activeTab}`);
      else history.pushState(stateObj, '', `#${ui.activeTab}`);
    } catch (_) {}
  }

  function closeReportPreview(fromPopState = false) {
    const isPop = fromPopState === true;
    if ($('rxReportOverlay').classList.contains('hidden')) return;
    $('rxReportOverlay').classList.add('hidden');

    if (!isPop && history.state && history.state.layer === 'report') {
      ignoreNextPopState = true;
      history.back();
    }
  }

  function printReportPdf() {
    const prevTitle = document.title;
    const sub = ($('rxReportToolbarSub').textContent || 'RaioX').replace(/[^\wÀ-ÿ-]+/g, '-');
    document.title = `RXCONCURSO-${sub}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  }

  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let parsedState;
      try {
        parsedState = parseBackupJson(String(reader.result || ''));
      } catch (err) {
        toast(err.message || 'Erro ao ler backup.', 'danger');
        return;
      }

      const subCount = parsedState.subjects.length;
      const topCount = parsedState.topics.length;
      const sesCount = parsedState.sessions.length;

      openModal(
        'Restaurar Backup (.json)',
        `
        <div class="stack-form">
          <p style="margin:0;">Backup válido encontrado:</p>
          <div class="reg-preview">
            <div><strong>${subCount}</strong> matérias · <strong>${topCount}</strong> tópicos · <strong>${sesCount}</strong> registros de questões</div>
          </div>
          <p class="card-sub" style="margin:0;">Como deseja importar esses dados?</p>
          <div class="modal-actions" style="justify-content:stretch;flex-direction:column;">
            <button id="btnRestoreReplace" class="btn btn-primary btn-block" type="button">Substituir todos os dados atuais</button>
            <button id="btnRestoreMerge" class="btn btn-secondary btn-block" type="button">Mesclar com os dados atuais (sem apagar)</button>
            <button id="btnRestoreCancel" class="btn btn-ghost btn-block" type="button">Cancelar</button>
          </div>
        </div>
        `,
        (body) => {
          body.querySelector('#btnRestoreCancel').addEventListener('click', closeModal);
          body.querySelector('#btnRestoreReplace').addEventListener('click', async () => {
            appState = parsedState;
            ui.openSubjectIds.clear();
            closeModal();
            await persistAndRender();
            toast('Backup restaurado (dados substituídos)!', 'success');
          });
          body.querySelector('#btnRestoreMerge').addEventListener('click', async () => {
            const { state: merged, addedSessions } = mergeStates(appState, parsedState);
            appState = merged;
            closeModal();
            await persistAndRender();
            toast(`Backup mesclado! (+${addedSessions} registros novos)`, 'success');
          });
        }
      );
    };
    reader.readAsText(file, 'utf-8');
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    // Navigation tabs
    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    $('btnOpenReportTop').addEventListener('click', () => openReportConfigModal(false));
    $('btnQuickRegister').addEventListener('click', () => openQuickRegister('', ''));
    $('btnToggleTheme').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    });

    // Onboarding
    $('btnStartEdital').addEventListener('click', () => {
      switchTab('edital');
      openSubjectModal();
    });
    $('btnLoadDemo').addEventListener('click', async () => {
      appState = createDemoState();
      if (appState.subjects[0]) ui.openSubjectIds.add(appState.subjects[0].id);
      await persistAndRender();
      toast('Dados de exemplo carregados!', 'success');
    });

    // Painel chart controls
    document.querySelectorAll('[data-chart-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.chartMode = btn.dataset.chartMode;
        document.querySelectorAll('[data-chart-mode]').forEach((b) => b.classList.toggle('active', b === btn));
        renderPainel();
      });
    });
    $('chartSubjectFilter').addEventListener('change', (e) => {
      ui.chartSubjectFilter = e.target.value;
      renderPainel();
    });
    $('chartSortOrder').addEventListener('change', (e) => {
      ui.chartSort = e.target.value;
      renderPainel();
    });

    // Ranking controls
    document.querySelectorAll('[data-rank-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.rankMode = btn.dataset.rankMode;
        document.querySelectorAll('[data-rank-mode]').forEach((b) => b.classList.toggle('active', b === btn));
        renderRanking();
      });
    });
    $('rankSearchInput').addEventListener('input', (e) => {
      ui.rankSearch = e.target.value;
      renderRanking();
    });
    $('rankSubjectFilter').addEventListener('change', (e) => {
      ui.rankSubjectFilter = e.target.value;
      renderRanking();
    });
    $('rankStatusFilter').addEventListener('change', (e) => {
      ui.rankStatusFilter = e.target.value;
      renderRanking();
    });
    $('rankSortSelect').addEventListener('change', (e) => {
      ui.rankSort = e.target.value;
      renderRanking();
    });

    // Register form
    $('regDate').value = todayISO();
    $('regSubject').addEventListener('change', (e) => {
      populateRegisterTopics(e.target.value);
    });

    $('btnInlineAddSubject').addEventListener('click', () => {
      openSubjectModal('', (newSubId) => {
        $('regSubject').value = newSubId;
        populateRegisterTopics(newSubId);
      });
    });

    $('btnInlineAddTopic').addEventListener('click', () => {
      const subId = $('regSubject').value;
      if (!subId) {
        toast('Escolha ou crie uma matéria primeiro.', 'danger');
        return;
      }
      openTopicModal(subId, (newTopId) => {
        $('regSubject').value = subId;
        populateRegisterTopics(subId, newTopId);
      });
    });

    document.querySelectorAll('[data-input-mode]').forEach((btn) => {
      btn.addEventListener('click', () => setInputMode(btn.dataset.inputMode));
    });

    $('regFieldA').addEventListener('input', updateRegisterPreview);
    $('regFieldB').addEventListener('input', updateRegisterPreview);
    $('btnCancelEditSession').addEventListener('click', cancelEditSession);

    $('sessionForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const subjectId = $('regSubject').value;
      const topicId = $('regTopic').value;
      const date = $('regDate').value || todayISO();
      const note = $('regNote').value.trim();

      if (!subjectId || !topicId) {
        toast('Selecione a matéria e o tópico.', 'danger');
        return;
      }

      const { total, correct, wrong, errorMsg } = computeRegisterNumbers();
      if (errorMsg) {
        toast(errorMsg, 'danger');
        return;
      }
      if (total <= 0) {
        toast('Informe pelo menos 1 questão respondida.', 'danger');
        return;
      }

      const editId = $('editSessionId').value;
      if (editId) {
        const existing = appState.sessions.find((s) => s.id === editId);
        if (existing) {
          existing.subjectId = subjectId;
          existing.topicId = topicId;
          existing.total = total;
          existing.correct = correct;
          existing.wrong = wrong;
          existing.date = date;
          existing.note = note;
        }
        cancelEditSession();
        await persistAndRender();
        toast('Registro atualizado!', 'success');
      } else {
        appState.sessions.push({
          id: uid('ses'),
          subjectId,
          topicId,
          total,
          correct,
          wrong,
          date,
          note,
          createdAt: new Date().toISOString(),
        });
        $('regFieldA').value = '';
        $('regFieldB').value = '';
        $('regNote').value = '';
        updateRegisterPreview();
        await persistAndRender();
        toast(`Salvo: ${correct}/${total} acertos (${formatPct((correct / total) * 100)})!`, 'success');
      }
    });

    $('historySubjectFilter').addEventListener('change', (e) => {
      ui.historySubjectFilter = e.target.value;
      renderRegisterHistory();
    });

    // Edital actions
    $('btnAddSubject').addEventListener('click', () => openSubjectModal());
    $('btnImportFullEdital').addEventListener('click', () => openImportFullEditalModal());

    // Backup & settings
    $('btnExportJson').addEventListener('click', exportBackupJson);
    $('btnExportPdfReport').addEventListener('click', () => openReportConfigModal(false));
    $('btnReportConfigure').addEventListener('click', () => {
      closeReportPreview(true);
      openReportConfigModal(true);
    });
    $('btnReportPrintPdf').addEventListener('click', printReportPdf);
    $('btnReportClose').addEventListener('click', () => closeReportPreview(false));
    $('btnImportJson').addEventListener('click', () => {
      $('fileImportJson').value = '';
      $('fileImportJson').click();
    });
    $('fileImportJson').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      handleImportFile(file);
    });

    const syncSettingsPreview = () => {
      const w = Math.max(10, Math.min(95, Number($('settingWarningMin').value) || 60));
      const s = Math.max(w + 1, Math.min(100, Number($('settingStrongMin').value) || 80));
      updateBandPreviewLabels(w, s);
    };
    $('settingWarningMin').addEventListener('input', syncSettingsPreview);
    $('settingStrongMin').addEventListener('input', syncSettingsPreview);

    $('settingsForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const warn = Number($('settingWarningMin').value);
      const strong = Number($('settingStrongMin').value);
      if (!Number.isFinite(warn) || !Number.isFinite(strong) || warn >= strong) {
        toast('A meta "Forte" deve ser maior que o valor de "Atenção".', 'danger');
        return;
      }
      appState.settings.warningMin = warn;
      appState.settings.strongMin = strong;
      await persistAndRender();
      toast('Metas de desempenho atualizadas!', 'success');
    });

    $('btnLoadDemoFromSettings').addEventListener('click', async () => {
      if (
        appState.subjects.length > 0 &&
        !confirm('Carregar o edital de exemplo substituirá os dados atuais. Deseja continuar?')
      ) {
        return;
      }
      appState = createDemoState();
      if (appState.subjects[0]) ui.openSubjectIds.add(appState.subjects[0].id);
      await persistAndRender();
      toast('Exemplo carregado! Confira o Painel e o Ranking.', 'success');
    });

    $('btnClearSessions').addEventListener('click', async () => {
      if (!confirm('Zerar todo o histórico de questões? Suas matérias e tópicos do edital serão mantidos.')) return;
      appState.sessions = [];
      cancelEditSession();
      await persistAndRender();
      toast('Histórico de questões zerado.', 'info');
    });

    $('btnResetAll').addEventListener('click', async () => {
      if (!confirm('Apagar TUDO (matérias, tópicos e histórico de questões)? Esta ação não pode ser desfeita.')) return;
      appState = createEmptyState();
      ui.openSubjectIds.clear();
      cancelEditSession();
      await persistAndRender();
      toast('Todos os dados foram apagados.', 'info');
    });

    // Modal closing
    $('btnCloseModal').addEventListener('click', () => closeModal(false));
    $('modalBackdrop').addEventListener('click', (e) => {
      if (e.target === $('modalBackdrop')) closeModal(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!$('modalBackdrop').classList.contains('hidden')) closeModal(false);
        else if (!$('rxReportOverlay').classList.contains('hidden')) closeReportPreview(false);
      }
    });

    // PWA Install Prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      ui.deferredInstallPrompt = e;
      $('btnInstallApp').classList.remove('hidden');
    });
    $('btnInstallApp').addEventListener('click', async () => {
      if (!ui.deferredInstallPrompt) return;
      ui.deferredInstallPrompt.prompt();
      await ui.deferredInstallPrompt.userChoice;
      ui.deferredInstallPrompt = null;
      $('btnInstallApp').classList.add('hidden');
    });
  }

  // ==================== SERVICE WORKER ====================
  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
    }
  }

  // ==================== BOOT ====================
  async function init() {
    initTheme();
    bindEvents();
    initHistoryNavigation();
    appState = await loadState();
    analytics = computeAnalytics(appState);
    renderAll();
    updateRegisterPreview();
    registerServiceWorker();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
