/* ═══════════════════════════════════════════════════════════════════
   DIPLOMATIQUE — edital.js
   Página "Edital verticalizado". Requer core.js, app.js e edital-data.js.
   O progresso fica em state.db.edital (sincroniza com a nuvem pelo
   saveDB do core.js) e em uma cópia local de segurança.
   ═══════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';

    if (!window.App || !window.EDITAL || !document.getElementById('ed-body')) return;
    const { state, $, onReady, saveDB, escapeHtml, dataLocalISO, store } = window.App;
    const { disciplinas, itens } = window.EDITAL;

    const BACKUP = 'donezo_edital_backup';
    const STATUS = [['pendente', 'Pendente'], ['estudando', 'Estudando'], ['revisando', 'Revisando'], ['finalizado', 'Finalizado']];
    const PRIO = [['normal', 'Normal'], ['importante', 'Importante'], ['prioritario', 'Prioritário'], ['urgente', 'Urgente']];
    const REV_DIAS = [7, 15, 30];
    const PADRAO = Object.freeze({ s: 'pendente', p: 'normal', d: '', a: 0, e: 0 });

    const filtro = { disc: 'todas', status: 'todos', prio: 'todas', busca: '' };
    let dados = {};

    /* — Índices — */
    const porId = new Map(itens.map((i) => [i.id, i]));
    const folhas = itens.filter((i) => i.folha);
    const folhasDe = {};   // id do grupo -> ids das folhas descendentes
    itens.filter((i) => !i.folha).forEach((g) => {
        folhasDe[g.id] = folhas.filter((f) => f.disc === g.disc && f.num.startsWith(`${g.num}.`)).map((f) => f.id);
    });

    /* — Dados — */
    const get = (id) => ({ ...PADRAO, ...dados[id] });
    let timer = null;
    function set(id, patch) {
        dados[id] = { ...get(id), ...patch };
        state.db.edital = dados;
        store.set(BACKUP, JSON.stringify(dados));
        clearTimeout(timer);
        timer = setTimeout(saveDB, 500);
    }

    /* — Utilitários — */
    const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const p2 = (n) => String(n).padStart(2, '0');
    const addDias = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d + n); };
    const fmt = (dt) => `${p2(dt.getDate())}/${p2(dt.getMonth() + 1)}/${String(dt.getFullYear()).slice(2)}`;
    const fmtPct = (v) => `${(Math.round(v * 10) / 10).toString().replace('.', ',')}%`;
    const setTexto = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    const aproveitamento = (r) => (r.a + r.e ? `${Math.round((r.a / (r.a + r.e)) * 100)}%` : '—');

    /* — HTML das linhas — */
    const selectHtml = (campo, opcoes, atual, prefixo, rotulo) =>
        `<select class="pill-select ${prefixo}-${atual}" data-campo="${campo}" aria-label="${rotulo}">` +
        opcoes.map(([v, t]) => `<option value="${v}"${v === atual ? ' selected' : ''}>${t}</option>`).join('') + '</select>';

    const numHtml = (campo, valor, rotulo) =>
        `<input type="number" min="0" inputmode="numeric" class="cell-input" data-campo="${campo}" placeholder="0" aria-label="${rotulo}"${valor ? ` value="${valor}"` : ''}>`;

    function revisoesHtml(r) {
        if (!r.d) return '<span class="muted">—</span>';
        const hoje = dataLocalISO();
        return REV_DIAS.map((n) => {
            const dt = addDias(r.d, n);
            const atrasada = dataLocalISO(dt) < hoje && r.s !== 'finalizado';
            return `<span class="rev-chip${atrasada ? ' late' : ''}"><b>${n}d</b>${fmt(dt)}</span>`;
        }).join('');
    }

    const celulaAssunto = (it) =>
        `<td class="c-assunto"><div class="as" style="--n:${it.nivel - 1}"><span class="num">${it.num}</span><span class="as-txt">${escapeHtml(it.texto)}</span></div></td>`;

    function linhaFolha(it) {
        const r = get(it.id);
        return `<tr class="folha" data-id="${it.id}">${celulaAssunto(it)}
            <td>${selectHtml('s', STATUS, r.s, 'st', 'Status')}</td>
            <td>${selectHtml('p', PRIO, r.p, 'pr', 'Prioridade')}</td>
            <td><input type="date" class="cell-input" data-campo="d" value="${r.d}" aria-label="Data do primeiro estudo"></td>
            <td class="c-rev">${revisoesHtml(r)}</td>
            <td class="c-num" data-out="res">${r.a + r.e || '—'}</td>
            <td>${numHtml('a', r.a, 'Questões certas')}</td>
            <td>${numHtml('e', r.e, 'Questões erradas')}</td>
            <td class="c-ap" data-out="ap">${aproveitamento(r)}</td></tr>`;
    }

    const linhaGrupo = (it) =>
        `<tr class="grupo" data-id="${it.id}">${celulaAssunto(it)}<td colspan="8" class="c-prog" data-grupo="${it.id}"></td></tr>`;

    const linhaDisciplina = (d) =>
        `<tr class="disc"><td colspan="9"><div class="disc-head"><h2>${escapeHtml(d.nome)}</h2><span class="disc-bloco">${escapeHtml(d.bloco)}</span><span class="disc-prog" data-disc="${d.id}"></span></div></td></tr>`;

    /* — Filtros — */
    function buscaOk(it) {
        if (!filtro.busca) return true;
        for (let x = it; x; x = x.pai ? porId.get(x.pai) : null) {
            if (semAcento(`${x.num} ${x.texto}`).includes(filtro.busca)) return true;
        }
        return false;
    }
    function folhaVisivel(it) {
        const r = get(it.id);
        return (filtro.status === 'todos' || r.s === filtro.status)
            && (filtro.prio === 'todas' || r.p === filtro.prio)
            && buscaOk(it);
    }

    function renderLista() {
        const visiveis = new Set(folhas.filter(folhaVisivel).map((f) => f.id));
        let html = '';
        disciplinas.filter((d) => filtro.disc === 'todas' || d.id === filtro.disc).forEach((d) => {
            const linhas = itens.filter((i) => i.disc === d.id && (i.folha ? visiveis.has(i.id) : folhasDe[i.id].some((id) => visiveis.has(id))));
            if (!linhas.length) return;
            html += linhaDisciplina(d) + linhas.map((i) => (i.folha ? linhaFolha(i) : linhaGrupo(i))).join('');
        });
        $('ed-body').innerHTML = html || '<tr><td colspan="9" class="vazio">Nenhum assunto encontrado com esses filtros.</td></tr>';
        atualizarResumos();
    }

    function renderChips() {
        const chip = (id, nome, n, titulo = nome) =>
            `<button type="button" class="chip${filtro.disc === id ? ' active' : ''}" data-disc="${id}" title="${escapeHtml(titulo)}">${escapeHtml(nome)}<small>${n}</small></button>`;
        $('ed-chips').innerHTML = chip('todas', 'Todas', folhas.length) +
            disciplinas.map((d) => chip(d.id, d.curto, folhas.filter((f) => f.disc === d.id).length, d.nome)).join('');
    }

    /* — Resumos (KPIs, barra, progresso de grupos) — */
    function progresso(ids) {
        const fin = ids.filter((id) => get(id).s === 'finalizado').length;
        return { fin, total: ids.length, pct: ids.length ? (fin / ids.length) * 100 : 0 };
    }

    function atualizarResumos() {
        const cont = { pendente: 0, estudando: 0, revisando: 0, finalizado: 0 };
        let ac = 0;
        let er = 0;
        folhas.forEach((f) => { const r = get(f.id); cont[r.s]++; ac += r.a; er += r.e; });
        const total = folhas.length;

        setTexto('ed-total', total);
        STATUS.forEach(([k]) => {
            const pct = (cont[k] / total) * 100;
            setTexto(`kpi-${k}`, fmtPct(pct));
            setTexto(`kpi-${k}-n`, `${cont[k]} de ${total} assuntos`);
            $('ed-seg')?.querySelector(`.seg-${k}`)?.style.setProperty('--w', `${pct}%`);
        });

        const res = ac + er;
        setTexto('kpi-aprov', res ? fmtPct((ac / res) * 100) : '—');
        setTexto('kpi-aprov-n', res ? `${ac} acertos · ${er} erros · ${res} resolvidas` : 'Sem questões registradas');

        document.querySelectorAll('[data-grupo]').forEach((el) => {
            const p = progresso(folhasDe[el.dataset.grupo]);
            el.innerHTML = `<span class="mini-bar"><i style="width:${p.pct}%"></i></span>${p.fin}/${p.total} finalizados`;
        });
        document.querySelectorAll('[data-disc].disc-prog').forEach((el) => {
            const p = progresso(folhas.filter((f) => f.disc === el.dataset.disc).map((f) => f.id));
            el.textContent = `${p.fin}/${p.total} finalizados · ${fmtPct(p.pct)}`;
        });
    }

    /* — Atualização pontual de uma linha (não perde o foco) — */
    function sincronizarLinha(tr) {
        const r = get(tr.dataset.id);
        const s = tr.querySelector('[data-campo="s"]');
        const p = tr.querySelector('[data-campo="p"]');
        const d = tr.querySelector('[data-campo="d"]');
        s.value = r.s; s.className = `pill-select st-${r.s}`;
        p.value = r.p; p.className = `pill-select pr-${r.p}`;
        if (d.value !== r.d) d.value = r.d;
        tr.querySelector('.c-rev').innerHTML = revisoesHtml(r);
    }
    function sincronizarCalculos(tr) {
        const r = get(tr.dataset.id);
        tr.querySelector('[data-out="res"]').textContent = r.a + r.e || '—';
        tr.querySelector('[data-out="ap"]').textContent = aproveitamento(r);
    }

    /* — Eventos — */
    function ligarEventos() {
        const corpo = $('ed-body');

        corpo.addEventListener('change', (e) => {
            const el = e.target;
            const tr = el.closest('tr.folha');
            const campo = el.dataset.campo;
            if (!tr || !['s', 'p', 'd'].includes(campo)) return;
            const patch = { [campo]: el.value };
            // Primeira vez em "Estudando": registra a data (editável depois)
            if (campo === 's' && el.value === 'estudando' && !get(tr.dataset.id).d) patch.d = dataLocalISO();
            set(tr.dataset.id, patch);
            sincronizarLinha(tr);
            atualizarResumos();
        });

        corpo.addEventListener('input', (e) => {
            const el = e.target;
            const tr = el.closest('tr.folha');
            const campo = el.dataset.campo;
            if (!tr || (campo !== 'a' && campo !== 'e')) return;
            set(tr.dataset.id, { [campo]: Math.max(0, parseInt(el.value, 10) || 0) });
            sincronizarCalculos(tr);
            atualizarResumos();
        });

        $('ed-chips').addEventListener('click', (e) => {
            const b = e.target.closest('[data-disc]');
            if (!b) return;
            filtro.disc = b.dataset.disc;
            renderChips();
            renderLista();
        });
        $('ed-busca').addEventListener('input', (e) => { filtro.busca = semAcento(e.target.value.trim()); renderLista(); });
        $('ed-f-status').addEventListener('change', (e) => { filtro.status = e.target.value; renderLista(); });
        $('ed-f-prio').addEventListener('change', (e) => { filtro.prio = e.target.value; renderLista(); });
    }

    /* — Início — */
    onReady(() => {
        let salvo = state.db.edital && Object.keys(state.db.edital).length ? state.db.edital : null;
        if (!salvo) {
            // Reset do banco (ou nuvem vazia): recupera a cópia local
            try { salvo = JSON.parse(store.get(BACKUP) || 'null'); } catch { salvo = null; }
            if (salvo) { state.db.edital = salvo; saveDB(); }
        }
        dados = salvo || {};
        state.db.edital = dados;

        renderChips();
        ligarEventos();
        renderLista();
    });
})();