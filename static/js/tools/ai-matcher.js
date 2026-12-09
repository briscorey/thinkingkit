(function () {
  const app = document.getElementById('ai-matcher-app');
  if (!app || typeof MODELS_DATA === 'undefined') return;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Words that point at a use case, for the instant (no-AI) matcher.
  const CUES = {
    'Making Decisions': ['decide', 'decision', 'choose', 'choice', 'option', 'should i', 'whether', 'offer', 'job', 'move', 'buy', 'invest', 'quit', 'career'],
    'Managing Risk': ['risk', 'fail', 'lose', 'savings', 'money', 'uncertain', 'danger', 'safe', 'worst', 'debt', 'nervous', 'afraid'],
    'Leading Teams': ['team', 'manager', 'staff', 'employee', 'colleague', 'lead', 'boss', 'hire', 'motivate', 'class', 'students'],
    'Solving Problems': ['problem', 'stuck', 'fix', 'broken', 'solve', 'issue', 'bug', 'figure out', 'cause'],
    'Evaluating Arguments': ['argument', 'claim', 'evidence', 'believe', 'debate', 'news', 'true', 'convince', 'study', 'opinion'],
    'Understanding Systems': ['system', 'organisation', 'organization', 'market', 'cycle', 'growth', 'feedback', 'complex', 'economy'],
    'Communication': ['explain', 'persuade', 'present', 'talk', 'conversation', 'email', 'pitch', 'audience', 'negotiate'],
    'Innovation': ['idea', 'startup', 'start a', 'new product', 'create', 'build', 'launch', 'innovate', 'business'],
  };

  function instantMatch(text) {
    const t = text.toLowerCase();
    const words = new Set(t.match(/[a-z]{4,}/g) || []);
    const wanted = Object.keys(CUES).filter(u => CUES[u].some(c => t.includes(c)));
    return MODELS_DATA.map(m => {
      let score = 0;
      (m.u || []).forEach(u => { if (wanted.includes(u)) score += 3; });
      const hay = (m.t + ' ' + m.o + ' ' + (m.g || []).join(' ')).toLowerCase();
      words.forEach(w => { if (hay.includes(w)) score += 1; });
      if (m.d === 'Foundation') score += 0.5;
      return { m, score };
    }).sort((a, b) => b.score - a.score).slice(0, 5).map(x => x.m);
  }

  function linkModels(html) {
    MODELS_DATA.slice().sort((a, b) => b.t.length - a.t.length).forEach(m => {
      const re = new RegExp('<strong>' + m.t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '</strong>', 'g');
      html = html.replace(re, '<strong><a href="/models/' + m.s + '/">' + m.t + '</a></strong>');
    });
    return html;
  }

  let state = { phase: 'input', situation: '' };

  function shell(inner) {
    return '<div class="tk-tool">' + inner + '</div>';
  }

  function render() {
    if (state.phase === 'input') {
      app.innerHTML = shell(`
        <h3>Describe what you're facing</h3>
        <p class="tk-muted">A decision, a problem, a disagreement — in plain words. The more detail, the better the match.</p>
        <label class="sr-only" for="ai-input">Your situation</label>
        <textarea id="ai-input" rows="5" maxlength="1500" placeholder="e.g. I've been offered a promotion that means managing my old teammates. I'm excited but worried it will change our friendships, and I'm not sure I'd enjoy management...">${esc(state.situation)}</textarea>
        <p class="tk-error" id="ai-err" hidden>Write at least a sentence about your situation first.</p>
        <button type="button" class="btn btn-primary tk-wide" id="ai-go">Find my models →</button>
        <p class="tk-small">Your text is only used to make the suggestions and is not stored.</p>`);
      const ta = document.getElementById('ai-input');
      document.getElementById('ai-go').onclick = run;
      ta.oninput = () => { document.getElementById('ai-err').hidden = true; };
    } else if (state.phase === 'loading') {
      app.innerHTML = shell('<div class="tk-loading"><span></span><span></span><span></span></div><p class="tk-muted" style="text-align:center">Matching your situation against ' + MODELS_DATA.length + ' mental models…</p>');
    } else if (state.phase === 'results') {
      app.innerHTML = shell(`
        <div class="tk-row"><h3>${state.ai ? 'Your recommended models' : 'Your best-matching models'}</h3>
        <button type="button" class="btn btn-secondary" id="ai-again">New situation</button></div>
        <p class="tk-quote">“${esc(state.situation.slice(0, 220))}${state.situation.length > 220 ? '…' : ''}”</p>
        <div class="tk-results">${state.html}</div>
        ${state.ai ? '' : '<p class="tk-small">Instant match based on the words you used. Open a model to see how to apply it step by step.</p>'}`);
      document.getElementById('ai-again').onclick = () => { state = { phase: 'input', situation: state.situation }; render(); };
    }
  }

  function instantHtml(list) {
    return list.map((m, i) => `
      <a class="tk-pick" href="/models/${m.s}/">
        <b>${i + 1}</b>
        <span><strong>${esc(m.t)}</strong><small>${esc(m.o)}</small><em>${esc((m.u || []).slice(0, 2).join(' · '))}</em></span>
      </a>`).join('');
  }

  async function run() {
    const ta = document.getElementById('ai-input');
    const text = ta.value.trim();
    if (text.length < 10) { document.getElementById('ai-err').hidden = false; ta.focus(); return; }
    state = { phase: 'loading', situation: text };
    render();
    try {
      const res = await fetch('/api/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ situation: text }),
      });
      if (!res.ok) throw new Error('status ' + res.status);
      const data = await res.json();
      if (!data.text) throw new Error('empty');
      let html = esc(data.text)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .split(/\n{2,}/).map(p => '<p>' + p.replace(/\n/g, '<br>') + '</p>').join('');
      state = { phase: 'results', situation: text, ai: true, html: linkModels(html) };
    } catch (e) {
      state = { phase: 'results', situation: text, ai: false, html: instantHtml(instantMatch(text)) };
    }
    render();
  }

  render();
})();
