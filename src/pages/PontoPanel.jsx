import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Clock, Coffee, LogOut, UserX, MapPin, Pencil, Plus, Download, KeyRound, Trash2, History, LocateFixed, AlertTriangle, Moon, Users, Timer, ChevronLeft, ChevronRight, FileCheck2, CalendarX2, TrendingUp, CalendarRange, Save, PartyPopper } from 'lucide-react'
import { api } from '../lib/api.js'
import { Modal, useToast, useConfirm, DateRangePicker } from '../components/ui.jsx'
import { presetRange, dateBR } from '../lib/format.js'
import { TIPOS, TIPO_LABEL, montarTurnos, totais, fmtHoras, hhmm, diaLocal, analisar, textoAlerta, JUSTIFICATIVAS, DIAS_SEMANA, DIAS_CURTOS, diaSemana, fechamento, horasDecimais } from '../lib/ponto.js'

const PAGINA_PONTO = () => new URL('ponto.html', window.location.href.split('#')[0]).href
const mapa = (lat, lng) => `https://maps.google.com/?q=${lat},${lng}`
const toLocalInput = (ts) => (ts ? new Date(new Date(ts).getTime() - 3 * 3600e3).toISOString().slice(0, 16) : '')
const fromLocalInput = (v) => new Date(`${v}:00-03:00`).toISOString()
const somaDia = (d, n) => new Date(new Date(`${d}T12:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10)

export default function PontoPanel({ store, tab }) {
  const toast = useToast()
  const [periodo, setPeriodo] = useState(() => { const [a, b] = presetRange('this_month'); return { de: a, ate: b } })
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [agora, setAgora] = useState(new Date())
  const hoje = diaLocal(agora)
  const [dia, setDia] = useState(hoje)

  const carregar = useCallback(async () => {
    try {
      setErro('')
      const de = [periodo.de, somaDia(dia, -1), somaDia(hoje, -1)].filter(Boolean).sort()[0]
      const ate = [periodo.ate, dia, hoje].filter(Boolean).sort().pop()
      setDados(await api.pontoLoad({ de, ate }))
    } catch (e) { setErro(e.message) }
  }, [periodo.de, periodo.ate, hoje, dia])
  useEffect(() => { carregar() }, [carregar])
  useEffect(() => { const t = setInterval(() => { setAgora(new Date()); if (tab === 'ponto-dias' && dia === diaLocal()) carregar() }, 60000); return () => clearInterval(t) }, [tab, carregar])

  const turnos = useMemo(() => (dados ? montarTurnos(dados.marcacoes, agora) : []), [dados, agora])
  const nomes = useMemo(() => Object.fromEntries((dados?.funcionarios || []).map((f) => [f.id, f.nome])), [dados])
  const [ficha, setFicha] = useState(null)        // id do funcionário
  const [justif, setJustif] = useState(null)      // { funcionario_id, dia, j }
  const analise = useCallback((de, ate) => analisar({ turnos, funcionarios: dados?.funcionarios || [], escala: dados?.escala || [], justificativas: dados?.justificativas || [], de, ate, tolerancia: dados?.config?.tolerancia_min ?? 10, hoje, faltasDesde: dados?.config?.faltas_desde || null }), [turnos, dados, hoje])
  const ctx = { dados, turnos, nomes, carregar, toast, periodo, setPeriodo, hoje, agora, store, dia, setDia, analise, abrirFicha: setFicha, justificar: setJustif }

  if (erro) return <div className="err">{erro}</div>
  if (!dados) return <div className="center-screen"><div><div className="spinner" />Carregando…</div></div>
  return (
    <>
      {(tab === 'ponto-dias' || tab === 'ponto-hoje') && <Dias ctx={ctx} />}
      {tab === 'ponto-horas' && <Horas ctx={ctx} />}
      {tab === 'ponto-analise' && <Analise ctx={ctx} />}
      {tab === 'ponto-fechamento' && <Fechamento ctx={ctx} />}
      {tab === 'ponto-equipe' && <Equipe ctx={ctx} />}
      {ficha && <Ficha ctx={ctx} fid={ficha} onClose={() => setFicha(null)} />}
      {justif && <Justificar ctx={ctx} alvo={justif} onClose={() => setJustif(null)} />}
    </>
  )
}

// ---------------- Dias ----------------
const linhaHoras = (t) => [
  `Entrada ${hhmm(t.entrada.ts)}`,
  t.intervalo_inicio && `intervalo ${hhmm(t.intervalo_inicio.ts)}–${t.intervalo_fim ? hhmm(t.intervalo_fim.ts) : '?'}`,
  t.saida && `saída ${hhmm(t.saida.ts)}`,
].filter(Boolean).join(' · ')

function Ocorrencias({ oc, t }) {
  if (!oc && !t) return null
  return (
    <span className="ponto-ocs">
      {oc?.justificativa && <span className="pill good" title={oc.justificativa.obs || ''}>{JUSTIFICATIVAS[oc.justificativa.tipo]}</span>}
      {oc?.folga && !oc?.turno && !oc?.justificativa && <span className="pill">Folga</span>}
      {oc?.alertas.map((a) => <span key={a.tipo} className={`pill ${oc.justificativa ? '' : a.tipo === 'hora_extra' ? '' : 'warn'}`}>{textoAlerta(a)}</span>)}
      {t?.pendencias.map((p) => <span key={p} className="pill warn">{p}</span>)}
    </span>
  )
}

function Dias({ ctx }) {
  const { dados, turnos, hoje, dia, setDia, analise, abrirFicha, justificar } = ctx
  const ehHoje = dia === hoje
  const an = analise(dia, dia)
  const ativos = dados.funcionarios.filter((f) => f.ativo || turnos.some((t) => t.funcionario_id === f.id && t.turno_dia === dia))
  const estado = (f) => {
    const t = turnos.filter((x) => x.funcionario_id === f.id && (x.turno_dia === dia || (ehHoje && x.aberto))).pop()
    const oc = an.dias.get(`${f.id}|${dia}`)
    if (!t || !t.entrada) {
      if (oc?.justificativa) return { k: 'just', label: JUSTIFICATIVAS[oc.justificativa.tipo], sub: oc.justificativa.obs, icon: FileCheck2, cls: 'good', oc }
      if (oc?.folga) return { k: 'folga', label: 'Folga', icon: CalendarX2, cls: '', oc }
      if (oc?.alertas.length) return { k: 'falta', label: 'Falta', icon: UserX, cls: 'danger', oc }
      return { k: 'fora', label: ehHoje ? 'Não bateu hoje' : 'Não bateu', icon: UserX, cls: '', oc }
    }
    if (t.aberto && !t.saida) {
      if (t.intervalo_inicio && !t.intervalo_fim) return { k: 'int', label: `No intervalo desde ${hhmm(t.intervalo_inicio.ts)}`, sub: linhaHoras(t), icon: Coffee, cls: 'warn', oc, t }
      return { k: 'turno', label: `Em turno desde ${hhmm(t.entrada.ts)}`, sub: `${linhaHoras(t)} · ${fmtHoras(t.trabalhadoMin)} até agora`, icon: Clock, cls: 'good', oc, t }
    }
    if (t.pendencias.length) return { k: 'pend', label: 'Turno com pendência', sub: linhaHoras(t), icon: AlertTriangle, cls: 'warn', oc, t }
    return { k: 'saiu', label: `${fmtHoras(t.trabalhadoMin)} trabalhadas${t.noturnoMin ? ` · ${fmtHoras(t.noturnoReduzidoMin)} noturno` : ''}`, sub: linhaHoras(t), icon: LogOut, cls: '', oc, t }
  }
  const lista = ativos.map((f) => ({ f, e: estado(f) }))
  const conta = (...k) => lista.filter((x) => k.includes(x.e.k)).length
  const comAlerta = lista.filter((x) => x.e.oc?.alertas.length && !x.e.oc.justificativa).length
  const horasDia = totais(turnos.filter((t) => t.turno_dia === dia))
  return (
    <>
      <div className="filters" style={{ padding: '0 0 12px' }}>
        <button className="btn icon" onClick={() => setDia(somaDia(dia, -1))} aria-label="Dia anterior"><ChevronLeft /></button>
        <input className="input" type="date" value={dia} max={hoje} onChange={(e) => e.target.value && setDia(e.target.value)} style={{ width: 160 }} />
        <button className="btn icon" onClick={() => setDia(somaDia(dia, 1))} disabled={dia >= hoje} aria-label="Próximo dia"><ChevronRight /></button>
        {!ehHoje && <button className="btn" onClick={() => setDia(hoje)}>Hoje</button>}
      </div>
      <div className="kpis">
        {ehHoje ? <>
          <div className="card kpi"><small><Clock />Em turno</small><div className="val">{conta('turno')}</div></div>
          <div className="card kpi"><small><Coffee />No intervalo</small><div className="val">{conta('int')}</div></div>
          <div className="card kpi"><small><LogOut />Já saíram</small><div className="val">{conta('saiu', 'pend')}</div></div>
        </> : <>
          <div className="card kpi"><small><Users />Trabalharam</small><div className="val">{conta('saiu', 'pend', 'turno', 'int')}</div></div>
          <div className="card kpi"><small><Timer />Horas no dia</small><div className="val">{fmtHoras(horasDia.trabalhadoMin)}</div></div>
          <div className="card kpi"><small><UserX />Faltas</small><div className="val">{conta('falta')}</div></div>
        </>}
        <div className="card kpi"><small><AlertTriangle />Fora do horário</small><div className="val">{comAlerta}</div><div className="sub">tolerância de {dados.config?.tolerancia_min ?? 10} min</div></div>
      </div>
      <div className="card">
        <div className="card-head"><div><h3>{ehHoje ? 'Hoje, ' : ''}{DIAS_SEMANA[diaSemana(dia)]}, {dateBR(dia)}</h3><p>Clique em um funcionário para ver a ficha dele, dia a dia. {ehHoje ? 'Atualiza sozinho a cada minuto.' : ''}</p></div></div>
        <div className="ponto-hoje">
          {lista.map(({ f, e }) => {
            const I = e.icon
            const podeJustificar = !e.t || e.oc?.alertas.length || e.oc?.justificativa
            return (
              <div key={f.id} className={`ponto-pessoa ${e.k} clickable`} onClick={() => abrirFicha(f.id)} role="button" tabIndex={0} onKeyDown={(ev) => ev.key === 'Enter' && abrirFicha(f.id)}>
                <span className={`pill ${e.cls}`}><I size={13} /></span>
                <div className="grow">
                  <strong>{f.nome}</strong><div className="muted">{e.label}</div>{e.sub && <small className="muted">{e.sub}</small>}
                  <Ocorrencias oc={e.oc && { ...e.oc, folga: false, justificativa: null, alertas: e.oc.alertas.filter((a) => a.tipo !== 'falta') }} t={null} />
                  {podeJustificar && (
                    <button className="btn sm ghost ponto-just" onClick={(ev) => { ev.stopPropagation(); justificar({ funcionario_id: f.id, dia, j: e.oc?.justificativa }) }}>
                      <FileCheck2 size={13} />{e.oc?.justificativa ? 'Editar justificativa' : 'Justificar'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
          {!lista.length && <div className="empty">Nenhum funcionário ativo. Cadastre a equipe na aba Equipe.</div>}
        </div>
        <p className="hint" style={{ padding: '0 18px 16px', margin: 0 }}>Página da equipe: <a className="link" href={PAGINA_PONTO()} target="_blank" rel="noreferrer">{PAGINA_PONTO()}</a></p>
      </div>
    </>
  )
}

// ---------------- Ficha do funcionário ----------------
function Ficha({ ctx, fid, onClose }) {
  const { dados, turnos, nomes, periodo, setPeriodo, hoje, analise, justificar } = ctx
  const f = dados.funcionarios.find((x) => x.id === fid)
  const de = periodo.de || somaDia(hoje, -30)
  const ate = periodo.ate && periodo.ate < hoje ? periodo.ate : hoje
  const an = analise(de, ate)
  const r = an.porPessoa[fid] || {}
  const meus = turnos.filter((t) => t.funcionario_id === fid && t.turno_dia >= de && t.turno_dia <= ate)
  const tot = totais(meus)
  const linhas = []
  for (let d = ate; d >= de; d = somaDia(d, -1)) linhas.push(d)
  const marcado = (oc, k) => {
    const tipo = { entrada: 'atraso', saida: oc?.alertas.some((a) => a.tipo === 'hora_extra') ? 'hora_extra' : 'saida_antecipada', intervalo_inicio: 'intervalo', intervalo_fim: 'intervalo' }[k]
    return oc?.alertas.some((a) => a.tipo === tipo) ? (tipo === 'hora_extra' ? 'ponto-t-info' : 'ponto-t-warn') : ''
  }
  return (
    <Modal wide title={`Ficha de ${nomes[fid] || ''}`} onClose={onClose}>
      <div className="filters" style={{ padding: '0 0 10px' }}>
        <DateRangePicker from={periodo.de} to={periodo.ate} onChange={(a, b) => setPeriodo({ de: a, ate: b })} />
      </div>
      <div className="ponto-ficha-resumo">
        <div><small>Horas</small><strong>{fmtHoras(tot.trabalhadoMin)}</strong></div>
        <div><small>Dias trabalhados</small><strong>{tot.dias}</strong></div>
        <div><small>Atrasos</small><strong>{r.atrasos || 0}{r.atrasoMin ? <em> · {fmtHoras(r.atrasoMin)}</em> : null}</strong></div>
        <div><small>Saídas antecipadas</small><strong>{r.saidas || 0}</strong></div>
        <div><small>Horas extras</small><strong>{fmtHoras(r.extraMin || 0)}</strong></div>
        <div><small>Faltas</small><strong>{Array.isArray(f?.folgas) ? r.faltas || 0 : '—'}</strong></div>
      </div>
      {!Array.isArray(f?.folgas) && <p className="hint">Folgas de {f?.nome} ainda não cadastradas (aba Equipe): por isso as faltas não são apontadas.</p>}
      <div className="table-wrap"><table className="data ponto-dias">
        <thead><tr><th>Dia</th>{TIPOS.map((t) => <th key={t}>{TIPO_LABEL[t]}</th>)}<th className="num">Horas</th><th>Ocorrências</th><th /></tr></thead>
        <tbody>{linhas.map((d) => {
          const t = meus.find((x) => x.turno_dia === d)
          const oc = an.dias.get(`${fid}|${d}`)
          return (
            <tr key={d} className={!t && !oc ? 'ponto-vazio' : ''}>
              <td><strong>{dateBR(d).slice(0, 5)}</strong> <span className="muted">{DIAS_CURTOS[diaSemana(d)]}</span></td>
              {TIPOS.map((k) => <td key={k} className={marcado(oc, k)}>{t?.[k] ? hhmm(t[k].ts) : <span className="muted">—</span>}</td>)}
              <td className="num">{t ? fmtHoras(t.trabalhadoMin) : ''}</td>
              <td><Ocorrencias oc={oc} t={t} />{t?.aberto && <span className="pill good">em andamento</span>}</td>
              <td className="num">{(oc?.justificativa || oc?.alertas.length || (!t && d < hoje)) ? (
                <button className="btn sm ghost" onClick={() => justificar({ funcionario_id: fid, dia: d, j: oc?.justificativa })}><FileCheck2 size={13} />{oc?.justificativa ? 'Editar' : 'Justificar'}</button>
              ) : null}</td>
            </tr>
          )
        })}</tbody>
      </table></div>
      <p className="hint">Em laranja: fora do horário da escala (tolerância de {dados.config?.tolerancia_min ?? 10} min). Sublinhado: hora extra. Faltas contam a partir de {dados.config?.faltas_desde ? dateBR(dados.config.faltas_desde) : 'sempre'}. Para corrigir um horário, use a aba Horas.</p>
    </Modal>
  )
}

function Justificar({ ctx, alvo, onClose }) {
  const { nomes, carregar, toast } = ctx
  const [tipo, setTipo] = useState(alvo.j?.tipo || 'falta_justificada')
  const [obs, setObs] = useState(alvo.j?.obs || '')
  const salvar = async (e) => {
    e.preventDefault()
    try { await api.pontoJustificar({ funcionario_id: alvo.funcionario_id, dia: alvo.dia, tipo, obs }); toast('Justificativa salva.'); await carregar(); onClose() } catch (e2) { toast(e2.message, 'error') }
  }
  const remover = async () => { try { await api.pontoRemoverJustificativa(alvo.j.id); toast('Justificativa removida.'); await carregar(); onClose() } catch (e2) { toast(e2.message, 'error') } }
  return (
    <Modal title={`Justificar · ${nomes[alvo.funcionario_id]} · ${dateBR(alvo.dia)}`} onClose={onClose}
      footer={<>{alvo.j && <button className="btn danger" type="button" onClick={remover}><Trash2 />Remover</button>}<div className="spacer" /><button className="btn" type="button" onClick={onClose}>Cancelar</button><button className="btn primary" form="pj">Salvar</button></>}>
      <form id="pj" onSubmit={salvar} className="stack">
        <label className="field"><span>Tipo</span>
          <select className="select" value={tipo} onChange={(e) => setTipo(e.target.value)}>{Object.entries(JUSTIFICATIVAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </label>
        <label className="field"><span>Observação (opcional)</span><input className="input" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: atestado de 1 dia, foi ao banco" /></label>
        <p className="hint" style={{ margin: 0 }}>Dia justificado não conta como falta nem como atraso na análise.</p>
      </form>
    </Modal>
  )
}

// ---------------- Análise ----------------
function Analise({ ctx }) {
  const { dados, periodo, setPeriodo, hoje, analise, abrirFicha, nomes } = ctx
  const de = periodo.de || somaDia(hoje, -30)
  const ate = periodo.ate || hoje
  const an = analise(de, ate)
  const pessoas = dados.funcionarios.filter((f) => f.ativo || an.porPessoa[f.id]?.dias).map((f) => ({ f, r: an.porPessoa[f.id] }))
  const peso = (r) => r.faltas * 4 + r.atrasos * 2 + r.saidas * 2 + r.intervalos
  pessoas.sort((a, b) => peso(b.r) - peso(a.r) || b.r.atrasoMin - a.r.atrasoMin)
  const soma = (k) => pessoas.reduce((s, x) => s + (x.r[k] || 0), 0)
  const ocs = [...an.dias.values()].filter((o) => o.alertas.length && !o.justificativa).sort((a, b) => (a.dia < b.dia ? 1 : -1))
  const semFolga = pessoas.filter((x) => !Array.isArray(x.f.folgas)).map((x) => x.f.nome)
  return (
    <>
      <div className="filters" style={{ padding: '0 0 12px' }}>
        <DateRangePicker from={periodo.de} to={periodo.ate} onChange={(a, b) => setPeriodo({ de: a, ate: b })} />
        <div className="grow" /><span className="hint">Tolerância: {dados.config?.tolerancia_min ?? 10} min (aba Equipe)</span>
      </div>
      <div className="kpis">
        <div className="card kpi"><small><Clock />Atrasos</small><div className="val">{soma('atrasos')}</div><div className="sub">{fmtHoras(soma('atrasoMin'))} somados</div></div>
        <div className="card kpi"><small><LogOut />Saídas antecipadas</small><div className="val">{soma('saidas')}</div><div className="sub">{fmtHoras(soma('saidaMin'))} somados</div></div>
        <div className="card kpi"><small><TrendingUp />Horas extras</small><div className="val">{fmtHoras(soma('extraMin'))}</div><div className="sub">em {soma('extras')} dias</div></div>
        <div className="card kpi"><small><UserX />Faltas sem justificativa</small><div className="val">{soma('faltas')}</div><div className="sub">{soma('justificadas')} dias justificados</div></div>
      </div>
      {semFolga.length > 0 && <div className="ponto-aviso" style={{ marginBottom: 12 }}>Faltas desligadas para quem ainda não tem folga cadastrada: {semFolga.join(', ')}. Cadastre em Equipe → Folgas.</div>}
      <div className="card">
        <div className="card-head"><div><h3>Quem mais foge da escala</h3><p>Ordenado por faltas, atrasos e saídas antecipadas. Clique para abrir a ficha.</p></div></div>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Funcionário</th><th className="num">Dias</th><th className="num">Atrasos</th><th className="num hide-sm">Min. atraso</th><th className="num">Saídas antec.</th><th className="num hide-sm">Horas extras</th><th className="num hide-sm">Intervalo fora</th><th className="num">Faltas</th><th className="num hide-sm">Justificados</th></tr></thead>
          <tbody>{pessoas.map(({ f, r }) => (
            <tr key={f.id} className="clickable" onClick={() => abrirFicha(f.id)}>
              <td><strong>{f.nome}</strong></td><td className="num">{r.dias}</td>
              <td className="num">{r.atrasos ? <span className="pill warn">{r.atrasos}</span> : '—'}</td><td className="num hide-sm">{r.atrasoMin ? fmtHoras(r.atrasoMin) : '—'}</td>
              <td className="num">{r.saidas ? <span className="pill warn">{r.saidas}</span> : '—'}</td><td className="num hide-sm">{r.extraMin ? fmtHoras(r.extraMin) : '—'}</td>
              <td className="num hide-sm">{r.intervalos || '—'}</td>
              <td className="num">{!Array.isArray(f.folgas) ? <span className="muted" title="Folgas não cadastradas">n/d</span> : r.faltas ? <span className="pill danger">{r.faltas}</span> : '—'}</td>
              <td className="num hide-sm">{r.justificadas || '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-head"><div><h3>Ocorrências sem justificativa</h3><p>{ocs.length ? `${ocs.length} no período` : 'Nenhuma no período.'}</p></div></div>
        {ocs.length > 0 && <div className="table-wrap"><table className="data">
          <thead><tr><th>Dia</th><th>Funcionário</th><th>Ocorrências</th><th className="hide-sm">Batidas</th><th /></tr></thead>
          <tbody>{ocs.slice(0, 200).map((o) => (
            <tr key={`${o.funcionario_id}${o.dia}`}>
              <td>{dateBR(o.dia).slice(0, 5)} <span className="muted">{DIAS_CURTOS[diaSemana(o.dia)]}</span></td>
              <td><a className="link" onClick={() => abrirFicha(o.funcionario_id)}>{nomes[o.funcionario_id]}</a></td>
              <td><Ocorrencias oc={o} t={null} /></td>
              <td className="hide-sm muted">{o.turno?.entrada ? linhaHoras(o.turno) : 'sem batida'}</td>
              <td className="num"><button className="btn sm ghost" onClick={() => ctx.justificar({ funcionario_id: o.funcionario_id, dia: o.dia, j: null })}><FileCheck2 size={13} />Justificar</button></td>
            </tr>
          ))}</tbody>
        </table></div>}
      </div>
    </>
  )
}

// ---------------- Horas ----------------
function Horas({ ctx }) {
  const { dados, turnos, nomes, periodo, setPeriodo } = ctx
  const [pessoa, setPessoa] = useState('')
  const [edit, setEdit] = useState(null)
  const [hist, setHist] = useState(false)
  const noPeriodo = turnos.filter((t) => (!periodo.de || t.turno_dia >= periodo.de) && (!periodo.ate || t.turno_dia <= periodo.ate))
  const porPessoa = dados.funcionarios.map((f) => ({ f, t: noPeriodo.filter((x) => x.funcionario_id === f.id) })).filter((x) => x.f.ativo || x.t.length)
  const geral = totais(noPeriodo)
  const sel = porPessoa.find((x) => x.f.id === pessoa)
  const editadas = new Set(dados.ajustes.map((a) => a.marcacao_id))

  return (
    <>
      <div className="filters" style={{ padding: '0 0 12px' }}>
        <DateRangePicker from={periodo.de} to={periodo.ate} onChange={(de, ate) => setPeriodo({ de, ate })} />
        <div className="grow" />
        <button className="btn" onClick={() => setHist(true)}><History />Histórico de edições</button>
        <button className="btn" onClick={() => exportarExcel(porPessoa, periodo).catch((e) => ctx.toast(`Não foi possível exportar: ${e.message}`, 'error'))}><Download />Exportar Excel</button>
      </div>
      <div className="kpis">
        <div className="card kpi"><small><Clock />Horas trabalhadas</small><div className="val">{fmtHoras(geral.trabalhadoMin)}</div><div className="sub">{geral.dias} turnos no período</div></div>
        <div className="card kpi"><small><Moon />Adicional noturno</small><div className="val">{fmtHoras(geral.noturnoReduzidoMin)}</div><div className="sub">{fmtHoras(geral.noturnoMin)} reais entre 22h e 5h (hora de 52min30s)</div></div>
        <div className="card kpi"><small><AlertTriangle />Pendências</small><div className="val">{geral.pendencias}</div><div className="sub">turnos com marcação faltando ou fora de ordem</div></div>
      </div>

      <div className="card">
        <div className="card-head"><div><h3>Por pessoa</h3><p>Clique numa pessoa para ver os dias e corrigir marcações.</p></div></div>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Funcionário</th><th className="num">Turnos</th><th className="num">Horas</th><th className="num hide-sm">Noturno (reais)</th><th className="num">Noturno (reduzido)</th><th className="num">Pendências</th></tr></thead>
            <tbody>
              {porPessoa.map(({ f, t }) => {
                const s = totais(t)
                return (
                  <tr key={f.id} className={`clickable ${pessoa === f.id ? 'selected' : ''}`} onClick={() => setPessoa(pessoa === f.id ? '' : f.id)}>
                    <td><strong>{f.nome}</strong>{!f.ativo && <span className="pill" style={{ marginLeft: 6 }}>inativo</span>}</td>
                    <td className="num">{s.dias}</td><td className="num">{fmtHoras(s.trabalhadoMin)}</td>
                    <td className="num hide-sm">{fmtHoras(s.noturnoMin)}</td><td className="num">{fmtHoras(s.noturnoReduzidoMin)}</td>
                    <td className="num">{s.pendencias ? <span className="pill warn">{s.pendencias}</span> : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {sel && (
        <div className="card" style={{ marginTop: 12 }}>
          <div className="card-head">
            <div><h3>{sel.f.nome}</h3><p>Clique num horário para corrigir, ou num “+” para incluir. Toda mudança pede o motivo e fica no histórico.</p></div>
            <button className="btn sm primary" onClick={() => setEdit({ funcionario_id: sel.f.id, tipo: 'entrada', ts: null, novo: true })}><Plus />Incluir marcação</button>
          </div>
          <div className="table-wrap">
            <table className="data ponto-dias">
              <thead><tr><th>Dia</th>{TIPOS.map((t) => <th key={t}>{TIPO_LABEL[t]}</th>)}<th className="num">Horas</th><th className="num">Noturno</th><th>Pendências</th></tr></thead>
              <tbody>
                {sel.t.slice().reverse().map((t) => (
                  <tr key={t.turno_dia}>
                    <td>{dateBR(t.turno_dia)}</td>
                    {TIPOS.map((k) => {
                      const m = t[k]
                      if (!m) return <td key={k}><button className="btn ghost sm ponto-cel" onClick={() => setEdit({ funcionario_id: sel.f.id, tipo: k, ts: null, novo: true, dia: t.turno_dia })} title="Incluir"><Plus size={14} /></button></td>
                      return (
                        <td key={k}>
                          <button className="ponto-cel" onClick={() => setEdit({ id: m.id, funcionario_id: sel.f.id, tipo: k, ts: m.ts })} title="Corrigir">
                            {hhmm(m.ts)}{(m.origem === 'manual' || editadas.has(m.id)) && <Pencil size={11} className="ponto-ed" />}
                          </button>
                          {m.lat != null && <a href={mapa(m.lat, m.lng)} target="_blank" rel="noreferrer" className="ponto-loc" title="Ver no mapa"><MapPin size={11} />{m.distancia_m != null ? `${m.distancia_m} m` : ''}</a>}
                        </td>
                      )
                    })}
                    <td className="num">{fmtHoras(t.trabalhadoMin)}</td>
                    <td className="num">{t.noturnoMin ? fmtHoras(t.noturnoReduzidoMin) : '—'}</td>
                    <td>{t.aberto ? <span className="pill good">em andamento</span> : t.pendencias.map((p) => <span key={p} className="pill warn" style={{ marginRight: 4 }}>{p}</span>)}</td>
                  </tr>
                ))}
                {!sel.t.length && <tr><td colSpan={8} className="empty">Sem marcações no período.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {edit && <EditarMarcacao ctx={ctx} edit={edit} onClose={() => setEdit(null)} />}
      {hist && <Historico ctx={ctx} onClose={() => setHist(false)} />}
    </>
  )
}

function EditarMarcacao({ ctx, edit, onClose }) {
  const { nomes, carregar, toast } = ctx
  const confirm = useConfirm()
  const [tipo, setTipo] = useState(edit.tipo)
  const [quando, setQuando] = useState(toLocalInput(edit.ts) || (edit.dia ? `${edit.dia}T08:00` : toLocalInput(new Date())))
  const [motivo, setMotivo] = useState('')
  const [salvando, setSalvando] = useState(false)
  const salvar = async (e) => {
    e.preventDefault(); setSalvando(true)
    try { await api.pontoAjustar({ id: edit.id || null, funcionario_id: edit.funcionario_id, tipo, ts: fromLocalInput(quando), motivo }); toast('Marcação salva.'); await carregar(); onClose() } catch (e2) { toast(e2.message, 'error') } finally { setSalvando(false) }
  }
  const excluir = async () => {
    if (!motivo.trim()) return toast('Escreva o motivo antes de excluir.', 'error')
    if (!(await confirm({ title: 'Excluir marcação', message: `Excluir ${TIPO_LABEL[edit.tipo].toLowerCase()} de ${nomes[edit.funcionario_id]} às ${hhmm(edit.ts)}? Fica registrado no histórico.`, ok: 'Excluir', danger: true }))) return
    try { await api.pontoExcluir(edit.id, motivo); toast('Marcação excluída.'); await carregar(); onClose() } catch (e2) { toast(e2.message, 'error') }
  }
  return (
    <Modal title={`${edit.novo ? 'Incluir' : 'Corrigir'} marcação · ${nomes[edit.funcionario_id]}`} onClose={onClose}
      footer={<>
        {!edit.novo && <button className="btn danger" type="button" onClick={excluir}><Trash2 />Excluir</button>}
        <div className="spacer" />
        <button className="btn" type="button" onClick={onClose}>Cancelar</button>
        <button className="btn primary" form="pm" disabled={salvando}>Salvar</button>
      </>}>
      <form id="pm" onSubmit={salvar} className="stack">
        <label className="field"><span>Marcação</span>
          <select className="select" value={tipo} onChange={(e) => setTipo(e.target.value)}>{TIPOS.map((t) => <option key={t} value={t}>{TIPO_LABEL[t]}</option>)}</select>
        </label>
        <label className="field"><span>Data e hora (Brasília)</span><input className="input" type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} required /></label>
        <label className="field"><span>Motivo</span><input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: serviço externo, esqueceu de bater" required autoFocus /></label>
        {!edit.novo && <p className="hint" style={{ margin: 0 }}>Horário original: {dateBR(diaLocal(edit.ts))} {hhmm(edit.ts)}</p>}
      </form>
    </Modal>
  )
}

function Historico({ ctx, onClose }) {
  const { dados, nomes, store } = ctx
  const acao = { incluir: 'Incluiu', alterar: 'Alterou', excluir: 'Excluiu' }
  const fmt = (o) => (o ? `${TIPO_LABEL[o.tipo]} ${dateBR(diaLocal(o.ts))} ${hhmm(o.ts)}` : '—')
  return (
    <Modal wide title="Histórico de edições" onClose={onClose}>
      {!dados.ajustes.length ? <div className="empty">Nenhuma edição no período.</div> : (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Quando</th><th>Funcionário</th><th>Ação</th><th>Antes</th><th>Depois</th><th>Motivo</th><th className="hide-sm">Por</th></tr></thead>
          <tbody>{dados.ajustes.map((a) => (
            <tr key={a.id}><td>{dateBR(diaLocal(a.em))} {hhmm(a.em)}</td><td>{nomes[a.funcionario_id] || '—'}</td><td>{acao[a.acao]}</td><td>{fmt(a.antes)}</td><td>{fmt(a.depois)}</td><td>{a.motivo}</td>
              <td className="hide-sm">{a.por === store.profile?.id ? 'Você' : (a.por ? 'Outro gestor' : '—')}</td></tr>
          ))}</tbody>
        </table></div>
      )}
    </Modal>
  )
}

async function exportarExcel(porPessoa, periodo) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  const H = (v) => ({ value: v, fontWeight: 'bold', backgroundColor: '#212121', textColor: '#FFFFFF' })
  const txt = (v) => ({ value: v == null ? null : String(v) })
  const titulo = `Ponto ${periodo.de ? dateBR(periodo.de) : ''} a ${periodo.ate ? dateBR(periodo.ate) : ''}`
  const resumo = [[{ value: `Yankee Burger · ${titulo}`, fontWeight: 'bold' }], [],
    [H('Funcionário'), H('Turnos'), H('Horas'), H('Noturno reais'), H('Noturno reduzido'), H('Pendências')],
    ...porPessoa.map(({ f, t }) => { const s = totais(t); return [txt(f.nome), { value: s.dias, type: Number }, txt(fmtHoras(s.trabalhadoMin)), txt(fmtHoras(s.noturnoMin)), txt(fmtHoras(s.noturnoReduzidoMin)), { value: s.pendencias, type: Number }] })]
  const folhas = [resumo]; const nomes = ['Resumo']
  for (const { f, t } of porPessoa) {
    folhas.push([[H('Dia'), ...TIPOS.map((k) => H(TIPO_LABEL[k])), H('Horas'), H('Noturno reduzido'), H('Pendências')],
      ...t.map((x) => [txt(dateBR(x.turno_dia)), ...TIPOS.map((k) => txt(x[k] ? hhmm(x[k].ts) : '')), txt(fmtHoras(x.trabalhadoMin)), txt(fmtHoras(x.noturnoReduzidoMin)), txt(x.pendencias.join(', '))])])
    let n = f.nome.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Funcionário'
    while (nomes.includes(n)) n = n.slice(0, 29) + Math.floor(Math.random() * 90 + 10)
    nomes.push(n)
  }
  const larguras = [{ width: 22 }, ...TIPOS.map(() => ({ width: 16 })), { width: 10 }, { width: 16 }, { width: 28 }]
  await writeExcelFile(folhas.map((data, i) => ({ sheet: nomes[i], data, columns: i === 0 ? [{ width: 26 }, { width: 9 }, { width: 10 }, { width: 14 }, { width: 16 }, { width: 12 }] : larguras })))
    .toFile(`ponto_${periodo.de || 'inicio'}_${periodo.ate || 'hoje'}.xlsx`)
}

// ---------------- Fechamento (contabilidade) ----------------
const ultimoDia = (mes) => { const [y, m] = mes.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }
const nomeMes = (mes) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function Fechamento({ ctx }) {
  const { dados, turnos, periodo, setPeriodo, hoje, toast } = ctx
  const [mes, setMes] = useState(() => (periodo.de || hoje).slice(0, 7))
  const de = `${mes}-01`, ate = ultimoDia(mes)
  useEffect(() => { if (periodo.de !== de || periodo.ate !== ate) setPeriodo({ de, ate }) }, [mes])
  const res = fechamento({ turnos, funcionarios: dados.funcionarios, escala: dados.escala || [], feriados: dados.feriados || [], justificativas: dados.justificativas || [], de, ate, tolerancia: dados.config?.tolerancia_min ?? 10, hoje, faltasDesde: dados.config?.faltas_desde || null })
  const linhas = dados.funcionarios.map((f) => ({ f, r: res[f.id] })).filter((x) => x.f.ativo || x.r.dias)
  const tot = linhas.reduce((s, { r }) => ({ h: s.h + r.trabalhadoMin, n: s.n + r.noturnoReduzidoMin, e50: s.e50 + r.he50Min, e100: s.e100 + r.he100Min }), { h: 0, n: 0, e50: 0, e100: 0 })
  const feriadosMes = (dados.feriados || []).filter((f) => f.dia >= de && f.dia <= ate)
  const pend = linhas.reduce((s, x) => s + x.r.pendencias + x.r.abertos, 0)
  const exportar = async () => {
    try {
      const { default: writeExcelFile } = await import('write-excel-file/browser')
      const H = (v) => ({ value: v, fontWeight: 'bold', backgroundColor: '#212121', textColor: '#FFFFFF' })
      const T = (v) => ({ value: v == null ? null : String(v) })
      const num = (min) => ({ value: Math.round(min / 60 * 100) / 100, type: Number, format: '0.00' })
      const data = [
        [{ value: `Yankee Burger · Fechamento do ponto · ${nomeMes(mes)}`, fontWeight: 'bold' }],
        [T(`Regra: HE 50% = excedente da jornada da escala (tolerância ${dados.config?.tolerancia_min ?? 10} min); HE 100% = horas em feriado (calendário de Recife) ou na folga; adicional noturno 22h–5h em horas reduzidas (52min30s).`)],
        [],
        [H('Funcionário'), H('Horas trabalhadas'), H('Adicional noturno (h)'), H('Hora extra 50% (h)'), H('Hora extra 100% (h)'), H('Faltas'), H('Dias trabalhados'), H('Feriados trabalhados'), H('Pendências')],
        ...linhas.map(({ f, r }) => [T(f.nome), num(r.trabalhadoMin), num(r.noturnoReduzidoMin), num(r.he50Min), num(r.he100Min), { value: r.faltas, type: Number }, { value: r.dias, type: Number }, { value: r.feriadosTrabalhados, type: Number }, { value: r.pendencias + r.abertos, type: Number }]),
        [],
        [T('Feriados no mês'), T(feriadosMes.filter((x) => x.ativo).map((x) => `${dateBR(x.dia).slice(0, 5)} ${x.nome}`).join(' · ') || 'nenhum')],
      ]
      await writeExcelFile([{ sheet: 'Fechamento', data, columns: [{ width: 24 }, { width: 16 }, { width: 20 }, { width: 18 }, { width: 19 }, { width: 8 }, { width: 15 }, { width: 18 }, { width: 12 }] }]).toFile(`ponto_fechamento_${mes}.xlsx`)
    } catch (e) { toast(`Não foi possível exportar: ${e.message}`, 'error') }
  }
  const H2 = ({ min }) => <><strong>{fmtHoras(min)}</strong><div className="muted" style={{ fontSize: 11.5 }}>{horasDecimais(min)} h</div></>
  return (
    <>
      <div className="filters" style={{ padding: '0 0 12px' }}>
        <label className="fin-date">Competência <input className="input" type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} style={{ width: 170 }} /></label>
        <div className="grow" />
        <button className="btn primary" onClick={exportar}><Download />Exportar Excel</button>
      </div>
      <div className="kpis">
        <div className="card kpi"><small><Clock />Horas trabalhadas</small><div className="val">{fmtHoras(tot.h)}</div><div className="sub">{horasDecimais(tot.h)} h</div></div>
        <div className="card kpi"><small><Moon />Adicional noturno</small><div className="val">{fmtHoras(tot.n)}</div><div className="sub">horas reduzidas (52min30s)</div></div>
        <div className="card kpi"><small><TrendingUp />Hora extra 50%</small><div className="val">{fmtHoras(tot.e50)}</div><div className="sub">{horasDecimais(tot.e50)} h</div></div>
        <div className="card kpi"><small><PartyPopper />Hora extra 100%</small><div className="val">{fmtHoras(tot.e100)}</div><div className="sub">feriados e folgas trabalhadas</div></div>
      </div>
      {pend > 0 && <div className="ponto-aviso" style={{ marginBottom: 12 }}>{pend} turno(s) com marcação faltando ou em andamento ficam fora da conta. Corrija na aba Horas antes de mandar para a contabilidade.</div>}
      <div className="card">
        <div className="card-head"><div><h3>Fechamento de {nomeMes(mes)}</h3><p>Valores para o portal da contabilidade. Em cada célula: horas:minutos e, embaixo, em horas decimais.</p></div></div>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Funcionário</th><th className="num">Horas trabalhadas</th><th className="num">Adicional noturno</th><th className="num">HE 50%</th><th className="num">HE 100%</th><th className="num">Faltas</th><th className="num hide-sm">Dias</th><th className="num hide-sm">Pendências</th></tr></thead>
          <tbody>{linhas.map(({ f, r }) => (
            <tr key={f.id} className="clickable" onClick={() => ctx.abrirFicha(f.id)}>
              <td><strong>{f.nome}</strong>{r.feriadosTrabalhados ? <div className="muted" style={{ fontSize: 11.5 }}>{r.feriadosTrabalhados} feriado(s) trabalhado(s)</div> : null}{r.folgasTrabalhadas ? <div className="muted" style={{ fontSize: 11.5 }}>{r.folgasTrabalhadas} folga(s) trabalhada(s)</div> : null}</td>
              <td className="num"><H2 min={r.trabalhadoMin} /></td><td className="num"><H2 min={r.noturnoReduzidoMin} /></td>
              <td className="num"><H2 min={r.he50Min} /></td><td className="num"><H2 min={r.he100Min} /></td>
              <td className="num">{Array.isArray(f.folgas) ? r.faltas : <span className="muted" title="Folgas não cadastradas">n/d</span>}</td>
              <td className="num hide-sm">{r.dias}</td><td className="num hide-sm">{r.pendencias + r.abertos || '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
        <p className="hint" style={{ padding: '0 18px 16px', margin: 0 }}>Regra: HE 50% = o que passar da jornada da escala no dia, quando passar da tolerância de {dados.config?.tolerancia_min ?? 10} min (domingo é dia normal). HE 100% = todas as horas em feriado ativo ou no dia de folga da pessoa (só vale para quem tem folga cadastrada).</p>
      </div>
      <Feriados ctx={ctx} ano={mes.slice(0, 4)} />
    </>
  )
}

const TIPO_FERIADO = { nacional: 'Nacional', estadual: 'Estadual (PE)', municipal: 'Municipal (Recife)', facultativo: 'Ponto facultativo', outro: 'Outro' }
function Feriados({ ctx, ano }) {
  const { dados, carregar, toast } = ctx
  const confirm = useConfirm()
  const [novo, setNovo] = useState({ dia: '', nome: '', tipo: 'outro' })
  const lista = (dados.feriados || []).filter((f) => f.dia.startsWith(ano))
  const salvar = async (f) => { try { await api.pontoSalvarFeriado(f); await carregar() } catch (e) { toast(e.message, 'error') } }
  const excluir = async (f) => { if (await confirm({ title: 'Excluir feriado', message: `Excluir ${f.nome} (${dateBR(f.dia)})?`, ok: 'Excluir', danger: true })) { try { await api.pontoExcluirFeriado(f.dia); await carregar() } catch (e) { toast(e.message, 'error') } } }
  const incluir = async (e) => { e.preventDefault(); if (!novo.dia || !novo.nome.trim()) return; await salvar({ ...novo, nome: novo.nome.trim(), ativo: true }); setNovo({ dia: '', nome: '', tipo: 'outro' }) }
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="card-head"><div><h3>Feriados de {ano} · Recife</h3><p>Marcado = conta como feriado (hora extra 100%). Pontos facultativos começam desmarcados; marque se a contabilidade disser que valem.</p></div></div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Conta</th><th>Data</th><th>Feriado</th><th className="hide-sm">Tipo</th><th /></tr></thead>
        <tbody>{lista.map((f) => (
          <tr key={f.dia} className={f.ativo ? '' : 'ponto-vazio'}>
            <td><input type="checkbox" checked={f.ativo} onChange={() => salvar({ ...f, ativo: !f.ativo })} aria-label={`Contar ${f.nome}`} /></td>
            <td>{dateBR(f.dia).slice(0, 5)} <span className="muted">{DIAS_CURTOS[diaSemana(f.dia)]}</span></td>
            <td>{f.nome}</td><td className="hide-sm muted">{TIPO_FERIADO[f.tipo]}</td>
            <td className="num"><button className="btn sm ghost icon" onClick={() => excluir(f)} aria-label={`Excluir ${f.nome}`}><Trash2 /></button></td>
          </tr>
        ))}
        {!lista.length && <tr><td colSpan={5} className="empty">Nenhum feriado cadastrado para {ano}.</td></tr>}</tbody>
      </table></div>
      <form className="filters fin-filters" onSubmit={incluir}>
        <input className="input" type="date" value={novo.dia} onChange={(e) => setNovo({ ...novo, dia: e.target.value })} style={{ width: 160 }} required />
        <input className="input" placeholder="Nome do feriado" value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} style={{ width: 220 }} required />
        <select className="select" value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value })} style={{ width: 170 }}>{Object.entries(TIPO_FERIADO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button className="btn"><Plus />Incluir feriado</button>
      </form>
    </div>
  )
}

// ---------------- Equipe ----------------
function Equipe({ ctx }) {
  const { dados, carregar, toast } = ctx
  const confirm = useConfirm()
  const [pin, setPin] = useState(null)
  const [nome, setNome] = useState(null)   // { id?, nome }
  const [folgas, setFolgas] = useState(null)
  const salvarFunc = async (f, patch) => { try { await api.pontoSalvarFuncionario({ ...f, ...patch }); await carregar() } catch (e) { toast(e.message, 'error') } }
  const excluir = async (f) => {
    if (!(await confirm({ title: 'Excluir funcionário', message: `Excluir ${f.nome}? Só é possível se ainda não houver marcações; senão, desative.`, ok: 'Excluir', danger: true }))) return
    try { await api.pontoExcluirFuncionario(f.id); toast('Funcionário excluído.'); await carregar() } catch (e) { toast(e.message, 'error') }
  }
  return (
    <>
      <div className="card">
        <div className="card-head">
          <div><h3>Equipe</h3><p>Só os ativos aparecem na página de ponto. O PIN é guardado protegido: nem quem cadastra consegue ver depois, só trocar.</p></div>
          <button className="btn sm primary" onClick={() => setNome({ nome: '' })}><Plus />Incluir funcionário</button>
        </div>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Nome</th><th>PIN</th><th>Folgas</th><th>Situação</th><th /></tr></thead>
          <tbody>{dados.funcionarios.map((f) => (
            <tr key={f.id}>
              <td><strong>{f.nome}</strong></td>
              <td>{dados.comPin.has(f.id) ? <span className="pill good">definido</span> : <span className="pill warn">sem PIN</span>}</td>
              <td><button className="btn sm ghost" onClick={() => setFolgas(f)}><CalendarRange size={13} />{Array.isArray(f.folgas) ? (f.folgas.length ? f.folgas.slice().sort().map((d) => DIAS_CURTOS[d]).join(', ') : 'sem folga fixa') : <span className="muted">não cadastrada</span>}</button></td>
              <td><span className={`pill ${f.ativo ? 'good' : ''}`}>{f.ativo ? 'ativo' : 'inativo'}</span></td>
              <td className="num" style={{ whiteSpace: 'nowrap' }}>
                <button className="btn sm" onClick={() => setPin(f)}><KeyRound />{dados.comPin.has(f.id) ? 'Trocar PIN' : 'Definir PIN'}</button>{' '}
                <button className="btn sm" onClick={() => setNome({ ...f })}><Pencil />Renomear</button>{' '}
                <button className="btn sm" onClick={() => salvarFunc(f, { ativo: !f.ativo })}>{f.ativo ? 'Desativar' : 'Ativar'}</button>{' '}
                <button className="btn sm ghost icon" onClick={() => excluir(f)} title="Excluir" aria-label={`Excluir ${f.nome}`}><Trash2 /></button>
              </td>
            </tr>
          ))}
          {!dados.funcionarios.length && <tr><td colSpan={5} className="empty"><Users /><div>Nenhum funcionário cadastrado.</div></td></tr>}</tbody>
        </table></div>
      </div>
      <EscalaLoja ctx={ctx} />
      <LocalLoja ctx={ctx} />
      {folgas && <FolgasModal f={folgas} ctx={ctx} onClose={() => setFolgas(null)} />}
      {pin && <DefinirPin f={pin} onClose={() => setPin(null)} ctx={ctx} />}
      {nome && <NomeModal f={nome} onClose={() => setNome(null)} onSave={async (n) => { await salvarFunc(nome, { nome: n, ordem: nome.ordem ?? dados.funcionarios.length + 1 }); setNome(null) }} />}
    </>
  )
}

function FolgasModal({ f, ctx, onClose }) {
  const [sel, setSel] = useState(Array.isArray(f.folgas) ? f.folgas : [])
  const toggle = (d) => setSel((v) => (v.includes(d) ? v.filter((x) => x !== d) : [...v, d]))
  const salvar = async (valor) => { try { await api.pontoSalvarFolgas(f.id, valor); ctx.toast('Folgas salvas.'); await ctx.carregar(); onClose() } catch (e) { ctx.toast(e.message, 'error') } }
  return (
    <Modal title={`Folgas de ${f.nome}`} onClose={onClose}
      footer={<>{Array.isArray(f.folgas) && <button className="btn" onClick={() => salvar(null)}>Limpar (desligar faltas)</button>}<div className="spacer" /><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" onClick={() => salvar(sel)}>Salvar</button></>}>
      <p className="hint" style={{ marginTop: 0 }}>Marque os dias fixos de folga. Com as folgas cadastradas, todo dia de escala sem batida e sem justificativa conta como falta. Folga que muda de semana para semana: lance pelo botão Justificar → Folga.</p>
      <div className="ponto-semana">{DIAS_SEMANA.map((n, d) => (
        <label key={d} className={`ponto-dia-chk ${sel.includes(d) ? 'on' : ''}`}><input type="checkbox" checked={sel.includes(d)} onChange={() => toggle(d)} />{n}</label>
      ))}</div>
    </Modal>
  )
}

function EscalaLoja({ ctx }) {
  const { dados, carregar, toast } = ctx
  const base = () => DIAS_SEMANA.map((_, d) => {
    const e = dados.escala.find((x) => x.dia_semana === d) || {}
    return { dia_semana: d, entrada: (e.entrada || '').slice(0, 5), saida: (e.saida || '').slice(0, 5), intervalo_inicio: (e.intervalo_inicio || '').slice(0, 5), intervalo_fim: (e.intervalo_fim || '').slice(0, 5), intervalo_max_min: e.intervalo_max_min ?? 60, fixo: !!e.intervalo_inicio }
  })
  const [linhas, setLinhas] = useState(base)
  const [tol, setTol] = useState(dados.config?.tolerancia_min ?? 10)
  const [desde, setDesde] = useState(dados.config?.faltas_desde || '')
  const [mudou, setMudou] = useState(false)
  const set = (d, patch) => { setLinhas((v) => v.map((l) => (l.dia_semana === d ? { ...l, ...patch } : l))); setMudou(true) }
  const salvar = async () => {
    for (const l of linhas) if (!l.entrada || !l.saida || (l.fixo && (!l.intervalo_inicio || !l.intervalo_fim))) return toast(`Preencha os horários de ${DIAS_SEMANA[l.dia_semana]}.`, 'error')
    try {
      await api.pontoSalvarEscala(linhas.map((l) => ({ dia_semana: l.dia_semana, entrada: l.entrada, saida: l.saida, intervalo_inicio: l.fixo ? l.intervalo_inicio : null, intervalo_fim: l.fixo ? l.intervalo_fim : null, intervalo_max_min: Number(l.intervalo_max_min) || 60 })))
      await api.pontoSalvarConfig({ tolerancia_min: Number(tol) || 0, ...(desde ? { faltas_desde: desde } : {}) })
      toast('Escala salva.'); setMudou(false); await carregar()
    } catch (e) { toast(e.message, 'error') }
  }
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="card-head">
        <div><h3>Escala da loja</h3><p>Base para os alertas de atraso, saída, hora extra, intervalo e falta. Saída menor que a entrada (ex.: 00:30) conta como dia seguinte.</p></div>
        <button className="btn sm primary" onClick={salvar} disabled={!mudou}><Save />Salvar escala</button>
      </div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Dia</th><th>Entrada</th><th>Intervalo</th><th>Saída</th></tr></thead>
        <tbody>{linhas.map((l) => (
          <tr key={l.dia_semana}>
            <td><strong>{DIAS_SEMANA[l.dia_semana]}</strong></td>
            <td><input className="input" type="time" value={l.entrada} onChange={(e) => set(l.dia_semana, { entrada: e.target.value })} style={{ width: 124 }} /></td>
            <td style={{ whiteSpace: 'nowrap' }}>
              <select className="select" value={l.fixo ? 'fixo' : 'flex'} onChange={(e) => set(l.dia_semana, { fixo: e.target.value === 'fixo', intervalo_inicio: l.intervalo_inicio || '16:00', intervalo_fim: l.intervalo_fim || '17:00' })} style={{ width: 120 }}>
                <option value="fixo">Coletivo</option><option value="flex">Flexível</option>
              </select>{' '}
              {l.fixo ? <><input className="input" type="time" value={l.intervalo_inicio} onChange={(e) => set(l.dia_semana, { intervalo_inicio: e.target.value })} style={{ width: 124 }} /> às <input className="input" type="time" value={l.intervalo_fim} onChange={(e) => set(l.dia_semana, { intervalo_fim: e.target.value })} style={{ width: 124 }} /></>
                : <>até <input className="input" type="number" min={15} max={180} step={5} value={l.intervalo_max_min} onChange={(e) => set(l.dia_semana, { intervalo_max_min: e.target.value })} style={{ width: 70 }} /> min</>}
            </td>
            <td><input className="input" type="time" value={l.saida} onChange={(e) => set(l.dia_semana, { saida: e.target.value })} style={{ width: 124 }} /></td>
          </tr>
        ))}</tbody>
      </table></div>
      <div className="filters fin-filters"><label className="fin-date">Tolerância (min) <input className="input" type="number" min={0} max={60} value={tol} onChange={(e) => { setTol(e.target.value); setMudou(true) }} style={{ width: 70 }} /></label><span className="hint">Diferenças até a tolerância não geram alerta.</span>
        <label className="fin-date">Contar faltas a partir de <input className="input" type="date" value={desde} onChange={(e) => { setDesde(e.target.value); setMudou(true) }} style={{ width: 160 }} /></label></div>
    </div>
  )
}

function NomeModal({ f, onClose, onSave }) {
  const [n, setN] = useState(f.nome)
  return (
    <Modal title={f.id ? 'Renomear funcionário' : 'Incluir funcionário'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" form="pn">Salvar</button></>}>
      <form id="pn" onSubmit={(e) => { e.preventDefault(); if (n.trim()) onSave(n.trim()) }} className="field"><span>Nome</span><input className="input" value={n} onChange={(e) => setN(e.target.value)} autoFocus required /></form>
    </Modal>
  )
}

function DefinirPin({ f, onClose, ctx }) {
  const [a, setA] = useState(''); const [b, setB] = useState(''); const [err, setErr] = useState('')
  const so4 = (v) => v.replace(/\D/g, '').slice(0, 4)
  const salvar = async (e) => {
    e.preventDefault()
    if (!/^\d{4}$/.test(a)) return setErr('O PIN precisa ter 4 números.')
    if (a !== b) return setErr('Os dois PINs não são iguais.')
    try { await api.pontoDefinirPin(f.id, a); ctx.toast(`PIN de ${f.nome} salvo.`); await ctx.carregar(); onClose() } catch (e2) { setErr(e2.message) }
  }
  return (
    <Modal title={`PIN de ${f.nome}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn primary" form="pp">Salvar PIN</button></>}>
      <form id="pp" onSubmit={salvar} className="stack">
        <label className="field"><span>Novo PIN (4 números)</span><input className="input" type="password" inputMode="numeric" value={a} onChange={(e) => setA(so4(e.target.value))} autoFocus /></label>
        <label className="field"><span>Repita o PIN</span><input className="input" type="password" inputMode="numeric" value={b} onChange={(e) => setB(so4(e.target.value))} /></label>
        <p className="hint" style={{ margin: 0 }}>Trocar o PIN também desbloqueia quem errou 5 vezes.</p>
        {err && <div className="err">{err}</div>}
      </form>
    </Modal>
  )
}

function LocalLoja({ ctx }) {
  const { dados, carregar, toast } = ctx
  const c = dados.config
  const [raio, setRaio] = useState(c?.raio_m || 150)
  const [lendo, setLendo] = useState(false)
  const usarAqui = () => {
    if (!navigator.geolocation) return toast('Este navegador não informa a localização.', 'error')
    setLendo(true)
    navigator.geolocation.getCurrentPosition(async (p) => {
      setLendo(false)
      if (p.coords.accuracy > 50) return toast(`Localização imprecisa (${Math.round(p.coords.accuracy)} m). Tente perto de uma janela ou pelo celular, dentro da loja.`, 'error')
      try { await api.pontoDefinirLocal(p.coords.latitude, p.coords.longitude, Number(raio) || 150); toast('Local da loja salvo.'); await carregar() } catch (e) { toast(e.message, 'error') }
    }, () => { setLendo(false); toast('Não foi possível pegar a localização. Permita a localização para este site.', 'error') }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 })
  }
  const salvarRaio = async () => { if (!c?.loja_lat) return; try { await api.pontoDefinirLocal(c.loja_lat, c.loja_lng, Number(raio)); toast('Raio salvo.'); await carregar() } catch (e) { toast(e.message, 'error') } }
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="card-head"><div><h3>Local da loja</h3><p>O ponto só é aceito com o celular dentro deste raio. Para configurar, abra esta tela <b>pelo celular, dentro da loja</b>, e toque em “Usar minha localização atual”.</p></div></div>
      <div className="filters fin-filters">
        {c?.loja_lat ? <a className="link" href={mapa(c.loja_lat, c.loja_lng)} target="_blank" rel="noreferrer"><MapPin size={14} /> Ver local salvo no mapa</a> : <span className="pill warn">Ainda não configurado: ninguém consegue bater o ponto</span>}
        <label className="fin-date">Raio (m) <input className="input" type="number" min={30} max={2000} step={10} value={raio} onChange={(e) => setRaio(e.target.value)} style={{ width: 90 }} /></label>
        {c?.loja_lat && Number(raio) !== c.raio_m && <button className="btn sm" onClick={salvarRaio}>Salvar raio</button>}
        <button className="btn primary" onClick={usarAqui} disabled={lendo}><LocateFixed />{lendo ? 'Lendo localização…' : 'Usar minha localização atual'}</button>
      </div>
    </div>
  )
}
