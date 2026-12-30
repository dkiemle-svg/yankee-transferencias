import { test } from 'node:test'
import assert from 'node:assert/strict'
import { montarTurnos, noturnoMin, totais, fmtHoras } from './ponto.js'

const F = 'f1'
const m = (tipo, ts, dia) => ({ id: tipo + ts, funcionario_id: F, tipo, ts, turno_dia: dia })
const T = (h, d = '16') => `2026-12-${d}T${h}:00-03:00`

test('turno normal 8h com 1h de intervalo', () => {
  const [t] = montarTurnos([m('entrada', T('08:00'), '2026-12-16'), m('intervalo_inicio', T('12:00'), '2026-12-16'), m('intervalo_fim', T('13:00'), '2026-12-16'), m('saida', T('17:00'), '2026-12-16')], new Date(T('20:00')))
  assert.equal(t.trabalhadoMin, 480); assert.equal(t.intervaloMin, 60); assert.equal(t.noturnoMin, 0); assert.deepEqual(t.pendencias, [])
})

test('turno que passa da meia-noite com noturno', () => {
  const [t] = montarTurnos([m('entrada', T('18:00'), '2026-12-16'), m('intervalo_inicio', T('22:00'), '2026-12-16'), m('intervalo_fim', T('22:30'), '2026-12-16'), m('saida', T('00:30', '17'), '2026-12-16')], new Date(T('08:00', '17')))
  assert.equal(t.trabalhadoMin, 360); assert.equal(t.noturnoMin, 120)
  assert.ok(Math.abs(t.noturnoReduzidoMin - 137.142857) < 0.001)
})

test('noturnoMin nas bordas', () => {
  assert.equal(noturnoMin(new Date(T('04:00')), new Date(T('06:00'))), 60)
  assert.equal(noturnoMin(new Date(T('21:00')), new Date(T('06:00', '17'))), 420)
})

test('sem saída há mais de 16h vira pendência', () => {
  const [t] = montarTurnos([m('entrada', T('08:00'), '2026-12-16')], new Date(T('01:00', '17')))
  assert.deepEqual(t.pendencias, ['sem saída']); assert.equal(t.aberto, false); assert.equal(t.trabalhadoMin, 0)
})

test('turno em andamento não é pendência', () => {
  const [t] = montarTurnos([m('entrada', T('08:00'), '2026-12-16')], new Date(T('10:00')))
  assert.equal(t.aberto, true); assert.deepEqual(t.pendencias, [])
})

test('intervalo sem fim conta até o início do intervalo', () => {
  const [t] = montarTurnos([m('entrada', T('08:00'), '2026-12-16'), m('intervalo_inicio', T('12:00'), '2026-12-16'), m('saida', T('17:00'), '2026-12-16')], new Date(T('20:00')))
  assert.ok(t.pendencias.includes('intervalo sem fim')); assert.equal(t.trabalhadoMin, 240)
})

test('fora de ordem não soma horas negativas', () => {
  const [t] = montarTurnos([m('entrada', T('08:00'), '2026-12-16'), m('intervalo_inicio', T('13:00'), '2026-12-16'), m('intervalo_fim', T('12:00'), '2026-12-16'), m('saida', T('17:00'), '2026-12-16')], new Date(T('20:00')))
  assert.ok(t.pendencias.includes('fora de ordem')); assert.equal(t.trabalhadoMin, 0)
})

test('totais e fmtHoras', () => {
  const ts = montarTurnos([m('entrada', T('08:00'), '2026-12-16'), m('saida', T('12:00'), '2026-12-16'), m('entrada', T('08:00', '17'), '2026-12-17')], new Date(T('09:00', '18')))
  const s = totais(ts)
  assert.equal(s.trabalhadoMin, 240); assert.equal(s.pendencias, 1)
  assert.equal(fmtHoras(485), '8:05'); assert.equal(fmtHoras(0), '0:00')
})

// ---------------- análise contra a escala ----------------
import { analisar } from './ponto.js'
const ESC = [0, 1, 2, 3, 4].map((d) => ({ dia_semana: d, entrada: '14:30:00', intervalo_inicio: '16:00:00', intervalo_fim: '17:00:00', intervalo_max_min: 60, saida: '23:30:00' }))
  .concat([5, 6].map((d) => ({ dia_semana: d, entrada: '15:30:00', intervalo_inicio: null, intervalo_fim: null, intervalo_max_min: 60, saida: '00:30:00' })))
const FUNC = [{ id: F, nome: 'Rose', ativo: true, folgas: [1] }]   // folga às segundas
const turno = (dia, e, ii, fi, s, sDia = dia) => montarTurnos([
  m('entrada', `${dia}T${e}:00-03:00`, dia), ii && m('intervalo_inicio', `${dia}T${ii}:00-03:00`, dia), fi && m('intervalo_fim', `${dia}T${fi}:00-03:00`, dia), s && m('saida', `${sDia}T${s}:00-03:00`, dia),
].filter(Boolean), new Date('2026-12-30T12:00:00-03:00'))
const alertas = (r, dia) => r.dias.get(`${F}|${dia}`).alertas.map((a) => `${a.tipo}:${a.min}`)

test('dentro da tolerância não gera alerta (qui 17/12)', () => {
  const r = analisar({ turnos: turno('2026-12-17', '14:38', '16:02', '17:05', '23:25'), funcionarios: FUNC, escala: ESC, justificativas: [], de: '2026-12-17', ate: '2026-12-17', hoje: '2026-12-30' })
  assert.deepEqual(alertas(r, '2026-12-17'), [])
})

test('atraso, intervalo fora e hora extra', () => {
  const r = analisar({ turnos: turno('2026-12-17', '14:52', '16:30', '17:30', '23:55'), funcionarios: FUNC, escala: ESC, justificativas: [], de: '2026-12-17', ate: '2026-12-17', hoje: '2026-12-30' })
  assert.deepEqual(alertas(r, '2026-12-17'), ['atraso:22', 'intervalo:30', 'hora_extra:25'])
  const p = r.porPessoa[F]
  assert.equal(p.atrasos, 1); assert.equal(p.atrasoMin, 22); assert.equal(p.extraMin, 25)
})

test('sexta: saída 00:30 do dia seguinte; saída antecipada; intervalo flexível longo', () => {
  const r = analisar({ turnos: turno('2026-12-18', '15:30', '19:00', '20:25', '00:05', '2026-12-19'), funcionarios: FUNC, escala: ESC, justificativas: [], de: '2026-12-18', ate: '2026-12-18', hoje: '2026-12-30' })
  assert.deepEqual(alertas(r, '2026-12-18'), ['intervalo:25', 'saida_antecipada:25'])
})

test('faltas: só em dia de escala, fora da folga, sem justificativa e antes de hoje', () => {
  // 20/12 dom (falta), 21/12 seg (folga), 22/12 ter (justificado), 23/12 qua = hoje (não conta)
  const r = analisar({ turnos: [], funcionarios: FUNC, escala: ESC, justificativas: [{ funcionario_id: F, dia: '2026-12-22', tipo: 'atestado' }], de: '2026-12-20', ate: '2026-12-23', hoje: '2026-12-23' })
  assert.deepEqual(alertas(r, '2026-12-20'), ['falta:0'])
  assert.equal(r.dias.get(`${F}|2026-12-21`).folga, true); assert.deepEqual(alertas(r, '2026-12-21'), [])
  assert.equal(r.dias.get(`${F}|2026-12-22`).justificativa.tipo, 'atestado'); assert.deepEqual(alertas(r, '2026-12-22'), [])
  assert.equal(r.dias.has(`${F}|2026-12-23`), false)
  assert.equal(r.porPessoa[F].faltas, 1); assert.equal(r.porPessoa[F].justificadas, 1)
})

test('sem folgas configuradas não acusa falta', () => {
  const r = analisar({ turnos: [], funcionarios: [{ ...FUNC[0], folgas: null }], escala: ESC, justificativas: [], de: '2026-12-20', ate: '2026-12-22', hoje: '2026-12-30' })
  assert.equal(r.porPessoa[F].faltas, 0)
})

test('dia justificado com batida: alertas aparecem mas não contam', () => {
  const r = analisar({ turnos: turno('2026-12-17', '15:30', '16:00', '17:00', '23:30'), funcionarios: FUNC, escala: ESC, justificativas: [{ funcionario_id: F, dia: '2026-12-17', tipo: 'servico_externo' }], de: '2026-12-17', ate: '2026-12-17', hoje: '2026-12-30' })
  assert.deepEqual(alertas(r, '2026-12-17'), ['atraso:60'])
  assert.equal(r.porPessoa[F].atrasos, 0)
})

test('faltas só contam a partir da data de início', () => {
  const r = analisar({ turnos: [], funcionarios: FUNC, escala: ESC, justificativas: [], de: '2026-12-13', ate: '2026-12-20', hoje: '2026-12-23', faltasDesde: '2026-12-20' })
  assert.equal(r.porPessoa[F].faltas, 1)   // só o dia 20
})

// ---------------- fechamento para a contabilidade ----------------
import { fechamento } from './ponto.js'
const FER = [{ dia: '2026-12-25', nome: 'Natal', ativo: true }, { dia: '2026-12-24', nome: 'Véspera', ativo: false }]
const fech = (turnos, funcs = FUNC) => fechamento({ turnos, funcionarios: funcs, escala: ESC, feriados: FER, justificativas: [], de: '2026-12-01', ate: '2026-12-31', tolerancia: 10, hoje: '2026-12-30' })[F]

test('fechamento: dia normal com 25 min a mais vira HE 50%', () => {
  const r = fech(turno('2026-12-17', '14:30', '16:00', '17:00', '23:55'))   // qui: 8h25
  assert.equal(r.trabalhadoMin, 505); assert.equal(r.he50Min, 25); assert.equal(r.he100Min, 0)
})

test('fechamento: excedente dentro da tolerância não conta', () => {
  assert.equal(fech(turno('2026-12-17', '14:30', '16:00', '17:00', '23:38')).he50Min, 0)
})

test('fechamento: feriado ativo → todas as horas em HE 100%; feriado desativado é dia normal', () => {
  const r = fech(turno('2026-12-25', '15:30', '19:00', '20:00', '00:30', '2026-12-26'))   // sex, Natal
  assert.equal(r.he100Min, 480); assert.equal(r.he50Min, 0); assert.equal(r.feriadosTrabalhados, 1)
  assert.equal(fech(turno('2026-12-24', '14:30', '16:00', '17:00', '23:30')).he100Min, 0)
})

test('fechamento: trabalho no dia de folga → HE 100%', () => {
  const r = fech(turno('2026-12-21', '14:30', '16:00', '17:00', '23:30'))   // segunda = folga da Rose
  assert.equal(r.he100Min, 480); assert.equal(r.folgasTrabalhadas, 1)
})

test('fechamento: domingo é dia normal; noturno somado', () => {
  const r = fech(turno('2026-12-20', '14:30', '16:00', '17:00', '23:30'))   // domingo
  assert.equal(r.he100Min, 0); assert.equal(r.he50Min, 0); assert.equal(r.noturnoMin, 90)
})
