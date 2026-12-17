import React, { useEffect, useRef, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js'
import { TIPO_LABEL, hhmm } from '../lib/ponto.js'

// ?demo na URL: nada vai para o banco; PIN 1234; aceita qualquer localização
const DEMO = new URLSearchParams(window.location.search).has('demo')
const sb = DEMO ? demoClient() : createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

function demoClient() {
  const nomes = ['Daniel (teste)', 'Ana (exemplo)', 'Bruno (exemplo)']
  const lista = nomes.map((nome, i) => ({ id: `demo${i}`, nome }))
  const marcs = {}
  const ordem = ['entrada', 'intervalo_inicio', 'intervalo_fim', 'saida']
  const estado = (f) => {
    const m = marcs[f] || []
    const ult = m[m.length - 1]?.tipo
    const prox = !ult || ult === 'saida' ? 'entrada' : ordem[ordem.indexOf(ult) + 1]
    return { ok: true, proxima: prox, permite_saida: ult === 'entrada', marcacoes: ult === 'saida' || !ult ? (ult ? m : []) : m }
  }
  const wait = (v) => new Promise((r) => setTimeout(() => r({ data: v, error: null }), 300))
  return {
    rpc(nome, a) {
      if (nome === 'ponto_lista') return wait(lista)
      if (a.p_pin !== '1234') return wait({ ok: false, erro: 'pin' })
      if (nome === 'ponto_status') return wait(estado(a.p_func))
      if (a.p_lat == null) return wait({ ok: false, erro: 'sem_local' })
      const m = marcs[a.p_func] || []
      if (m[m.length - 1]?.tipo === 'saida' || !m.length) marcs[a.p_func] = []
      const hora = new Date().toISOString()
      marcs[a.p_func].push({ tipo: a.p_tipo, ts: hora })
      return wait({ ...estado(a.p_func), registrada: a.p_tipo, hora })
    },
  }
}

const store = {
  get: (k) => { try { return localStorage.getItem(k) || '' } catch { return '' } },
  set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* modo privado */ } },
}

const ERROS = {
  pin: 'PIN incorreto.',
  bloqueado: 'Muitas tentativas erradas. Tente de novo em 15 minutos.',
  sem_pin: 'Seu PIN ainda não foi cadastrado. Fale com a Raquel.',
  inativo: 'Cadastro inativo. Fale com a Raquel.',
  loja_sem_local: 'O local da loja ainda não foi configurado. Fale com a Raquel.',
  sem_local: 'Não recebemos a sua localização. Ative a localização e tente de novo.',
  impreciso: 'Sinal de localização fraco. Vá para perto da porta ou de uma janela e tente de novo.',
}
const NOME_CONFIRMA = { entrada: 'entrada', intervalo_inicio: 'entrada no intervalo', intervalo_fim: 'saída do intervalo', saida: 'saída' }
const erroTexto = (r) => (r.erro === 'longe' ? `Você está a ${Number(r.distancia_m).toLocaleString('pt-BR')} m da loja. O ponto só pode ser batido na loja.` : ERROS[r.erro] || 'Não foi possível registrar.')
const semRede = (e) => !navigator.onLine || /fetch|network|Failed/i.test(String(e?.message || e))
const msgFalha = (e) => (semRede(e) ? 'Sem internet. A batida não foi registrada.' : String(e?.message || e).replace(/^.*?: /, ''))

function localizacao() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('geo'))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy }),
      (e) => reject(e), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
  })
}

function useRelogio() {
  const [d, setD] = useState(new Date())
  useEffect(() => { const t = setInterval(() => setD(new Date()), 1000); return () => clearInterval(t) }, [])
  return d
}

export default function PontoApp() {
  const agora = useRelogio()
  const [lista, setLista] = useState(null)
  const [func, setFunc] = useState(store.get('ponto-func'))
  const [pin, setPin] = useState('')
  const [estado, setEstado] = useState(null)     // resposta de ponto_status
  const [erro, setErro] = useState('')
  const [geoAjuda, setGeoAjuda] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [feito, setFeito] = useState(null)       // { tipo, hora }
  const [dica, setDica] = useState(() => !store.get('ponto-dica') && !window.matchMedia?.('(display-mode: standalone)').matches && !navigator.standalone)
  const pinRef = useRef(null)

  const carregar = () => sb.rpc('ponto_lista').then(({ data, error }) => {
    if (error) throw error
    setLista(data); setErro('')
    if (func && !data.some((f) => f.id === func)) setFunc('')
  }).catch((e) => { setLista([]); setErro(msgFalha(e)) })
  useEffect(() => { carregar() }, [])

  const limpar = () => { setPin(''); setEstado(null); setErro(''); setGeoAjuda(false) }

  const conferir = async (p) => {
    setOcupado(true); setErro('')
    try {
      const { data, error } = await sb.rpc('ponto_status', { p_func: func, p_pin: p })
      if (error) throw error
      if (!data.ok) { setErro(erroTexto(data)); setPin(''); pinRef.current?.focus() } else setEstado(data)
    } catch (e) { setErro(msgFalha(e)) } finally { setOcupado(false) }
  }

  const onPin = (v) => {
    const d = v.replace(/\D/g, '').slice(0, 4)
    setPin(d); setEstado(null); setErro('')
    if (d.length === 4 && func) conferir(d)
  }

  const bater = async (tipo) => {
    if (ocupado) return
    setOcupado(true); setErro(''); setGeoAjuda(false)
    let pos
    try { pos = DEMO ? { lat: 0, lng: 0, precisao: 0 } : await localizacao() } catch {
      setOcupado(false); setGeoAjuda(true)
      setErro('Não foi possível pegar a sua localização. A batida não foi registrada.')
      return
    }
    try {
      const { data, error } = await sb.rpc('ponto_bater', { p_func: func, p_pin: pin, p_tipo: tipo, p_lat: pos.lat, p_lng: pos.lng, p_precisao: pos.precisao })
      if (error) throw error
      if (!data.ok) { setErro(erroTexto(data)); if (data.erro === 'sem_local') setGeoAjuda(true); return }
      setFeito({ tipo, hora: data.hora, nome: lista.find((f) => f.id === func)?.nome })
      try { navigator.vibrate?.([120, 60, 120]) } catch { /* sem vibração */ }
    } catch (e) { setErro(msgFalha(e)) } finally { setOcupado(false) }
  }

  const escolher = (id) => { setFunc(id); store.set('ponto-func', id); limpar(); setTimeout(() => pinRef.current?.focus(), 50) }

  const data = agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

  if (feito) {
    return (
      <div className="pt pt-ok" role="alert">
        <div className="pt-check">✓</div>
        <h1>Ponto de {NOME_CONFIRMA[feito.tipo]} registrado com sucesso</h1>
        <p className="pt-big">{hhmm(feito.hora)}</p>
        <p>{feito.nome} · {data}</p>
        <button className="pt-btn pt-btn-ok" onClick={() => { setFeito(null); limpar() }}>OK</button>
      </div>
    )
  }

  return (
    <div className="pt">
      {DEMO && <div className="pt-demo">MODO DEMONSTRAÇÃO · nada é gravado · PIN 1234 · sem localização</div>}
      <header className="pt-head">
        <div className="pt-brand"><span className="pt-mark">Y</span>Yankee Ponto</div>
        <div className="pt-clock">{agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
        <div className="pt-date">{data[0].toUpperCase() + data.slice(1)}</div>
      </header>

      {dica && (
        <div className="pt-tip">
          <span><strong>Dica:</strong> adicione esta página à tela inicial. No Android: menu ⋮ → <em>Adicionar à tela inicial</em>. No iPhone: botão compartilhar → <em>Adicionar à Tela de Início</em>.</span>
          <button onClick={() => { setDica(false); store.set('ponto-dica', '1') }} aria-label="Fechar dica">✕</button>
        </div>
      )}

      <main className="pt-card">
        <label className="pt-field">
          <span>Usuário</span>
          <select value={func} onChange={(e) => escolher(e.target.value)} disabled={!lista}>
            <option value="">{lista ? 'Selecione seu nome' : 'Carregando…'}</option>
            {(lista || []).map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        </label>

        <label className="pt-field">
          <span>PIN</span>
          <input ref={pinRef} className="pt-pin" type="password" inputMode="numeric" pattern="[0-9]*" autoComplete="off"
            maxLength={4} value={pin} onChange={(e) => onPin(e.target.value)} disabled={!func} placeholder="••••" />
        </label>

        {erro && <div className="pt-err" role="alert">{erro}</div>}
        {geoAjuda && (
          <div className="pt-help">
            <strong>Como ativar a localização</strong>
            <p><b>Android:</b> puxe a barra do topo e ligue <em>Localização</em>. Se o navegador perguntar, toque em <em>Permitir</em>.</p>
            <p><b>iPhone:</b> Ajustes → Privacidade → Serviços de Localização → ligue e permita para o Safari (ou o navegador que você usa).</p>
          </div>
        )}

        {ocupado && !estado && <div className="pt-mut pt-center">Conferindo…</div>}

        {estado && (
          <>
            {estado.marcacoes.length > 0 && (
              <ul className="pt-marcs">
                {estado.marcacoes.map((m, i) => <li key={i}><span>{TIPO_LABEL[m.tipo]}</span><strong>{hhmm(m.ts)}</strong></li>)}
              </ul>
            )}
            <button className="pt-btn" onClick={() => bater(estado.proxima)} disabled={ocupado}>
              {ocupado ? 'Registrando…' : `Bater ${TIPO_LABEL[estado.proxima].toLowerCase()}`}
            </button>
            {estado.permite_saida && (
              <button className="pt-btn pt-btn-2" onClick={() => bater('saida')} disabled={ocupado}>Registrar saída (sem intervalo)</button>
            )}
            {!DEMO && <p className="pt-mut pt-center">A localização é conferida na hora da batida.</p>}
          </>
        )}
      </main>
    </div>
  )
}
