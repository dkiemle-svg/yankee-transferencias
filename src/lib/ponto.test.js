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
