/* ==========================================================================
   RXCONCURSO — Storage Layer (IndexedDB + localStorage fallback + Backup I/O)
   ========================================================================== */

(function (global) {
  'use strict';

  const DB_NAME = 'rxconcurso-db';
  const DB_VERSION = 1;
  const STORE_NAME = 'kv';
  const STATE_KEY = 'app_state_v1';
  const LS_KEY = 'rxconcurso_state_v1';

  const SUBJECT_COLORS = [
    '#38bdf8', '#10b981', '#a78bfa', '#f59e0b',
    '#f43f5e', '#2dd4bf', '#fb7185', '#60a5fa',
    '#f97316', '#34d399', '#c084fc', '#e879f9',
  ];

  function createEmptyState() {
    return {
      subjects: [],
      topics: [],
      sessions: [],
      settings: {
        warningMin: 60,
        strongMin: 80,
        lastBackupAt: null,
        studentName: '',
        planName: '',
        dailyQuestionGoal: 20,
      },
    };
  }

  function uid(prefix) {
    return (
      prefix +
      '_' +
      Date.now().toString(36) +
      '_' +
      Math.random().toString(36).slice(2, 8)
    );
  }

  function openDB() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in global)) {
        reject(new Error('IndexedDB indisponível'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Erro ao abrir IndexedDB'));
    });
  }

  async function idbGet(key) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSet(key, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  function normalizeState(raw) {
    const base = createEmptyState();
    if (!raw || typeof raw !== 'object') return base;

    const subjects = Array.isArray(raw.subjects)
      ? raw.subjects
          .filter((s) => s && typeof s.name === 'string' && s.name.trim())
          .map((s, idx) => ({
            id: String(s.id || uid('sub')),
            name: s.name.trim(),
            color: s.color || SUBJECT_COLORS[idx % SUBJECT_COLORS.length],
            createdAt: s.createdAt || new Date().toISOString(),
          }))
      : [];

    const subjectIds = new Set(subjects.map((s) => s.id));

    const topics = Array.isArray(raw.topics)
      ? raw.topics
          .filter(
            (t) =>
              t &&
              typeof t.name === 'string' &&
              t.name.trim() &&
              subjectIds.has(String(t.subjectId))
          )
          .map((t) => ({
            id: String(t.id || uid('top')),
            subjectId: String(t.subjectId),
            name: t.name.trim(),
            createdAt: t.createdAt || new Date().toISOString(),
          }))
      : [];

    const topicMap = new Map(topics.map((t) => [t.id, t]));

    const sessions = Array.isArray(raw.sessions)
      ? raw.sessions
          .filter((s) => s && topicMap.has(String(s.topicId)))
          .map((s) => {
            const topic = topicMap.get(String(s.topicId));
            const total = Math.max(0, Math.round(Number(s.total) || 0));
            const correct = Math.min(total, Math.max(0, Math.round(Number(s.correct) || 0)));
            const wrong = Math.max(0, total - correct);
            return {
              id: String(s.id || uid('ses')),
              subjectId: topic.subjectId,
              topicId: topic.id,
              total,
              correct,
              wrong,
              date: typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date)
                ? s.date
                : todayISO(),
              note: typeof s.note === 'string' ? s.note.trim().slice(0, 120) : '',
              createdAt: s.createdAt || new Date().toISOString(),
            };
          })
          .filter((s) => s.total > 0)
      : [];

    const rawSet = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    let warningMin = Number(rawSet.warningMin);
    let strongMin = Number(rawSet.strongMin);
    if (!Number.isFinite(warningMin) || warningMin < 10 || warningMin > 95) warningMin = 60;
    if (!Number.isFinite(strongMin) || strongMin <= warningMin || strongMin > 100) {
      strongMin = Math.min(100, Math.max(80, warningMin + 10));
    }

    let dailyQuestionGoal = Number(rawSet.dailyQuestionGoal);
    if (!Number.isFinite(dailyQuestionGoal) || dailyQuestionGoal < 1 || dailyQuestionGoal > 500) {
      dailyQuestionGoal = 20;
    }

    return {
      subjects,
      topics,
      sessions,
      settings: {
        warningMin,
        strongMin,
        lastBackupAt: rawSet.lastBackupAt || null,
        studentName: typeof rawSet.studentName === 'string' ? rawSet.studentName.trim().slice(0, 80) : '',
        planName: typeof rawSet.planName === 'string' ? rawSet.planName.trim().slice(0, 80) : '',
        dailyQuestionGoal: Math.round(dailyQuestionGoal),
      },
    };
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  async function loadState() {
    let loaded = null;
    try {
      loaded = await idbGet(STATE_KEY);
    } catch (_) {
      // Fallback to localStorage below
    }
    if (!loaded) {
      try {
        const lsRaw = localStorage.getItem(LS_KEY);
        if (lsRaw) loaded = JSON.parse(lsRaw);
      } catch (_) {
        loaded = null;
      }
    }
    return normalizeState(loaded);
  }

  async function saveState(state) {
    const clean = normalizeState(state);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(clean));
    } catch (_) {
      // Ignore quota errors if IndexedDB works
    }
    try {
      await idbSet(STATE_KEY, clean);
    } catch (_) {
      // localStorage already mirrored
    }
    return clean;
  }

  function buildBackupPayload(state) {
    return {
      app: 'RXCONCURSO',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: normalizeState(state),
    };
  }

  function parseBackupJson(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      throw new Error('Arquivo JSON inválido ou corrompido.');
    }

    const candidate = parsed && parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    if (!candidate || !Array.isArray(candidate.subjects) || !Array.isArray(candidate.topics)) {
      throw new Error('Este arquivo não parece ser um backup válido do RXCONCURSO.');
    }
    return normalizeState(candidate);
  }

  function mergeStates(current, incoming) {
    const cur = normalizeState(current);
    const inc = normalizeState(incoming);

    const subjectByName = new Map(cur.subjects.map((s) => [s.name.toLowerCase(), s]));
    const incomingSubIdToCurId = new Map();

    inc.subjects.forEach((s) => {
      const key = s.name.toLowerCase();
      if (subjectByName.has(key)) {
        incomingSubIdToCurId.set(s.id, subjectByName.get(key).id);
      } else {
        const newSub = { ...s, id: cur.subjects.some((x) => x.id === s.id) ? uid('sub') : s.id };
        cur.subjects.push(newSub);
        subjectByName.set(key, newSub);
        incomingSubIdToCurId.set(s.id, newSub.id);
      }
    });

    const topicKey = (subId, name) => `${subId}::${name.toLowerCase()}`;
    const topicByKey = new Map(cur.topics.map((t) => [topicKey(t.subjectId, t.name), t]));
    const incomingTopIdToCurId = new Map();

    inc.topics.forEach((t) => {
      const mappedSubId = incomingSubIdToCurId.get(t.subjectId);
      if (!mappedSubId) return;
      const key = topicKey(mappedSubId, t.name);
      if (topicByKey.has(key)) {
        incomingTopIdToCurId.set(t.id, topicByKey.get(key).id);
      } else {
        const newTop = {
          ...t,
          id: cur.topics.some((x) => x.id === t.id) ? uid('top') : t.id,
          subjectId: mappedSubId,
        };
        cur.topics.push(newTop);
        topicByKey.set(key, newTop);
        incomingTopIdToCurId.set(t.id, newTop.id);
      }
    });

    const existingSessionIds = new Set(cur.sessions.map((s) => s.id));
    let addedSessions = 0;

    inc.sessions.forEach((s) => {
      if (existingSessionIds.has(s.id)) return;
      const mappedTopId = incomingTopIdToCurId.get(s.topicId);
      const mappedSubId = incomingSubIdToCurId.get(s.subjectId);
      if (!mappedTopId || !mappedSubId) return;
      cur.sessions.push({
        ...s,
        subjectId: mappedSubId,
        topicId: mappedTopId,
      });
      existingSessionIds.add(s.id);
      addedSessions += 1;
    });

    return { state: normalizeState(cur), addedSessions };
  }

  function createDemoState() {
    const today = new Date();
    const daysAgo = (n) => {
      const d = new Date(today);
      d.setDate(d.getDate() - n);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    const sPort = { id: uid('sub'), name: 'Língua Portuguesa', color: '#38bdf8', createdAt: today.toISOString() };
    const sConst = { id: uid('sub'), name: 'Direito Constitucional', color: '#10b981', createdAt: today.toISOString() };
    const sAdm = { id: uid('sub'), name: 'Direito Administrativo', color: '#a78bfa', createdAt: today.toISOString() };
    const sRlm = { id: uid('sub'), name: 'Raciocínio Lógico', color: '#f59e0b', createdAt: today.toISOString() };

    const topics = [
      { id: uid('top'), subjectId: sPort.id, name: 'Interpretação de Texto' },
      { id: uid('top'), subjectId: sPort.id, name: 'Crase e Regência Verbal' },
      { id: uid('top'), subjectId: sPort.id, name: 'Concordância Nominal e Verbal' },
      { id: uid('top'), subjectId: sPort.id, name: 'Pontuação' },

      { id: uid('top'), subjectId: sConst.id, name: 'Direitos e Garantias Fundamentais (Art. 5º)' },
      { id: uid('top'), subjectId: sConst.id, name: 'Organização do Estado' },
      { id: uid('top'), subjectId: sConst.id, name: 'Controle de Constitucionalidade' },

      { id: uid('top'), subjectId: sAdm.id, name: 'Atos Administrativos' },
      { id: uid('top'), subjectId: sAdm.id, name: 'Licitações e Contratos (Lei 14.133/21)' },
      { id: uid('top'), subjectId: sAdm.id, name: 'Improbidade Administrativa' },

      { id: uid('top'), subjectId: sRlm.id, name: 'Proposições e Tabela-Verdade' },
      { id: uid('top'), subjectId: sRlm.id, name: 'Probabilidade e Análise Combinatória' },
    ];

    const t = (idx) => topics[idx];
    const mk = (topic, total, correct, days, note) => ({
      id: uid('ses'),
      subjectId: topic.subjectId,
      topicId: topic.id,
      total,
      correct,
      wrong: total - correct,
      date: daysAgo(days),
      note,
      createdAt: today.toISOString(),
    });

    const sessions = [
      mk(t(0), 20, 17, 6, 'FGV - Caderno 01'),
      mk(t(1), 15, 7, 5, 'FGV - Revisão crase'),
      mk(t(2), 18, 12, 4, 'Cebraspe'),
      mk(t(4), 25, 22, 4, 'Art. 5º - Simulado'),
      mk(t(6), 14, 6, 3, 'Jurisprudência STF'),
      mk(t(7), 20, 15, 3, 'Atributos e extinção'),
      mk(t(8), 16, 9, 2, 'Nova Lei de Licitações'),
      mk(t(10), 20, 18, 2, 'Equivalências lógicas'),
      mk(t(11), 15, 6, 1, 'Arranjos e combinações'),
      mk(t(0), 10, 9, 0, 'Treino rápido hoje'),
      mk(t(1), 10, 6, 0, 'Reforço regência'),
    ];

    return normalizeState({
      subjects: [sPort, sConst, sAdm, sRlm],
      topics,
      sessions,
      settings: { warningMin: 60, strongMin: 80, lastBackupAt: null },
    });
  }

  global.RXStorage = {
    SUBJECT_COLORS,
    uid,
    todayISO,
    createEmptyState,
    normalizeState,
    loadState,
    saveState,
    buildBackupPayload,
    parseBackupJson,
    mergeStates,
    createDemoState,
  };
})(window);
