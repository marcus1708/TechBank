import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { Activity, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, CreditCard, LayoutDashboard, LogOut, Menu, Plus, Search, Users, Wallet, X, Pencil, Trash2, LoaderCircle, Landmark, UserRound, CircleDollarSign, Receipt, QrCode, Lock, Unlock, Trash, Send, CalendarDays, PiggyBank } from "lucide-react";
import { AuthLoginObsoleteError, useAuth } from "./contexts/AuthContext";
import api from "./services/api";
import "./TechBankFeatures.css";

type Conta = { _id:string; titular:string; saldo:number };
type Usuario = { _id?:string; id?:number; nome:string; email:string; profissao?:string; idade?:number };
const money=(v:number)=>Number(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});

type Notice = { text:string; kind:"success"|"error"; keepOnLogin?:boolean };
const NoticeContext=createContext<(notice:Notice)=>void>(()=>{});
function apiMessage(data:unknown):string|undefined{
 if(!data||typeof data!=="object"||Array.isArray(data))return;
 const body=data as Record<string,unknown>;
 for(const key of ["mensagem","erro","message"]){
  const value=body[key];
  if(typeof value==="string"&&value.trim())return value;
 }
}
function useNotices(){
 const show=useContext(NoticeContext);
 return {
  success:(data:unknown,keepOnLogin=false,fallback?:string)=>{const text=apiMessage(data)||fallback;if(text)show({text,kind:"success",keepOnLogin});},
  error:(error:unknown,fallback:string,financialUnconfirmed=false)=>{const response=(error as {response?:{data?:unknown}}|null)?.response;show({text:financialUnconfirmed&&!response?fallback:apiMessage(response?.data)||fallback,kind:"error"});},
  localError:(text:string)=>show({text,kind:"error"}),
 };
}
function NoticeProvider({children}:{children:ReactNode}){
 const {token,usuarioLogado}=useAuth();
 const identity=JSON.stringify([token,usuarioLogado?._id,usuarioLogado?.id]);
 const previous=useRef({identity,authenticated:!!token});
 const [notices,setNotices]=useState<Notice[]>([]);
 useLayoutEffect(()=>{
  if(previous.current.identity!==identity){
   const entering=!previous.current.authenticated&&!!token;
   setNotices(items=>entering?items.filter(item=>item.keepOnLogin):[]);
   previous.current={identity,authenticated:!!token};
  }
 },[identity,token]);
 return <NoticeContext.Provider value={notice=>setNotices(items=>[...items,notice])}>{children}{notices.length>0&&<NoticeDialog notice={notices[0]} close={()=>setNotices(items=>items.slice(1))}/>}</NoticeContext.Provider>;
}
function NoticeDialog({notice,close}:{notice:Notice;close:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);const closeButton=useRef<HTMLButtonElement>(null);
 useLayoutEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;
  dialog.current?.showModal();closeButton.current?.focus();
  return()=>{dialog.current?.close();if(previous?.isConnected)previous.focus();else document.querySelector<HTMLElement>("main, .login-card")?.focus();};
 },[]);
 return <dialog ref={dialog} className="notice-dialog" aria-modal="true" aria-labelledby="notice-title" aria-describedby="notice-message" onCancel={e=>{e.preventDefault();close();}}><h2 id="notice-title">{notice.kind==="success"?"Sucesso":"Não foi possível concluir"}</h2><p id="notice-message" aria-live="polite" aria-atomic="true">{notice.text}</p><button ref={closeButton} type="button" className="btn primary" onClick={close}>Fechar</button></dialog>;
}

function LoginPage(){
 const {login,token}=useAuth();const nav=useNavigate();const[email,setEmail]=useState("");const[senha,setSenha]=useState("");const[busy,setBusy]=useState(false);const scope=useRequestScope();const notices=useNotices();
 if(token)return <Navigate to="/dashboard" replace/>;
 async function submit(e:FormEvent){e.preventDefault();const epoch=scope.current.epoch;const current=()=>scope.current.active&&scope.current.epoch===epoch;setBusy(true);try{await login(email,senha,{isCurrent:current,onSuccess:data=>notices.success(data,true,"Login realizado com sucesso.")});if(current())nav("/dashboard");}catch(error){if(current()&&!(error instanceof AuthLoginObsoleteError))notices.error(error,"Não foi possível entrar. Confira suas credenciais e tente novamente.");}finally{if(current())setBusy(false);}}
 return <AuthScreen><div className="eyebrow">SUA VIDA FINANCEIRA, SIMPLIFICADA</div><h1>Acesse sua conta</h1><p className="muted">Entre para acompanhar suas contas e movimentações.</p><form className="form-stack" onSubmit={submit}><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="seu@email.com" required/></label><label>Senha<input type="password" value={senha} onChange={e=>setSenha(e.target.value)} placeholder="Sua senha" required/></label><button className="btn primary full" disabled={busy}>{busy?<LoaderCircle className="spin" size={17}/>:null} Entrar</button></form><div className="auth-foot">Ainda não tem conta? <a href="/register">Cadastre-se</a></div></AuthScreen>;
}
function AuthScreen({children}:{children:ReactNode}){return <div className="login-page"><div className="login-brand"><div className="brand-mark"><Landmark size={25}/></div><span>TECH<span className="brand-light">BANK</span></span></div><section className="login-card" tabIndex={-1}>{children}<small className="muted auth-caption">TECHBANK · BANCO DIGITAL</small></section></div>}
function RegisterPage(){const nav=useNavigate();const[nome,setNome]=useState("");const[email,setEmail]=useState("");const[profissao,setProfissao]=useState("");const[idade,setIdade]=useState("");const[senha,setSenha]=useState("");const[busy,setBusy]=useState(false);const scope=useRequestScope();const notices=useNotices();
 async function submit(e:FormEvent){e.preventDefault();const epoch=scope.current.epoch;const current=()=>scope.current.active&&scope.current.epoch===epoch;setBusy(true);try{const r=await api.post("/users",{nome,email,profissao,idade:parseInt(idade,10),senha});if(current()){notices.success(r.data,false,"Cadastro realizado com sucesso.");nav("/login");}}catch(error){if(current())notices.error(error,"Erro ao cadastrar usuário. Verifique os dados e tente novamente.");}finally{if(current())setBusy(false);}}
 return <AuthScreen><div className="eyebrow">COMECE AGORA</div><h1>Crie sua conta</h1><p className="muted">Preencha seus dados para acessar o TechBank.</p><form className="form-stack" onSubmit={submit}><label>Nome<input value={nome} onChange={e=>setNome(e.target.value)} required/></label><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Profissão<input value={profissao} onChange={e=>setProfissao(e.target.value)} required/></label><label>Idade<input type="number" min="18" value={idade} onChange={e=>setIdade(e.target.value)} required/></label><label>Senha<input type="password" value={senha} onChange={e=>setSenha(e.target.value)} required/></label><button className="btn primary full" disabled={busy}>{busy?"Cadastrando...":"Cadastrar"}</button></form><div className="auth-foot">Já tem conta? <a href="/login">Faça login</a></div></AuthScreen>;
}
function Protected({children}:{children:ReactNode}){const{token}=useAuth();return token?<>{children}</>:<Navigate to="/login" replace/>;}
function UserScoped({children}:{children:ReactNode}){const{token,usuarioLogado}=useAuth();return <UserScope key={JSON.stringify([token,usuarioLogado?._id,usuarioLogado?.id])}>{children}</UserScope>;}
function UserScope({children}:{children:ReactNode}){return <>{children}</>;}
function useRequestScope(){const scope=useRef({active:false,epoch:0});useLayoutEffect(()=>{scope.current.active=true;return()=>{scope.current.active=false;scope.current.epoch++;};},[]);return scope;}
function Shell({children}:{children:ReactNode}){const{usuarioLogado,logout}=useAuth();const nav=useNavigate();const loc=useLocation();const[open,setOpen]=useState(false);const links=[{to:"/dashboard",label:"Visão geral",icon:LayoutDashboard},{to:"/list-accounts",label:"Contas",icon:Wallet},{to:"/create-account",label:"Criar conta",icon:Plus},{to:"/usuarios",label:"Usuários",icon:Users},{to:"/cartao-virtual",label:"Cartão Virtual",icon:CreditCard},{to:"/fatura",label:"Fatura",icon:Receipt},{to:"/pix",label:"PIX",icon:QrCode},{to:"/boletos",label:"Pagar boleto",icon:Receipt},{to:"/poupanca",label:"Tech Cofrinho",icon:PiggyBank}];const title=links.find(x=>x.to===loc.pathname)?.label||"Movimentações";
 return <div className="app-shell"><aside className={`sidebar ${open?"show":""}`}><div className="brand"><div className="brand-mark"><Landmark size={23}/></div><span>TECH<span className="brand-light">BANK</span></span><button className="mobile-close" onClick={()=>setOpen(false)}><X/></button></div><div className="side-caption">MENU PRINCIPAL</div><nav>{links.map(x=><NavLink key={x.to} to={x.to} onClick={()=>setOpen(false)} className={({isActive})=>isActive?"nav-item active":"nav-item"}><x.icon size={19}/>{x.label}</NavLink>)}</nav><div className="sidebar-bottom"><div className="profile"><div className="avatar">{(usuarioLogado?.nome||usuarioLogado?.email||"U").slice(0,1).toUpperCase()}</div><div className="profile-info"><b>{usuarioLogado?.nome||"Cliente TechBank"}</b><small>{usuarioLogado?.email}</small></div></div><button className="nav-item logout" onClick={()=>{logout();nav("/login");}}><LogOut size={18}/> Sair</button></div></aside><main className="main-area" tabIndex={-1}><header className="topbar"><button className="mobile-menu" onClick={()=>setOpen(true)}><Menu/></button><div><span className="breadcrumb">TECHBANK / </span><b>{title}</b></div><div className="top-user"><span className="status-dot"/> Ambiente seguro</div></header><div className="page-content">{children}</div><footer>TECHBANK <span>·</span> Sua vida financeira em um só lugar</footer></main>{open&&<div className="overlay" onClick={()=>setOpen(false)}/>}</div>;
}
function Heading({eyebrow,title,description,action}:{eyebrow:string;title:string;description:string;action?:ReactNode}){return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p className="muted">{description}</p></div>{action}</div>;}
function Dashboard(){const{usuarioLogado}=useAuth();const[contas,setContas]=useState<Conta[]>([]);const[loading,setLoading]=useState(true);const[error,setError]=useState("");const nav=useNavigate();const scope=useRequestScope();const notices=useNotices();
 useEffect(()=>{const epoch=scope.current.epoch;const current=()=>scope.current.active&&scope.current.epoch===epoch;setContas([]);setError("");setLoading(true);api.get("/bill").then(r=>{if(current()){setContas(Array.isArray(r.data)?r.data:[]);notices.success(r.data);}}).catch(error=>{if(current()){setContas([]);setError("Não foi possível carregar suas contas. Verifique se a API está disponível.");notices.error(error,"Não foi possível carregar suas contas. Verifique se a API está disponível.");}}).finally(()=>{if(current())setLoading(false);});},[]);
 const total=contas.reduce((sum,c)=>sum+Number(c.saldo||0),0);
 return <><Heading eyebrow="RESUMO FINANCEIRO" title="Visão geral" description={`Olá${usuarioLogado?.nome?`, ${usuarioLogado.nome}`:""}! Aqui está o resumo da sua conta.`} action={<button className="btn primary" onClick={()=>nav("/create-account")}><Plus size={17}/> Nova conta</button>}/><div className="welcome-banner"><div><span>SEU DINHEIRO, SOB SEU CONTROLE</span><h2>Organize suas finanças com praticidade e segurança.</h2><p>Acompanhe seus saldos e gerencie suas movimentações em um só lugar.</p></div><div className="banner-art"><Landmark size={82}/></div></div><div className="section-title"><h2>Seus indicadores</h2><span className="muted">Atualizado com dados da API</span></div><div className="stats-grid"><Stat icon={<Wallet/>} label="Saldo total" value={loading?"—":money(total)} color="blue"/><Stat icon={<CreditCard/>} label="Contas ativas" value={loading?"—":String(contas.length)} color="purple"/><Stat icon={<Activity/>} label="Status" value={error?"Indisponível":"Operacional"} color="green"/></div>{error&&<div className="alert error dashboard-error">{error}</div>}<div className="section-title"><h2>Acesso rápido</h2></div><div className="quick-grid"><Quick icon={<Wallet/>} title="Minhas contas" text="Consulte saldos e gerencie suas contas." onClick={()=>nav("/list-accounts")}/><Quick icon={<ArrowLeftRight/>} title="Depósito e saque" text="Faça movimentações nas suas contas." onClick={()=>nav("/list-accounts")}/><Quick icon={<Users/>} title="Usuários" text="Consulte seus dados cadastrados." onClick={()=>nav("/usuarios")}/></div></>;
}
function Stat({icon,label,value,color}:{icon:ReactNode;label:string;value:string;color:string}){return <div className="stat-card"><div className={`stat-icon ${color}`}>{icon}</div><div><small>{label}</small><strong>{value}</strong><span className="stat-note">Dados da sua conta</span></div></div>;}
function Quick({icon,title,text,onClick}:{icon:ReactNode;title:string;text:string;onClick:()=>void}){return <button className="quick-card" onClick={onClick}><div className="quick-icon">{icon}</div><div><b>{title}</b><p>{text}</p></div><span>→</span></button>;}
function AccountsPage(){const[contas,setContas]=useState<Conta[]>([]);const[loading,setLoading]=useState(true);const[error,setError]=useState("");const[query,setQuery]=useState("");const nav=useNavigate();const scope=useRequestScope();const notices=useNotices();const request=useRef(0);const load=()=>{const epoch=scope.current.epoch;const seq=++request.current;const current=()=>scope.current.active&&scope.current.epoch===epoch&&request.current===seq;setLoading(true);setError("");setContas([]);api.get("/bill").then(r=>{if(current()){setContas(Array.isArray(r.data)?r.data:[]);notices.success(r.data);}}).catch(error=>{if(current()){setContas([]);setError("Erro ao carregar contas. Tente novamente.");notices.error(error,"Erro ao carregar contas. Tente novamente.");}}).finally(()=>{if(current())setLoading(false);});};useEffect(()=>{load();},[]);const filtered=contas.filter(c=>c.titular.toLowerCase().includes(query.toLowerCase()));
 async function remove(id:string){if(!confirm("Deseja realmente excluir esta conta?"))return;const epoch=scope.current.epoch;const current=()=>scope.current.active&&scope.current.epoch===epoch;try{const r=await api.delete(`/bill/${id}`);if(current()){setContas(old=>old.filter(c=>c._id!==id));notices.success(r.data,false,"Conta excluída com sucesso.");}}catch(error){if(current()){request.current++;setContas([]);setLoading(false);setError("Não foi possível atualizar a lista de contas.");notices.error(error,"Não foi possível excluir a conta.");}}}
 return <><Heading eyebrow="GESTÃO FINANCEIRA" title="Minhas contas" description="Consulte seus saldos e gerencie suas contas bancárias." action={<button className="btn primary" onClick={()=>nav("/create-account")}><Plus size={17}/> Criar conta</button>}/><div className="panel"><div className="toolbar"><div className="search-box"><Search size={17}/><input placeholder="Buscar por titular..." value={query} onChange={e=>setQuery(e.target.value)}/></div><span className="muted">{filtered.length} conta(s)</span></div>{loading?<Loading/>:error?<ErrorState text={error} retry={load}/>:filtered.length===0?<Empty text="Nenhuma conta encontrada."/>:<div className="table-wrap"><table><thead><tr><th>TITULAR</th><th>SALDO DISPONÍVEL</th><th className="right">AÇÕES</th></tr></thead><tbody>{filtered.map(c=><tr key={c._id}><td><div className="entity"><div className="entity-icon"><Wallet size={18}/></div><div><b>{c.titular}</b><small>Conta TechBank</small></div></div></td><td><b>{money(c.saldo)}</b></td><td className="right"><button className="btn small-action" onClick={()=>nav(`/deposit-withdraw/${c._id}`)}><ArrowLeftRight size={15}/> Movimentar</button><button className="icon-btn danger" title="Excluir conta" onClick={()=>remove(c._id)}><Trash2 size={16}/></button></td></tr>)}</tbody></table></div>}</div></>;
}
function CreateAccountPage(){const[titular,setTitular]=useState("");const[saldo,setSaldo]=useState("0");const[busy,setBusy]=useState(false);const nav=useNavigate();const scope=useRequestScope();const notices=useNotices();async function submit(e:FormEvent){e.preventDefault();const epoch=scope.current.epoch;const current=()=>scope.current.active&&scope.current.epoch===epoch;setBusy(true);try{const r=await api.post("/bill",{titular,saldo:parseFloat(saldo)});if(current()){notices.success(r.data,false,"Conta criada com sucesso.");nav("/list-accounts");}}catch(error){if(current())notices.error(error,"Não foi possível criar a conta. Tente novamente.");}finally{if(current())setBusy(false);}}
 return <><Heading eyebrow="NOVA CONTA" title="Criar conta" description="Abra uma nova conta para gerenciar seu dinheiro."/><div className="form-panel"><div className="form-panel-icon"><Wallet size={25}/></div><form className="form-stack" onSubmit={submit}><label>Nome do titular<input value={titular} onChange={e=>setTitular(e.target.value)} placeholder="Nome completo" required/></label><label>Saldo inicial (R$)<input type="number" min="0" step="0.01" value={saldo} onChange={e=>setSaldo(e.target.value)} required/></label><div className="modal-actions"><button type="button" className="btn ghost" onClick={()=>nav("/list-accounts")}>Cancelar</button><button className="btn primary" disabled={busy}>{busy?"Criando...":"Criar conta"}</button></div></form></div></>;
}
function MovementPage(){const{id}=useParams();const nav=useNavigate();const[valor,setValor]=useState("");const[saldo,setSaldo]=useState<number|null>(null);const[error,setError]=useState("");const[busy,setBusy]=useState(false);const scope=useRequestScope();const notices=useNotices();const request=useRef(0);useEffect(()=>{const epoch=scope.current.epoch;const seq=++request.current;const current=()=>scope.current.active&&scope.current.epoch===epoch&&request.current===seq;setSaldo(null);setError("");setBusy(false);api.get(`/bill/${id}`).then(r=>{if(current()){setSaldo(Number(r.data.saldo));notices.success(r.data);}}).catch(error=>{if(current()){setSaldo(null);setError("Não foi possível carregar os dados da conta.");notices.error(error,"Não foi possível carregar os dados da conta.");}});return()=>{request.current++;};},[id]);
 async function move(kind:"deposito"|"saque"){const amount=Number(valor);if(!amount||amount<=0){notices.localError("Informe um valor maior que zero.");return;}const epoch=scope.current.epoch;const seq=++request.current;const current=()=>scope.current.active&&scope.current.epoch===epoch&&request.current===seq;setBusy(true);setError("");try{const response=kind==="deposito"?await api.patch(`/bill/deposito/${id}`,{valor:amount}):await api.put(`/bill/saque/${id}`,{valor:amount});if(current()){setSaldo(Number(response.data.conta.saldo));notices.success(response.data,false,kind==="deposito"?"Depósito realizado com sucesso.":"Saque realizado com sucesso.");setValor("");}}catch(error){if(current()){setSaldo(null);setError("Não foi possível atualizar os dados da conta.");notices.error(error,`Não foi possível confirmar ${kind==="deposito"?"o depósito":"o saque"}. Confira o saldo antes de tentar novamente.`,true);}}finally{if(current())setBusy(false);}}
 return <><Heading eyebrow="MOVIMENTAÇÃO" title="Depósito e saque" description="Movimente o saldo da sua conta com segurança."/><div className="form-panel movement-panel"><div className="balance-box"><span>SALDO ATUAL</span><strong>{saldo===null?(error?"Indisponível":"Carregando..."):money(saldo)}</strong></div><form className="form-stack" onSubmit={e=>e.preventDefault()}><label>Valor da movimentação<input type="number" min="0.01" step="0.01" placeholder="0,00" value={valor} onChange={e=>setValor(e.target.value)} required/></label>{error&&<div className="alert error">{error}</div>}<div className="movement-actions"><button type="button" className="btn primary" disabled={busy} onClick={()=>move("deposito")}><ArrowDownLeft size={17}/> Depositar</button><button type="button" className="btn withdraw" disabled={busy} onClick={()=>move("saque")}><ArrowUpRight size={17}/> Sacar</button></div><button type="button" className="btn ghost full" onClick={()=>nav("/list-accounts")}>Voltar para contas</button></form></div></>;
}
function UsersPage(){const[users,setUsers]=useState<Usuario[]>([]);const[loading,setLoading]=useState(true);const[error,setError]=useState("");const[query,setQuery]=useState("");const scope=useRequestScope();const notices=useNotices();const request=useRef(0);const load=()=>{const epoch=scope.current.epoch;const seq=++request.current;const current=()=>scope.current.active&&scope.current.epoch===epoch&&request.current===seq;setLoading(true);setError("");setUsers([]);api.get("/users").then(r=>{if(current()){setUsers(Array.isArray(r.data)?r.data:[]);notices.success(r.data);}}).catch(error=>{if(current()){setUsers([]);setError("Erro ao carregar seus dados. Verifique a API.");notices.error(error,"Erro ao carregar seus dados. Verifique a API.");}}).finally(()=>{if(current())setLoading(false);});};useEffect(()=>{load();},[]);const filtered=users.filter(u=>`${u.nome} ${u.email}`.toLowerCase().includes(query.toLowerCase()));
 return <><Heading eyebrow="CADASTROS" title="Usuários" description="Consulte seus dados cadastrados no TechBank."/><div className="panel"><div className="toolbar"><div className="search-box"><Search size={17}/><input placeholder="Buscar por nome ou email..." value={query} onChange={e=>setQuery(e.target.value)}/></div><span className="muted">{filtered.length} usuário(s)</span></div>{loading?<Loading/>:error?<ErrorState text={error} retry={load}/>:filtered.length===0?<Empty text="Nenhum usuário encontrado."/>:<div className="table-wrap"><table><thead><tr><th>USUÁRIO</th><th>PROFISSÃO</th><th>IDADE</th></tr></thead><tbody>{filtered.map((u,i)=><tr key={u._id||u.id||i}><td><div className="entity"><div className="avatar table-avatar">{u.nome.slice(0,1).toUpperCase()}</div><div><b>{u.nome}</b><small>{u.email}</small></div></div></td><td>{u.profissao||"—"}</td><td>{u.idade??"—"}</td></tr>)}</tbody></table></div>}</div></>;
}

type CartaoVirtual = {_id:string; usuario?:any; numero?:string; cvv?:string; validade?:string; limite?:number; bloqueado?:boolean};
const ownerId=(value:any)=>String(value?._id||value?.id||value||"");
function useCurrentUserId(){
 const auth=useAuth();
 const user:any=auth.usuarioLogado;
 return String(user?._id||user?.id||user?.usuario?._id||user?.usuario?.id||"");
}
function VirtualCardPage(){
 const userId=useCurrentUserId();const[cartoes,setCartoes]=useState<CartaoVirtual[]>([]);
 const[limite,setLimite]=useState("1500");const[loading,setLoading]=useState(true);
 const[busy,setBusy]=useState(false);const[error,setError]=useState("");
 const scope=useRequestScope();const notices=useNotices();const request=useRef(0);
 const clearOnError=(message:string)=>{request.current++;setCartoes([]);setLoading(false);setError(message);};
 const load=()=>{const epoch=scope.current.epoch;const seq=++request.current;const current=()=>scope.current.active&&scope.current.epoch===epoch&&request.current===seq;setLoading(true);setError("");setCartoes([]);if(!userId){setLoading(false);return;}api.get("/cartoes").then(r=>{if(current()){setCartoes(Array.isArray(r.data)?r.data.filter((c:CartaoVirtual)=>ownerId(c.usuario)===userId):[]);notices.success(r.data);}}).catch(error=>{if(current()){clearOnError("Não foi possível carregar os cartões. Verifique a API.");notices.error(error,"Não foi possível carregar os cartões. Verifique a API.");}}).finally(()=>{if(current())setLoading(false);});};
 useEffect(()=>{load();},[userId]);
 async function create(e:FormEvent){e.preventDefault();if(!userId){notices.localError("Não foi possível identificar o usuário logado. Faça login novamente.");return;}const epoch=scope.current.epoch;const current=()=>scope.current.active&&scope.current.epoch===epoch;setBusy(true);setError("");try{const r=await api.post("/cartoes",{usuario:userId,limite:Number(limite),bloqueado:false});if(!current())return;notices.success(r.data,false,"Cartão virtual criado com sucesso.");setLimite("1500");load();}catch(error){if(current()){clearOnError("Não foi possível atualizar a lista de cartões.");notices.error(error,"Não foi possível criar o cartão virtual.");}}finally{if(current())setBusy(false);}}
 async function toggle(card:CartaoVirtual){const epoch=scope.current.epoch;const current=()=>scope.current.active&&scope.current.epoch===epoch;setError("");try{const r=await api.patch(`/cartoes/${card._id}/${card.bloqueado?"desbloquear":"bloquear"}`);if(current()){setCartoes(old=>old.map(c=>c._id===card._id?{...c,bloqueado:!card.bloqueado}:c));notices.success(r.data,false,card.bloqueado?"Cartão desbloqueado com sucesso.":"Cartão bloqueado com sucesso.");}}catch(error){if(current()){clearOnError("Não foi possível atualizar a lista de cartões.");notices.error(error,"Não foi possível alterar o status do cartão.");}}}
 async function remove(id:string){if(!window.confirm("Deseja realmente excluir este cartão?"))return;const epoch=scope.current.epoch;const current=()=>scope.current.active&&scope.current.epoch===epoch;try{const r=await api.delete(`/cartoes/${id}`);if(current()){setCartoes(old=>old.filter(c=>c._id!==id));notices.success(r.data,false,"Cartão excluído com sucesso.");}}catch(error){if(current()){clearOnError("Não foi possível atualizar a lista de cartões.");notices.error(error,"Não foi possível excluir o cartão.");}}}
 return <><Heading eyebrow="MEIOS DE PAGAMENTO" title="Cartão virtual" description="Crie e gerencie seu cartão virtual para compras online." action={<span className="muted">{cartoes.length} cartão(ões)</span>}/>
 <div className="feature-grid">
  <section className="panel feature-panel"><div className="section-title"><h2>Novo cartão virtual</h2></div><form className="form-stack" onSubmit={create}><label>Limite inicial (R$)<input type="number" min="1" step="0.01" value={limite} onChange={e=>setLimite(e.target.value)} required/></label>{!userId&&<div className="alert error">Não identificamos o ID do usuário nesta sessão. Verifique o retorno do login.</div>}<button className="btn primary full" disabled={busy||!userId}><Plus size={17}/> {busy?"Criando...":"Criar cartão virtual"}</button></form></section>
  <section className="panel feature-panel"><div className="section-title"><h2>Segurança</h2></div><p className="muted">Você pode bloquear temporariamente o cartão ou excluí-lo quando não precisar mais dele. Não compartilhe CVV ou dados completos do cartão.</p><div className="security-note"><Lock size={20}/> Controle de bloqueio disponível para cada cartão.</div></section>
 </div>
 <div className="section-title"><h2>Meus cartões</h2></div>
 {loading?<Loading/>:error?<ErrorState text={error} retry={load}/>:cartoes.length===0?<div className="panel"><Empty text="Nenhum cartão virtual encontrado."/></div>:<div className="cards-grid">{cartoes.map(card=><div className="virtual-card" key={card._id}><div className="virtual-card-top"><span>TECHBANK</span><CreditCard size={24}/></div><div className="virtual-card-number">{card.numero||"•••• •••• •••• ••••"}</div><div className="virtual-card-bottom"><div><small>TITULAR</small><b>Cartão virtual</b></div><div><small>VALIDADE</small><b>{card.validade||"—"}</b></div><div><small>LIMITE</small><b>{money(Number(card.limite||0))}</b></div></div><div className="virtual-card-actions"><span className={card.bloqueado?"status-blocked":"status-active"}>{card.bloqueado?"Bloqueado":"Ativo"}</span><button className="btn small-action" onClick={()=>toggle(card)}>{card.bloqueado?<Unlock size={15}/>:<Lock size={15}/>} {card.bloqueado?"Desbloquear":"Bloquear"}</button><button className="icon-btn danger" title="Excluir cartão" onClick={()=>remove(card._id)}><Trash2 size={16}/></button></div></div>)}</div>}
 </>;
}
function InvoicePage(){
 const[cartoes,setCartoes]=useState<CartaoVirtual[]>([]);const[selected,setSelected]=useState("");const[fatura,setFatura]=useState<any>(null);
  const[loading,setLoading]=useState(true);const[busy,setBusy]=useState(false);const[error,setError]=useState("");
  const[descricao,setDescricao]=useState("");const[valor,setValor]=useState("");
  const[contas,setContas]=useState<Conta[]>([]);const[contaId,setContaId]=useState("");const[loadingContas,setLoadingContas]=useState(true);
   const userId=useCurrentUserId();const scope=useRequestScope();const notices=useNotices();const request=useRef(0);const accountRequest=useRef(0);const selectedRef=useRef("");const paymentPending=useRef(false);const purchasePending=useRef(false);
   const failInvoice=(message:string)=>{request.current++;accountRequest.current++;selectedRef.current="";setSelected("");setCartoes([]);setFatura(null);setContas([]);setContaId("");setLoadingContas(false);setLoading(false);setBusy(false);setError(message);};
   const chooseCard=(id:string)=>{if(paymentPending.current||purchasePending.current||selectedRef.current===id)return;request.current++;selectedRef.current=id;setSelected(id);setFatura(null);setError("");setBusy(false);setLoading(Boolean(id));};
  const loadCards=()=>{const epoch=scope.current.epoch;const seq=++request.current;const accountSeq=++accountRequest.current;const current=()=>scope.current.active&&scope.current.epoch===epoch&&request.current===seq;const currentAccounts=()=>scope.current.active&&scope.current.epoch===epoch&&accountRequest.current===accountSeq;setLoading(true);setLoadingContas(true);setError("");setCartoes([]);setContas([]);setContaId("");setFatura(null);selectedRef.current="";setSelected("");if(!userId){failInvoice("Não foi possível identificar o usuário logado.");return;}api.get("/cartoes").then(r=>{if(!current())return;notices.success(r.data);const list=Array.isArray(r.data)?r.data.filter((c:CartaoVirtual)=>ownerId(c.usuario)===userId):[];setCartoes(list);if(list.length)chooseCard(String(list[0]._id));else setLoading(false);}).catch(error=>{if(current()){failInvoice("Não foi possível carregar os cartões.");notices.error(error,"Não foi possível carregar os cartões.");}});api.get("/bill").then(r=>{if(!currentAccounts())return;notices.success(r.data);if(!Array.isArray(r.data)||r.data.some((c:any)=>!c||typeof c._id!=="string"||!c._id))throw new Error("Lista de contas inválida");setContas(r.data);setContaId(r.data.length===1?r.data[0]._id:"");setLoadingContas(false);}).catch(error=>{if(currentAccounts()){failInvoice("Não foi possível carregar suas contas.");notices.error(error,"Não foi possível carregar suas contas.");}});};
  useEffect(()=>{loadCards();},[]);
  const loadInvoice=async(id:string)=>{if(!id)return;const epoch=scope.current.epoch;const seq=++request.current;const current=()=>scope.current.active&&scope.current.epoch===epoch&&request.current===seq&&selectedRef.current===id;setLoading(true);setError("");setFatura(null);try{const r=await api.get(`/cartoes/${id}/fatura`);if(current()){setFatura(r.data);notices.success(r.data);}}catch(error){if(current()){failInvoice("Não foi possível consultar a fatura deste cartão.");notices.error(error,"Não foi possível consultar a fatura deste cartão.");}}finally{if(current())setLoading(false);}};
  useEffect(()=>{if(selected)loadInvoice(selected);},[selected]);
  async function buy(e:FormEvent){e.preventDefault();if(!selected||purchasePending.current||paymentPending.current)return;const id=selected;const epoch=scope.current.epoch;const seq=++request.current;const current=()=>scope.current.active&&scope.current.epoch===epoch&&request.current===seq&&selectedRef.current===id;purchasePending.current=true;setBusy(true);setError("");setLoading(false);setFatura(null);try{const r=await api.post(`/cartoes/${id}/compras`,{descricao,valor:Number(valor)});if(!current())return;notices.success(r.data,false,"Compra registrada com sucesso.");setDescricao("");setValor("");setBusy(false);loadInvoice(id);}catch(error){if(current()){failInvoice("Não foi possível atualizar a fatura.");notices.error(error,"Não foi possível confirmar o lançamento da compra. Confira a fatura antes de tentar novamente.",true);}}finally{purchasePending.current=false;}}
  async function pay(){if(!selected||loadingContas||!contaId||!contas.some(c=>c._id===contaId)||paymentPending.current||purchasePending.current)return;const id=selected;const epoch=scope.current.epoch;const seq=++request.current;const current=()=>scope.current.active&&scope.current.epoch===epoch&&request.current===seq&&selectedRef.current===id;paymentPending.current=true;setBusy(true);setError("");setLoading(false);setFatura(null);try{const r=await api.patch(`/cartoes/${id}/pagar-fatura`,{contaId});if(!current())return;notices.success(r.data,false,"Fatura paga com sucesso.");setBusy(false);loadInvoice(id);}catch(error){if(current()){failInvoice("Não foi possível atualizar a fatura.");notices.error(error,"Não foi possível confirmar o pagamento. Confira o saldo e a fatura antes de tentar novamente.",true);}}finally{paymentPending.current=false;}}
 const records=Array.isArray(fatura)?fatura:Array.isArray(fatura?.compras)?fatura.compras:Array.isArray(fatura?.itens)?fatura.itens:[];
 const total=Number(fatura?.total??fatura?.valorTotal??fatura?.valor??records.reduce((sum:number,item:any)=>sum+Number(item.valor||0),0));
 return <><Heading eyebrow="CARTÃO DE CRÉDITO" title="Fatura" description="Consulte suas compras, acompanhe o total e registre o pagamento."/>
  <div className="panel feature-panel"><div className="toolbar"><div><b>Cartão</b></div><select value={selected} onChange={e=>chooseCard(e.target.value)} disabled={busy||cartoes.length===0}><option value="">Selecione um cartão</option>{cartoes.map(c=><option key={c._id} value={c._id}>{c.numero?`•••• ${c.numero.slice(-4)}`:"Cartão virtual"} </option>)}</select></div>
  {loading?<Loading/>:error&&<ErrorState text={error} retry={loadCards}/>}
 {selected&&fatura&&<><div className="invoice-summary"><div><small>VALOR DA FATURA</small><strong>{money(total)}</strong></div><div><small>STATUS</small><b>{fatura.status|| (fatura.paga?"Paga":"Em aberto")}</b></div><div><small>VENCIMENTO</small><b>{fatura.vencimento?new Date(fatura.vencimento).toLocaleDateString("pt-BR"):"—"}</b></div></div>
  {loadingContas?<p className="muted">Carregando contas...</p>:contas.length===0?<div className="alert error">Nenhuma conta disponível para pagar a fatura.</div>:contas.length===1?<p>Conta para pagamento: {contas[0].titular} ({contas[0]._id})</p>:<label className="invoice-account-selector">Conta para pagamento<select value={contaId} onChange={e=>setContaId(e.target.value)} disabled={busy}><option value="">Selecione uma conta</option>{contas.map(conta=><option key={conta._id} value={conta._id}>{conta.titular} ({conta._id})</option>)}</select></label>}
  <div className="modal-actions"><button className="btn primary" disabled={busy||loadingContas||!contaId||total<=0} onClick={pay}><Banknote size={17}/> {busy?"Processando...":"Pagar fatura"}</button></div>
 <div className="section-title"><h2>Compras da fatura</h2></div>{records.length? <div className="table-wrap"><table><thead><tr><th>DESCRIÇÃO</th><th>DATA</th><th className="right">VALOR</th></tr></thead><tbody>{records.map((item:any,i:number)=><tr key={item._id||i}><td>{item.descricao||item.nome||"Compra"}</td><td>{item.data?new Date(item.data).toLocaleDateString("pt-BR"):"—"}</td><td className="right"><b>{money(Number(item.valor||0))}</b></td></tr>)}</tbody></table></div>:<Empty text="Nenhuma compra encontrada nesta fatura."/>}</>}
 </div>
 {selected&&<div className="panel feature-panel invoice-purchase"><div className="section-title"><h2>Lançar compra no cartão</h2></div><form className="form-stack" onSubmit={buy}><label>Descrição<input value={descricao} onChange={e=>setDescricao(e.target.value)} placeholder="Ex.: Compra online" required/></label><label>Valor (R$)<input type="number" min="0.01" step="0.01" value={valor} onChange={e=>setValor(e.target.value)} required/></label><button className="btn primary" disabled={busy}>{busy?"Enviando...":"Adicionar à fatura"}</button></form></div>}
 </>;
}
type Pix = { _id?:string; remetente:string; destinatario:string; valor:number; descricao?:string|null; status:string; createdAt?:string };
 type MovimentoPix = { pix:Pix; direcao:"enviado"|"recebido"; data:number|null };
 function dataPix(value:unknown){
  if(typeof value!=="string"||!value)return null;
  const data=Date.parse(value);
  return Number.isNaN(data)?null:data;
 }
 function movimentosPix(data:unknown):MovimentoPix[]{
  if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("Extrato PIX inválido");
  const {enviados,recebidos}=data as {enviados?:unknown;recebidos?:unknown};
  if(!Array.isArray(enviados)||!Array.isArray(recebidos))throw new Error("Extrato PIX inválido");
  const movimentos:MovimentoPix[]=[];
  for(const [lista,direcao] of [[enviados,"enviado"],[recebidos,"recebido"]] as [unknown[],MovimentoPix["direcao"]][]){
   for(const item of lista){
    if(!item||typeof item!=="object")throw new Error("Extrato PIX inválido");
    const campos=item as Record<string,unknown>;
    if(typeof campos.remetente!=="string"||typeof campos.destinatario!=="string"||typeof campos.valor!=="number"||!Number.isFinite(campos.valor)||typeof campos.status!=="string"||(campos.descricao!==undefined&&campos.descricao!==null&&typeof campos.descricao!=="string"))throw new Error("Extrato PIX inválido");
    const pix=item as Pix;
    movimentos.push({pix,direcao,data:dataPix(pix.createdAt)});
   }
  }
  return movimentos.sort((a,b)=>a.data===null?(b.data===null?0:1):b.data===null?-1:b.data-a.data);
 }
 function PixPage(){const userId=useCurrentUserId();return <PixContent key={userId} userId={userId}/>;}
  function PixContent({userId}:{userId:string}){
   const[destinatario,setDestinatario]=useState("");const[valor,setValor]=useState("");const[descricao,setDescricao]=useState("");
   const[destinatarios,setDestinatarios]=useState<{_id:string;nome:string}[]>([]);const[loadingDestinatarios,setLoadingDestinatarios]=useState(true);const[erroDestinatarios,setErroDestinatarios]=useState("");
   const[extrato,setExtrato]=useState<MovimentoPix[]>([]);const[loadingExtrato,setLoadingExtrato]=useState(true);const[erroExtrato,setErroExtrato]=useState("");
   const[contas,setContas]=useState<Pick<Conta,"_id"|"titular">[]>([]);const[contaOrigemId,setContaOrigemId]=useState("");const[loadingContas,setLoadingContas]=useState(true);const[erroContas,setErroContas]=useState("");
   const[busy,setBusy]=useState(false);const[erroEnvio,setErroEnvio]=useState(false);const notices=useNotices();
   const ativo=useRef(false);const epoca=useRef(0);const requisicao=useRef(0);const requisicaoDestinatarios=useRef(0);const requisicaoContas=useRef(0);const envioPendente=useRef(false);
   const loadContas=()=>{
    if(!ativo.current)return;
    const atual=++requisicaoContas.current;
    setContas([]);setContaOrigemId("");setErroContas("");setLoadingContas(true);
    if(!userId){setLoadingContas(false);return;}
    api.get("/bill").then(r=>{
     if(!ativo.current||requisicaoContas.current!==atual)return;
     if(!Array.isArray(r.data)||r.data.some((c:any)=>!c||typeof c._id!=="string"||!c._id.trim()||typeof c.titular!=="string"||!c.titular.trim()||c.usuario!==userId)||new Set(r.data.map((c:Conta)=>c._id)).size!==r.data.length)throw new Error("Lista de contas inválida");
     setContas(r.data);setContaOrigemId(r.data.length===1?r.data[0]._id:"");notices.success(r.data);
    }).catch(error=>{if(ativo.current&&requisicaoContas.current===atual){setErroContas("Não foi possível carregar suas contas para o PIX.");notices.error(error,"Não foi possível carregar suas contas para o PIX.");}}).finally(()=>{if(ativo.current&&requisicaoContas.current===atual)setLoadingContas(false);});
   };
   const loadDestinatarios=()=>{
    if(!ativo.current)return;
    const atual=++requisicaoDestinatarios.current;
    setDestinatarios([]);setDestinatario("");setErroDestinatarios("");setLoadingDestinatarios(true);
    if(!userId){setLoadingDestinatarios(false);return;}
     api.get("/pix/destinatarios").then(r=>{
      if(!ativo.current||requisicaoDestinatarios.current!==atual)return;
       if(!Array.isArray(r.data)||r.data.some((d:any)=>!d||typeof d._id!=="string"||!d._id.trim()||typeof d.nome!=="string"||!d.nome.trim()))throw new Error("Lista de destinatários inválida");
       notices.success(r.data);
      setDestinatarios(r.data.filter((d:{_id:string})=>d._id!==userId));
     }).catch(error=>{if(ativo.current&&requisicaoDestinatarios.current===atual){setErroDestinatarios("Não foi possível carregar os destinatários PIX.");notices.error(error,"Não foi possível carregar os destinatários PIX.");}}).finally(()=>{if(ativo.current&&requisicaoDestinatarios.current===atual)setLoadingDestinatarios(false);});
   };
  const load=()=>{
   if(!ativo.current)return;
   const atual=++requisicao.current;
   setLoadingExtrato(true);setErroExtrato("");
   if(!userId){setErroExtrato("Não foi possível identificar o usuário logado para consultar o extrato.");setLoadingExtrato(false);return;}
    api.get(`/pix/extrato/${encodeURIComponent(userId)}`).then(r=>{
     if(!ativo.current||requisicao.current!==atual)return;
      const movimentos=movimentosPix(r.data);
      notices.success(r.data);
      setExtrato(movimentos);
    }).catch(error=>{if(ativo.current&&requisicao.current===atual){setErroExtrato("Não foi possível carregar o extrato PIX.");notices.error(error,"Não foi possível carregar o extrato PIX.");}}).finally(()=>{if(ativo.current&&requisicao.current===atual)setLoadingExtrato(false);});
  };
    useLayoutEffect(()=>{ativo.current=true;load();loadDestinatarios();loadContas();return()=>{ativo.current=false;epoca.current++;requisicao.current++;requisicaoDestinatarios.current++;requisicaoContas.current++;};},[userId]);
    async function transfer(e:FormEvent){e.preventDefault();const amount=Number(valor);if(!ativo.current||!userId||loadingContas||erroContas||!contas.some(c=>c._id===contaOrigemId)||loadingDestinatarios||erroDestinatarios||!destinatarios.some(d=>d._id===destinatario)||!Number.isFinite(amount)||amount<=0||envioPendente.current)return;const atual=epoca.current;const current=()=>ativo.current&&epoca.current===atual;envioPendente.current=true;setBusy(true);try{const r=await api.post("/pix",{remetente:userId,destinatario,valor:amount,descricao,contaOrigemId});if(!current())return;setErroEnvio(false);notices.success(r.data,false,"Pix enviado com sucesso.");setDestinatario("");setValor("");setDescricao("");load();}catch(error){if(current()){setErroEnvio(true);notices.error(error,"Não foi possível confirmar o envio do Pix. Confira os saldos antes de tentar novamente.",true);}}finally{envioPendente.current=false;if(current())setBusy(false);}}
   return <><Heading eyebrow="TRANSFERÊNCIAS" title="PIX" description="Envie dinheiro e acompanhe seu histórico de transferências."/>
   {erroEnvio&&<div className="alert error" role="alert">Confira os saldos antes de tentar novamente.</div>}
   <div className="feature-grid"><section className="panel feature-panel"><div className="section-title"><h2>Fazer um PIX</h2><QrCode size={22}/></div><form className="form-stack" onSubmit={transfer}>{loadingContas?<p className="muted">Carregando contas...</p>:erroContas?<><div className="alert error">{erroContas}</div><button type="button" className="btn ghost" onClick={loadContas}>Tentar novamente</button></>:userId&&contas.length===0?<div className="alert error">Nenhuma conta disponível para enviar PIX.</div>:contas.length>1?<label>Conta origem<select value={contaOrigemId} onChange={e=>setContaOrigemId(e.target.value)} disabled={busy} required><option value="">Selecione uma conta</option>{contas.map(c=><option key={c._id} value={c._id}>{c.titular} ({c._id})</option>)}</select></label>:null}<label>Destinatário<select value={destinatario} onChange={e=>setDestinatario(e.target.value)} disabled={busy||loadingDestinatarios||!!erroDestinatarios||destinatarios.length===0} required><option value="">Selecione um destinatário</option>{destinatarios.map(d=><option key={d._id} value={d._id}>{d.nome}</option>)}</select></label>{loadingDestinatarios?<p className="muted">Carregando destinatários...</p>:erroDestinatarios?<><div className="alert error">{erroDestinatarios}</div><button type="button" className="btn ghost" onClick={loadDestinatarios}>Tentar novamente</button></>:userId&&destinatarios.length===0?<p className="muted">Nenhum destinatário disponível.</p>:null}<label>Valor (R$)<input type="number" min="0.01" step="0.01" value={valor} onChange={e=>setValor(e.target.value)} placeholder="0,00" required/></label><label>Descrição (opcional)<input value={descricao} onChange={e=>setDescricao(e.target.value)} placeholder="Ex.: Transferência"/></label>{!userId&&<div className="alert error">Não identificamos o ID do usuário logado. Verifique o retorno do login.</div>}<button className="btn primary full" disabled={busy||!userId||loadingContas||!!erroContas||!contas.some(c=>c._id===contaOrigemId)||loadingDestinatarios||!!erroDestinatarios||!destinatarios.some(d=>d._id===destinatario)||!Number.isFinite(Number(valor))||Number(valor)<=0}><Send size={17}/> {busy?"Enviando...":"Enviar PIX"}</button></form></section>
   <section className="panel feature-panel"><div className="section-title"><h2>Transferência segura</h2></div><div className="security-note"><Lock size={20}/> Confira o nome do destinatário antes de confirmar a transferência.</div><p className="muted">O envio utiliza o saldo da conta vinculada ao usuário, conforme as regras da API do TechBank.</p></section></div>
  <div className="section-title"><h2>Extrato PIX</h2><button className="btn ghost" onClick={load} disabled={!userId}>Atualizar</button></div><div className="panel">{loadingExtrato?<Loading/>:erroExtrato?<ErrorState text={erroExtrato} retry={load}/>:extrato.length===0?<Empty text="Nenhuma transferência PIX encontrada."/>:<div className="table-wrap"><table><thead><tr><th>DIREÇÃO</th><th>CONTRAPARTE (ID)</th><th>DATA</th><th>DESCRIÇÃO</th><th>STATUS</th><th className="right">VALOR</th></tr></thead><tbody>{extrato.map(({pix,direcao,data},i)=><tr key={`${direcao}:${pix._id||i}`}><td><b>{direcao==="enviado"?"Enviado para":"Recebido de"}</b></td><td>{direcao==="enviado"?pix.destinatario:pix.remetente}</td><td>{data===null?"—":new Date(data).toLocaleString("pt-BR")}</td><td>{pix.descricao||"PIX"}</td><td>{pix.status||"—"}</td><td className="right"><b>{money(pix.valor)}</b></td></tr>)}</tbody></table></div>}</div>
  </>;
 }
type MovimentoCofrinho = {_id:string;tipo:"guardar"|"resgatar";valor:number;conta:string;createdAt:string};
type Cofrinho = {saldo:number;movimentacoes:MovimentoCofrinho[]};
function CofrinhoPage(){const userId=useCurrentUserId();return <CofrinhoContent key={userId} userId={userId}/>;}
function CofrinhoContent({userId}:{userId:string}){
 const [cofrinho,setCofrinho]=useState<Cofrinho|null>(null);const [contas,setContas]=useState<Conta[]>([]);const [contaId,setContaId]=useState("");const [valor,setValor]=useState("");
 const [loading,setLoading]=useState(true);const [loadingContas,setLoadingContas]=useState(true);const [erro,setErro]=useState("");const [erroContas,setErroContas]=useState("");const [busy,setBusy]=useState(false);
 const ativo=useRef(false);const epoca=useRef(0);const requisicao=useRef(0);const requisicaoContas=useRef(0);const pendente=useRef(false);const dadosProntos=useRef(false);const contasProntas=useRef(false);const notices=useNotices();
 const load=()=>{
  if(!ativo.current)return;
  const atual=++requisicao.current;dadosProntos.current=false;setCofrinho(null);setErro("");setLoading(true);
  if(!userId){setErro("Não foi possível identificar o usuário logado.");setLoading(false);return;}
  api.get("/poupanca").then(r=>{
   if(!ativo.current||requisicao.current!==atual)return;
   const data=r.data;
   if(!data||typeof data!=="object"||Array.isArray(data)||typeof data.saldo!=="number"||!Number.isFinite(data.saldo)||data.saldo<0||!Array.isArray(data.movimentacoes)||data.movimentacoes.some((m:any)=>!m||typeof m._id!=="string"||!m._id.trim()||(m.tipo!=="guardar"&&m.tipo!=="resgatar")||typeof m.valor!=="number"||!Number.isFinite(m.valor)||m.valor<=0||typeof m.conta!=="string"||!m.conta.trim()||typeof m.createdAt!=="string")||new Set(data.movimentacoes.map((m:MovimentoCofrinho)=>m._id)).size!==data.movimentacoes.length)throw new Error("Cofrinho inválido");
   dadosProntos.current=true;setCofrinho(data);
  }).catch(error=>{if(ativo.current&&requisicao.current===atual){setErro("Não foi possível carregar o Tech Cofrinho.");notices.error(error,"Não foi possível carregar o Tech Cofrinho.");}}).finally(()=>{if(ativo.current&&requisicao.current===atual)setLoading(false);});
 };
 const loadContas=()=>{
  if(!ativo.current)return;
  const atual=++requisicaoContas.current;contasProntas.current=false;setContas([]);setContaId("");setErroContas("");setLoadingContas(true);
  if(!userId){setErroContas("Não foi possível identificar o usuário logado.");setLoadingContas(false);return;}
  api.get("/bill").then(r=>{
   if(!ativo.current||requisicaoContas.current!==atual)return;
   if(!Array.isArray(r.data)||r.data.some((c:any)=>!c||typeof c._id!=="string"||!c._id.trim()||typeof c.titular!=="string"||!c.titular.trim()||c.usuario!==userId||typeof c.saldo!=="number"||!Number.isFinite(c.saldo))||new Set(r.data.map((c:Conta)=>c._id)).size!==r.data.length)throw new Error("Lista de contas inválida");
   contasProntas.current=true;setContas(r.data);setContaId(r.data.length===1?r.data[0]._id:"");
  }).catch(error=>{if(ativo.current&&requisicaoContas.current===atual){setErroContas("Não foi possível carregar suas contas para o Tech Cofrinho.");notices.error(error,"Não foi possível carregar suas contas para o Tech Cofrinho.");}}).finally(()=>{if(ativo.current&&requisicaoContas.current===atual)setLoadingContas(false);});
 };
 useLayoutEffect(()=>{ativo.current=true;load();loadContas();return()=>{ativo.current=false;epoca.current++;requisicao.current++;requisicaoContas.current++;};},[userId]);
 const amount=Number(valor);const valorValido=/^\d+(?:\.\d{1,2})?$/.test(valor)&&Number.isFinite(amount)&&amount>0;
 const podeMovimentar=!!userId&&!busy&&!loading&&!erro&&!loadingContas&&!erroContas&&!!cofrinho&&contas.some(c=>c._id===contaId)&&valorValido;
 async function movimentar(tipo:"guardar"|"resgatar"){
  if(!ativo.current||pendente.current||!dadosProntos.current||!contasProntas.current||!podeMovimentar)return;
  const atual=epoca.current;const current=()=>ativo.current&&epoca.current===atual;
  pendente.current=true;setBusy(true);
  try{
   const r=await api.post(`/poupanca/${tipo}`,{contaId,valor:amount});
   if(!current())return;
   notices.success(r.data,false,tipo==="guardar"?"Valor guardado com sucesso.":"Valor resgatado com sucesso.");setValor("");load();loadContas();
  }catch(error){
   if(!current())return;
   notices.error(error,"Não foi possível confirmar a operação. Confira os saldos e o histórico antes de tentar novamente.",true);load();loadContas();
  }finally{pendente.current=false;if(current())setBusy(false);}
 }
 return <><Heading eyebrow="SIMULAÇÃO · SEM RENDIMENTO" title="Tech Cofrinho" description="Cofrinho simulado: guarde e resgate dinheiro da sua própria conta. Não há rendimento."/>
 <div className="feature-grid"><section className="panel feature-panel"><div className="section-title"><h2>Movimentar cofrinho</h2><PiggyBank size={22}/></div><form className="form-stack" onSubmit={e=>e.preventDefault()}>
 {loadingContas?<p className="muted">Carregando contas...</p>:erroContas?<><div className="alert error">{erroContas}</div><button type="button" className="btn ghost" onClick={loadContas}>Tentar novamente</button></>:contas.length===0?<div className="alert error">Nenhuma conta disponível para movimentar o cofrinho.</div>:contas.length===1?<p>Conta: {contas[0].titular} ({contas[0]._id}) — {money(contas[0].saldo)}</p>:<label>Conta<select value={contaId} onChange={e=>setContaId(e.target.value)} disabled={busy} required><option value="">Selecione uma conta</option>{contas.map(c=><option key={c._id} value={c._id}>{c.titular} ({c._id}) — {money(c.saldo)}</option>)}</select></label>}
 <label>Valor (R$)<input type="number" min="0.01" step="0.01" value={valor} onChange={e=>setValor(e.target.value)} placeholder="0,00" disabled={busy} required/></label>
 <div className="movement-actions"><button type="button" className="btn primary" disabled={!podeMovimentar} onClick={()=>movimentar("guardar")}><ArrowDownLeft size={17}/> {busy?"Processando...":"Guardar"}</button><button type="button" className="btn withdraw" disabled={!podeMovimentar} onClick={()=>movimentar("resgatar")}><ArrowUpRight size={17}/> Resgatar</button></div></form></section>
 <section className="panel feature-panel"><div className="section-title"><h2>Saldo do cofrinho</h2></div>{loading?<Loading/>:erro?<ErrorState text={erro} retry={load}/>:cofrinho&&<div className="balance-box"><span>SALDO ATUAL</span><strong>{money(cofrinho.saldo)}</strong></div>}<p className="muted">Seu cofrinho não gera rendimento.</p></section></div>
 <div className="section-title"><h2>Histórico do cofrinho</h2><button type="button" className="btn ghost" onClick={load} disabled={!userId||busy}>Atualizar</button></div><div className="panel">{loading?<Loading/>:erro?<ErrorState text={erro} retry={load}/>:cofrinho?.movimentacoes.length?<div className="table-wrap"><table><thead><tr><th>TIPO</th><th>CONTA (ID)</th><th>DATA</th><th className="right">VALOR</th></tr></thead><tbody>{cofrinho.movimentacoes.map(m=><tr key={m._id}><td>{m.tipo==="guardar"?"Guardado":"Resgatado"}</td><td>{m.conta}</td><td>{dataPix(m.createdAt)===null?"—":new Date(m.createdAt).toLocaleString("pt-BR")}</td><td className="right"><b>{money(m.valor)}</b></td></tr>)}</tbody></table></div>:<Empty text="Nenhuma movimentação no cofrinho."/>}</div></>;
}
type BoletoValidado = {codigo:string;valor:number;empresa:string;simulado:true};
type PagamentoBoleto = BoletoValidado & {_id:string;conta:string;createdAt:string};
function boletoValido(data:any):data is BoletoValidado{
 return !!data&&typeof data==="object"&&!Array.isArray(data)&&typeof data.codigo==="string"&&/^[0-9]{44}$/.test(data.codigo)&&typeof data.valor==="number"&&Number.isFinite(data.valor)&&data.valor>0&&typeof data.empresa==="string"&&!!data.empresa.trim()&&data.simulado===true;
}
function pagamentoBoletoValido(data:any):data is PagamentoBoleto{
 return !!data&&typeof data._id==="string"&&!!data._id.trim()&&typeof data.conta==="string"&&!!data.conta.trim()&&typeof data.createdAt==="string"&&!!data.createdAt.trim()&&boletoValido(data);
}
function BoletoPage(){const userId=useCurrentUserId();return <BoletoContent key={userId} userId={userId}/>;}
function BoletoContent({userId}:{userId:string}){
 const[codigo,setCodigo]=useState("");const[validado,setValidado]=useState<BoletoValidado|null>(null);const[validando,setValidando]=useState(false);const[erroValidacao,setErroValidacao]=useState("");
 const[contas,setContas]=useState<Conta[]>([]);const[contaId,setContaId]=useState("");const[loadingContas,setLoadingContas]=useState(true);const[erroContas,setErroContas]=useState("");
 const[historico,setHistorico]=useState<PagamentoBoleto[]>([]);const[loadingHistorico,setLoadingHistorico]=useState(true);const[erroHistorico,setErroHistorico]=useState("");const[busy,setBusy]=useState(false);const[incerto,setIncerto]=useState(false);
 const ativo=useRef(false);const epoca=useRef(0);const reqValidacao=useRef(0);const reqContas=useRef(0);const reqHistorico=useRef(0);const pendente=useRef(false);
  const codigoAtual=useRef("");const validadoAtual=useRef<BoletoValidado|null>(null);const contaAtual=useRef("");const contasAtuais=useRef<Conta[]>([]);const contasProntas=useRef(false);const historicoPronto=useRef(false);const historicoAtual=useRef<PagamentoBoleto[]>([]);const notices=useNotices();
 const loadContas=()=>{
  if(!ativo.current)return;
  const seq=++reqContas.current;contasProntas.current=false;contasAtuais.current=[];contaAtual.current="";setContas([]);setContaId("");setErroContas("");setLoadingContas(true);
  if(!userId){setErroContas("Não foi possível identificar o usuário logado.");setLoadingContas(false);return;}
  api.get("/bill").then(r=>{
   if(!ativo.current||reqContas.current!==seq)return;
   if(!Array.isArray(r.data)||r.data.some((c:any)=>!c||typeof c._id!=="string"||!c._id.trim()||typeof c.titular!=="string"||!c.titular.trim()||c.usuario!==userId||typeof c.saldo!=="number"||!Number.isFinite(c.saldo))||new Set(r.data.map((c:Conta)=>c._id)).size!==r.data.length)throw new Error("Lista de contas inválida");
   contasAtuais.current=r.data;contasProntas.current=true;contaAtual.current=r.data.length===1?r.data[0]._id:"";setContas(r.data);setContaId(contaAtual.current);
  }).catch(error=>{if(ativo.current&&reqContas.current===seq){setErroContas("Não foi possível carregar suas contas para o boleto.");notices.error(error,"Não foi possível carregar suas contas para o boleto.");}}).finally(()=>{if(ativo.current&&reqContas.current===seq)setLoadingContas(false);});
 };
 const loadHistorico=()=>{
  if(!ativo.current)return;
  const seq=++reqHistorico.current;historicoPronto.current=false;setHistorico([]);setErroHistorico("");setLoadingHistorico(true);
  if(!userId){setErroHistorico("Não foi possível identificar o usuário logado.");setLoadingHistorico(false);return;}
  api.get("/boletos").then(r=>{
   if(!ativo.current||reqHistorico.current!==seq)return;
   if(!Array.isArray(r.data)||r.data.some((p:any)=>!pagamentoBoletoValido(p))||new Set(r.data.map((p:PagamentoBoleto)=>p._id)).size!==r.data.length)throw new Error("Histórico inválido");
    historicoAtual.current=r.data;historicoPronto.current=true;setHistorico(r.data);
  }).catch(error=>{if(ativo.current&&reqHistorico.current===seq){setErroHistorico("Não foi possível carregar o histórico de boletos.");notices.error(error,"Não foi possível carregar o histórico de boletos.");}}).finally(()=>{if(ativo.current&&reqHistorico.current===seq)setLoadingHistorico(false);});
 };
 useLayoutEffect(()=>{ativo.current=true;loadContas();loadHistorico();return()=>{ativo.current=false;epoca.current++;reqValidacao.current++;reqContas.current++;reqHistorico.current++;};},[userId]);
 function editarCodigo(value:string){
  if(pendente.current)return;
  codigoAtual.current=value;reqValidacao.current++;validadoAtual.current=null;setCodigo(value);setValidado(null);setValidando(false);setErroValidacao("");
 }
 async function validar(e:FormEvent){
  e.preventDefault();if(!ativo.current||!userId||pendente.current)return;
  const valor=codigoAtual.current;if(!/^[0-9]{44}$/.test(valor)){setErroValidacao("Informe um código de barras bancário com exatamente 44 dígitos.");return;}
  const seq=++reqValidacao.current;const atual=epoca.current;const current=()=>ativo.current&&epoca.current===atual&&reqValidacao.current===seq&&codigoAtual.current===valor;
  validadoAtual.current=null;setValidado(null);setErroValidacao("");setValidando(true);
  try{const r=await api.post("/boletos/validar",{codigo:valor});if(!current())return;if(!boletoValido(r.data)||r.data.codigo!==valor)throw new Error("Validação inválida");validadoAtual.current=r.data;setValidado(r.data);}
  catch(error){if(current()){setErroValidacao("Não foi possível validar o boleto.");notices.error(error,"Não foi possível validar o boleto.");}}
  finally{if(current())setValidando(false);}
 }
 const podePagar=!!userId&&!busy&&!validando&&!!validado&&validado.codigo===codigo&&!loadingContas&&!erroContas&&!loadingHistorico&&!erroHistorico&&contas.some(c=>c._id===contaId);
 async function pagar(){
  const boleto=validadoAtual.current;const conta=contaAtual.current;
  if(!ativo.current||!userId||pendente.current||!boleto||boleto.codigo!==codigoAtual.current||!contasProntas.current||!historicoPronto.current||!contasAtuais.current.some(c=>c._id===conta))return;
  const pagamentosAnteriores=new Set(historicoAtual.current.map(p=>p._id));const atual=epoca.current;const current=()=>ativo.current&&epoca.current===atual;let historicoSincronizado=false;pendente.current=true;setBusy(true);setIncerto(false);
  try{
   const r=await api.post("/boletos/pagar",{codigo:boleto.codigo,contaId:conta});if(!current())return;
   const p=r.data?.pagamento;if(!pagamentoBoletoValido(p)||p.codigo!==boleto.codigo||p.conta!==conta||p.valor!==boleto.valor||p.empresa!==boleto.empresa)throw new Error("Resposta de pagamento inválida");
   notices.success(r.data,false,"Pagamento realizado com sucesso.");codigoAtual.current="";setCodigo("");
  }catch(error){
   if(!current())return;
   const status=(error as {response?:{status?:number}}|null)?.response?.status;const resultadoIncerto=typeof status!=="number"||status>=500;let pagamentoConfirmado=false;
   if(status===409||resultadoIncerto){
    try{
     const respostaHistorico=await api.get("/boletos");if(!current())return;
     if(Array.isArray(respostaHistorico.data)&&respostaHistorico.data.every((item:any)=>pagamentoBoletoValido(item))&&new Set(respostaHistorico.data.map((item:PagamentoBoleto)=>item._id)).size===respostaHistorico.data.length){
      reqHistorico.current++;historicoAtual.current=respostaHistorico.data;historicoPronto.current=true;historicoSincronizado=true;setHistorico(respostaHistorico.data);setErroHistorico("");setLoadingHistorico(false);
      pagamentoConfirmado=respostaHistorico.data.some((item:PagamentoBoleto)=>!pagamentosAnteriores.has(item._id)&&item.codigo===boleto.codigo&&item.conta===conta&&item.valor===boleto.valor&&item.empresa===boleto.empresa);
     }
    }catch{}
   }
   if(!current())return;
   if(pagamentoConfirmado){notices.success({},false,"Pagamento realizado com sucesso.");codigoAtual.current="";setCodigo("");}
   else{setIncerto(resultadoIncerto);notices.error(error,"Não foi possível confirmar o pagamento. Confira o saldo e o histórico antes de tentar novamente.");}
  }finally{
   if(current()){validadoAtual.current=null;setValidado(null);loadContas();if(!historicoSincronizado)loadHistorico();setBusy(false);}pendente.current=false;
  }
 }
 return <><Heading eyebrow="SIMULAÇÃO" title="Pagar boleto" description="Valide e registre um pagamento simulado de boleto bancário."/>
 <div className="alert error" role="note">Simulação: este pagamento não quita um boleto real. A validação verifica apenas o formato e o dígito verificador do código. Não verifica a existência do boleto, o banco ou o beneficiário. A empresa é fictícia e não identifica o beneficiário real.</div>
 {incerto&&<div className="alert error" role="alert">Não foi possível confirmar o pagamento. Confira o saldo e o histórico antes de tentar novamente.</div>}
 <div className="feature-grid"><section className="panel feature-panel"><div className="section-title"><h2>Validar boleto</h2><Receipt size={22}/></div><form className="form-stack" onSubmit={validar}>
 <label>Código de barras bancário (44 dígitos)<input type="text" inputMode="numeric" value={codigo} onChange={e=>editarCodigo(e.target.value)} disabled={busy} placeholder="Digite os 44 dígitos" required/></label>{erroValidacao&&<div className="alert error">{erroValidacao}</div>}
 <button className="btn primary full" disabled={busy||validando||!userId}>{validando?"Validando...":"Validar boleto"}</button></form>
 {validado&&<div><div className="section-title"><h2>Confirme os dados simulados</h2></div><p>Empresa fictícia: <b>{validado.empresa}</b></p><p>Valor: <b>{money(validado.valor)}</b></p><p>Código: {validado.codigo}</p><button type="button" className="btn primary full" disabled={!podePagar} onClick={pagar}><Banknote size={17}/> {busy?"Processando...":"Confirmar e pagar"}</button></div>}</section>
 <section className="panel feature-panel"><div className="section-title"><h2>Conta para pagamento</h2><Wallet size={22}/></div>{loadingContas?<Loading/>:erroContas?<ErrorState text={erroContas} retry={loadContas}/>:contas.length===0?<div className="alert error">Nenhuma conta disponível para pagar boleto.</div>:contas.length===1?<p>Conta: {contas[0].titular} ({contas[0]._id}) — {money(contas[0].saldo)}</p>:<label>Conta<select value={contaId} onChange={e=>{if(pendente.current)return;contaAtual.current=e.target.value;setContaId(e.target.value);}} disabled={busy} required><option value="">Selecione uma conta</option>{contas.map(c=><option key={c._id} value={c._id}>{c.titular} ({c._id}) — {money(c.saldo)}</option>)}</select></label>}</section></div>
 <div className="section-title"><h2>Histórico de boletos simulados</h2><button type="button" className="btn ghost" onClick={loadHistorico} disabled={!userId||busy}>Atualizar</button></div><div className="panel">{loadingHistorico?<Loading/>:erroHistorico?<ErrorState text={erroHistorico} retry={loadHistorico}/>:historico.length===0?<Empty text="Nenhum pagamento de boleto simulado encontrado."/>:<div className="table-wrap"><table><thead><tr><th>EMPRESA FICTÍCIA</th><th>CÓDIGO</th><th>CONTA (ID)</th><th>DATA</th><th className="right">VALOR</th></tr></thead><tbody>{historico.map(p=><tr key={p._id}><td>{p.empresa}</td><td>{p.codigo}</td><td>{p.conta}</td><td>{dataPix(p.createdAt)===null?"—":new Date(p.createdAt).toLocaleString("pt-BR")}</td><td className="right"><b>{money(p.valor)}</b></td></tr>)}</tbody></table></div>}</div></>;
}
function Loading(){return <div className="state"><LoaderCircle className="spin" size={24}/> Carregando...</div>;}function Empty({text}:{text:string}){return <div className="state"><Search size={25}/>{text}</div>;}function ErrorState({text,retry}:{text:string;retry:()=>void}){return <div className="state"><div className="alert error">{text}</div><button className="btn ghost" onClick={retry}>Tentar novamente</button></div>;}
function AppRoutes(){return <Routes><Route path="/" element={<Navigate to="/login" replace/>}/><Route path="/login" element={<LoginPage/>}/><Route path="/register" element={<RegisterPage/>}/><Route path="/dashboard" element={<Protected><Shell><UserScoped><Dashboard/></UserScoped></Shell></Protected>}/><Route path="/welcome" element={<Navigate to="/dashboard" replace/>}/><Route path="/usuarios" element={<Protected><Shell><UserScoped><UsersPage/></UserScoped></Shell></Protected>}/><Route path="/cartao-virtual" element={<Protected><Shell><UserScoped><VirtualCardPage/></UserScoped></Shell></Protected>}/><Route path="/fatura" element={<Protected><Shell><UserScoped><InvoicePage/></UserScoped></Shell></Protected>}/><Route path="/pix" element={<Protected><Shell><UserScoped><PixPage/></UserScoped></Shell></Protected>}/><Route path="/boletos" element={<Protected><Shell><UserScoped><BoletoPage/></UserScoped></Shell></Protected>}/><Route path="/poupanca" element={<Protected><Shell><UserScoped><CofrinhoPage/></UserScoped></Shell></Protected>}/><Route path="/create-account" element={<Protected><Shell><UserScoped><CreateAccountPage/></UserScoped></Shell></Protected>}/><Route path="/list-accounts" element={<Protected><Shell><UserScoped><AccountsPage/></UserScoped></Shell></Protected>}/><Route path="/deposit-withdraw/:id" element={<Protected><Shell><UserScoped><MovementPage/></UserScoped></Shell></Protected>}/><Route path="*" element={<Navigate to="/dashboard" replace/>}/></Routes>;}
export default function App(){return <BrowserRouter><NoticeProvider><AppRoutes/></NoticeProvider></BrowserRouter>;}
