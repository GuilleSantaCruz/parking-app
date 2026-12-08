import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, dinero, fechaHora, type CocheraDisponibleCiudad, type Estadia, type Notificacion, type Playa, type Reserva, type Sesion, type Vehiculo } from './api';

type Modal = 'login' | 'registro' | null;
type LoginResponse = { accessToken: string; perfil: Sesion['perfil']; mensaje: string };

const sessionKey = 'smart-parking-session';

function App() {
  const [query, setQuery] = useState('');
  const [ciudad, setCiudad] = useState('Santa Fe');
  const [cocherasCiudad, setCocherasCiudad] = useState<CocheraDisponibleCiudad[]>([]);
  const [cargandoCocherasCiudad, setCargandoCocherasCiudad] = useState(false);
  const [vehiculoSimuladoId, setVehiculoSimuladoId] = useState('');
  const [cocheraSimuladaId, setCocheraSimuladaId] = useState('');
  const [modal, setModal] = useState<Modal>(null);
  const [playaParaReservar, setPlayaParaReservar] = useState<Playa | null>(null);
  const [session, setSession] = useState<Sesion | null>(() => {
    try { return JSON.parse(localStorage.getItem(sessionKey) ?? 'null') as Sesion | null; }
    catch { return null; }
  });
  const [section, setSection] = useState<'explorar' | 'detalle' | 'reservas' | 'estadias' | 'avisos' | 'cuenta'>('explorar');
  const [playaDetalle, setPlayaDetalle] = useState<Playa | null>(null);
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [estadias, setEstadias] = useState<Estadia[]>([]);
  const [notificaciones, setNotificaciones] = useState<Notificacion[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [loadingPrivate, setLoadingPrivate] = useState(false);
  const [privateError, setPrivateError] = useState('');
  const [accionId, setAccionId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const parkingsDisponibles = Array.from(new Map(cocherasCiudad.map((item) => [item.playa.id, item.playa])).values())
    .filter((parking) => `${parking.nombre} ${parking.direccion}`.toLocaleLowerCase('es-AR').includes(query.trim().toLocaleLowerCase('es-AR')))
    .map((parking) => ({
      parking,
      cantidad: cocherasCiudad.filter((item) => item.playa.id === parking.id).length,
      tipos: Array.from(new Set(cocherasCiudad.filter((item) => item.playa.id === parking.id).map((item) => item.tipoVehiculo))),
    }));

  useEffect(() => {
    let activa = true;
    if (session?.perfil.tipoCuenta === 'Cliente') {
      void api<{ ciudad: string }>('/usuarios/me', {}, session.accessToken)
        .then((perfil) => { if (activa && perfil.ciudad) setCiudad(perfil.ciudad); })
        .catch(() => undefined);
    }
    return () => { activa = false; };
  }, [session?.accessToken, session?.perfil.tipoCuenta]);

  useEffect(() => {
    let activa = true;
    setCargandoCocherasCiudad(true);
    api<CocheraDisponibleCiudad[]>(`/playas/cocheras-disponibles?ciudad=${encodeURIComponent(ciudad)}`)
      .then((items) => { if (activa) setCocherasCiudad(items); })
      .catch(() => { if (activa) setCocherasCiudad([]); })
      .finally(() => { if (activa) setCargandoCocherasCiudad(false); });
    return () => { activa = false; };
  }, [ciudad]);

  useEffect(() => {
    if (!session || session.perfil.tipoCuenta !== 'Cliente') { setReservas([]); setEstadias([]); setNotificaciones([]); setVehiculos([]); return; }
    let activa = true;
    setLoadingPrivate(true);
    setPrivateError('');
    Promise.all([
      api<Reserva[]>('/reservas/me', {}, session.accessToken),
      api<Vehiculo[]>('/vehiculos', {}, session.accessToken),
      api<Estadia[]>('/estadias/me', {}, session.accessToken),
      api<Notificacion[]>('/notificaciones/me', {}, session.accessToken),
    ]).then(([reservasUsuario, vehiculosUsuario, estadiasUsuario, avisosUsuario]) => {
      if (activa) { setReservas(reservasUsuario); setVehiculos(vehiculosUsuario); setEstadias(estadiasUsuario); setNotificaciones(avisosUsuario); }
    }).catch((error: unknown) => {
      if (!activa) return;
      setPrivateError(error instanceof Error ? error.message : 'No se pudo cargar tu información.');
      if (error instanceof Error && /token|autoriz/i.test(error.message)) cerrarSesion();
    }).finally(() => { if (activa) setLoadingPrivate(false); });
    return () => { activa = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.accessToken]);

  useEffect(() => {
    if (!session || session.perfil.tipoCuenta !== 'Cliente') return;
    const timer = window.setInterval(() => {
      void Promise.all([
        api<Notificacion[]>('/notificaciones/me', {}, session.accessToken),
        api<Estadia[]>('/estadias/me', {}, session.accessToken),
      ]).then(([avisos, historial]) => { setNotificaciones(avisos); setEstadias(historial); }).catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [session?.accessToken]);

  async function gestionarReserva(id: number, accion: 'cancelar' | 'Aprobado' | 'Rechazado') {
    if (!session) return;
    setAccionId(id); setPrivateError('');
    try {
      if (accion === 'cancelar') {
        const result = await api<{ reserva: Reserva }>(`/reservas/${id}/cancelar`, { method: 'POST' }, session.accessToken);
        setReservas((items) => items.map((item) => item.id === id ? result.reserva : item));
      } else {
        const result = await api<{ reserva: Reserva }>(`/reservas/${id}/pago-sena`, { method: 'POST', body: JSON.stringify({ resultado: accion }) }, session.accessToken);
        if (result.reserva) setReservas((items) => items.map((item) => item.id === id ? result.reserva : item));
        if (accion === 'Rechazado') setPrivateError('El pago de prueba fue rechazado. Podés reintentarlo antes del vencimiento.');
      }
      setNotificaciones(await api<Notificacion[]>('/notificaciones/me', {}, session.accessToken));
    } catch (cause) { setPrivateError(cause instanceof Error ? cause.message : 'No se pudo actualizar la reserva.'); }
    finally { setAccionId(null); }
  }

  async function pagarEstadia(id: number, resultado: 'Aprobado' | 'Rechazado') {
    if (!session) return;
    setAccionId(id); setPrivateError('');
    try {
      const result = await api<{ mensaje: string; pago: Estadia['pagos'][number] }>(`/estadias/${id}/pago-simulado`, { method: 'POST', body: JSON.stringify({ resultado, metodo: 'MercadoPago' }) }, session.accessToken);
      setEstadias((items) => items.map((item) => item.id === id ? { ...item, pagos: [...item.pagos.filter((pago) => pago.id !== result.pago.id), result.pago] } : item));
      if (resultado === 'Rechazado') setPrivateError('El pago simulado fue rechazado. Podés volver a intentarlo.');
    } catch (cause) { setPrivateError(cause instanceof Error ? cause.message : 'No se pudo procesar el pago.'); }
    finally { setAccionId(null); }
  }

  async function simularIngresoCliente(vehiculoId: number, cochera: CocheraDisponibleCiudad) {
    if (!session) return;
    setAccionId(cochera.id); setPrivateError('');
    try {
      const result = await api<{ mensaje: string }>(`/playas/${cochera.playa.id}/camaras/simular-ingreso-cliente`, {
        method: 'POST', body: JSON.stringify({ vehiculoId, cocheraId: cochera.id }),
      }, session.accessToken);
      setEstadias(await api<Estadia[]>('/estadias/me', {}, session.accessToken));
      setCocherasCiudad(await api<CocheraDisponibleCiudad[]>(`/playas/cocheras-disponibles?ciudad=${encodeURIComponent(ciudad)}`));
      setNotice(result.mensaje);
    } catch (cause) { setPrivateError(cause instanceof Error ? cause.message : 'No se pudo simular el ingreso.'); }
    finally { setAccionId(null); }
  }

  async function simularEgresoCliente(estadia: Estadia) {
    if (!session || !estadia.idVehiculo) return;
    setAccionId(estadia.id); setPrivateError('');
    try {
      const result = await api<{ mensaje: string }>(`/playas/${estadia.cochera.idPlaya}/camaras/simular-egreso-cliente`, {
        method: 'POST', body: JSON.stringify({ vehiculoId: estadia.idVehiculo }),
      }, session.accessToken);
      setEstadias(await api<Estadia[]>('/estadias/me', {}, session.accessToken));
      setCocherasCiudad(await api<CocheraDisponibleCiudad[]>(`/playas/cocheras-disponibles?ciudad=${encodeURIComponent(ciudad)}`));
      setNotice(result.mensaje);
    } catch (cause) { setPrivateError(cause instanceof Error ? cause.message : 'No se pudo simular el egreso.'); }
    finally { setAccionId(null); }
  }

  async function marcarNotificacion(id: number) {
    if (!session) return;
    try {
      await api(`/notificaciones/${id}/leida`, { method: 'PATCH' }, session.accessToken);
      setNotificaciones((items) => items.map((item) => item.id === id ? { ...item, leida: true } : item));
    } catch (cause) { setPrivateError(cause instanceof Error ? cause.message : 'No se pudo marcar el aviso.'); }
  }

  async function marcarTodasNotificaciones() {
    if (!session) return;
    try {
      await api('/notificaciones/me/leidas', { method: 'POST' }, session.accessToken);
      setNotificaciones((items) => items.map((item) => ({ ...item, leida: true })));
    } catch (cause) { setPrivateError(cause instanceof Error ? cause.message : 'No se pudieron marcar los avisos.'); }
  }

  function iniciarSesion(nuevaSesion: Sesion) {
    localStorage.setItem(sessionKey, JSON.stringify(nuevaSesion));
    setSession(nuevaSesion);
    setModal(null);
    setSection(nuevaSesion.perfil.tipoCuenta === 'Cliente' ? 'explorar' : 'reservas');
    setNotice(`¡Hola, ${nuevaSesion.perfil.nombre}! Iniciaste sesión correctamente.`);
  }

  function cerrarSesion() {
    localStorage.removeItem(sessionKey);
    setSession(null);
    setSection('explorar');
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#inicio" onClick={(event) => { if (session && session.perfil.tipoCuenta !== 'Cliente') event.preventDefault(); else setSection('explorar'); }} aria-label="Smart Parking, inicio">
          <span className="brand-mark"><ParkingIcon /></span>
          <span>smart<span className="brand-light">parking</span></span>
        </a>
        <nav className={session?.perfil.tipoCuenta !== 'Cliente' && session ? 'main-nav' : 'main-nav customer-top-nav'} aria-label="Navegación principal">
          {(!session || session.perfil.tipoCuenta === 'Cliente') && <button className={section === 'explorar' ? 'nav-link active' : 'nav-link'} onClick={() => setSection('explorar')}>Explorar</button>}
          {session?.perfil.tipoCuenta === 'Cliente' && <button className={section === 'reservas' ? 'nav-link active' : 'nav-link'} onClick={() => setSection('reservas')}>Mis reservas</button>}
          {session?.perfil.tipoCuenta === 'Cliente' && <button className={section === 'estadias' ? 'nav-link active' : 'nav-link'} onClick={() => setSection('estadias')}>Estadías</button>}
          {session?.perfil.tipoCuenta === 'Cliente' && <button className={section === 'avisos' ? 'nav-link active' : 'nav-link'} onClick={() => setSection('avisos')}>Avisos{notificaciones.some((item) => !item.leida) && <span className="nav-badge">{notificaciones.filter((item) => !item.leida).length}</span>}</button>}
          {session?.perfil.tipoCuenta === 'Cliente' && <button className={section === 'cuenta' ? 'nav-link active' : 'nav-link'} onClick={() => setSection('cuenta')}>Mi cuenta</button>}
          {session && session.perfil.tipoCuenta !== 'Cliente' && <span className="nav-role">{session.perfil.tipoCuenta === 'Dueno' ? 'Gestión del parking' : 'Operación del parking'}</span>}
        </nav>
        <div className="top-actions">
          {session ? <>
            <span className="user-greeting"><span className="avatar">{session.perfil.nombre[0]}</span><span>Hola, {session.perfil.nombre}</span></span>
            <button className="button button-quiet button-small" onClick={cerrarSesion}>Salir</button>
          </> : <>
            <button className="button button-quiet" onClick={() => setModal('login')}>Iniciar sesión</button>
            <button className="button button-dark button-small" onClick={() => setModal('registro')}>Crear cuenta <span aria-hidden="true">↗</span></button>
          </>}
        </div>
      </header>

      {notice && <div className="toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Cerrar aviso">×</button></div>}

      {section === 'explorar' && <>
        <main id="inicio">
          <section className="availability-welcome">
            <div><div className="eyebrow"><span className="eyebrow-dot" /> ESTACIONAMIENTOS CERCA TUYO</div><h1>Encontrá un parking</h1><p>Consultá su disponibilidad y elegí una cochera para reservar.</p></div>
            <label className="city-picker"><span>Ciudad</span><input value={ciudad} maxLength={40} onChange={(event) => setCiudad(event.target.value)} placeholder="Ej. Santa Fe" /></label>
          </section>

          <section className="search-panel availability-search" aria-label="Buscar estacionamientos">
            <div className="search-intro"><span className="search-icon"><SearchIcon /></span><span><b>Buscar parking</b><small>Por nombre o dirección</small></span></div>
            <label className="search-input"><SearchIcon /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Centro, calle, estacionamiento..." aria-label="Nombre o dirección" /></label>
          </section>

          <section className="parking-section" id="playas">
            <div className="section-heading">
              <div><div className="eyebrow">{ciudad.toLocaleUpperCase('es-AR')}</div><h2>Parkings disponibles</h2><p>Abrí un parking para ver sus cocheras, horarios, tarifas y reservar.</p></div>
              <span className="result-count">{cargandoCocherasCiudad ? 'Actualizando…' : `${parkingsDisponibles.length} ${parkingsDisponibles.length === 1 ? 'parking' : 'parkings'}`}</span>
            </div>
            {cargandoCocherasCiudad ? <div className="state-card"><span className="loader" />Buscando lugares libres en {ciudad}…</div>
              : parkingsDisponibles.length === 0 ? <div className="state-card">No encontramos parkings con cocheras disponibles en {ciudad}. Probá con otra ciudad o más tarde.</div>
              : <div className="available-city-grid parking-feature-grid">{parkingsDisponibles.map(({ parking, cantidad, tipos }) => <article className="parking-feature-card" key={parking.id}><div className="parking-feature-photo"><img src={parking.fotoUrl || '/parking-default.png'} alt={`Interior de ${parking.nombre}`} loading="lazy" onError={(event) => { event.currentTarget.src = '/parking-default.png'; }} /><span className="parking-feature-open"><i />{cantidad} {cantidad === 1 ? 'lugar disponible' : 'lugares disponibles'}</span><span className="parking-feature-city">{parking.ciudad}</span></div><div className="parking-feature-content"><div className="parking-feature-title"><div><h3>{parking.nombre}</h3><p>{parking.direccion}</p></div><span className="parking-feature-arrow">↗</span></div><div className="parking-feature-meta"><span>{parking.abierta24Horas ? 'Abierto 24 horas' : `${parking.horaApertura}–${parking.horaCierre}`}</span><span>{tipos.join(' · ')}</span></div><button className="button button-green parking-feature-button" onClick={() => { const playa: Playa = { ...parking, cocherasConfiguradas: parking.capacidad }; setPlayaDetalle(playa); setSection('detalle'); }}>Ver disponibilidad <span>→</span></button></div></article>)}</div>}
          </section>
        </main>
        <Footer />
      </>}

      {section === 'detalle' && playaDetalle && <ParkingDetailsPage playaInicial={playaDetalle} onBack={() => setSection('explorar')} onReserve={() => playaDetalle.permiteReservas ? session?.perfil.tipoCuenta === 'Cliente' ? setPlayaParaReservar(playaDetalle) : setModal('registro') : undefined} />}

      {section === 'reservas' && session?.perfil.tipoCuenta === 'Cliente' && <main className="account-main">
        <div className="account-heading"><div><div className="eyebrow">TU ACTIVIDAD</div><h1>Mis reservas</h1><p>Consultá tus próximas visitas y el estado de cada reserva.</p></div><button className="button button-green" onClick={() => setSection('explorar')}>Explorar playas <span>→</span></button></div>
        {privateError && <div className="operation-error" role="alert">{privateError}<button onClick={() => setPrivateError('')} aria-label="Cerrar aviso">×</button></div>}
        {loadingPrivate ? <div className="state-card"><span className="loader" />Cargando tu información...</div> : reservas.length === 0 ? <div className="empty-state"><span className="empty-illustration"><ParkingIcon /></span><h2>Todavía no tenés reservas</h2><p>Cuando reserves una cochera, vas a encontrar acá todos los detalles.</p><button className="button button-dark" onClick={() => setSection('explorar')}>Encontrar una playa</button></div> : <div className="reservation-list">{reservas.map((reserva) => <ReservationEntry key={reserva.id} reserva={reserva} busy={accionId === reserva.id} onCancel={() => void gestionarReserva(reserva.id, 'cancelar')} onPay={(resultado) => void gestionarReserva(reserva.id, resultado)} />)}</div>}
      </main>}

      {section === 'estadias' && session?.perfil.tipoCuenta === 'Cliente' && <main className="account-main">
        <div className="account-heading"><div><div className="eyebrow">TU HISTORIAL</div><h1>Mis estadías</h1><p>Consultá estadías anteriores y completá pagos pendientes.</p></div></div>
        {privateError && <div className="operation-error" role="alert">{privateError}<button onClick={() => setPrivateError('')} aria-label="Cerrar aviso">×</button></div>}
        <section className="camera-simulator"><div className="camera-simulator-heading"><span className="camera-simulator-icon"><CameraIcon /></span><span><b>Simulador de cámara · Pruebas</b><small>Simula que una cámara detecta tu vehículo al estacionar y al salir.</small></span></div><div className="camera-simulator-controls"><label className="field"><span>Vehículo</span><select value={vehiculoSimuladoId} onChange={(event) => { setVehiculoSimuladoId(event.target.value); setCocheraSimuladaId(''); }}><option value="">Seleccioná un vehículo</option>{vehiculos.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.patente} · {vehicle.modelo} ({vehicle.tipo})</option>)}</select></label><label className="field"><span>Cochera libre en {ciudad}</span><select value={cocheraSimuladaId} onChange={(event) => setCocheraSimuladaId(event.target.value)}><option value="">Seleccioná una cochera compatible</option>{cocherasCiudad.filter((space) => !vehiculoSimuladoId || vehiculos.find((vehicle) => vehicle.id === Number(vehiculoSimuladoId))?.tipo === space.tipoVehiculo).map((space) => <option key={space.id} value={space.id}>{space.playa.nombre} · {space.numero} · {space.tipoVehiculo}</option>)}</select></label><button className="button button-green" disabled={accionId !== null || !vehiculoSimuladoId || !cocheraSimuladaId} onClick={() => { const space = cocherasCiudad.find((item) => item.id === Number(cocheraSimuladaId)); if (space) void simularIngresoCliente(Number(vehiculoSimuladoId), space); }}>Simular ingreso</button></div><p className="form-hint">Modo de demostración: la simulación ocupa la cochera y crea una estadía. Al salir, calcula el importe y habilita el pago digital simulado.</p></section>
        {loadingPrivate ? <div className="state-card"><span className="loader" />Cargando tu historial...</div> : estadias.length === 0 ? <div className="empty-state"><span className="empty-illustration"><CarIcon /></span><h2>Todavía no tenés estadías</h2><p>Cuando uses una cochera, el historial va a aparecer acá.</p></div> : <div className="reservation-list">{estadias.map((estadia) => <EstadiaEntry key={estadia.id} estadia={estadia} busy={accionId === estadia.id} onPay={(resultado) => void pagarEstadia(estadia.id, resultado)} onExit={() => void simularEgresoCliente(estadia)} />)}</div>}
      </main>}

      {section === 'avisos' && session?.perfil.tipoCuenta === 'Cliente' && <main className="account-main">
        <div className="account-heading"><div><div className="eyebrow">ACTUALIZACIONES</div><h1>Notificaciones</h1><p>Recordatorios y novedades de tus reservas y estadías.</p></div>{notificaciones.some((item) => !item.leida) && <button className="button button-outline" onClick={() => void marcarTodasNotificaciones()}>Marcar todas como leídas</button>}</div>
        {privateError && <div className="operation-error" role="alert">{privateError}<button onClick={() => setPrivateError('')} aria-label="Cerrar aviso">×</button></div>}
        {loadingPrivate ? <div className="state-card"><span className="loader" />Cargando notificaciones...</div> : notificaciones.length === 0 ? <div className="empty-state"><span className="empty-illustration"><BellIcon /></span><h2>No tenés notificaciones</h2><p>Te avisaremos cuando haya novedades sobre tus reservas o estadías.</p></div> : <div className="notification-list">{notificaciones.map((item) => <NotificationEntry key={item.id} item={item} onRead={() => void marcarNotificacion(item.id)} onOpenReservation={() => setSection('reservas')} />)}</div>}
      </main>}

      {section === 'cuenta' && session?.perfil.tipoCuenta === 'Cliente' && <main className="account-main"><div className="account-heading"><div><div className="eyebrow">PERFIL PERSONAL</div><h1>Mi cuenta</h1><p>Tu información de acceso a Smart Parking.</p></div></div><section className="profile-card"><span className="profile-avatar">{session.perfil.nombre[0]}{session.perfil.apellido[0]}</span><div><div className="eyebrow">CLIENTE</div><h2>{session.perfil.nombre} {session.perfil.apellido}</h2><p>{session.perfil.email}</p></div></section><div className="section-heading sub-heading"><div><h2>Mis vehículos</h2><p>Vehículos registrados para tus reservas.</p></div></div>{vehiculos.length ? <div className="vehicle-grid">{vehiculos.map((v) => <article className="vehicle-card" key={v.id}><span className="vehicle-symbol">▰</span><span><b>{v.patente}</b><small>{v.modelo} · {v.tipo}</small></span></article>)}</div> : <div className="state-card">Todavía no registraste vehículos.</div>}</main>}

      {session && session.perfil.tipoCuenta !== 'Cliente' && <OperationsDashboard session={session} />}

      {modal && <AuthModal mode={modal} onClose={() => setModal(null)} onSwitch={setModal} onSuccess={iniciarSesion} />}
      {playaParaReservar && session?.perfil.tipoCuenta === 'Cliente' && <ReservationModal playa={playaParaReservar} session={session} vehiculos={vehiculos} onClose={() => setPlayaParaReservar(null)} onVehicleCreated={(vehicle) => setVehiculos((current) => [...current, vehicle])} onComplete={(reservation) => { setReservas((current) => [reservation, ...current.filter((item) => item.id !== reservation.id)]); setPlayaParaReservar(null); setSection('reservas'); }} />}
      {(!session || session.perfil.tipoCuenta === 'Cliente') && <nav className="customer-bottom-nav" aria-label="Navegación de cliente">
        <button className={section === 'explorar' || section === 'detalle' ? 'active' : ''} onClick={() => setSection('explorar')}><ParkingIcon /><span>Inicio</span></button>
        {session?.perfil.tipoCuenta === 'Cliente' ? <>
          <button className={section === 'reservas' ? 'active' : ''} onClick={() => setSection('reservas')}><CalendarIcon /><span>Reservas</span></button>
          <button className={section === 'estadias' ? 'active' : ''} onClick={() => setSection('estadias')}><CarIcon /><span>Estadías</span></button>
          <button className={section === 'avisos' ? 'active' : ''} onClick={() => setSection('avisos')}><BellIcon /><span>Avisos{notificaciones.some((item) => !item.leida) ? ` · ${notificaciones.filter((item) => !item.leida).length}` : ''}</span></button>
          <button className={section === 'cuenta' ? 'active' : ''} onClick={() => setSection('cuenta')}><UserIcon /><span>Perfil</span></button>
        </> : <button onClick={() => setModal('login')}><UserIcon /><span>Ingresar</span></button>}
      </nav>}
    </div>
  );
}

type TarifaPublica = { id: number; descripcion: string; tipoVehiculo: string | null; horaInicio: string | null; horaFin: string | null; precioHora: string; precioFraccion15: string | null };
type EspacioDisponible = { id: number; numero: string; tipoVehiculo: string; estado: 'Disponible' | 'Ocupado' | 'FueraDeServicio'; ubicacion: string };

function ParkingDetailsPage({ playaInicial, onBack, onReserve }: { playaInicial: Playa; onBack: () => void; onReserve: () => void }) {
  const [playa, setPlaya] = useState(playaInicial);
  const [tarifas, setTarifas] = useState<TarifaPublica[]>([]);
  const [espacios, setEspacios] = useState<EspacioDisponible[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [actualizado, setActualizado] = useState<Date | null>(null);

  async function cargarDisponibilidad() {
    setRefreshing(true); setError('');
    try {
      const response = await api<EspacioDisponible[]>(`/playas/${playaInicial.id}/cocheras/mapa`);
      setEspacios(response); setActualizado(new Date());
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo actualizar la disponibilidad.'); }
    finally { setRefreshing(false); }
  }

  useEffect(() => {
    let activa = true;
    setLoading(true); setError('');
    Promise.all([
      api<Playa>(`/playas/publicas/${playaInicial.id}`),
      api<TarifaPublica[]>(`/playas/${playaInicial.id}/tarifas`),
      api<EspacioDisponible[]>(`/playas/${playaInicial.id}/cocheras/mapa`),
    ]).then(([detail, rates, available]) => {
      if (!activa) return;
      setPlaya(detail); setTarifas(rates); setEspacios(available); setActualizado(new Date());
    }).catch((cause: unknown) => {
      if (activa) setError(cause instanceof Error ? cause.message : 'No se pudo cargar la información del parking.');
    }).finally(() => { if (activa) setLoading(false); });
    return () => { activa = false; };
  }, [playaInicial.id]);

  const espaciosLibres = espacios.filter((espacio) => espacio.estado === 'Disponible');
  const hayLugar = espaciosLibres.length > 0;
  return <main className="parking-detail-page">
    <button className="back-link" onClick={onBack}>← Volver a los estacionamientos</button>
    <section className="detail-hero"><div className="detail-photo"><img src={playa.fotoUrl || '/parking-default.png'} alt={`Interior de ${playa.nombre}`} onError={(event) => { event.currentTarget.src = '/parking-default.png'; }} /></div><div className="detail-intro"><div className="eyebrow">FICHA DEL ESTACIONAMIENTO</div><h1>{playa.nombre}</h1><p className="detail-address"><PinIcon />{playa.direccion}</p><div className="detail-badges"><span><ClockIcon />{playa.abierta24Horas ? 'Abierto las 24 horas' : `${playa.horaApertura} – ${playa.horaCierre}`}</span><span><CarIcon />Capacidad: {playa.capacidad} cocheras</span></div><p className="detail-contact">Teléfono: <a href={`tel:${playa.telefono}`}>{playa.telefono}</a></p></div></section>
    {error && <div className="operation-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Cerrar aviso">×</button></div>}
    <section className="detail-availability"><div className="detail-availability-copy"><span className={`availability-indicator ${hayLugar ? 'is-available' : 'is-full'}`} /><div><div className="eyebrow">DISPONIBILIDAD ACTUAL</div><h2>{loading ? 'Consultando lugares…' : hayLugar ? `${espaciosLibres.length} ${espaciosLibres.length === 1 ? 'cochera disponible' : 'cocheras disponibles'}` : 'Sin cocheras disponibles ahora'}</h2><p>{actualizado ? `Actualizado a las ${actualizado.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}` : 'Disponibilidad del momento'}</p></div></div><button className="button button-outline button-small" disabled={refreshing || loading} onClick={() => void cargarDisponibilidad()}>{refreshing ? 'Actualizando…' : 'Actualizar'} ↻</button></section>
    <section className="detail-section detail-map-section"><div className="detail-section-heading"><div><div className="eyebrow">MAPA DE DISPONIBILIDAD</div><h2>Estado de las cocheras</h2></div><span className="availability-count">{loading ? '…' : espacios.length}</span></div>
      <div className="map-legend"><span><i className="map-free"/>Disponible</span><span><i className="map-occupied"/>Ocupada</span><span><i className="map-out"/>Fuera de servicio</span></div>
      {loading ? <div className="state-card"><span className="loader"/>Consultando el mapa…</div> : espacios.length === 0 ? <div className="state-card">Este parking todavía no tiene cocheras configuradas.</div> : <div className="parking-space-map" aria-label="Mapa del estado de las cocheras">{espacios.map((espacio) => <div className={`parking-map-space ${espacio.estado === 'Disponible' ? 'map-space-free' : espacio.estado === 'Ocupado' ? 'map-space-occupied' : 'map-space-out'}`} key={espacio.id} title={`Cochera ${espacio.numero}: ${espacio.estado === 'Disponible' ? 'disponible' : espacio.estado === 'Ocupado' ? 'ocupada' : 'fuera de servicio'} · ${espacio.tipoVehiculo}`}><span>{espacio.numero}</span><small>{espacio.tipoVehiculo === 'Camioneta' ? 'CAM' : espacio.tipoVehiculo === 'Moto' ? 'MOTO' : 'AUTO'}</small></div>)}</div>}
      <p className="map-caption">El mapa muestra el estado actual informado por el parking. La disponibilidad para una reserva se vuelve a verificar para el horario que elijas.</p>
      {playa.permiteReservas ? <button className="button button-green detail-reserve-button" onClick={onReserve}>{hayLugar ? 'Reservar una cochera' : 'Consultar otro horario'} <span>→</span></button> : <div className="no-reservations-note">Este estacionamiento no toma reservas desde la aplicación. Si necesitás consultar, comunicate al {playa.telefono}.</div>}
    </section>
    <div className="detail-columns">
      <section className="detail-section"><div className="detail-section-heading"><div><div className="eyebrow">TARIFAS VIGENTES</div><h2>Precios del estacionamiento</h2></div><span className="detail-section-icon">$</span></div>
        {loading ? <div className="state-card"><span className="loader"/>Cargando tarifas…</div> : tarifas.length === 0 ? <div className="state-card">El estacionamiento todavía no publicó sus tarifas.</div> : <div className="rate-list">{tarifas.map((tarifa) => <article className="rate-card" key={tarifa.id}><div className="rate-title"><span className="rate-vehicle">{tarifa.tipoVehiculo ?? 'Todos los vehículos'}</span><span className="rate-hours">{tarifa.horaInicio && tarifa.horaFin ? `${tarifa.horaInicio} – ${tarifa.horaFin}` : 'Horario general'}</span></div><div className="rate-description">{tarifa.descripcion}</div><div className="rate-prices"><span>Por hora <b>{dinero(tarifa.precioHora)}</b></span>{tarifa.precioFraccion15 !== null && <span>Fracción de 15 min <b>{dinero(tarifa.precioFraccion15)}</b></span>}</div></article>)}</div>}
        <p className="rate-note">El importe final depende del tiempo de estadía y de los tramos horarios. La tarifa vigente se aplica a cada tramo.</p>
      </section>
    </div>
    {playa.permiteReservas && <p className="booking-requirement">Para reservar necesitás tener una cuenta y un vehículo registrado. La disponibilidad se confirma para el horario que elijas.</p>}
  </main>;
}

function ReservationEntry({ reserva, busy, onCancel, onPay }: { reserva: Reserva; busy: boolean; onCancel: () => void; onPay: (result: 'Aprobado' | 'Rechazado') => void }) {
  const [confirmarCancelacion, setConfirmarCancelacion] = useState(false);
  const permiteCancelar = ['Pendiente', 'Confirmada'].includes(reserva.estado);
  return <article className="reservation-card">
    <div className="reservation-icon"><ParkingIcon /></div>
    <div className="reservation-info"><div className="reservation-topline"><h3>{reserva.vehiculo.modelo} · {reserva.vehiculo.patente}</h3><span className={`status status-${reserva.estado.toLowerCase()}`}>{reserva.estado}</span></div><p>Cochera {reserva.cochera.numero}</p><div className="reservation-dates"><span><CalendarIcon /> Ingreso: {fechaHora(reserva.ingreso)}</span><span><ClockIcon /> Salida: {fechaHora(reserva.salidaEstimada)}</span></div><div className="reservation-cost">Presupuesto estimado: <b>{dinero(reserva.montoEstimado)}</b> · Seña: <b>{dinero(reserva.montoSena)}</b>{reserva.vencePagoSena && reserva.estado === 'Pendiente' && <span className="hold-expiry"> · Pagar antes de {fechaHora(reserva.vencePagoSena)}</span>}</div>
      {(reserva.estado === 'Pendiente' || permiteCancelar) && <div className="reservation-actions">
        {reserva.estado === 'Pendiente' && Number(reserva.montoSena) > 0 && <><button className="button button-green button-small" disabled={busy} onClick={() => onPay('Aprobado')}>{busy ? 'Procesando…' : 'Simular pago de seña'}</button><button className="button button-outline button-small" disabled={busy} onClick={() => onPay('Rechazado')}>Simular rechazo</button></>}
        {permiteCancelar && (confirmarCancelacion ? <><span className="cancel-question">¿Cancelar? La seña no se devuelve.</span><button className="button button-danger button-small" disabled={busy} onClick={onCancel}>{busy ? 'Cancelando…' : 'Sí, cancelar'}</button><button className="button button-quiet button-small" onClick={() => setConfirmarCancelacion(false)}>Volver</button></> : <button className="button button-quiet button-small" onClick={() => setConfirmarCancelacion(true)}>Cancelar reserva</button>)}
      </div>}
    </div>
  </article>;
}

function EstadiaEntry({ estadia, busy, onPay, onExit }: { estadia: Estadia; busy: boolean; onPay: (result: 'Aprobado' | 'Rechazado') => void; onExit: () => void }) {
  const pagada = estadia.pagos.some((pago) => pago.estado === 'Aprobado');
  const puedePagar = estadia.estado === 'Finalizada' && !pagada;
  return <article className="reservation-card stay-card"><div className="reservation-icon"><CarIcon /></div><div className="reservation-info"><div className="reservation-topline"><h3>{estadia.patente ?? 'Vehículo'} · {estadia.cochera.playa.nombre}</h3><span className={`status ${pagada ? 'status-confirmada' : puedePagar ? 'status-pendiente' : 'status-utilizada'}`}>{pagada ? 'Pagada' : puedePagar ? 'Pago pendiente' : estadia.estado === 'Activa' ? 'Activa' : 'Finalizada'}</span></div><p>Cochera {estadia.cochera.numero} · {fechaHora(estadia.fechaIngreso)}{estadia.fechaSalida ? ` – ${fechaHora(estadia.fechaSalida)}` : ''}</p><div className="reservation-cost">Importe: <b>{dinero(estadia.montoTotal)}</b>{pagada && <span> · Pagada por {estadia.pagos.find((pago) => pago.estado === 'Aprobado')?.metodo}</span>}</div>{estadia.estado === 'Activa' && estadia.idVehiculo && <div className="reservation-actions"><button className="button button-outline button-small" disabled={busy} onClick={onExit}>{busy ? 'Procesando…' : 'Simular salida por cámara'}</button></div>}{puedePagar && <div className="reservation-actions"><button className="button button-green button-small" disabled={busy} onClick={() => onPay('Aprobado')}>{busy ? 'Procesando…' : 'Pagar digitalmente'}</button><button className="button button-outline button-small" disabled={busy} onClick={() => onPay('Rechazado')}>Simular rechazo</button></div>}</div></article>;
}

function NotificationEntry({ item, onRead, onOpenReservation }: { item: Notificacion; onRead: () => void; onOpenReservation: () => void }) {
  return <article className={`notification-card ${item.leida ? '' : 'notification-unread'}`}><span className="notification-mark"><BellIcon /></span><div className="notification-copy"><div className="notification-title-row"><h3>{item.titulo}</h3>{!item.leida && <span className="unread-chip">Nueva</span>}</div><p>{item.mensaje}</p><time>{fechaHora(item.fechaEnvio)}</time><div className="notification-actions">{item.reserva && <button className="link-button" onClick={onOpenReservation}>Ver mis reservas →</button>}{!item.leida && <button className="link-button" onClick={onRead}>Marcar como leída</button>}</div></div></article>;
}

function AuthModal({ mode, onClose, onSwitch, onSuccess }: { mode: Exclude<Modal, null>; onClose: () => void; onSwitch: (mode: Modal) => void; onSuccess: (session: Sesion) => void }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tipoCuenta, setTipoCuenta] = useState<'Cliente' | 'Empleado' | 'Dueno'>('Cliente');
  const registro = mode === 'registro';

  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setLoading(true);
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      if (registro) {
        const { confirmarContrasena: _confirmacion, ...payload } = data;
        if (data.contrasena !== _confirmacion) throw new Error('Las contraseñas no coinciden.');
        await api('/usuarios', { method: 'POST', body: JSON.stringify(payload) });
      }
      const response = await api<LoginResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ email: data.email, contrasena: data.contrasena, tipoCuenta: registro ? 'Cliente' : tipoCuenta }) });
      onSuccess({ accessToken: response.accessToken, perfil: response.perfil });
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo completar la operación.'); }
    finally { setLoading(false); }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <button className="modal-close" onClick={onClose} aria-label="Cerrar">×</button>
      <span className="modal-mark"><ParkingIcon /></span>
      <div className="eyebrow">SMART PARKING</div>
      <h2 id="auth-title">{registro ? 'Creá tu cuenta' : 'Qué bueno verte'}</h2>
      <p className="modal-intro">{registro ? 'Registrate para guardar tus vehículos y reservar.' : 'Ingresá para continuar con tus reservas.'}</p>
      <form onSubmit={(event) => void enviar(event)} className="auth-form">
        {registro && <div className="form-row"><Field label="Nombre" name="nombre" placeholder="Tu nombre" required maxLength={50} /><Field label="Apellido" name="apellido" placeholder="Tu apellido" required maxLength={50} /></div>}
        {registro && <Field label="DNI" name="dni" placeholder="Solo números" required inputMode="numeric" pattern="\d{7,10}" maxLength={10} />}
        <Field label="Correo electrónico" name="email" type="email" placeholder="vos@correo.com" required autoComplete="email" />
        {registro && <Field label="Teléfono" name="telefono" type="tel" placeholder="+54 342..." required />}
        {registro && <Field label="Ciudad" name="ciudad" placeholder="Santa Fe" required maxLength={40} />}
        {!registro && <label className="field"><span>Ingresás como</span><select value={tipoCuenta} onChange={(event) => setTipoCuenta(event.target.value as typeof tipoCuenta)}><option value="Cliente">Cliente</option><option value="Empleado">Empleado</option><option value="Dueno">Dueño del parking</option></select></label>}
        <Field label="Contraseña" name="contrasena" type="password" placeholder={registro ? 'Mínimo 12 caracteres' : 'Tu contraseña'} required minLength={registro ? 12 : 1} maxLength={72} autoComplete={registro ? 'new-password' : 'current-password'} />
        {registro && <Field label="Repetí la contraseña" name="confirmarContrasena" type="password" placeholder="Volvé a escribirla" required minLength={12} maxLength={72} />}
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="button button-green submit-button" disabled={loading}>{loading ? 'Un momento…' : registro ? 'Crear mi cuenta' : 'Iniciar sesión'} <span>→</span></button>
      </form>
      <p className="auth-switch">{registro ? '¿Ya tenés cuenta?' : '¿Todavía no tenés cuenta?'} <button onClick={() => { setError(''); onSwitch(registro ? 'login' : 'registro'); }}>{registro ? 'Iniciá sesión' : 'Registrate'}</button></p>
    </section>
  </div>;
}

type CocheraDisponible = { id: number; numero: string; tipoVehiculo: string; ubicacion: string };
type CocheraMapaReserva = CocheraDisponible & { estado: 'Disponible' | 'Ocupado' | 'FueraDeServicio' };
type Cotizacion = { cochera: { id: number; numero: string }; ingreso: string; salidaEstimada: string; montoEstimado: string; porcentajeSena: string | null; montoSena: string };
type MetodoReserva = 'MercadoPago' | 'Credito' | 'Debito' | 'Efectivo';

function ReservationModal({ playa, session, vehiculos, onClose, onVehicleCreated, onComplete }: {
  playa: Playa;
  session: Sesion;
  vehiculos: Vehiculo[];
  onClose: () => void;
  onVehicleCreated: (vehicle: Vehiculo) => void;
  onComplete: (reservation: Reserva) => void;
}) {
  const initialStart = new Date();
  initialStart.setHours(initialStart.getHours() + 1, 0, 0, 0);
  const [ingreso, setIngreso] = useState(toLocalDateTime(initialStart));
  const [salida, setSalida] = useState(toLocalDateTime(new Date(initialStart.getTime() + 2 * 60 * 60_000)));
  const [vehiculoId, setVehiculoId] = useState(vehiculos[0]?.id ?? 0);
  const [mapa, setMapa] = useState<CocheraMapaReserva[]>([]);
  const [cocheras, setCocheras] = useState<CocheraDisponible[]>([]);
  const [cocheraSeleccionada, setCocheraSeleccionada] = useState<CocheraDisponible | null>(null);
  const [cotizacion, setCotizacion] = useState<Cotizacion | null>(null);
  const [reserva, setReserva] = useState<Reserva | null>(null);
  const [metodo, setMetodo] = useState<MetodoReserva | ''>('');
  const [buscando, setBuscando] = useState(false);
  const [actualizarMapa, setActualizarMapa] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [agregarVehiculo, setAgregarVehiculo] = useState(vehiculos.length === 0);
  const [crearVehiculo, setCrearVehiculo] = useState(false);
  const intervaloValido = Boolean(ingreso && salida && new Date(salida) > new Date(ingreso));

  useEffect(() => {
    const vehicle = vehiculos.find((item) => item.id === vehiculoId);
    setError('');
    if (!vehicle || !intervaloValido) {
      setMapa([]); setCocheras([]); setBuscando(false); return;
    }
    let activa = true;
    setBuscando(true);
    const params = new URLSearchParams({
      ingreso: new Date(ingreso).toISOString(),
      salidaEstimada: new Date(salida).toISOString(),
      tipoVehiculo: vehicle.tipo,
    });
    Promise.all([
      api<CocheraMapaReserva[]>(`/playas/${playa.id}/cocheras/mapa`),
      api<CocheraDisponible[]>(`/playas/${playa.id}/cocheras/disponibles-reserva?${params}`),
    ]).then(([espacios, espaciosParaHorario]) => {
      if (!activa) return;
      setMapa(espacios); setCocheras(espaciosParaHorario);
    }).catch((cause: unknown) => {
      if (activa) { setMapa([]); setCocheras([]); setError(cause instanceof Error ? cause.message : 'No se pudo consultar el mapa.'); }
    }).finally(() => { if (activa) setBuscando(false); });
    return () => { activa = false; };
  }, [playa.id, vehiculoId, ingreso, salida, vehiculos, intervaloValido, actualizarMapa]);

  async function cotizar(cochera: CocheraDisponible) {
    setError(''); setOcupado(true); setCocheraSeleccionada(cochera); setCotizacion(null);
    try {
      const nueva = await api<Cotizacion>('/reservas/presupuesto', { method: 'POST', body: JSON.stringify({ vehiculoId, cocheraId: cochera.id, ingreso: new Date(ingreso).toISOString(), salidaEstimada: new Date(salida).toISOString() }) }, session.accessToken);
      setCotizacion(nueva);
    } catch (cause) {
      setCocheras((current) => current.filter((item) => item.id !== cochera.id));
      setCocheraSeleccionada(null);
      setError(cause instanceof Error ? cause.message : 'No se pudo calcular el presupuesto.');
    }
    finally { setOcupado(false); }
  }

  async function confirmarReserva() {
    if (!cotizacion) return;
    setError(''); setOcupado(true);
    try {
      const nueva = await api<Reserva>('/reservas', { method: 'POST', body: JSON.stringify({ vehiculoId, cocheraId: cotizacion.cochera.id, ingreso: cotizacion.ingreso, salidaEstimada: cotizacion.salidaEstimada }) }, session.accessToken);
      if (nueva.estado === 'Confirmada') onComplete(nueva);
      else setReserva(nueva);
    } catch (cause) {
      setCocheraSeleccionada(null); setCotizacion(null); setActualizarMapa((value) => value + 1);
      setError(cause instanceof Error ? cause.message : 'No se pudo crear la reserva.');
    }
    finally { setOcupado(false); }
  }

  async function pagarSena(resultado: 'Aprobado' | 'Rechazado') {
    if (!reserva) return;
    if (!metodo) { setError('Elegí un medio de pago para continuar.'); return; }
    setError(''); setOcupado(true);
    try {
      const response = await api<{ reserva: Reserva }>(`/reservas/${reserva.id}/pago-sena`, { method: 'POST', body: JSON.stringify({ resultado, metodo }) }, session.accessToken);
      if (response.reserva.estado === 'Confirmada') onComplete(response.reserva);
      else { setReserva(response.reserva); if (resultado === 'Rechazado') setError('El pago simulado fue rechazado. Podés volver a intentarlo antes de que venza el plazo.'); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo procesar el pago.'); }
    finally { setOcupado(false); }
  }

  async function guardarVehiculo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setCrearVehiculo(true);
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const nuevo = await api<Vehiculo>('/vehiculos', { method: 'POST', body: JSON.stringify(data) }, session.accessToken);
      onVehicleCreated(nuevo); setVehiculoId(nuevo.id); setAgregarVehiculo(false); setMapa([]); setCocheras([]); setCocheraSeleccionada(null); setCotizacion(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo registrar el vehículo.'); }
    finally { setCrearVehiculo(false); }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !ocupado) onClose(); }}>
    <section className="auth-modal reservation-modal booking-modal" role="dialog" aria-modal="true" aria-labelledby="reservation-title">
      <button className="modal-close" onClick={onClose} aria-label="Cerrar">×</button>
      <div className="booking-screen-heading"><span className="eyebrow">{reserva ? 'PAGO DE RESERVA' : 'RESERVÁ TU LUGAR'}</span><h2 id="reservation-title">{reserva ? 'Pagar seña' : 'Reservar espacio'}</h2><p>{reserva ? 'Elegí un medio de pago para confirmar tu cochera.' : `${playa.nombre} · ${playa.direccion}`}</p></div>
      <div className="booking-steps" aria-label={reserva ? 'Paso 3 de 3' : 'Paso 2 de 3'}><span className="booking-step done">✓</span><i className="done" /><span className={`booking-step ${reserva ? 'done' : 'current'}`}>{reserva ? '✓' : '2'}</span><i className={reserva ? 'done' : ''} /><span className={`booking-step ${reserva ? 'current' : ''}`}>3</span></div>
      {reserva ? <div className="deposit-checkout"><div className="deposit-summary"><small>Seña de cochera {reserva.cochera.numero}</small><strong>{dinero(reserva.montoSena)}</strong><span>{reserva.vehiculo.modelo} · {reserva.vehiculo.patente}</span><span>{fechaHora(reserva.ingreso)} a {fechaHora(reserva.salidaEstimada)}</span><span>{playa.nombre}</span><small className="deposit-deadline">Tenés 10 minutos para completar el pago.</small></div><h3>Elegí un medio de pago</h3><div className="payment-methods">{([
        ['MercadoPago', 'MP', 'Mercado Pago', 'Billetera virtual'], ['Credito', '▤', 'Tarjeta de crédito', 'Visa, Mastercard'], ['Debito', '▣', 'Tarjeta de débito', 'Débito bancario'], ['Efectivo', '$', 'Pagar en efectivo', 'Abonás en playa con el empleado'],
      ] as const).map(([value, icon, title, description]) => <button type="button" key={value} className={`payment-method ${metodo === value ? 'selected' : ''}`} onClick={() => { setMetodo(value); setError(''); }}><span className={`payment-method-icon method-${value.toLowerCase()}`}>{icon}</span><span className="payment-method-copy"><b>{title}</b><small>{description}</small></span><span className="payment-radio" /></button>)}</div><p className="payment-simulation-note">Pasarela de pago de demostración. No se realizará un cobro real.</p><button className="button button-green submit-button checkout-next" disabled={ocupado || !metodo} onClick={() => void pagarSena('Aprobado')}>{ocupado ? 'Procesando pago…' : 'Siguiente'} <span>→</span></button><button className="link-button" disabled={ocupado} onClick={() => void pagarSena('Rechazado')}>Simular pago rechazado</button></div> : <>
        {vehiculos.length > 0 && !agregarVehiculo && <div className="booking-selection">
          <label className="field"><span>Seleccionar vehículo</span><select value={vehiculoId} onChange={(event) => { setVehiculoId(Number(event.target.value)); setCocheraSeleccionada(null); setCotizacion(null); setError(''); }} required>{vehiculos.map((vehicle) => <option value={vehicle.id} key={vehicle.id}>{vehicle.patente} — {vehicle.modelo} ({vehicle.tipo})</option>)}</select></label>
          <div className="booking-map-heading"><div><div className="eyebrow">SELECCIONÁ ESPACIO</div><b>Mapa de disponibilidad</b></div><span>{buscando ? 'Actualizando…' : `${cocheras.length} libres para este horario`}</span></div>
          <div className="booking-map-legend"><span><i className="booking-free"/>Disponible</span><span><i className="booking-reserved"/>Reservado</span><span><i className="booking-occupied"/>Ocupado</span><span><i className="booking-out"/>Fuera de servicio</span></div>
          {mapa.length > 0 ? <div className="booking-space-map">{[...mapa].sort((a, b) => a.numero.localeCompare(b.numero, 'es', { numeric: true })).map((space) => { const freeForInterval = space.estado === 'Disponible' && cocheras.some((item) => item.id === space.id); const statusClass = space.estado === 'Ocupado' ? 'occupied' : space.estado === 'FueraDeServicio' ? 'out' : freeForInterval ? 'free' : 'reserved'; return <button type="button" key={space.id} className={`booking-space-cell ${statusClass} ${cocheraSeleccionada?.id === space.id ? 'selected' : ''}`} disabled={!freeForInterval || buscando || ocupado} onClick={() => { const available = cocheras.find((item) => item.id === space.id); if (available) void cotizar(available); }} aria-label={`Cochera ${space.numero}: ${statusClass === 'free' ? 'disponible' : statusClass === 'reserved' ? 'reservada en este horario' : statusClass === 'occupied' ? 'ocupada' : 'fuera de servicio'}`}><span>{space.numero}</span></button>; })}</div> : <div className="booking-map-empty">{buscando ? 'Cargando el mapa…' : !intervaloValido ? 'La salida estimada debe ser posterior al ingreso.' : vehiculos.length ? 'No hay cocheras configuradas para este parking.' : 'Agregá un vehículo para consultar el mapa.'}</div>}
          <p className="booking-selected-space">Espacio seleccionado: <b>{cocheraSeleccionada ? cocheraSeleccionada.numero : 'ninguno'}</b>{ocupado && !cotizacion ? ' · calculando importe…' : ''}</p>
          <div className="booking-datetime-grid"><label className="field"><span>Fecha</span><input type="date" value={ingreso.slice(0, 10)} min={toLocalDateTime(new Date()).slice(0, 10)} onChange={(event) => { const updated = `${event.target.value}T${ingreso.slice(11, 16)}`; setIngreso(updated); setSalida(`${event.target.value}T${salida.slice(11, 16)}`); setCocheraSeleccionada(null); setCotizacion(null); }} required /></label><label className="field"><span>Hora de ingreso</span><input type="time" value={ingreso.slice(11, 16)} onChange={(event) => { setIngreso(`${ingreso.slice(0, 10)}T${event.target.value}`); setCocheraSeleccionada(null); setCotizacion(null); }} required /></label><label className="field"><span>Salida estimada</span><input type="datetime-local" value={salida} min={ingreso} onChange={(event) => { setSalida(event.target.value); setCocheraSeleccionada(null); setCotizacion(null); }} required /></label></div>
          <div className="booking-price-summary"><div><span>Importe estimado</span><b>{cotizacion ? dinero(cotizacion.montoEstimado) : '—'}</b></div><div><span>Seña a pagar ahora</span><b>{cotizacion ? dinero(cotizacion.montoSena) : '—'}</b></div></div>
          {cocheraSeleccionada && cotizacion && <p className="booking-recheck-note">El parking volverá a validar el espacio al confirmar. La reserva queda pendiente hasta acreditar la seña.</p>}
          {cocheras.length === 0 && !buscando && <div className="no-spaces">No hay cocheras libres para el vehículo y horario elegidos. Probá con otra fecha u hora.</div>}
          <button className="button button-green submit-button checkout-next" disabled={ocupado || buscando || !cocheraSeleccionada || !cotizacion} onClick={() => void confirmarReserva()}>{ocupado ? 'Creando reserva…' : Number(cotizacion?.montoSena ?? 0) === 0 ? 'Confirmar reserva' : 'Continuar al pago de seña'} <span>→</span></button>
          <button type="button" className="link-button" onClick={() => setAgregarVehiculo(true)}>+ Agregar otro vehículo</button>
        </div>}
        {(agregarVehiculo || vehiculos.length === 0) && <form className="auth-form" onSubmit={(event) => void guardarVehiculo(event)}>
          <label className="field"><span>Patente</span><input name="patente" placeholder="ABC123" pattern="[A-Za-z0-9- ]{6,12}" maxLength={12} required /></label>
          <div className="form-row"><label className="field"><span>Modelo</span><input name="modelo" placeholder="Ej. Corolla" maxLength={20} required /></label><label className="field"><span>Tipo</span><select name="tipo"><option>Auto</option><option>Moto</option><option>Camioneta</option></select></label></div>
          <button className="button button-green submit-button" disabled={crearVehiculo}>{crearVehiculo ? 'Guardando…' : 'Guardar vehículo'} <span>→</span></button>
          {vehiculos.length > 0 && <button type="button" className="link-button" onClick={() => setAgregarVehiculo(false)}>Volver a mis vehículos</button>}
        </form>}
      </>}
      {error && <div className="form-error reservation-error" role="alert">{error}</div>}
    </section>
  </div>;
}

function toLocalDateTime(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

type CocheraOperativa = { id: number; numero: string; tipoVehiculo: string; estado: 'Disponible' | 'Ocupado' | 'FueraDeServicio'; ubicacion: string };
type PendienteCamara = { id: number; fechaIngreso: string; patente: string | null; confianzaPatente: string | null; identificadorCamara: string | null; cochera: { id: number; numero: string; ubicacion: string } };
type PlayasAutorizadasResponse = Playa[];
type ResultadoEgreso = { id: number; idUsuario: number | null; montoTotal: string | null; patente: string | null; cochera: { numero: string } };

function OperationsDashboard({ session }: { session: Sesion }) {
  const [vista, setVista] = useState<'resumen' | 'cocheras' | 'camaras' | 'reservas'>('resumen');
  const [playas, setPlayas] = useState<Playa[]>([]);
  const [playaId, setPlayaId] = useState(0);
  const [cocheras, setCocheras] = useState<CocheraOperativa[]>([]);
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [pendientes, setPendientes] = useState<PendienteCamara[]>([]);
  const [egreso, setEgreso] = useState<ResultadoEgreso | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [actualizacion, setActualizacion] = useState(0);
  const [procesando, setProcesando] = useState(false);

  useEffect(() => {
    let activa = true;
    api<PlayasAutorizadasResponse>('/playas', {}, session.accessToken).then((items) => {
      if (!activa) return;
      setPlayas(items);
      setPlayaId((selected) => items.some((item) => item.id === selected) ? selected : (items[0]?.id ?? 0));
    }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'No se pudieron cargar tus playas.'))
      .finally(() => { if (activa) setLoading(false); });
    return () => { activa = false; };
  }, [session.accessToken]);

  useEffect(() => {
    if (!playaId) return;
    let activa = true;
    setLoading(true); setError('');
    Promise.all([
      api<{ data: CocheraOperativa[] }>(`/playas/${playaId}/cocheras?limite=100`, {}, session.accessToken),
      api<Reserva[]>(`/playas/${playaId}/reservas`, {}, session.accessToken),
      api<PendienteCamara[]>(`/playas/${playaId}/camaras/ingresos-pendientes-confirmacion`, {}, session.accessToken),
    ]).then(([espacios, reservasPlaya, pendientesPlaya]) => {
      if (!activa) return;
      setCocheras(espacios.data); setReservas(reservasPlaya); setPendientes(pendientesPlaya);
    }).catch((cause: unknown) => {
      if (activa) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los datos de operación.');
    }).finally(() => { if (activa) setLoading(false); });
    return () => { activa = false; };
  }, [playaId, session.accessToken, actualizacion]);

  async function simularIngreso(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setProcesando(true); setError(''); setMensaje('');
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    const patente = String(data.patente ?? '').trim();
    const payload = {
      cocheraId: Number(data.cocheraId),
      confianza: Number(data.confianza),
      identificadorCamara: data.identificadorCamara,
      ...(patente ? { patente } : {}),
    };
    try {
      const respuesta = await api<{ mensaje: string; requiereRevision: boolean; advertenciaVerificacionFisica: string }>(`/playas/${playaId}/camaras/simular-ingreso`, { method: 'POST', body: JSON.stringify(payload) }, session.accessToken);
      setMensaje(`${respuesta.mensaje}. ${respuesta.advertenciaVerificacionFisica}`);
      setActualizacion((value) => value + 1);
      form.reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo registrar la detección.'); }
    finally { setProcesando(false); }
  }

  async function confirmarPendiente(event: FormEvent<HTMLFormElement>, estadiaId: number) {
    event.preventDefault(); setProcesando(true); setError(''); setMensaje('');
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    if (data.verificacion !== 'on') { setError('Verificá físicamente la cochera antes de confirmar el ingreso.'); setProcesando(false); return; }
    try {
      await api(`/playas/${playaId}/camaras/estadias/${estadiaId}/confirmar-ingreso`, { method: 'PATCH', body: JSON.stringify({ patenteConfirmada: data.patenteConfirmada }) }, session.accessToken);
      setMensaje('Ingreso revisado y confirmado.'); setActualizacion((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo confirmar el ingreso.'); }
    finally { setProcesando(false); }
  }

  async function simularEgreso(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setProcesando(true); setError(''); setMensaje(''); setEgreso(null);
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      const result = await api<{ mensaje: string; estadia: ResultadoEgreso }>(`/playas/${playaId}/camaras/simular-egreso`, { method: 'POST', body: JSON.stringify({ cocheraId: Number(data.cocheraId), patente: data.patente, confianza: Number(data.confianza), identificadorCamara: data.identificadorCamara }) }, session.accessToken);
      setEgreso(result.estadia); setMensaje(`${result.mensaje}. Importe: ${dinero(result.estadia.montoTotal)}.`); setActualizacion((value) => value + 1); form.reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo registrar la salida.'); }
    finally { setProcesando(false); }
  }

  async function confirmarPagoEfectivo() {
    if (!egreso || egreso.idUsuario !== null) return;
    setProcesando(true); setError('');
    try {
      await api(`/playas/${playaId}/estadias/${egreso.id}/pago-efectivo`, { method: 'POST' }, session.accessToken);
      setMensaje('Pago en efectivo registrado.'); setEgreso(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo registrar el pago en efectivo.'); }
    finally { setProcesando(false); }
  }

  const seleccionada = playas.find((item) => item.id === playaId);
  const disponibles = cocheras.filter((item) => item.estado === 'Disponible').length;
  const ocupadas = cocheras.filter((item) => item.estado === 'Ocupado').length;

  return <main className="operations-main">
    <div className="account-heading operations-heading"><div><div className="eyebrow">{session.perfil.tipoCuenta === 'Dueno' ? 'ADMINISTRACIÓN' : 'OPERACIÓN DIARIA'}</div><h1>{session.perfil.tipoCuenta === 'Dueno' ? 'Gestión del parking' : 'Panel del empleado'}</h1><p>{session.perfil.tipoCuenta === 'Dueno' ? 'Elegí un área para consultar y administrar la operación.' : 'Elegí un área para realizar las tareas del turno.'}</p></div>{playas.length > 1 && <label className="parking-picker"><span>Playa</span><select value={playaId} onChange={(event) => setPlayaId(Number(event.target.value))}>{playas.map((playa) => <option key={playa.id} value={playa.id}>{playa.nombre}</option>)}</select></label>}</div>
    <aside className="physical-warning" role="note"><span className="warning-symbol">!</span><span><b>Verificá siempre la ocupación en persona.</b><small>La cámara puede equivocarse. Aunque el ingreso quede confirmado automáticamente, revisá físicamente que el vehículo haya ocupado la cochera indicada.</small></span></aside>
    <nav className="operations-nav" aria-label="Secciones del parking">{([
      ['resumen', 'Resumen', ''], ['cocheras', 'Cocheras', ''], ['camaras', 'Cámaras', pendientes.length ? String(pendientes.length) : ''], ['reservas', 'Reservas', reservas.filter((item) => ['Pendiente', 'Confirmada'].includes(item.estado)).length ? String(reservas.filter((item) => ['Pendiente', 'Confirmada'].includes(item.estado)).length) : ''],
    ] as const).map(([key, label, badge]) => <button key={key} className={vista === key ? 'operations-nav-item active' : 'operations-nav-item'} onClick={() => setVista(key)}>{label}{badge && <span>{badge}</span>}</button>)}</nav>
    {mensaje && <div className="operation-notice" role="status">{mensaje}<button onClick={() => setMensaje('')} aria-label="Cerrar aviso">×</button></div>}
    {error && <div className="operation-error" role="alert">{error}<button onClick={() => setError('')} aria-label="Cerrar error">×</button></div>}
    {loading && <div className="state-card"><span className="loader" />Cargando el estado del parking…</div>}
    {!loading && !error && !playas.length && <div className="state-card">Todavía no tenés una playa asignada a esta cuenta.</div>}
    {!loading && seleccionada && <>
      {vista === 'resumen' && <div className="operations-kpis"><article><span className="kpi-icon available-icon"><CarIcon /></span><span><small>Disponibles</small><b>{disponibles}</b></span></article><article><span className="kpi-icon occupied-icon"><CarIcon /></span><span><small>Ocupadas</small><b>{ocupadas}</b></span></article><article><span className="kpi-icon review-icon">!</span><span><small>Revisión manual</small><b>{pendientes.length}</b></span></article><article><span className="kpi-icon reserve-icon"><CalendarIcon /></span><span><small>Reservas activas</small><b>{reservas.filter((item) => ['Pendiente', 'Confirmada'].includes(item.estado)).length}</b></span></article></div>}
      {(vista === 'resumen' || vista === 'cocheras') && <section className="operations-section"><div className="section-heading"><div><div className="eyebrow">ESTADO DE COCHERAS</div><h2>{seleccionada.nombre}</h2><p>{seleccionada.direccion} · {cocheras.length} cocheras registradas</p></div><button className="button button-outline button-small" onClick={() => setActualizacion((value) => value + 1)}>Actualizar</button></div>
        <div className="space-grid">{cocheras.map((cochera) => <article className={`space-tile space-${cochera.estado.toLowerCase()}`} key={cochera.id}><span className="space-tile-number">{cochera.numero}</span><span className="space-tile-type">{cochera.tipoVehiculo}</span><span className="space-tile-location">{cochera.ubicacion}</span><span className="space-tile-state"><i />{cochera.estado === 'Ocupado' ? 'Ocupada' : cochera.estado === 'Disponible' ? 'Disponible' : 'Fuera de servicio'}</span></article>)}</div>
      </section>}
      {vista === 'camaras' && <div className="operations-columns">
        <section className="operations-card"><div className="operations-card-heading"><span className="operations-card-icon"><CameraIcon /></span><span><h2>Simular detección de cámara</h2><p>Probá un ingreso como si la cámara leyera la cochera.</p></span></div><form className="operations-form" onSubmit={(event) => void simularIngreso(event)}><label className="field"><span>Cochera detectada</span><select name="cocheraId" required defaultValue=""><option value="" disabled>Seleccioná una disponible</option>{cocheras.filter((item) => item.estado === 'Disponible').map((item) => <option key={item.id} value={item.id}>{item.numero} · {item.tipoVehiculo} · {item.ubicacion}</option>)}</select></label><div className="form-row"><label className="field"><span>Patente leída (opcional)</span><input name="patente" placeholder="ABC123" maxLength={15} pattern="[A-Za-z0-9 -]{6,15}" /></label><label className="field"><span>Confianza · 0 a 1</span><input name="confianza" type="number" min="0" max="1" step="0.01" defaultValue="0.95" required /></label></div><label className="field"><span>Identificador de cámara</span><input name="identificadorCamara" defaultValue="CAM-SIMULADA-01" maxLength={40} required /></label><button className="button button-green submit-button" disabled={procesando || disponibles === 0}>{procesando ? 'Registrando…' : 'Registrar ingreso simulado'} <span>→</span></button><p className="form-hint">Con una lectura confiable (80 % o más), el ingreso se confirma automáticamente. Si no, aparecerá en revisión manual y la cochera seguirá ocupada.</p></form></section>
        <section className="operations-card pending-card"><div className="operations-card-heading"><span className="operations-card-icon pending-icon">!</span><span><h2>Ingresos para revisar</h2><p>Confirmá solo después de chequear la cochera.</p></span><span className="pending-count">{pendientes.length}</span></div>{pendientes.length === 0 ? <div className="pending-empty">No hay ingresos pendientes de revisión.</div> : <div className="pending-list">{pendientes.map((item) => <form className="pending-item" key={item.id} onSubmit={(event) => void confirmarPendiente(event, item.id)}><div className="pending-item-top"><b>Cochera {item.cochera.numero}</b><time>{fechaHora(item.fechaIngreso)}</time></div><p>{item.patente ? `Lectura: ${item.patente}` : 'La cámara no detectó una patente'} · Confianza {item.confianzaPatente ?? '—'}</p><label className="field"><span>Patente confirmada visualmente</span><input name="patenteConfirmada" defaultValue={item.patente ?? ''} pattern="[A-Za-z0-9]{6,9}" maxLength={9} required placeholder="ABC123" /></label><label className="physical-check"><input type="checkbox" name="verificacion" required /><span>Verifiqué físicamente que el vehículo ocupa esta cochera.</span></label><button className="button button-dark submit-button" disabled={procesando}>{procesando ? 'Confirmando…' : 'Confirmar ingreso revisado'}</button></form>)}</div>}</section>
        <section className="operations-card"><div className="operations-card-heading"><span className="operations-card-icon"><CarIcon /></span><span><h2>Registrar una salida</h2><p>La cámara calcula el importe y libera la cochera.</p></span></div><form className="operations-form" onSubmit={(event) => void simularEgreso(event)}><label className="field"><span>Cochera con estadía activa</span><select name="cocheraId" required defaultValue=""><option value="" disabled>Seleccioná una cochera ocupada</option>{cocheras.filter((item) => item.estado === 'Ocupado').map((item) => <option key={item.id} value={item.id}>{item.numero} · {item.tipoVehiculo}</option>)}</select></label><div className="form-row"><label className="field"><span>Patente leída</span><input name="patente" placeholder="ABC123" pattern="[A-Za-z0-9 -]{6,15}" maxLength={15} required /></label><label className="field"><span>Confianza · 0 a 1</span><input name="confianza" type="number" min="0" max="1" step="0.01" defaultValue="0.95" required /></label></div><label className="field"><span>Identificador de cámara</span><input name="identificadorCamara" defaultValue="CAM-SIMULADA-01" maxLength={40} required /></label><button className="button button-green submit-button" disabled={procesando || ocupadas === 0}>{procesando ? 'Procesando…' : 'Registrar egreso simulado'} <span>→</span></button></form>
          {egreso && <div className="exit-payment"><b>Estadía finalizada · Cochera {egreso.cochera.numero}</b><span>{egreso.patente ?? 'Sin patente'} · {dinero(egreso.montoTotal)}</span>{egreso.idUsuario === null ? <><small>Si recibiste el efectivo, registrá el pago para cerrar la operación.</small><button className="button button-dark button-small" disabled={procesando} onClick={() => void confirmarPagoEfectivo()}>{procesando ? 'Registrando…' : 'Confirmar efectivo recibido'}</button></> : <small>El cliente ya puede completar el pago digital desde su aplicación.</small>}</div>}
        </section>
      </div>}
      {vista === 'reservas' && <section className="operations-section reservations-ops"><div className="section-heading"><div><div className="eyebrow">AGENDA</div><h2>Reservas de {seleccionada.nombre}</h2><p>Revisá los horarios y vehículos asociados a cada reserva.</p></div><button className="button button-outline button-small" onClick={() => setActualizacion((value) => value + 1)}>Actualizar</button></div>{reservas.length === 0 ? <div className="pending-empty">No hay reservas registradas.</div> : <div className="ops-reservation-list">{reservas.map((reserva) => <article className="ops-reservation-row" key={reserva.id}><span className={`status status-${reserva.estado.toLowerCase()}`}>{reserva.estado}</span><b>Cochera {reserva.cochera.numero}</b><span>{fechaHora(reserva.ingreso)}</span><span>{reserva.vehiculo.patente}</span></article>)}</div>}</section>}
    </>}
  </main>;
}

function CameraIcon() { return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3v11H4V8Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><circle cx="12" cy="13" r="3.3" stroke="currentColor" strokeWidth="1.7"/></svg>; }
function BellIcon() { return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>; }
function UserIcon() { return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.7"/><path d="M4 21a8 8 0 0 1 16 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>; }

function Field(props: { label: string; name: string; type?: string; placeholder?: string; required?: boolean; maxLength?: number; minLength?: number; autoComplete?: string; inputMode?: 'numeric' | 'text' | 'tel' | 'email'; pattern?: string }) {
  return <label className="field"><span>{props.label}</span><input name={props.name} type={props.type ?? 'text'} placeholder={props.placeholder} required={props.required} maxLength={props.maxLength} minLength={props.minLength} autoComplete={props.autoComplete} inputMode={props.inputMode} pattern={props.pattern} /></label>;
}

function Footer() { return <footer className="footer"><a className="brand" href="#inicio"><span className="brand-mark"><ParkingIcon /></span><span>smart<span className="brand-light">parking</span></span></a><span>Encontrá tu lugar. Disfrutá el camino.</span><small>© 2026 Smart Parking</small></footer>; }

function ParkingIcon() { return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 20V4h6.5a5 5 0 0 1 0 10H7" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M4 20h16" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"/></svg>; }
function SearchIcon() { return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="1.8"/><path d="m16 16 4.2 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>; }
function PinIcon() { return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" stroke="currentColor" strokeWidth="1.7"/><circle cx="12" cy="10" r="2.3" stroke="currentColor" strokeWidth="1.7"/></svg>; }
function ClockIcon() { return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7"/><path d="M12 7v5l3.5 2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>; }
function CarIcon() { return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 11 1.6-4.2A2 2 0 0 1 8.5 5.5h7a2 2 0 0 1 1.9 1.3L19 11m-15 0h16v6H4v-6Zm3 6v2m10-2v2M7 14h.01M17 14h.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>; }
function CalendarIcon() { return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="2" stroke="currentColor" strokeWidth="1.7"/><path d="M7.5 3v4M16.5 3v4M3.5 10h17" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>; }

export default App;
