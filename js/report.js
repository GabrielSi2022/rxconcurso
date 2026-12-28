/* ==========================================================================
   RXCONCURSO — Executive 3-Page Raio-X Individual PDF Generator
   Focused 100% on Questions, Accuracy %, Consistency & Edital Coverage
   ========================================================================== */

(function (global) {
  'use strict';

  const MONTHS_PT = [
    'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
    'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
  ];

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function fmtDateBR(iso) {
    if (!iso || typeof iso !== 'string') return '--/--/----';
    const p = iso.split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
  }

  function fmtPctInt(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return '0%';
    return Math.round(val) + '%';
  }

  function fmtPctDec(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return '0,0%';
    return val.toFixed(1).replace('.', ',') + '%';
  }

  function getMonthDays(year, monthIndex0) {
    return new Date(year, monthIndex0 + 1, 0).getDate();
  }

  function prevMonthKey(ym) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  }

  function monthLabel(ym) {
    const [y, m] = ym.split('-').map(Number);
    return `${MONTHS_PT[m - 1]} ${y}`;
  }

  function monthNameOnly(ym) {
    const [, m] = ym.split('-').map(Number);
    return MONTHS_PT[m - 1];
  }

  function svgDonut(pct, size, stroke, color, bgColor, textColor) {
    const safePct = Math.max(0, Math.min(100, Number(pct) || 0));
    const r = (size - stroke) / 2;
    const circ = 2 * Math.PI * r;
    const dash = (safePct / 100) * circ;
    const label = safePct % 1 === 0 ? `${Math.round(safePct)}%` : `${safePct.toFixed(1).replace('.', ',')}%`;
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${bgColor}" stroke-width="${stroke}" />
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
          stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}" stroke-linecap="round"
          transform="rotate(-90 ${size / 2} ${size / 2})" />
        <text x="50%" y="54%" text-anchor="middle" fill="${textColor}" font-size="${size > 68 ? 13 : 11}" font-weight="800">${esc(label)}</text>
      </svg>
    `;
  }

  function getAvailableMonths(state) {
    const set = new Set();
    const today = global.RXStorage.todayISO();
    set.add(today.slice(0, 7));
    (state.sessions || []).forEach((s) => {
      if (s.date && s.date.length >= 7) set.add(s.date.slice(0, 7));
    });
    return Array.from(set).sort().reverse();
  }

  function buildPeriodAnalytics(state, options) {
    const mode = options.periodMode || 'month'; // 'month' | 'all'
    const monthKey = options.monthKey || global.RXStorage.todayISO().slice(0, 7);
    const dailyGoal = Math.max(1, Number(options.dailyGoal || state.settings?.dailyQuestionGoal || 20));
    const settings = state.settings || { warningMin: 60, strongMin: 80 };

    const allAnalytics = global.RXAnalytics.computeAnalytics(state);

    let periodSessions = state.sessions;
    let prevSessions = [];
    let periodLabelUpper = 'ACUMULADO GERAL';
    let periodShort = 'Todo o período';
    let heroSuffix = 'análise geral de questões.';
    let calendarMonthKey = monthKey;
    let periodRangeText = 'Desde o início';

    if (mode === 'month') {
      periodSessions = state.sessions.filter((s) => s.date && s.date.startsWith(monthKey));
      const pKey = prevMonthKey(monthKey);
      prevSessions = state.sessions.filter((s) => s.date && s.date.startsWith(pKey));

      const [y, m] = monthKey.split('-').map(Number);
      const lastDay = getMonthDays(y, m - 1);
      periodLabelUpper = monthLabel(monthKey).toUpperCase();
      periodShort = monthLabel(monthKey);
      heroSuffix = `análise do mês de ${monthNameOnly(monthKey)}.`;
      periodRangeText = `01/${pad2(m)}/${y} a ${pad2(lastDay)}/${pad2(m)}/${y}`;
      calendarMonthKey = monthKey;
    } else {
      const sortedDates = state.sessions.map((s) => s.date).filter(Boolean).sort();
      if (sortedDates.length > 0) {
        periodRangeText = `${fmtDateBR(sortedDates[0])} a ${fmtDateBR(sortedDates[sortedDates.length - 1])}`;
        calendarMonthKey = sortedDates[sortedDates.length - 1].slice(0, 7);
      }
    }

    const periodState = { ...state, sessions: periodSessions };
    const periodAnalytics = global.RXAnalytics.computeAnalytics(periodState);

    const prevState = { ...state, sessions: prevSessions };
    const prevAnalytics = global.RXAnalytics.computeAnalytics(prevState);

    // Calendar & streaks based on calendarMonthKey
    const [cy, cm] = calendarMonthKey.split('-').map(Number);
    const totalDaysInCal = getMonthDays(cy, cm - 1);
    const calDailyMap = new Map();
    state.sessions.forEach((s) => {
      if (s.date && s.date.startsWith(calendarMonthKey)) {
        calDailyMap.set(s.date, (calDailyMap.get(s.date) || 0) + s.total);
      }
    });

    let activeDays = 0;
    let goalMetDays = 0;
    let maxStreak = 0;
    let curStreak = 0;
    let maxGap = 0;
    let curGap = 0;

    const calDays = [];
    for (let d = 1; d <= totalDaysInCal; d++) {
      const iso = `${cy}-${pad2(cm)}-${pad2(d)}`;
      const qty = calDailyMap.get(iso) || 0;
      if (qty > 0) {
        activeDays += 1;
        curStreak += 1;
        if (curStreak > maxStreak) maxStreak = curStreak;
        curGap = 0;
      } else {
        curGap += 1;
        if (curGap > maxGap) maxGap = curGap;
        curStreak = 0;
      }
      if (qty >= dailyGoal) goalMetDays += 1;
      calDays.push({ day: d, iso, qty });
    }

    // Build calendar weeks (Monday-first: S T Q Q S S D)
    const firstDow = (new Date(cy, cm - 1, 1).getDay() + 6) % 7; // 0=Mon..6=Sun
    const weeks = [];
    let currentWeek = { startDay: null, endDay: null, totalQ: 0, daysCount: 0 };

    calDays.forEach((cell, idx) => {
      const dow = (firstDow + idx) % 7;
      if (dow === 0 && currentWeek.daysCount > 0) {
        weeks.push(currentWeek);
        currentWeek = { startDay: null, endDay: null, totalQ: 0, daysCount: 0 };
      }
      if (currentWeek.startDay === null) currentWeek.startDay = cell.day;
      currentWeek.endDay = cell.day;
      currentWeek.totalQ += cell.qty;
      currentWeek.daysCount += 1;
    });
    if (currentWeek.daysCount > 0) weeks.push(currentWeek);

    weeks.forEach((w) => {
      w.goalQ = w.daysCount * dailyGoal;
      w.label = `${pad2(w.startDay)}/${pad2(cm)}–${pad2(w.endDay)}/${pad2(cm)}`;
    });

    return {
      mode,
      monthKey,
      calendarMonthKey,
      prevMonthName: mode === 'month' ? monthNameOnly(prevMonthKey(monthKey)) : '',
      periodLabelUpper,
      periodShort,
      heroSuffix,
      periodRangeText,
      dailyGoal,
      settings,
      allAnalytics,
      periodAnalytics,
      prevAnalytics,
      cal: {
        year: cy,
        month: cm,
        firstDow,
        totalDays: totalDaysInCal,
        days: calDays,
        activeDays,
        goalMetDays,
        maxStreak,
        maxGap,
        weeks,
      },
    };
  }

  function buildExecutiveSummary(data, studentName) {
    const p = data.periodAnalytics;
    const g = p.global;
    const cal = data.cal;
    const warn = data.settings.warningMin;
    const strong = data.settings.strongMin;

    if (g.totalQuestions === 0) {
      return `Ainda não há questões registradas ${data.mode === 'month' ? `em <b>${esc(monthNameOnly(data.monthKey))}</b>` : 'neste período'}. Comece lançando suas primeiras baterias na aba Registrar para gerar o diagnóstico completo por disciplina e tópico.`;
    }

    const constanciaText =
      cal.activeDays >= Math.round(cal.totalDays * 0.7)
        ? 'excelente'
        : cal.activeDays >= Math.round(cal.totalDays * 0.4)
        ? 'consistente'
        : 'em construção';

    const attentionSubs = p.worstSubjects.filter((s) => s.accuracyPct < strong);
    const attentionList = attentionSubs
      .slice(0, 8)
      .map((s) => `<b>${esc(s.name)}</b> (${fmtPctInt(s.accuracyPct)})`)
      .join(', ');

    const bestSub = p.bestSubjects[0];
    const periodPhrase = data.mode === 'month' ? `em ${esc(monthNameOnly(data.monthKey))}` : 'no acumulado geral';

    let text = `Você resolveu <b>${g.totalQuestions.toLocaleString('pt-BR')} questões</b> ${periodPhrase}, com <b>${g.totalCorrect} acertos</b> e <b>${g.totalWrong} erros</b> (<b>${fmtPctDec(g.accuracyPct)}</b> de aproveitamento). `;
    text += `No calendário de ${esc(monthNameOnly(data.calendarMonthKey))}, sua constância foi <b>${constanciaText}</b>: <b>${cal.activeDays} dias</b> praticando questões em ${cal.totalDays}, com sequência máxima de <b>${cal.maxStreak} dias</b> e meta diária (${data.dailyGoal}q) cumprida em <b>${cal.goalMetDays} dias</b>. `;

    if (attentionList) {
      text += `As disciplinas que pedem atenção (abaixo da meta de ${strong}%) são: ${attentionList}. `;
    } else if (bestSub) {
      text += `Excelente desempenho: todas as disciplinas praticadas atingiram ou superaram sua meta de ${strong}%! `;
    }

    if (bestSub) {
      text += `O destaque positivo foi <b>${esc(bestSub.name)}</b> com <b>${fmtPctInt(bestSub.accuracyPct)}</b> de acerto.`;
    }
    return text;
  }

  function renderCalendarHtml(cal, dailyGoal) {
    const prevMonthTotal = getMonthDays(cal.year, cal.month - 2);
    let cellsHtml = '';

    for (let i = 0; i < cal.firstDow; i++) {
      const dNum = prevMonthTotal - cal.firstDow + 1 + i;
      cellsHtml += `<div class="rx-cal-cell rx-cal-pad"><span class="rx-cal-day">${dNum}</span><span></span></div>`;
    }

    cal.days.forEach((cell) => {
      let cls = 'rx-cal-zero';
      if (cell.qty >= dailyGoal) cls = 'rx-cal-met';
      else if (cell.qty > 0) cls = 'rx-cal-part';

      cellsHtml += `
        <div class="rx-cal-cell ${cls}">
          <span class="rx-cal-day">${cell.day}</span>
          <span class="rx-cal-qty">${cell.qty}q</span>
        </div>
      `;
    });

    const totalCells = cal.firstDow + cal.totalDays;
    const rem = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
    for (let i = 1; i <= rem; i++) {
      cellsHtml += `<div class="rx-cal-cell rx-cal-pad"><span class="rx-cal-day">${i}</span><span></span></div>`;
    }

    return `
      <div class="rx-cal-dow">
        <span>S</span><span>T</span><span>Q</span><span>Q</span><span>S</span><span>S</span><span>D</span>
      </div>
      <div class="rx-cal-grid">${cellsHtml}</div>
      <div class="rx-cal-legend">
        <span class="rx-leg-item"><i class="rx-leg-sq" style="background:#111216;"></i> Meta (&ge;${dailyGoal}q)</span>
        <span class="rx-leg-item"><i class="rx-leg-sq" style="background:#f3e6c5;border:1px solid #d7b76c;"></i> Praticou parte</span>
        <span class="rx-leg-item"><i class="rx-leg-sq" style="background:#fff;border:1.2px solid #d45b60;"></i> Sem questões</span>
      </div>
    `;
  }

  function renderWeeklyBarsHtml(weeks) {
    const maxVal = Math.max(
      1,
      ...weeks.map((w) => Math.max(w.totalQ, w.goalQ))
    );

    const cols = weeks
      .map((w) => {
        const trackPct = Math.max(18, Math.round((w.goalQ / maxVal) * 100));
        const fillRatio = w.goalQ > 0 ? Math.min(100, Math.round((w.totalQ / Math.max(w.goalQ, w.totalQ)) * 100)) : 0;
        const barPct = Math.round((w.totalQ / maxVal) * 100);
        const cls = w.totalQ === 0 ? 'empty' : w.totalQ >= w.goalQ ? 'met' : 'partial';
        const effectiveTrack = Math.max(trackPct, barPct);
        const innerH = effectiveTrack > 0 ? Math.min(100, Math.round((barPct / effectiveTrack) * 100)) : 0;

        return `
          <div class="rx-week-col">
            <span class="rx-week-meta">meta ${w.goalQ}q</span>
            <div style="width:100%;flex:1;display:flex;align-items:flex-end;">
              <div class="rx-week-track" style="height:${effectiveTrack}%;">
                <div class="rx-week-bar ${cls}" style="height:${w.totalQ > 0 ? Math.max(16, innerH) : 16}%;">
                  ${w.totalQ}q
                </div>
              </div>
            </div>
            <span class="rx-week-label">${esc(w.label)}</span>
          </div>
        `;
      })
      .join('');

    return `<div class="rx-week-chart">${cols}</div>`;
  }

  function renderReportHtml(state, options) {
    const data = buildPeriodAnalytics(state, options);
    const studentName = (options.studentName || state.settings?.studentName || 'Concurseiro').trim() || 'Concurseiro';
    const planName = (options.planName || state.settings?.planName || 'Edital Personalizado').trim() || 'Edital Personalizado';

    const p = data.periodAnalytics;
    const g = p.global;
    const allG = data.allAnalytics.global;
    const prevG = data.prevAnalytics.global;
    const cal = data.cal;

    const daysPct = cal.totalDays > 0 ? (cal.activeDays / cal.totalDays) * 100 : 0;
    const covPct = allG.topicsCount > 0 ? (allG.practicedTopicsCount / allG.topicsCount) * 100 : 0;
    const accVal = g.accuracyPct ?? 0;
    const errVal = g.errorPct ?? 0;
    const avgPerActiveDay = cal.activeDays > 0 ? Math.round(g.totalQuestions / cal.activeDays) : 0;

    const generatedAt = fmtDateBR(global.RXStorage.todayISO());

    const prevQNote =
      data.mode === 'month'
        ? prevG.totalQuestions > 0
          ? `${g.totalQuestions - prevG.totalQuestions >= 0 ? '+' : ''}${g.totalQuestions - prevG.totalQuestions} vs ${data.prevMonthName}`
          : `sem questões em ${data.prevMonthName}`
        : `${g.sessionsCount} baterias registradas`;

    const prevAccNote =
      data.mode === 'month'
        ? prevG.totalQuestions > 0
          ? `${accVal - prevG.accuracyPct >= 0 ? '▲ +' : '▼ '}${Math.abs(accVal - prevG.accuracyPct).toFixed(1).replace('.', ',')} pp vs ${data.prevMonthName}`
          : `sem questões em ${data.prevMonthName}`
        : `${g.totalCorrect} acertos no total`;

    // ==================== PAGE 1 ====================
    const page1 = `
      <section class="rx-pdf-page">
        <header class="rx-hero">
          <div class="rx-hero-top">
            <div class="rx-emblem-row">
              <div class="rx-shield">RX</div>
              <div class="rx-brand-stack">
                <span class="rx-brand-kicker">SISTEMA DE DESEMPENHO</span>
                <span class="rx-brand-main">RXCONCURSO</span>
              </div>
            </div>
            <div style="text-align:right;font-size:10px;color:#c9a24b;font-weight:700;letter-spacing:0.1em;">
              RELATÓRIO EXECUTIVO
            </div>
          </div>

          <div class="rx-hero-kicker">RAIO X INDIVIDUAL · ${esc(data.periodLabelUpper)}</div>
          <h1 class="rx-hero-title">
            ${esc(studentName)}, essa é a sua <span class="rx-gold">${esc(data.heroSuffix)}</span>
          </h1>

          <div class="rx-hero-pills">
            <span class="rx-pill-dark"><b>PLANO</b> ${esc(planName)}</span>
            <span class="rx-pill-dark"><b>PERÍODO</b> ${esc(data.periodRangeText)}</span>
            <span class="rx-pill-dark"><b>META</b> ${data.settings.strongMin}% acerto · ${data.dailyGoal} q/dia</span>
          </div>
        </header>

        <div class="rx-body rx-body-overlap">
          <!-- 4 KPI Row -->
          <div class="rx-kpi-row">
            <div class="rx-kpi-box">
              ${svgDonut(daysPct, 58, 7, '#c9a24b', '#ece7da', '#141518')}
              <div>
                <div class="rx-kpi-big">${cal.activeDays}<small>/${cal.totalDays}</small></div>
                <div class="rx-kpi-lbl">Dias com questões</div>
                <div class="rx-kpi-note">${esc(monthNameOnly(data.calendarMonthKey))}</div>
              </div>
            </div>

            <div class="rx-kpi-box">
              ${svgDonut(covPct, 58, 7, '#c9a24b', '#ece7da', '#141518')}
              <div>
                <div class="rx-kpi-big">${allG.practicedTopicsCount}<small>/${allG.topicsCount}</small></div>
                <div class="rx-kpi-lbl">Tópicos do edital</div>
                <div class="rx-kpi-note">${allG.subjectsCount} matérias cadastradas</div>
              </div>
            </div>

            <div class="rx-kpi-box rx-kpi-box-col">
              <div>
                <div class="rx-kpi-big">${g.totalQuestions.toLocaleString('pt-BR')}</div>
                <div class="rx-kpi-lbl">Questões resolvidas</div>
              </div>
              <div class="rx-mini-bar-wrap">
                <div class="rx-mini-bar-ok" style="width:${g.totalQuestions > 0 ? accVal.toFixed(1) : 0}%"></div>
                <div class="rx-mini-bar-err" style="width:${g.totalQuestions > 0 ? errVal.toFixed(1) : 0}%"></div>
              </div>
              <div class="rx-kpi-note">${g.totalCorrect} certas · ${g.totalWrong} erradas<br>${esc(prevQNote)}</div>
            </div>

            <div class="rx-kpi-box rx-kpi-box-col">
              <div>
                <div class="rx-kpi-big">${g.totalQuestions > 0 ? fmtPctInt(accVal) : '--%'}</div>
                <div class="rx-kpi-lbl">Taxa de acerto</div>
              </div>
              <div class="rx-mini-bar-wrap">
                <div class="rx-mini-bar-gold" style="width:${g.totalQuestions > 0 ? accVal.toFixed(1) : 0}%"></div>
                <div class="rx-mini-target-tick" style="left:${data.settings.strongMin}%"></div>
              </div>
              <div class="rx-kpi-note">referência: ${data.settings.strongMin}% ou mais<br>${esc(prevAccNote)}</div>
            </div>
          </div>

          <!-- Resumo Executivo -->
          <div class="rx-card rx-summary-card">
            <div class="rx-summary-badge">
              <strong>RX</strong>
              <span>RESUMO</span>
            </div>
            <div>
              <div class="rx-kicker">RESUMO DO ${data.mode === 'month' ? 'MÊS' : 'PERÍODO'}</div>
              <p class="rx-summary-text">${buildExecutiveSummary(data, studentName)}</p>
            </div>
          </div>

          <!-- Calendar + Weekly Volume -->
          <div class="rx-two-col">
            <div class="rx-card">
              <div class="rx-kicker">CONSTÂNCIA</div>
              <h2 class="rx-card-title">Como foi sua rotina</h2>
              <p class="rx-card-sub">Questões por dia em ${esc(monthLabel(data.calendarMonthKey))}.</p>
              ${renderCalendarHtml(cal, data.dailyGoal)}
            </div>

            <div class="rx-card">
              <div class="rx-kicker">VOLUME</div>
              <h2 class="rx-card-title">Questões <span class="rx-gold">por semana</span></h2>
              <p class="rx-card-sub">Barra dourada = bateu a meta semanal · fundo bege = meta (${data.dailyGoal}q/dia).</p>
              ${renderWeeklyBarsHtml(cal.weeks)}
            </div>
          </div>

          <!-- Bottom 4 Metric Tiles -->
          <div class="rx-tiles-row">
            <div class="rx-tile dark">
              <div class="rx-tile-val">${cal.maxStreak} <small>dias</small></div>
              <div class="rx-tile-lbl">maior sequência resolvendo questões sem parar</div>
            </div>
            <div class="rx-tile">
              <div class="rx-tile-val">${cal.maxGap} <small>dias</small></div>
              <div class="rx-tile-lbl">maior sequência sem resolver questões</div>
            </div>
            <div class="rx-tile">
              <div class="rx-tile-val">${cal.goalMetDays} <small>de ${cal.totalDays}</small></div>
              <div class="rx-tile-lbl">dias com a meta diária (${data.dailyGoal}q) cumprida</div>
            </div>
            <div class="rx-tile">
              <div class="rx-tile-val">${avgPerActiveDay} <small>q/dia</small></div>
              <div class="rx-tile-lbl">média de questões por dia ativo no período</div>
            </div>
          </div>
        </div>

        <footer class="rx-footer">
          <div class="rx-footer-left">
            <span class="rx-shield rx-shield-sm">RX</span>
            <span>RXCONCURSO · Raio-X de Questões</span>
          </div>
          <span>Gerado em ${esc(generatedAt)} · ${esc(data.periodShort)} · página 1 de 3</span>
        </footer>
      </section>
    `;

    // ==================== PAGE 2: DESEMPENHO POR DISCIPLINA & TÓPICOS ====================
    const practicedSubs = [...p.bestSubjects];
    const maxSubsToShow = 14;
    const shownSubs = practicedSubs.slice(0, maxSubsToShow);
    const warnLine = data.settings.warningMin;
    const strongLine = data.settings.strongMin;
    const globalAvgPct = g.accuracyPct ?? 0;

    const perfRowsHtml = shownSubs.length
      ? shownSubs
          .map((sub) => {
            const pct = sub.accuracyPct;
            const statusText = sub.band === 'strong' ? 'PONTO FORTE' : sub.band === 'warning' ? 'ATENÇÃO' : 'PRIORIDADE';
            return `
              <div class="rx-perf-row">
                <div class="rx-perf-name" title="${esc(sub.name)}">${esc(sub.name)}</div>
                <div class="rx-perf-subqty">${sub.total}q</div>
                <div class="rx-perf-track">
                  <div class="rx-perf-fill ${sub.band}" style="width:${Math.max(4, pct).toFixed(1)}%"></div>
                  <div class="rx-ref-line" style="left:${warnLine}%"></div>
                  <div class="rx-ref-line" style="left:${strongLine}%"></div>
                  ${g.totalQuestions > 0 ? `<div class="rx-avg-marker" style="left:${globalAvgPct.toFixed(1)}%"></div>` : ''}
                </div>
                <div class="rx-perf-pct">${fmtPctInt(pct)}</div>
                <div class="rx-status-pill ${sub.band}">${statusText}</div>
              </div>
            `;
          })
          .join('')
      : `<div style="padding:26px;text-align:center;color:#7b7e86;font-size:12px;">Nenhuma disciplina com questões registradas neste período.</div>`;

    const bestSub = p.bestSubjects[0];
    const worstSub = p.worstSubjects[0];
    const aboveAvgCount = practicedSubs.filter((s) => s.accuracyPct >= globalAvgPct).length;
    const strongSubsCount = practicedSubs.filter((s) => s.band === 'strong').length;

    const worstTopicsTop = p.worstTopics.slice(0, 5);
    const worstIds = new Set(worstTopicsTop.map((t) => t.id));
    const bestTopicsTop = p.bestTopics.filter((t) => !worstIds.has(t.id)).slice(0, 5);

    const renderDiagTopics = (list, type) => {
      if (!list.length) {
        return `<div style="font-size:10.5px;color:#7d8088;padding:10px 0;">Sem tópicos praticados no período.</div>`;
      }
      return list
        .map(
          (t) => `
          <div class="rx-diag-item">
            <div style="min-width:0;">
              <div class="rx-diag-name">${esc(t.name)}</div>
              <div class="rx-diag-sub">${esc(t.subjectName)} · ${t.correct}/${t.total} acertos</div>
            </div>
            <div class="rx-diag-score ${type}">${fmtPctInt(t.accuracyPct)}</div>
          </div>
        `
        )
        .join('');
    };

    const page2 = `
      <section class="rx-pdf-page">
        <header class="rx-slim-header">
          <div class="rx-shield">RX</div>
          <div class="rx-slim-center">
            <div class="rx-slim-title">RAIO X INDIVIDUAL · <span class="rx-gold">DESEMPENHO</span></div>
            <div class="rx-slim-sub">${esc(studentName)} · ${esc(planName)} · ${esc(data.periodRangeText)}</div>
          </div>
          <div class="rx-brand-stack" style="text-align:right;">
            <span class="rx-brand-kicker">APP</span>
            <span class="rx-brand-main" style="font-size:12px;">RXCONCURSO</span>
          </div>
        </header>

        <div class="rx-body rx-body-padded">
          <div class="rx-card">
            <div class="rx-kicker">QUESTÕES</div>
            <h2 class="rx-card-title">Seus acertos <span class="rx-gold">por disciplina</span></h2>
            <p class="rx-card-sub">
              Tracejados em ${warnLine}% e ${strongLine}%: abaixo de ${warnLine}% é prioridade. O marcador dourado mostra sua média geral (${fmtPctInt(globalAvgPct)}).
            </p>
            <div class="rx-perf-list">${perfRowsHtml}</div>
            <div class="rx-perf-legend">
              <span>--- linhas de ${warnLine}% e ${strongLine}%</span>
              <span><b style="color:#c9a24b;">|</b> sua média geral (${fmtPctDec(globalAvgPct)})</span>
              <span><b style="color:#111216;">■</b> Ponto Forte (&ge;${strongLine}%)</span>
              <span><b style="color:#c9a24b;">■</b> Atenção (${warnLine}%–${strongLine - 1}%)</span>
              <span><b style="color:#b8292f;">■</b> Prioridade (&lt;${warnLine}%)</span>
            </div>
          </div>

          <div class="rx-tiles-row">
            <div class="rx-tile dark">
              <div class="rx-tile-val">${bestSub ? fmtPctInt(bestSub.accuracyPct) : '--%'}</div>
              <div class="rx-tile-lbl"><b>Melhor disciplina</b><br>${esc(bestSub ? bestSub.name : 'Sem dados')}</div>
            </div>
            <div class="rx-tile">
              <div class="rx-tile-val" style="color:#b8292f;">${worstSub ? fmtPctInt(worstSub.accuracyPct) : '--%'}</div>
              <div class="rx-tile-lbl"><b>Menor acerto</b><br>${esc(worstSub ? worstSub.name : 'Sem dados')}</div>
            </div>
            <div class="rx-tile">
              <div class="rx-tile-val">${aboveAvgCount} <small>de ${practicedSubs.length}</small></div>
              <div class="rx-tile-lbl"><b>Acima da média geral</b><br>disciplinas &ge; ${fmtPctInt(globalAvgPct)}</div>
            </div>
            <div class="rx-tile">
              <div class="rx-tile-val">${strongSubsCount} <small>de ${practicedSubs.length}</small></div>
              <div class="rx-tile-lbl"><b>Pontos fortes</b><br>disciplinas com ${strongLine}% ou mais</div>
            </div>
          </div>

          <div class="rx-card" style="flex:1;">
            <div class="rx-kicker">DIAGNÓSTICO POR TÓPICO</div>
            <h2 class="rx-card-title">Onde focar <span class="rx-gold">suas revisões</span></h2>
            <p class="rx-card-sub">Os 5 tópicos com menor percentual de acerto e os 5 tópicos mais dominados no período.</p>
            <div class="rx-topics-diag-grid">
              <div class="rx-diag-col crit">
                <h4>Tópicos Prioritários (Menor Acerto)</h4>
                <div class="rx-diag-list">${renderDiagTopics(worstTopicsTop, 'crit')}</div>
              </div>
              <div class="rx-diag-col best">
                <h4>Tópicos Dominados (Maior Acerto)</h4>
                <div class="rx-diag-list">${renderDiagTopics(bestTopicsTop, 'best')}</div>
              </div>
            </div>
          </div>
        </div>

        <footer class="rx-footer">
          <div class="rx-footer-left">
            <span class="rx-shield rx-shield-sm">RX</span>
            <span>RXCONCURSO · Raio-X de Questões</span>
          </div>
          <span>Gerado em ${esc(generatedAt)} · ${esc(data.periodShort)} · página 2 de 3</span>
        </footer>
      </section>
    `;

    // ==================== PAGE 3: COBERTURA DO EDITAL ====================
    const allSubsByCoverage = [...data.allAnalytics.subjects]
      .map((s) => ({
        ...s,
        covPct: s.topicsCount > 0 ? (s.practicedTopicsCount / s.topicsCount) * 100 : 0,
      }))
      .sort((a, b) => b.covPct - a.covPct || b.total - a.total);

    const shownCov = allSubsByCoverage.slice(0, 15);
    const covRowsHtml = shownCov.length
      ? shownCov
          .map(
            (sub) => `
          <div class="rx-cov-row">
            <div class="rx-perf-name" title="${esc(sub.name)}">${esc(sub.name)}</div>
            <div class="rx-cov-track">
              <div class="rx-cov-fill ${sub.covPct < 40 ? 'low' : ''}" style="width:${Math.max(sub.covPct > 0 ? 4 : 0, sub.covPct).toFixed(1)}%"></div>
            </div>
            <div class="rx-perf-pct">${fmtPctInt(sub.covPct)}</div>
            <div class="rx-cov-meta">${sub.practicedTopicsCount}/${sub.topicsCount} tóp. · ${sub.total}q</div>
          </div>
        `
          )
          .join('')
      : `<div style="padding:26px;text-align:center;color:#7b7e86;font-size:12px;">Cadastre disciplinas e tópicos na aba Edital &amp; Dados para acompanhar sua cobertura.</div>`;

    const strongTopicsTotal = data.allAnalytics.bandCounts.strong;
    const pendingTopicsTotal = data.allAnalytics.bandCounts.unstarted;

    const page3 = `
      <section class="rx-pdf-page">
        <header class="rx-slim-header">
          <div class="rx-shield">RX</div>
          <div class="rx-slim-center">
            <div class="rx-slim-title">RAIO X INDIVIDUAL · <span class="rx-gold">EDITAL</span></div>
            <div class="rx-slim-sub">${esc(studentName)} · ${esc(planName)} · ${esc(data.periodRangeText)}</div>
          </div>
          <div class="rx-brand-stack" style="text-align:right;">
            <span class="rx-brand-kicker">APP</span>
            <span class="rx-brand-main" style="font-size:12px;">RXCONCURSO</span>
          </div>
        </header>

        <div class="rx-body rx-body-padded">
          <div class="rx-p3-top">
            <div class="rx-card rx-card-dark" style="display:flex;align-items:center;gap:14px;">
              ${svgDonut(covPct, 66, 8, '#e2be6c', '#2a2b31', '#ffffff')}
              <div>
                <div class="rx-kicker" style="color:#c9a24b;">EDITAL PRATICADO</div>
                <div style="font-size:24px;font-weight:800;color:#e2be6c;line-height:1.1;">${fmtPctDec(covPct)}</div>
                <div style="font-size:9.5px;color:#b5b7be;margin-top:3px;">
                  ${allG.practicedTopicsCount} de ${allG.topicsCount} tópicos praticados
                </div>
              </div>
            </div>

            <div class="rx-card">
              <div class="rx-kicker">DOMÍNIO DO EDITAL</div>
              <div style="font-size:24px;font-weight:800;color:#111216;line-height:1.1;margin-top:4px;">
                ${strongTopicsTotal} <small style="font-size:13px;color:#7c7f87;">tópicos</small>
              </div>
              <div class="rx-card-sub" style="margin-top:5px;">
                na meta (&ge;${strongLine}% acerto) · ${pendingTopicsTotal} pendentes
              </div>
            </div>

            <div class="rx-card">
              <div class="rx-kicker">ACERTO GERAL</div>
              <div style="font-size:24px;font-weight:800;color:#111216;line-height:1.1;margin-top:4px;">
                ${allG.totalQuestions > 0 ? fmtPctDec(allG.accuracyPct) : '--%'}
              </div>
              <div class="rx-card-sub" style="margin-top:5px;">
                ${allG.totalQuestions.toLocaleString('pt-BR')} questões desde o início
              </div>
            </div>
          </div>

          <div class="rx-card" style="flex:1;">
            <div class="rx-kicker">COBERTURA DO EDITAL</div>
            <h2 class="rx-card-title">Quanto do edital você <span class="rx-gold">já percorreu</span></h2>
            <p class="rx-card-sub">
              Percentual de tópicos com questões resolvidas em cada disciplina, sobre o total cadastrado no seu edital.
            </p>
            <div class="rx-cov-list">${covRowsHtml}</div>
          </div>

          <div class="rx-closing-banner">
            <div class="rx-closing-left">
              <div class="rx-shield" style="width:42px;height:44px;font-size:15px;">RX</div>
              <div>
                <div class="rx-closing-quote">“Seja forte e <span class="rx-gold">corajoso!</span>”</div>
                <div class="rx-closing-sub">Constância nas questões constrói a aprovação · RXCONCURSO</div>
              </div>
            </div>
            <div class="rx-closing-right">
              <small>Raio X Individual</small>
              <strong>${esc(data.periodShort.charAt(0).toUpperCase() + data.periodShort.slice(1))}</strong>
              <small>${allG.totalQuestions.toLocaleString('pt-BR')} questões acumuladas</small>
            </div>
          </div>
        </div>

        <footer class="rx-footer">
          <div class="rx-footer-left">
            <span class="rx-shield rx-shield-sm">RX</span>
            <span>RXCONCURSO · Raio-X de Questões</span>
          </div>
          <span>Gerado em ${esc(generatedAt)} · ${esc(data.periodShort)} · página 3 de 3</span>
        </footer>
      </section>
    `;

    return {
      html: page1 + page2 + page3,
      subtitle: `${studentName} · ${planName} · ${data.periodShort}`,
    };
  }

  global.RXReport = {
    getAvailableMonths,
    monthLabel,
    renderReportHtml,
  };
})(window);
