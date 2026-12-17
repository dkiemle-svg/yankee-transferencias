import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Clock, Coffee, LogOut, UserX, MapPin, Pencil, Plus, Download, KeyRound, Trash2, History, LocateFixed, AlertTriangle, Moon, Users, Timer, ChevronLeft, ChevronRight } from 'lucide-react'
import { api } from '../lib/api.js'
import { Modal, useToast, useConfirm, DateRangePicker } from '../components/ui.jsx'
import { presetRange, dateBR } from '../lib/format.js'
import { TIPOS, TIPO_LABEL, montarTurnos, totais, fmtHoras, hhmm, diaLocal } from '../lib/ponto.js'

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
  const ctx = { dados, turnos, nomes, carregar, toast, periodo, setPeriodo, hoje, agora, store, dia, setDia }

  if (erro) return <div className="err">{erro}</div>
  if (!dados) return <div className="center-screen"><div><div className="spinner" />Carregando…</div></div>
  return (
    <>
      {(tab === 'ponto-dias' || tab === 'ponto-hoje') && <Dias ctx={ctx} />}
      {tab === 'ponto-horas' && <Horas ctx={ctx} />}
      {tab === 'ponto-equipe' && <Equipe ctx={ctx} />}
    </>
  )
}

// ---------------- Dias ----------------
function Dias({ ctx }) {
  const { dados, turnos, hoje, dia, setDia } = ctx
  const ehHoje = dia === hoje
  const ativos = dados.funcionarios.filter((f) => f.ativo || turnos.some((t) => t.funcionario_id === f.id && t.turno_dia === dia))
  const linhaHoras = (t) => [
    `Entrada ${hhmm(t.entrada.ts)}`,
    t.intervalo_inicio && `intervalo ${hhmm(t.intervalo_inicio.ts)}–${t.intervalo_fim ? hhmm(t.intervalo_fim.ts) : '?'}`,
    t.saida && `saída ${hhmm(t.saida.ts)}`,
  ].filter(Boolean).join(' · ')
  const estado = (f) => {
    const t = turnos.filter((x) => x.funcionario_id === f.id && (x.turno_dia === dia || (ehHoje && x.aberto))).pop()
    if (!t || !t.entrada) return { k: 'fora', label: ehHoje ? 'Não bateu hoje' : 'Não bateu', icon: UserX, cls: '' }
    if (t.aberto && !t.saida) {
      if (t.intervalo_inicio && !t.intervalo_fim) return { k: 'int', label: `No intervalo desde ${hhmm(t.intervalo_inicio.ts)}`, sub: linhaHoras(t), icon: Coffee, cls: 'warn' }
      return { k: 'turno', label: `Em turno desde ${hhmm(t.entrada.ts)}`, sub: `${linhaHoras(t)} · ${fmtHoras(t.trabalhadoMin)} até agora`, icon: Clock, cls: 'good' }
    }
    if (t.pendencias.length) return { k: 'pend', label: `Pendência: ${t.pendencias.join(', ')}`, sub: linhaHoras(t), icon: AlertTriangle, cls: 'warn' }
    return { k: 'saiu', label: `${fmtHoras(t.trabalhadoMin)} trabalhadas${t.noturnoMin ? ` · ${fmtHoras(t.noturnoReduzidoMin)} noturno` : ''}`, sub: linhaHoras(t), icon: LogOut, cls: '' }
  }
  const lista = ativos.map((f) => ({ f, e: estado(f) }))
  const conta = (...k) => lista.filter((x) => k.includes(x.e.k)).length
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
          <div className="card kpi"><small><AlertTriangle />Pendências</small><div className="val">{conta('pend')}</div></div>
        </>}
        <div className="card kpi"><small><UserX />Não bateram</small><div className="val">{conta('fora')}</div></div>
      </div>
      <div className="card">
        <div className="card-head"><div><h3>{ehHoje ? 'Hoje, ' : ''}{dateBR(dia)}</h3><p>{ehHoje ? 'Atualiza sozinho a cada minuto. ' : 'Para corrigir uma marcação, use a aba Horas. '}Página da equipe: <a className="link" href={PAGINA_PONTO()} target="_blank" rel="noreferrer">{PAGINA_PONTO()}</a></p></div></div>
        <div className="ponto-hoje">
          {lista.map(({ f, e }) => {
            const I = e.icon
            return (
              <div key={f.id} className={`ponto-pessoa ${e.k}`}>
                <span className={`pill ${e.cls}`}><I size={13} /></span>
                <div><strong>{f.nome}</strong><div className="muted">{e.label}</div>{e.sub && <small className="muted">{e.sub}</small>}</div>
              </div>
            )
          })}
          {!lista.length && <div className="empty">Nenhum funcionário ativo. Cadastre a equipe na aba Equipe.</div>}
        </div>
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

// ---------------- Equipe ----------------
function Equipe({ ctx }) {
  const { dados, carregar, toast } = ctx
  const confirm = useConfirm()
  const [pin, setPin] = useState(null)
  const [nome, setNome] = useState(null)   // { id?, nome }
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
          <thead><tr><th>Nome</th><th>PIN</th><th>Situação</th><th /></tr></thead>
          <tbody>{dados.funcionarios.map((f) => (
            <tr key={f.id}>
              <td><strong>{f.nome}</strong></td>
              <td>{dados.comPin.has(f.id) ? <span className="pill good">definido</span> : <span className="pill warn">sem PIN</span>}</td>
              <td><span className={`pill ${f.ativo ? 'good' : ''}`}>{f.ativo ? 'ativo' : 'inativo'}</span></td>
              <td className="num" style={{ whiteSpace: 'nowrap' }}>
                <button className="btn sm" onClick={() => setPin(f)}><KeyRound />{dados.comPin.has(f.id) ? 'Trocar PIN' : 'Definir PIN'}</button>{' '}
                <button className="btn sm" onClick={() => setNome({ ...f })}><Pencil />Renomear</button>{' '}
                <button className="btn sm" onClick={() => salvarFunc(f, { ativo: !f.ativo })}>{f.ativo ? 'Desativar' : 'Ativar'}</button>{' '}
                <button className="btn sm ghost icon" onClick={() => excluir(f)} title="Excluir" aria-label={`Excluir ${f.nome}`}><Trash2 /></button>
              </td>
            </tr>
          ))}
          {!dados.funcionarios.length && <tr><td colSpan={4} className="empty"><Users /><div>Nenhum funcionário cadastrado.</div></td></tr>}</tbody>
        </table></div>
      </div>
      <LocalLoja ctx={ctx} />
      {pin && <DefinirPin f={pin} onClose={() => setPin(null)} ctx={ctx} />}
      {nome && <NomeModal f={nome} onClose={() => setNome(null)} onSave={async (n) => { await salvarFunc(nome, { nome: n, ordem: nome.ordem ?? dados.funcionarios.length + 1 }); setNome(null) }} />}
    </>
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
