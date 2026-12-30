// Ponto: turnos, horas trabalhadas e adicional noturno (CLT).
// Horário de Brasília fixo em UTC−3 (sem horário de verão desde 2019).

export const TIPOS = ['entrada', 'intervalo_inicio', 'intervalo_fim', 'saida']
export const TIPO_LABEL = { entrada: 'Entrada', intervalo_inicio: 'Entrada no intervalo', intervalo_fim: 'Saída do intervalo', saida: 'Saída' }

const MIN = 60000
const DIA = 24 * 60 * MIN
const OFFSET = -180 * MIN            // UTC−3
const TURNO_MAX = 16 * 60 * MIN      // turno aberto há mais que isso = esqueceu a saída

const local = (d) => new Date(d).getTime() + OFFSET

// Minutos entre 22h e 5h (horário local) dentro do intervalo [inicio, fim]
export function noturnoMin(inicio, fim) {
  const a = local(inicio), b = local(fim)
  if (!(b > a)) return 0
  let total = 0
  for (let d = Math.floor(a / DIA) * DIA - DIA; d <= b; d += DIA) {
    const ws = d + 22 * 60 * MIN, we = d + 29 * 60 * MIN
    total += Math.max(0, Math.min(b, we) - Math.max(a, ws))
  }
  return Math.round(total / MIN)
}

const ordemTipo = (t) => TIPOS.indexOf(t)

export function montarTurnos(marcacoes, agora = new Date()) {
  const grupos = new Map()
  for (const m of marcacoes) {
    const k = `${m.funcionario_id}|${m.turno_dia}`
    if (!grupos.has(k)) grupos.set(k, [])
    grupos.get(k).push(m)
  }
  const out = []
  for (const lista of grupos.values()) {
    lista.sort((x, y) => new Date(x.ts) - new Date(y.ts) || ordemTipo(x.tipo) - ordemTipo(y.tipo))
    const t = { funcionario_id: lista[0].funcionario_id, turno_dia: lista[0].turno_dia, entrada: null, intervalo_inicio: null, intervalo_fim: null, saida: null, trabalhadoMin: 0, intervaloMin: 0, noturnoMin: 0, noturnoReduzidoMin: 0, pendencias: [], aberto: false, marcacoes: lista }
    for (const m of lista) {
      if (t[m.tipo]) { if (!t.pendencias.includes('marcação duplicada')) t.pendencias.push('marcação duplicada') } else t[m.tipo] = { id: m.id, ts: m.ts, origem: m.origem, distancia_m: m.distancia_m, lat: m.lat, lng: m.lng }
    }
    const ms = (k) => (t[k] ? new Date(t[k].ts).getTime() : null)
    const [e, ii, fi, s] = TIPOS.map(ms)
    const presentes = [e, ii, fi, s].filter((v) => v != null)
    if (presentes.some((v, i) => i > 0 && v < presentes[i - 1])) t.pendencias.push('fora de ordem')
    if (e == null) t.pendencias.push('sem entrada')
    const agoraMs = new Date(agora).getTime()
    if (e != null && s == null) {
      if (agoraMs - e < TURNO_MAX) t.aberto = true
      else t.pendencias.push('sem saída')
    }
    if (ii != null && fi == null && (s != null || !t.aberto)) t.pendencias.push('intervalo sem fim')
    if (fi != null && ii == null) t.pendencias.push('intervalo sem início')

    const valido = e != null && !t.pendencias.includes('fora de ordem') && (s != null || t.aberto)
    if (valido) {
      const fim = s ?? agoraMs
      const segs = []
      if (ii != null && fi != null) { segs.push([e, ii], [fi, fim]); t.intervaloMin = Math.round((fi - ii) / MIN) }
      else if (ii != null) segs.push([e, ii])
      else segs.push([e, fim])
      for (const [a, b] of segs) { t.trabalhadoMin += Math.round((b - a) / MIN); t.noturnoMin += noturnoMin(a, b) }
      t.noturnoReduzidoMin = (t.noturnoMin * 60) / 52.5
    }
    out.push(t)
  }
  return out.sort((x, y) => (x.turno_dia < y.turno_dia ? -1 : x.turno_dia > y.turno_dia ? 1 : 0))
}

export function totais(turnos) {
  return turnos.reduce((s, t) => ({
    trabalhadoMin: s.trabalhadoMin + t.trabalhadoMin,
    noturnoMin: s.noturnoMin + t.noturnoMin,
    noturnoReduzidoMin: s.noturnoReduzidoMin + t.noturnoReduzidoMin,
    pendencias: s.pendencias + (t.pendencias.length ? 1 : 0),
    dias: s.dias + (t.entrada ? 1 : 0),
  }), { trabalhadoMin: 0, noturnoMin: 0, noturnoReduzidoMin: 0, pendencias: 0, dias: 0 })
}

export function fmtHoras(min) {
  const m = Math.round(min || 0)
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}

// Hora local HH:MM de um timestamp
export const hhmm = (ts) => (ts ? new Date(local(ts)).toISOString().slice(11, 16) : '')
// Data local YYYY-MM-DD
export const diaLocal = (ts = new Date()) => new Date(local(ts)).toISOString().slice(0, 10)

// ---------------- Escala e alertas ----------------
export const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
export const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export const JUSTIFICATIVAS = { falta_justificada: 'Falta justificada', atestado: 'Atestado', folga: 'Folga', servico_externo: 'Serviço externo', outro: 'Outro' }
export const ALERTA_LABEL = { atraso: 'Atraso', saida_antecipada: 'Saída antecipada', hora_extra: 'Hora extra', intervalo: 'Intervalo fora', falta: 'Falta' }

export const diaSemana = (dia) => new Date(`${dia}T12:00:00Z`).getUTCDay()
const proxDia = (dia) => new Date(new Date(`${dia}T12:00:00Z`).getTime() + DIA).toISOString().slice(0, 10)
const hm = (t) => String(t || '').slice(0, 5)
const quando = (dia, hora) => new Date(`${dia}T${hm(hora)}:00-03:00`).getTime()

// Horários previstos (em ms) de um dia, pela escala
export function previsto(escala, dia) {
  const e = escala.find((x) => x.dia_semana === diaSemana(dia))
  if (!e) return null
  const entrada = quando(dia, e.entrada)
  let saida = quando(dia, e.saida); if (saida <= entrada) saida = quando(proxDia(dia), e.saida)
  const fixo = !!(e.intervalo_inicio && e.intervalo_fim)
  return { escala: e, entrada, saida, fixo, ii: fixo ? quando(dia, e.intervalo_inicio) : null, fi: fixo ? quando(dia, e.intervalo_fim) : null, maxIntervalo: e.intervalo_max_min ?? 60 }
}

function alertasDoTurno(t, p, tol) {
  const out = []
  const ms = (k) => (t[k] ? new Date(t[k].ts).getTime() : null)
  const e = ms('entrada'), ii = ms('intervalo_inicio'), fi = ms('intervalo_fim'), s = ms('saida')
  const dif = (a, b) => Math.round((a - b) / MIN)
  if (e != null && dif(e, p.entrada) > tol) out.push({ tipo: 'atraso', min: dif(e, p.entrada) })
  if (ii != null && fi != null) {
    if (p.fixo) {
      const desvio = Math.max(Math.abs(dif(ii, p.ii)), Math.abs(dif(fi, p.fi)))
      if (desvio > tol) out.push({ tipo: 'intervalo', min: desvio })
    } else {
      const excesso = dif(fi, ii) - p.maxIntervalo
      if (excesso > tol) out.push({ tipo: 'intervalo', min: excesso })
    }
  }
  if (s != null) {
    const d = dif(s, p.saida)
    if (d < -tol) out.push({ tipo: 'saida_antecipada', min: -d })
    else if (d > tol) out.push({ tipo: 'hora_extra', min: d })
  }
  return out
}

// Compara batidas com a escala. Devolve ocorrências por funcionário/dia e um resumo por pessoa.
// Falta só é apontada para quem tem folgas configuradas (folgas != null), em dias antes de hoje.
export function analisar({ turnos, funcionarios, escala, justificativas = [], de, ate, tolerancia = 10, hoje, faltasDesde = null }) {
  const dias = new Map()
  const porPessoa = {}
  const just = new Map(justificativas.map((j) => [`${j.funcionario_id}|${j.dia}`, j]))
  const turnoDe = new Map(turnos.map((t) => [`${t.funcionario_id}|${t.turno_dia}`, t]))
  for (const f of funcionarios) {
    const r = porPessoa[f.id] = { dias: 0, atrasos: 0, atrasoMin: 0, saidas: 0, saidaMin: 0, extras: 0, extraMin: 0, intervalos: 0, faltas: 0, justificadas: 0, pendencias: 0 }
    for (let d = de; d && d <= ate; d = proxDia(d)) {
      const k = `${f.id}|${d}`
      const t = turnoDe.get(k), j = just.get(k) || null, p = previsto(escala, d)
      const folga = Array.isArray(f.folgas) && f.folgas.includes(diaSemana(d))
      if (t) {
        const alertas = p && !t.aberto ? alertasDoTurno(t, p, tolerancia) : (p && t.entrada ? alertasDoTurno({ entrada: t.entrada }, p, tolerancia) : [])
        dias.set(k, { funcionario_id: f.id, dia: d, turno: t, previsto: p, justificativa: j, folga, alertas })
        r.dias += 1; if (t.pendencias.length) r.pendencias += 1
        if (j) { r.justificadas += 1; continue }
        for (const a of alertas) {
          if (a.tipo === 'atraso') { r.atrasos += 1; r.atrasoMin += a.min }
          if (a.tipo === 'saida_antecipada') { r.saidas += 1; r.saidaMin += a.min }
          if (a.tipo === 'hora_extra') { r.extras += 1; r.extraMin += a.min }
          if (a.tipo === 'intervalo') r.intervalos += 1
        }
        continue
      }
      if (d >= hoje) continue
      if (j) { dias.set(k, { funcionario_id: f.id, dia: d, turno: null, previsto: p, justificativa: j, folga, alertas: [] }); r.justificadas += 1; continue }
      if (!Array.isArray(f.folgas) || !f.ativo) continue
      if (folga) { dias.set(k, { funcionario_id: f.id, dia: d, turno: null, previsto: p, justificativa: null, folga: true, alertas: [] }); continue }
      if (!p || (faltasDesde && d < faltasDesde)) continue
      dias.set(k, { funcionario_id: f.id, dia: d, turno: null, previsto: p, justificativa: null, folga: false, alertas: [{ tipo: 'falta', min: 0 }] })
      r.faltas += 1
    }
  }
  return { dias, porPessoa }
}

export const textoAlerta = (a) => (a.tipo === 'falta' ? 'Falta' : `${ALERTA_LABEL[a.tipo]} ${fmtHoras(a.min)}`)

// ---------------- Fechamento para a contabilidade ----------------
// Regra combinada (Daniel, 30/12/2026):
//  - Feriado ativo do calendário ou dia de folga da pessoa: todas as horas trabalhadas = hora extra 100%.
//  - Demais dias (domingo incluído): o que passar da jornada prevista na escala = hora extra 50%,
//    só quando o excedente for maior que a tolerância (aí conta inteiro).
//  - Adicional noturno: 22h–5h, hora reduzida de 52min30s.
export function jornadaPrevistaMin(p) {
  if (!p) return null
  const intervalo = p.fixo ? (p.fi - p.ii) / MIN : p.maxIntervalo
  return Math.round((p.saida - p.entrada) / MIN - intervalo)
}

export function fechamento({ turnos, funcionarios, escala, feriados = [], justificativas = [], de, ate, tolerancia = 10, hoje, faltasDesde = null }) {
  const fer = new Map(feriados.filter((f) => f.ativo !== false).map((f) => [f.dia, f]))
  const an = analisar({ turnos, funcionarios, escala, justificativas, de, ate, tolerancia, hoje, faltasDesde })
  const out = {}
  for (const f of funcionarios) {
    const r = out[f.id] = { trabalhadoMin: 0, noturnoMin: 0, noturnoReduzidoMin: 0, he50Min: 0, he100Min: 0, dias: 0, feriadosTrabalhados: 0, folgasTrabalhadas: 0, faltas: an.porPessoa[f.id]?.faltas || 0, pendencias: 0, abertos: 0 }
    for (const t of turnos) {
      if (t.funcionario_id !== f.id || t.turno_dia < de || t.turno_dia > ate || !t.entrada) continue
      if (t.aberto) { r.abertos += 1; continue }
      if (t.pendencias.length) r.pendencias += 1
      r.dias += 1
      r.trabalhadoMin += t.trabalhadoMin; r.noturnoMin += t.noturnoMin; r.noturnoReduzidoMin += t.noturnoReduzidoMin
      const folga = Array.isArray(f.folgas) && f.folgas.includes(diaSemana(t.turno_dia))
      if (fer.has(t.turno_dia) || folga) {
        r.he100Min += t.trabalhadoMin
        if (fer.has(t.turno_dia)) r.feriadosTrabalhados += 1; else r.folgasTrabalhadas += 1
        continue
      }
      const jornada = jornadaPrevistaMin(previsto(escala, t.turno_dia))
      if (jornada == null) continue
      const excesso = t.trabalhadoMin - jornada
      if (excesso > tolerancia) r.he50Min += excesso
    }
  }
  return out
}

// Horas em decimal com vírgula (ex.: 8,42), como muitos portais de folha pedem
export const horasDecimais = (min) => (Math.round((min || 0) / 60 * 100) / 100).toFixed(2).replace('.', ',')
