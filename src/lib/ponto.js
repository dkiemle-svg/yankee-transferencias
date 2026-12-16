// Ponto: turnos, horas trabalhadas e adicional noturno (CLT).
// Horário de Brasília fixo em UTC−3 (sem horário de verão desde 2019).

export const TIPOS = ['entrada', 'intervalo_inicio', 'intervalo_fim', 'saida']
export const TIPO_LABEL = { entrada: 'Entrada', intervalo_inicio: 'Início do intervalo', intervalo_fim: 'Fim do intervalo', saida: 'Saída' }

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
