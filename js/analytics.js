/* ==========================================================================
   RXCONCURSO — Analytics Engine (Global, Subjects, Topics, Rankings, Trends)
   ========================================================================== */

(function (global) {
  'use strict';

  function classifyBand(pct, total, settings) {
    if (!total || pct === null || pct === undefined) return 'unstarted';
    const warn = Number(settings?.warningMin ?? 60);
    const strong = Number(settings?.strongMin ?? 80);
    if (pct >= strong) return 'strong';
    if (pct >= warn) return 'warning';
    return 'critical';
  }

  function bandLabel(band) {
    switch (band) {
      case 'strong': return 'Forte';
      case 'warning': return 'Atenção';
      case 'critical': return 'Crítico';
      default: return 'Sem questões';
    }
  }

  function bandBadgeClass(band) {
    switch (band) {
      case 'strong': return 'badge-success';
      case 'warning': return 'badge-warning';
      case 'critical': return 'badge-danger';
      default: return 'badge-muted';
    }
  }

  function formatPct(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return '--%';
    return val.toFixed(1).replace('.', ',') + '%';
  }

  function formatDateBR(iso) {
    if (!iso || typeof iso !== 'string') return '';
    const parts = iso.split('-');
    if (parts.length !== 3) return iso;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function computeAnalytics(state) {
    const settings = state.settings || { warningMin: 60, strongMin: 80 };
    const subjectMap = new Map();
    const topicMap = new Map();

    state.subjects.forEach((sub) => {
      subjectMap.set(sub.id, {
        id: sub.id,
        name: sub.name,
        color: sub.color,
        total: 0,
        correct: 0,
        wrong: 0,
        sessionsCount: 0,
        topicsCount: 0,
        practicedTopicsCount: 0,
        accuracyPct: null,
        errorPct: null,
        band: 'unstarted',
        lastDate: null,
      });
    });

    state.topics.forEach((top) => {
      const sub = subjectMap.get(top.subjectId);
      if (!sub) return;
      sub.topicsCount += 1;
      topicMap.set(top.id, {
        id: top.id,
        subjectId: top.subjectId,
        subjectName: sub.name,
        subjectColor: sub.color,
        name: top.name,
        total: 0,
        correct: 0,
        wrong: 0,
        sessionsCount: 0,
        accuracyPct: null,
        errorPct: null,
        band: 'unstarted',
        lastDate: null,
      });
    });

    let globalTotal = 0;
    let globalCorrect = 0;
    let globalWrong = 0;

    const dailyMap = new Map();

    state.sessions.forEach((ses) => {
      const top = topicMap.get(ses.topicId);
      const sub = subjectMap.get(ses.subjectId);
      if (!top || !sub) return;

      globalTotal += ses.total;
      globalCorrect += ses.correct;
      globalWrong += ses.wrong;

      top.total += ses.total;
      top.correct += ses.correct;
      top.wrong += ses.wrong;
      top.sessionsCount += 1;
      if (!top.lastDate || ses.date > top.lastDate) top.lastDate = ses.date;

      sub.total += ses.total;
      sub.correct += ses.correct;
      sub.wrong += ses.wrong;
      sub.sessionsCount += 1;
      if (!sub.lastDate || ses.date > sub.lastDate) sub.lastDate = ses.date;

      if (!dailyMap.has(ses.date)) {
        dailyMap.set(ses.date, { date: ses.date, total: 0, correct: 0, wrong: 0, sessions: 0 });
      }
      const d = dailyMap.get(ses.date);
      d.total += ses.total;
      d.correct += ses.correct;
      d.wrong += ses.wrong;
      d.sessions += 1;
    });

    let practicedTopics = 0;
    const bandCounts = { critical: 0, warning: 0, strong: 0, unstarted: 0 };

    topicMap.forEach((top) => {
      if (top.total > 0) {
        top.accuracyPct = (top.correct / top.total) * 100;
        top.errorPct = (top.wrong / top.total) * 100;
        practicedTopics += 1;
        const sub = subjectMap.get(top.subjectId);
        if (sub) sub.practicedTopicsCount += 1;
      }
      top.band = classifyBand(top.accuracyPct, top.total, settings);
      bandCounts[top.band] += 1;
    });

    subjectMap.forEach((sub) => {
      if (sub.total > 0) {
        sub.accuracyPct = (sub.correct / sub.total) * 100;
        sub.errorPct = (sub.wrong / sub.total) * 100;
      }
      sub.band = classifyBand(sub.accuracyPct, sub.total, settings);
    });

    const subjects = Array.from(subjectMap.values());
    const topics = Array.from(topicMap.values());

    const practicedSubjects = subjects.filter((s) => s.total > 0);
    const practicedTopicsList = topics.filter((t) => t.total > 0);

    const sortByWorst = (a, b) => {
      if (a.accuracyPct !== b.accuracyPct) return a.accuracyPct - b.accuracyPct;
      return b.total - a.total;
    };
    const sortByBest = (a, b) => {
      if (a.accuracyPct !== b.accuracyPct) return b.accuracyPct - a.accuracyPct;
      return b.total - a.total;
    };

    const worstSubjects = [...practicedSubjects].sort(sortByWorst);
    const bestSubjects = [...practicedSubjects].sort(sortByBest);
    const worstTopics = [...practicedTopicsList].sort(sortByWorst);
    const bestTopics = [...practicedTopicsList].sort(sortByBest);

    const dailySeries = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        ...d,
        accuracyPct: d.total > 0 ? (d.correct / d.total) * 100 : 0,
      }));

    const globalAccuracyPct = globalTotal > 0 ? (globalCorrect / globalTotal) * 100 : null;
    const globalErrorPct = globalTotal > 0 ? (globalWrong / globalTotal) * 100 : null;
    const globalBand = classifyBand(globalAccuracyPct, globalTotal, settings);

    return {
      global: {
        totalQuestions: globalTotal,
        totalCorrect: globalCorrect,
        totalWrong: globalWrong,
        accuracyPct: globalAccuracyPct,
        errorPct: globalErrorPct,
        band: globalBand,
        sessionsCount: state.sessions.length,
        subjectsCount: subjects.length,
        topicsCount: topics.length,
        practicedTopicsCount: practicedTopics,
      },
      bandCounts,
      subjects,
      topics,
      subjectMap,
      topicMap,
      worstSubjects,
      bestSubjects,
      worstTopics,
      bestTopics,
      dailySeries,
    };
  }

  function sortItems(items, sortMode) {
    const list = [...items];
    switch (sortMode) {
      case 'worst':
        return list.sort((a, b) => {
          const aHas = a.total > 0 ? 0 : 1;
          const bHas = b.total > 0 ? 0 : 1;
          if (aHas !== bHas) return aHas - bHas;
          if (a.total > 0 && b.total > 0) {
            if (a.accuracyPct !== b.accuracyPct) return a.accuracyPct - b.accuracyPct;
            return b.total - a.total;
          }
          return a.name.localeCompare(b.name, 'pt-BR');
        });
      case 'best':
        return list.sort((a, b) => {
          const aHas = a.total > 0 ? 0 : 1;
          const bHas = b.total > 0 ? 0 : 1;
          if (aHas !== bHas) return aHas - bHas;
          if (a.total > 0 && b.total > 0) {
            if (b.accuracyPct !== a.accuracyPct) return b.accuracyPct - a.accuracyPct;
            return b.total - a.total;
          }
          return a.name.localeCompare(b.name, 'pt-BR');
        });
      case 'volume':
      case 'most_questions':
        return list.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'));
      case 'least_questions':
        return list.sort((a, b) => a.total - b.total || a.name.localeCompare(b.name, 'pt-BR'));
      case 'name':
      default:
        return list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }
  }

  global.RXAnalytics = {
    classifyBand,
    bandLabel,
    bandBadgeClass,
    formatPct,
    formatDateBR,
    computeAnalytics,
    sortItems,
  };
})(window);
