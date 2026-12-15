import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type CSSProperties } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Download, FileUp, Plus, Printer, UsersRound, X, Pencil, Trash2, ArrowLeftRight, CalendarCheck2 } from 'lucide-react';
import {
  biweeklyBalanceThrough,
  biweeklyPeriodLabel,
  DEFAULT_EXPECTED_DAILY_MINUTES,
  EMPTY_STORE,
  hoursText,
  isValidTime,
  normalizeStore,
  timeInAmPm,
  workedMinutes,
  type Absence,
  type PayMode,
  type Person,
  type Shift,
  type Store,
} from '@/lib/work-hours';

type ModalState = { kind: 'shift'; shift?: Shift; date?: string } | { kind: 'person'; person?: Person } | { kind: 'absence'; absence?: Absence; date: string } | { kind: 'delete-person'; person: Person } | { kind: 'delete-shift'; shift: Shift } | { kind: 'delete-absence'; absence: Absence } | { kind: 'import-confirm'; payload: Store; fileName: string } | null;

const STORAGE_KEY = 'horas-laborales-v1';
const COLORS = ['#d76547', '#4f8975', '#d4a63e', '#8b71a8', '#4e85a2', '#cb7485', '#758c4b', '#d58448'];
const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const makeId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const fromISO = (value: string) => { const [y, m, d] = value.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const niceDate = (value: string, options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) => fromISO(value).toLocaleDateString('es-ES', options);
const monthLabel = (date: Date) => date.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
const uidStyle = (color: string): CSSProperties => ({ '--person-color': color } as CSSProperties);

function App() {
  const [store, setStore] = useState<Store>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return EMPTY_STORE;
      const parsed = JSON.parse(saved) as unknown;
      return normalizeStore(parsed) || EMPTY_STORE;
    } catch { return EMPTY_STORE; }
  });
  const [view, setView] = useState<'calendar' | 'summary'>('calendar');
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(localDate(new Date()));
  const [modal, setModal] = useState<ModalState>(null);
  const [toast, setToast] = useState('');
  const [filterPerson, setFilterPerson] = useState('all');
  const [rangeStart, setRangeStart] = useState(() => localDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [rangeEnd, setRangeEnd] = useState(() => localDate(new Date()));
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); }, [store]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const calendarDays = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    return Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - offset + i));
  }, [month]);
  const personById = useMemo(() => new Map(store.people.map(person => [person.id, person])), [store.people]);
  const monthShifts = useMemo(() => store.shifts.filter(s => s.date.startsWith(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`)), [store.shifts, month]);
  const monthAbsences = useMemo(() => store.absences.filter(a => a.date.startsWith(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`)), [store.absences, month]);
  const selectedShifts = useMemo(() => store.shifts.filter(s => s.date === selectedDate).sort((a, b) => a.startTime.localeCompare(b.startTime)), [store.shifts, selectedDate]);
  const selectedAbsences = useMemo(() => store.absences.filter(a => a.date === selectedDate), [store.absences, selectedDate]);
  const biweeklyPeople = store.people.filter(person => person.payMode === 'biweekly');
  const monthPersonMinutes = (personId: string) => monthShifts.filter(s => s.personId === personId).reduce((sum, s) => sum + workedMinutes(s), 0);
  const reportShifts = useMemo(() => store.shifts.filter(s => s.date >= rangeStart && s.date <= rangeEnd && (filterPerson === 'all' || s.personId === filterPerson)).sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)), [store.shifts, rangeStart, rangeEnd, filterPerson]);
  const reportAbsences = useMemo(() => store.absences.filter(a => a.date >= rangeStart && a.date <= rangeEnd && (filterPerson === 'all' || a.personId === filterPerson)).sort((a, b) => a.date.localeCompare(b.date)), [store.absences, rangeStart, rangeEnd, filterPerson]);
  const reportMinutes = reportShifts.reduce((sum, shift) => sum + workedMinutes(shift), 0);
  const reportPeople = store.people.filter(p => filterPerson === 'all' || p.id === filterPerson).map(person => {
    const shifts = reportShifts.filter(s => s.personId === person.id);
    const absences = reportAbsences.filter(a => a.personId === person.id);
    return {
      person,
      shifts,
      absences,
      minutes: shifts.reduce((total, s) => total + workedMinutes(s), 0),
      balance: person.payMode === 'biweekly'
        ? biweeklyBalanceThrough(person, store.shifts, store.absences, rangeEnd)
        : null,
    };
  }).filter(row => row.shifts.length || row.absences.length || row.person.payMode === 'biweekly');
  const reportQuincenalDebt = reportPeople.reduce((sum, row) => sum + Math.max(0, row.balance || 0), 0);
  const reportQuincenalFavor = reportPeople.reduce((sum, row) => sum + Math.max(0, -(row.balance || 0)), 0);
  const reportQuincenaLabel = biweeklyPeriodLabel(rangeEnd);

  const setToday = () => { const today = new Date(); setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setSelectedDate(localDate(today)); };
  const changeMonth = (direction: number) => setMonth(current => new Date(current.getFullYear(), current.getMonth() + direction, 1));
  const saveShift = (shift: Shift) => {
    if (store.absences.some(absence => absence.personId === shift.personId && absence.date === shift.date)) {
      setToast('Edita o elimina la ausencia antes de agregar un turno ese día.');
      return;
    }
    setStore(current => ({ ...current, shifts: current.shifts.some(s => s.id === shift.id) ? current.shifts.map(s => s.id === shift.id ? shift : s) : [...current.shifts, shift] }));
    setSelectedDate(shift.date); setMonth(new Date(fromISO(shift.date).getFullYear(), fromISO(shift.date).getMonth(), 1)); setModal(null);
    setToast('Turno guardado');
  };
  const removeShift = (id: string) => { setStore(current => ({ ...current, shifts: current.shifts.filter(s => s.id !== id) })); setModal(null); setToast('Turno eliminado'); };
  const saveAbsence = (absence: Absence) => {
    if (store.shifts.some(shift => shift.personId === absence.personId && shift.date === absence.date)) {
      setToast('Esa persona ya tiene un turno registrado ese día.');
      return false;
    }
    if (store.absences.some(item => item.personId === absence.personId && item.date === absence.date && item.id !== absence.id)) {
      setToast('Ya hay una ausencia registrada para esa persona y fecha.');
      return false;
    }
    setStore(current => ({ ...current, absences: current.absences.some(item => item.id === absence.id) ? current.absences.map(item => item.id === absence.id ? absence : item) : [...current.absences, absence] }));
    setSelectedDate(absence.date); setMonth(new Date(fromISO(absence.date).getFullYear(), fromISO(absence.date).getMonth(), 1)); setModal(null);
    setToast('Ausencia y horas pendientes guardadas');
    return true;
  };
  const removeAbsence = (id: string) => { setStore(current => ({ ...current, absences: current.absences.filter(a => a.id !== id) })); setModal(null); setToast('Ausencia eliminada'); };
  const savePerson = (person: Person) => {
    setStore(current => ({ ...current, people: current.people.some(p => p.id === person.id) ? current.people.map(p => p.id === person.id ? person : p) : [...current.people, person] }));
    setModal(null); setToast('Persona guardada');
  };
  const removePerson = (person: Person) => {
    setStore(current => ({ people: current.people.filter(p => p.id !== person.id), shifts: current.shifts.filter(s => s.personId !== person.id), absences: current.absences.filter(a => a.personId !== person.id) }));
    setModal(null); setToast(`Se eliminó a ${person.name} y sus registros`);
  };
  const exportData = () => {
    const blob = new Blob([JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), ...store }, null, 2)], { type: 'application/json' });
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `horas-laborales-${localDate(new Date())}.json`; link.click(); URL.revokeObjectURL(link.href); setToast('Copia de seguridad descargada');
  };
  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as unknown;
      const candidate = normalizeStore(data);
      if (!candidate) { setToast('El archivo no tiene un formato válido. No se cambiaron tus datos.'); input.value = ''; return; }
      setModal({ kind: 'import-confirm', payload: candidate, fileName: file.name });
    } catch { setToast('No se pudo leer el archivo. No se cambiaron tus datos.'); }
    input.value = '';
  };
  const confirmImport = (payload: Store) => { setStore(payload); setModal(null); setToast('Datos importados correctamente'); };
  const printReport = () => { window.print(); };

  return (
    <div className="app-shell">
      <header className="topbar no-print">
        <div className="brand" data-testid="brand-horas-laborales"><span className="brand-mark"><CalendarCheck2 /></span><span>Buen turno</span></div>
        <div className="top-actions">
          <button className="button button-quiet" onClick={exportData} data-testid="button-export-json"><Download /><span className="export-label">Exportar</span></button>
          <button className="button button-quiet" onClick={() => importRef.current?.click()} data-testid="button-import-json"><FileUp /><span className="export-label">Importar</span></button>
          <input ref={importRef} type="file" accept="application/json,.json" onChange={importFile} hidden data-testid="input-import-file" />
        </div>
      </header>
      <main className="main-wrap">
        <div className="page-heading">
          <div><div className="eyebrow">Planificación del equipo</div><h1>{view === 'calendar' ? 'Horas claras. Equipo al día.' : 'Un resumen que cuadra.'}</h1><p className="heading-note">{view === 'calendar' ? 'Organiza los turnos y conserva cada hora trabajada.' : 'Revisa las horas del periodo y prepara una hoja lista para imprimir.'}</p></div>
          <div className="heading-actions no-print">
            <div className="view-tabs" role="tablist" aria-label="Vista" data-testid="tabs-vistas">
              <button type="button" className={view === 'calendar' ? 'active' : ''} onClick={() => setView('calendar')} data-testid="tab-calendario"><CalendarDays size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />Calendario</button>
              <button type="button" className={view === 'summary' ? 'active' : ''} onClick={() => setView('summary')} data-testid="tab-resumen"><Clock3 size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />Resumen</button>
            </div>
          </div>
        </div>

        {view === 'calendar' ? (
          <section className="calendar-view" data-testid="section-calendario">
            <div className="workspace">
              <div className="calendar-card">
                <div className="calendar-toolbar">
                  <div className="calendar-toolbar-top">
                    <div className="month-control"><div className="month-title" data-testid="text-mes-actual">{monthLabel(month)}</div><div className="month-nav">
                      <button className="button icon-button" aria-label="Mes anterior" onClick={() => changeMonth(-1)} data-testid="button-mes-anterior"><ChevronLeft /></button>
                      <button className="button icon-button" aria-label="Mes siguiente" onClick={() => changeMonth(1)} data-testid="button-mes-siguiente"><ChevronRight /></button>
                    </div></div>
                    <button className="button no-print" onClick={setToday} data-testid="button-hoy">Hoy</button>
                  </div>
                  <button className="button button-primary no-print" onClick={() => setModal({ kind: 'shift', date: selectedDate })} disabled={!store.people.length} title={!store.people.length ? 'Añade una persona antes de crear un turno' : undefined} data-testid="button-nuevo-turno"><Plus />Nuevo turno</button>
                </div>
                {!store.people.length && <div className="empty-note" data-testid="empty-sin-personas"><strong>Empieza por añadir a tu equipo</strong>Después podrás apuntar turnos y ver las horas de cada persona.<br /><button className="button button-primary" style={{ marginTop: 12 }} onClick={() => setModal({ kind: 'person' })} data-testid="button-anadir-primera-persona"><Plus />Añadir persona</button></div>}
                <div className="calendar-scroll">
                  <div className="calendar-grid" role="grid" aria-label={`Calendario de ${monthLabel(month)}`} data-testid="grid-calendario">
                    {weekdays.map((day, i) => <div className="weekday" role="columnheader" key={day} data-testid={`weekday-${i}`}>{day}</div>)}
                    {calendarDays.map(date => {
                      const iso = localDate(date);
                      const shifts = monthShifts.filter(s => s.date === iso).sort((a, b) => a.startTime.localeCompare(b.startTime));
                      const absences = monthAbsences.filter(a => a.date === iso);
                      const outside = date.getMonth() !== month.getMonth();
                      const isToday = iso === localDate(new Date());
                      const visibleAbsences = absences.slice(0, Math.max(0, 3 - shifts.length));
                      return <div key={iso} className={`day-cell${outside ? ' outside' : ''}${iso === selectedDate ? ' selected' : ''}${isToday ? ' today' : ''}`} role="gridcell" tabIndex={0} onClick={() => setSelectedDate(iso)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedDate(iso); } }} aria-label={`${niceDate(iso)}${shifts.length || absences.length ? `, ${shifts.length} turnos y ${absences.length} ausencias` : ''}`} data-testid={`cell-fecha-${iso}`}>
                        <div className="day-number" data-testid={`text-dia-${iso}`}>{date.getDate()}</div>
                        {shifts.slice(0, 3).map(shift => {
                          const person = personById.get(shift.personId);
                          return <button key={shift.id} className="event-pill" style={uidStyle(person?.color || '#777')} title={`${person?.name || 'Persona'} · ${shift.title} · ${shift.startTime}–${shift.endTime}`} onClick={e => { e.stopPropagation(); setModal({ kind: 'shift', shift }); }} data-testid={`event-turno-${shift.id}`}><span className="event-time">{shift.startTime}</span>{shift.title || person?.name}</button>;
                        })}
                        {visibleAbsences.map(absence => {
                          const person = personById.get(absence.personId);
                          return <button key={absence.id} className="event-pill absence-pill" style={uidStyle(person?.color || '#777')} title={`${person?.name || 'Persona'} · Ausencia · debe ${hoursText(absence.minutesOwed)}`} onClick={e => { e.stopPropagation(); setModal({ kind: 'absence', absence, date: absence.date }); }} data-testid={`event-ausencia-${absence.id}`}><span className="event-time">Debe</span>{person?.name} · {hoursText(absence.minutesOwed)}</button>;
                        })}
                        {shifts.length + absences.length > 3 && <div className="more-events" data-testid={`text-mas-turnos-${iso}`}>+{shifts.length + absences.length - 3} más</div>}
                      </div>;
                    })}
                  </div>
                </div>
              </div>
              <aside className="side-panel">
                <div className="panel">
                  <div className="day-focus"><small>Fecha seleccionada</small><strong data-testid="text-fecha-seleccionada">{niceDate(selectedDate)}</strong></div>
                  <div className="panel-title-row day-events-title-row"><h2>Registros del día</h2><span className="eyebrow" data-testid="text-conteo-turnos">{selectedShifts.length} turnos · {selectedAbsences.length} ausencias</span></div>
                  {selectedShifts.length ? selectedShifts.map(shift => {
                    const person = personById.get(shift.personId);
                     return <div className="shift-row" key={shift.id} style={uidStyle(person?.color || '#777')} onClick={() => setModal({ kind: 'shift', shift })} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') setModal({ kind: 'shift', shift }); }} data-testid={`row-turno-dia-${shift.id}`}><div className="shift-stripe" /><div className="shift-info"><strong>{shift.title || 'Turno'} · {person?.name}</strong><span>{shift.startTime}–{shift.endTime}</span></div><span className="shift-hours">{hoursText(workedMinutes(shift))}</span></div>;
                  }) : null}
                  {selectedAbsences.map(absence => {
                    const person = personById.get(absence.personId);
                    return <div className="shift-row absence-row" key={absence.id} style={uidStyle(person?.color || '#777')} onClick={() => setModal({ kind: 'absence', absence, date: absence.date })} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') setModal({ kind: 'absence', absence, date: absence.date }); }} data-testid={`row-ausencia-dia-${absence.id}`}><div className="shift-stripe" /><div className="shift-info"><strong>{person?.name} · Ausencia</strong><span>Horas pendientes registradas</span></div><span className="shift-hours">+{hoursText(absence.minutesOwed)}</span></div>;
                  })}
                  {!selectedShifts.length && !selectedAbsences.length && <div className="empty-note" data-testid="empty-turnos-dia"><strong>Un día por estrenar</strong>No hay turnos ni ausencias guardados para esta fecha.</div>}
                  <button className="button button-primary" style={{ width: '100%', marginTop: 13 }} disabled={!store.people.length} onClick={() => setModal({ kind: 'shift', date: selectedDate })} data-testid="button-anadir-turno-dia"><Plus />Añadir turno</button>
                  <button className="button" style={{ width: '100%', marginTop: 8 }} disabled={!biweeklyPeople.some(person => !store.shifts.some(shift => shift.personId === person.id && shift.date === selectedDate) && !selectedAbsences.some(absence => absence.personId === person.id))} onClick={() => setModal({ kind: 'absence', date: selectedDate })} title={!biweeklyPeople.length ? 'Activa el modo quincenal en la ficha de una persona' : undefined} data-testid="button-registrar-ausencia"><Plus />Registrar ausencia</button>
                </div>
                <div className="panel">
                  <div className="panel-title-row"><h2>Este mes</h2><button className="text-link" onClick={() => setView('summary')} data-testid="link-ir-resumen">Ver resumen</button></div>
                   {store.people.length ? store.people.map(person => <div className="person-row" key={person.id} style={uidStyle(person.color)} data-testid={`row-persona-mes-${person.id}`}><span className="person-dot" /><span className="person-name">{person.name}{person.payMode === 'biweekly' && <small className="pay-mode-badge">Quincenal · jornada {hoursText(person.expectedDailyMinutes)}</small>}</span><span className="person-hours" data-testid={`text-horas-persona-${person.id}`}>{hoursText(monthPersonMinutes(person.id))}</span><button className="text-link" aria-label={`Editar ${person.name}`} onClick={() => setModal({ kind: 'person', person })} data-testid={`button-editar-persona-${person.id}`}><Pencil size={13} /></button></div>) : <div className="empty-note" data-testid="empty-equipo"><strong>Tu equipo aparecerá aquí</strong>Añade personas para llevar sus horas.</div>}
                  <button className="button" style={{ width: '100%', marginTop: 12 }} onClick={() => setModal({ kind: 'person' })} data-testid="button-gestionar-equipo"><UsersRound />Añadir persona</button>
                </div>
              </aside>
            </div>
          </section>
        ) : (
          <section className="summary-view" data-testid="section-resumen">
            <div className="summary-header no-print">
              <div className="filter-row">
                <label className="date-filter">Desde <input className="field-input" type="date" value={rangeStart} onChange={e => setRangeStart(e.target.value)} data-testid="input-fecha-inicio" /></label>
                <label className="date-filter">Hasta <input className="field-input" type="date" value={rangeEnd} onChange={e => setRangeEnd(e.target.value)} data-testid="input-fecha-fin" /></label>
                <select className="field-select" value={filterPerson} onChange={e => setFilterPerson(e.target.value)} aria-label="Filtrar por persona" data-testid="select-persona-resumen"><option value="all">Todo el equipo</option>{store.people.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select>
              </div>
              <button className="button button-primary" onClick={printReport} data-testid="button-imprimir"><Printer />Imprimir resumen</button>
            </div>
             <div className="print-only" style={{ marginBottom: 20 }}><div className="eyebrow">Buen turno · Registro de jornada</div><h1 style={{ fontFamily: 'var(--app-font-serif)', margin: '5px 0' }}>Resumen de horas</h1><p style={{ margin: 0, color: '#667168', fontSize: 12 }}>{niceDate(rangeStart, { day: 'numeric', month: 'long', year: 'numeric' })} — {niceDate(rangeEnd, { day: 'numeric', month: 'long', year: 'numeric' })}{filterPerson !== 'all' ? ` · ${personById.get(filterPerson)?.name || ''}` : ''} · Corte quincenal de saldo: {reportQuincenaLabel}</p></div>
            <div className="summary-metrics">
              <div className="summary-card primary-metric" data-testid="metric-total-horas"><div className="metric-label">Horas trabajadas</div><div className="metric-value">{hoursText(reportMinutes)}</div><div className="metric-detail">Total del periodo seleccionado</div></div>
               <div className="summary-card" data-testid="metric-numero-turnos"><div className="metric-label">Turnos</div><div className="metric-value">{reportShifts.length}</div><div className="metric-detail">{reportAbsences.length} ausencias registradas</div></div>
               <div className="summary-card" data-testid="metric-personas"><div className="metric-label">Personas incluidas</div><div className="metric-value">{reportPeople.length}</div><div className="metric-detail">Según el filtro seleccionado</div></div>
               <div className="summary-card" data-testid="metric-saldo-quincenal"><div className="metric-label">Saldo quincenal</div><div className="metric-value">{hoursText(reportQuincenalDebt)} debe</div><div className="metric-detail">{hoursText(reportQuincenalFavor)} a favor · acumulado al cierre de {reportQuincenaLabel}</div></div>
            </div>
            <div className="summary-layout">
              <div className="panel report-block">
                <div className="panel-title-row"><h2>Horas por persona</h2><span className="eyebrow">{reportPeople.length} {reportPeople.length === 1 ? 'persona' : 'personas'}</span></div>
                  {reportPeople.length ? reportPeople.map(({ person, shifts, absences, minutes, balance }) => <div key={person.id} data-testid={`report-persona-${person.id}`}>
                   <div className="report-person" style={uidStyle(person.color)}><div className="report-person-main"><span className="avatar-initial">{person.name.trim().slice(0, 1).toLocaleUpperCase('es-ES')}</span><div><strong>{person.name}</strong><small>{shifts.length} {shifts.length === 1 ? 'turno' : 'turnos'} · {absences.length} {absences.length === 1 ? 'ausencia' : 'ausencias'}{person.payMode === 'biweekly' ? ` · Quincenal · jornada ${hoursText(person.expectedDailyMinutes)}` : ' · Por horas'}</small></div></div><span className="report-person-total" data-testid={`report-horas-persona-${person.id}`}>{hoursText(minutes)}</span></div>
                   {person.payMode === 'biweekly' && <div className="biweekly-report-detail" data-testid={`report-quincena-${person.id}`}><strong>{balance != null && balance > 0 ? `Debe ${hoursText(balance)}` : balance != null && balance < 0 ? `A favor ${hoursText(Math.abs(balance))}` : 'Al corriente'}</strong><span>Saldo acumulado en horas al cierre de {reportQuincenaLabel}</span></div>}
                   <div className="report-shifts">{shifts.map(shift => <div className="report-shift" key={shift.id} data-testid={`report-turno-${shift.id}`}><span>{shift.title || 'Turno'}{shift.notes ? <small style={{ display: 'block', color: '#8a9188', marginTop: 3 }}>{shift.notes}</small> : null}</span><span className="report-shift-date">{niceDate(shift.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {shift.startTime}–{shift.endTime}</span><strong className="report-shift-hours">{hoursText(workedMinutes(shift))}</strong></div>)}</div>
                   {absences.map(absence => <div className="report-absence" key={absence.id} data-testid={`report-ausencia-${absence.id}`}><span>Ausencia {absence.notes && <small>{absence.notes}</small>}</span><span>{niceDate(absence.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span><strong>+{hoursText(absence.minutesOwed)}</strong></div>)}
                </div>) : <div className="empty-note" data-testid="empty-resumen"><strong>No hay horas para este periodo</strong>Prueba con otro rango o registra un turno desde el calendario.</div>}
              </div>
              <div className="panel report-block">
                <div className="panel-title-row"><h2>Registro guardado</h2><Clock3 size={17} color="#809087" /></div>
                <p style={{ color: '#7b857c', fontSize: 12, lineHeight: 1.65, margin: '0 0 16px' }}>Tus registros se guardan automáticamente en este navegador. Descarga una copia para conservarlos o moverlos a otro dispositivo.</p>
                <button className="button" style={{ width: '100%', marginBottom: 8 }} onClick={exportData} data-testid="button-exportar-resumen"><Download />Exportar copia JSON</button>
                <button className="button" style={{ width: '100%' }} onClick={() => importRef.current?.click()} data-testid="button-importar-resumen"><ArrowLeftRight />Importar registros</button>
                <div className="section-label">Personas incluidas</div>
                {reportPeople.length ? reportPeople.map(({ person }) => <div className="person-row" key={person.id} style={uidStyle(person.color)} data-testid={`summary-persona-${person.id}`}><span className="person-dot" /><span className="person-name">{person.name}</span><span className="pay-mode-badge">{person.payMode === 'biweekly' ? 'Quincenal' : 'Por horas'}</span></div>) : <div className="empty-note" style={{ padding: 8 }} data-testid="empty-personas-resumen">Todavía no hay personas en este periodo.</div>}
              </div>
            </div>
          </section>
        )}
      </main>

      {modal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setModal(null); }} data-testid="modal-backdrop">
        {modal.kind === 'shift' && <ShiftModal shift={modal.shift} date={modal.date || selectedDate} people={store.people} absences={store.absences} onClose={() => setModal(null)} onSave={saveShift} onDelete={shift => setModal({ kind: 'delete-shift', shift })} />}
        {modal.kind === 'person' && <PersonModal person={modal.person} onClose={() => setModal(null)} onSave={savePerson} onDelete={person => setModal({ kind: 'delete-person', person })} />}
        {modal.kind === 'absence' && <AbsenceModal absence={modal.absence} date={modal.date} people={store.people.filter(person => (person.payMode === 'biweekly' && !store.shifts.some(shift => shift.personId === person.id && shift.date === modal.date) && (!modal.absence && !store.absences.some(absence => absence.personId === person.id && absence.date === modal.date))) || modal.absence?.personId === person.id)} onClose={() => setModal(null)} onSave={saveAbsence} onDelete={absence => setModal({ kind: 'delete-absence', absence })} />}
        {modal.kind === 'delete-person' && <ConfirmModal title={`¿Eliminar a ${modal.person.name}?`} text={`Se eliminará a ${modal.person.name} del equipo y también se borrarán todos sus turnos y ausencias guardados. Esta acción no se puede deshacer.`} confirmText="Eliminar persona y registros" onClose={() => setModal(null)} onConfirm={() => removePerson(modal.person)} testId="dialog-confirmar-eliminar-persona" />}
        {modal.kind === 'delete-shift' && <ConfirmModal title="¿Eliminar este turno?" text="El turno se quitará del calendario y del resumen de horas. Esta acción no se puede deshacer." confirmText="Eliminar turno" onClose={() => setModal(null)} onConfirm={() => removeShift(modal.shift.id)} testId="dialog-confirmar-eliminar-turno" />}
        {modal.kind === 'delete-absence' && <ConfirmModal title="¿Eliminar esta ausencia?" text="Se quitarán las horas pendientes que esta ausencia sumó al saldo." confirmText="Eliminar ausencia" onClose={() => setModal(null)} onConfirm={() => removeAbsence(modal.absence.id)} testId="dialog-confirmar-eliminar-ausencia" />}
        {modal.kind === 'import-confirm' && <ConfirmModal title="Reemplazar los registros actuales" text={`El archivo «${modal.fileName}» contiene ${modal.payload.people.length} personas, ${modal.payload.shifts.length} turnos y ${modal.payload.absences.length} ausencias. Si continúas, sustituirá todos los registros guardados en este navegador.`} confirmText="Reemplazar e importar" onClose={() => setModal(null)} onConfirm={() => confirmImport(modal.payload)} testId="dialog-confirmar-importacion" />}
      </div>}
      {toast && <div className="toast-message" role="status" data-testid="status-notificacion">{toast}</div>}
    </div>
  );
}

function ShiftModal({ shift, date, people, absences, onClose, onSave, onDelete }: { shift?: Shift; date: string; people: Person[]; absences: Absence[]; onClose: () => void; onSave: (shift: Shift) => void; onDelete: (shift: Shift) => void }) {
  const [personId, setPersonId] = useState(shift?.personId || people[0]?.id || '');
  const [title, setTitle] = useState(shift?.title || '');
  const [shiftDate, setShiftDate] = useState(shift?.date || date);
  const [startTime, setStartTime] = useState(shift?.startTime || '09:00');
  const [endTime, setEndTime] = useState(shift?.endTime || '17:00');
  const [notes, setNotes] = useState(shift?.notes || '');
  const [error, setError] = useState('');
  const preview = workedMinutes({ id: '', personId, title, date: shiftDate, startTime, endTime, notes, ...(shift?.legacyBreakMinutes === undefined ? {} : { legacyBreakMinutes: shift.legacyBreakMinutes }) });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!personId || !shiftDate || !isValidTime(startTime) || !isValidTime(endTime)) { setError('Completa la persona, la fecha y las horas en formato HH:MM de 24 horas.'); return; }
    if (startTime === endTime) { setError('La hora de inicio y fin no pueden ser iguales.'); return; }
    if (absences.some(absence => absence.personId === personId && absence.date === shiftDate)) { setError('Esta persona tiene una ausencia ese día. Edita o elimina esa ausencia antes de guardar el turno.'); return; }
    onSave({ id: shift?.id || makeId(), personId, title: title.trim() || 'Turno', date: shiftDate, startTime, endTime, notes: notes.trim(), ...(shift?.legacyBreakMinutes === undefined ? {} : { legacyBreakMinutes: shift.legacyBreakMinutes }) });
  };
  return <div className="modal" role="dialog" aria-modal="true" aria-labelledby="shift-title" data-testid="dialog-turno">
    <div className="modal-head"><div><h2 id="shift-title">{shift ? 'Editar turno' : 'Nuevo turno'}</h2><p>Registra el inicio, el final y las notas del turno.</p></div><button className="modal-close" aria-label="Cerrar" onClick={onClose} data-testid="button-cerrar-turno"><X /></button></div>
    <form onSubmit={submit}>
      <div className="form-grid">
        <div className="form-field"><label htmlFor="shift-person">Persona</label><select id="shift-person" className="field-select" value={personId} onChange={e => setPersonId(e.target.value)} required data-testid="select-persona-turno"><option value="">Selecciona una persona</option>{people.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></div>
        <div className="form-field"><label htmlFor="shift-title-input">Título o tarea</label><input id="shift-title-input" className="field-input" value={title} onChange={e => setTitle(e.target.value)} placeholder="Ej. Apertura, caja..." data-testid="input-titulo-turno" /></div>
        <div className="form-field full"><label htmlFor="shift-date">Fecha</label><input id="shift-date" className="field-input" type="date" value={shiftDate} onChange={e => setShiftDate(e.target.value)} required data-testid="input-fecha-turno" /></div>
        <div className="form-field"><label htmlFor="shift-start">Empieza (24 h)</label><input id="shift-start" className="field-input" type="text" inputMode="numeric" maxLength={5} pattern="([01]\d|2[0-3]):[0-5]\d" placeholder="13:00" value={startTime} onChange={e => setStartTime(e.target.value)} required data-testid="input-hora-inicio" /><small className="time-format-hint" data-testid="hint-equivalencia-inicio">{isValidTime(startTime) ? `${startTime} = ${timeInAmPm(startTime)}` : 'Usa HH:MM, por ejemplo 13:00'}</small></div>
        <div className="form-field"><label htmlFor="shift-end">Termina (24 h)</label><input id="shift-end" className="field-input" type="text" inputMode="numeric" maxLength={5} pattern="([01]\d|2[0-3]):[0-5]\d" placeholder="17:00" value={endTime} onChange={e => setEndTime(e.target.value)} required data-testid="input-hora-fin" /><small className="time-format-hint" data-testid="hint-equivalencia-fin">{isValidTime(endTime) ? `${endTime} = ${timeInAmPm(endTime)}` : 'Usa HH:MM, por ejemplo 17:00'}</small></div>
        <div className="form-field"><label>Horas trabajadas</label><div className="field-input" aria-live="polite" data-testid="text-horas-netas">{hoursText(preview)}{endTime < startTime && isValidTime(endTime) && isValidTime(startTime) ? ' · termina al día siguiente' : ''}</div></div>
        <div className="form-field full"><label htmlFor="shift-notes">Notas (opcional)</label><textarea id="shift-notes" className="field-textarea" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Detalle para conservar junto al registro" data-testid="input-notas-turno" /></div>
      </div>
      {error && <p style={{ color: '#bd4938', fontSize: 12, margin: '12px 0 0' }} role="alert" data-testid="status-error-turno">{error}</p>}
      <div className="form-actions">{shift ? <button type="button" className="button button-danger" onClick={() => onDelete(shift)} data-testid="button-eliminar-turno"><Trash2 />Eliminar</button> : <span /> }<div className="right-actions"><button type="button" className="button" onClick={onClose} data-testid="button-cancelar-turno">Cancelar</button><button className="button button-primary" type="submit" data-testid="button-guardar-turno">Guardar turno</button></div></div>
    </form>
  </div>;
}

function PersonModal({ person, onClose, onSave, onDelete }: { person?: Person; onClose: () => void; onSave: (person: Person) => void; onDelete: (person: Person) => void }) {
  const [name, setName] = useState(person?.name || '');
  const [color, setColor] = useState(person?.color || COLORS[0]);
  const [payMode, setPayMode] = useState<PayMode>(person?.payMode || 'hourly');
  const [expectedDailyHours, setExpectedDailyHours] = useState(String((person?.expectedDailyMinutes ?? DEFAULT_EXPECTED_DAILY_MINUTES) / 60));
  const [salaryPerBiweekly, setSalaryPerBiweekly] = useState(String(person?.salaryPerBiweekly ?? ''));
  const [error, setError] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) { setError('Escribe el nombre de la persona.'); return; }
    const hours = Number(expectedDailyHours);
    const salary = Number(salaryPerBiweekly);
    if (payMode === 'biweekly' && (!Number.isFinite(hours) || hours <= 0 || hours > 24)) { setError('La jornada esperada debe ser mayor que 0 y no superar 24 horas.'); return; }
    if (payMode === 'biweekly' && (!Number.isFinite(salary) || salary <= 0)) { setError('El salario fijo por quincena debe ser mayor que 0.'); return; }
    onSave({
      id: person?.id || makeId(),
      name: name.trim(),
      color,
      payMode,
      expectedDailyMinutes: payMode === 'biweekly' ? Math.round(hours * 60) : person?.expectedDailyMinutes ?? DEFAULT_EXPECTED_DAILY_MINUTES,
      salaryPerBiweekly: payMode === 'biweekly' ? salary : person?.salaryPerBiweekly ?? 0,
    });
  };
  return <div className="modal small" role="dialog" aria-modal="true" aria-labelledby="person-title" data-testid="dialog-persona">
    <div className="modal-head"><div><h2 id="person-title">{person ? 'Editar persona' : 'Añadir al equipo'}</h2><p>Configura el horario y la modalidad solo para esta persona.</p></div><button className="modal-close" aria-label="Cerrar" onClick={onClose} data-testid="button-cerrar-persona"><X /></button></div>
    <form onSubmit={submit}><div className="form-grid">
      <div className="form-field full"><label htmlFor="person-name">Nombre</label><input id="person-name" autoFocus className="field-input" value={name} onChange={e => setName(e.target.value)} placeholder="Nombre de la persona" data-testid="input-nombre-persona" /></div>
      <div className="form-field full"><label htmlFor="person-pay-mode">Modalidad de pago</label><select id="person-pay-mode" className="field-select" value={payMode} onChange={e => setPayMode(e.target.value as PayMode)} data-testid="select-modalidad-pago"><option value="hourly">Por horas</option><option value="biweekly">Salario fijo por quincena</option></select><small className="time-format-hint">Esta opción solo cambia a {person?.name || 'esta persona'}; el resto del equipo conserva su modalidad.</small></div>
      {payMode === 'biweekly' && <>
        <div className="form-field"><label htmlFor="person-expected-hours">Jornada esperada al día (h)</label><input id="person-expected-hours" className="field-input" type="number" min="0.01" max="24" step="0.01" value={expectedDailyHours} onChange={e => setExpectedDailyHours(e.target.value)} required data-testid="input-jornada-diaria" /></div>
        <div className="form-field"><label htmlFor="person-salary">Salario fijo por quincena (Q)</label><input id="person-salary" className="field-input" type="number" min="0.01" step="0.01" value={salaryPerBiweekly} onChange={e => setSalaryPerBiweekly(e.target.value)} required data-testid="input-salario-quincenal" /></div>
        <div className="form-field full"><small className="time-format-hint">Las quincenas van del 1 al 15 y del 16 al último día. El salario se guarda como dato fijo; los saldos y el resumen se calculan solo en horas.</small></div>
      </>}
      <div className="form-field full"><label>Color de calendario</label><div className="color-options" role="radiogroup" aria-label="Color de la persona" data-testid="options-color-persona">{COLORS.map((choice, i) => <button type="button" key={choice} aria-label={`Color ${i + 1}`} aria-pressed={color === choice} className={`color-choice${color === choice ? ' selected' : ''}`} style={uidStyle(choice)} onClick={() => setColor(choice)} data-testid={`button-color-${i + 1}`} />)}</div></div>
    </div>{error && <p style={{ color: '#bd4938', fontSize: 12 }} role="alert" data-testid="status-error-persona">{error}</p>}
      <div className="form-actions">{person ? <button type="button" className="button button-danger" onClick={() => onDelete(person)} data-testid="button-eliminar-persona"><Trash2 />Eliminar</button> : <span />}<div className="right-actions"><button type="button" className="button" onClick={onClose} data-testid="button-cancelar-persona">Cancelar</button><button type="submit" className="button button-primary" data-testid="button-guardar-persona">{person ? 'Guardar cambios' : 'Añadir persona'}</button></div></div>
    </form>
  </div>;
}

function AbsenceModal({ absence, date, people, onClose, onSave, onDelete }: { absence?: Absence; date: string; people: Person[]; onClose: () => void; onSave: (absence: Absence) => boolean; onDelete: (absence: Absence) => void }) {
  const [personId, setPersonId] = useState(absence?.personId || people[0]?.id || '');
  const [absenceDate, setAbsenceDate] = useState(absence?.date || date);
  const [hoursOwed, setHoursOwed] = useState(String((absence?.minutesOwed ?? people[0]?.expectedDailyMinutes ?? DEFAULT_EXPECTED_DAILY_MINUTES) / 60));
  const [notes, setNotes] = useState(absence?.notes || '');
  const [error, setError] = useState('');
  const selectedPerson = people.find(person => person.id === personId);
  const selectPerson = (id: string) => {
    setPersonId(id);
    if (!absence) {
      const person = people.find(item => item.id === id);
      setHoursOwed(String((person?.expectedDailyMinutes ?? DEFAULT_EXPECTED_DAILY_MINUTES) / 60));
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const hours = Number(hoursOwed);
    if (!personId || !absenceDate || !Number.isFinite(hours) || hours <= 0 || hours > 24) {
      setError('Selecciona a la persona, una fecha y horas pendientes válidas.');
      return;
    }
    const saved = onSave({
      id: absence?.id || makeId(),
      personId,
      date: absenceDate,
      minutesOwed: Math.round(hours * 60),
      notes: notes.trim(),
    });
    if (!saved) setError('Revisa si esa persona ya tiene otro registro ese día.');
  };
  return <div className="modal small" role="dialog" aria-modal="true" aria-labelledby="absence-title" data-testid="dialog-ausencia">
    <div className="modal-head"><div><h2 id="absence-title">{absence ? 'Editar ausencia' : 'Registrar ausencia'}</h2><p>Las horas pendientes se suman al saldo quincenal de esta persona.</p></div><button className="modal-close" aria-label="Cerrar" onClick={onClose} data-testid="button-cerrar-ausencia"><X /></button></div>
    {!people.length ? <div className="empty-note"><strong>No hay personas disponibles</strong>Activa la modalidad quincenal y registra la jornada diaria esperada.</div> : <form onSubmit={submit}><div className="form-grid">
      <div className="form-field full"><label htmlFor="absence-person">Persona quincenal</label><select id="absence-person" className="field-select" value={personId} onChange={e => selectPerson(e.target.value)} required data-testid="select-persona-ausencia">{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></div>
      <div className="form-field full"><label htmlFor="absence-date">Fecha de ausencia</label><input id="absence-date" className="field-input" type="date" value={absenceDate} onChange={e => setAbsenceDate(e.target.value)} required data-testid="input-fecha-ausencia" /></div>
      <div className="form-field full"><label htmlFor="absence-hours">Horas que debe</label><input id="absence-hours" className="field-input" type="number" min="0.01" max="24" step="0.01" value={hoursOwed} onChange={e => setHoursOwed(e.target.value)} required data-testid="input-horas-ausencia" /><small className="time-format-hint">Por defecto: {selectedPerson ? hoursText(selectedPerson.expectedDailyMinutes) : '6:00'} de su jornada esperada.</small></div>
      <div className="form-field full"><label htmlFor="absence-notes">Nota (opcional)</label><input id="absence-notes" className="field-input" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Motivo o detalle" data-testid="input-nota-ausencia" /></div>
    </div>{error && <p style={{ color: '#bd4938', fontSize: 12 }} role="alert" data-testid="status-error-ausencia">{error}</p>}
      <div className="form-actions">{absence ? <button type="button" className="button button-danger" onClick={() => onDelete(absence)} data-testid="button-eliminar-ausencia"><Trash2 />Eliminar</button> : <span />}<div className="right-actions"><button type="button" className="button" onClick={onClose} data-testid="button-cancelar-ausencia">Cancelar</button><button type="submit" className="button button-primary" data-testid="button-guardar-ausencia">Guardar ausencia</button></div></div>
    </form>}
  </div>;
}

function ConfirmModal({ title, text, confirmText, onClose, onConfirm, testId }: { title: string; text: string; confirmText: string; onClose: () => void; onConfirm: () => void; testId: string }) {
  return <div className="modal small" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" data-testid={testId}>
    <div className="modal-head"><div><h2 id="confirm-title">{title}</h2><p>{text}</p></div><button className="modal-close" aria-label="Cerrar" onClick={onClose} data-testid="button-cerrar-confirmacion"><X /></button></div>
    <div className="form-actions"><button type="button" className="button" onClick={onClose} data-testid="button-cancelar-confirmacion">Conservar</button><div className="right-actions"><button type="button" className="button button-danger" onClick={onConfirm} data-testid="button-confirmar-accion">{confirmText}</button></div></div>
  </div>;
}

export default App;
