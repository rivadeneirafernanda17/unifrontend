import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ActivityIndicator,
  ScrollView,
  Alert,
  TouchableOpacity,
  Platform,
  TextInput,
  Image,
  Modal,
  FlatList,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { resolveCurrentPhase, PHASES as PHASES_TIMELINE } from '../../components/admin/EventProcessTimeline';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://unibackend-production-8e63e137.up.railway.app';
const TOKEN_KEY = 'adminAuthToken';

const getTokenAsync = async () => {
  if (Platform.OS === 'web') {
    try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
  } else {
    try { return await SecureStore.getItemAsync(TOKEN_KEY); } catch { return null; }
  }
};

const COLORS = {
  accent: '#C44200',
  secondary: '#0F172A',
  primary: '#C44200',
  background: '#F6F7F9',
  surface: '#ffffff',
  success: '#C44200',
  warning: '#f39c12',
  info: '#3498db',
  purple: '#9b59b6',
  logout: '#EF4444',
  white: '#fff',
  grayLight: '#ecf0f1',
  grayText: '#64748b',
  darkText: '#1e293b',
  border: '#e2e8f0',
  overlay: 'rgba(15, 23, 42, 0.7)',
  cardShadow: '#000000',
  notificationUnread: '#e6f0ff',
  notificationRead: '#ffffff',
};

const STATUS_CONFIG = {
  pendiente: { label: 'Pendiente', fg: '#B45309', bg: '#FEF3C7', icon: 'time-outline' },
  aprobado: { label: 'Aprobado', fg: '#C44200', bg: '#FFF0E6', icon: 'checkmark-circle-outline' },
  rechazado: { label: 'Rechazado', fg: '#B91C1C', bg: '#FEE2E2', icon: 'close-circle-outline' },
  cancelado: { label: 'Cancelado', fg: '#0F172A', bg: '#D1D5DB', icon: 'ban-outline' },
  vencido: { label: 'Vencido', fg: '#C2410C', bg: '#FFF0E6', icon: 'alert-circle-outline' },
  completado: { label: 'Completado', fg: '#1D4ED8', bg: '#DBEAFE', icon: 'flag-outline' },
  finalizado: { label: 'Finalizado', fg: '#1e293b', bg: '#F3F4F6', icon: 'checkmark-done-outline' },
};

const STATUS_LABELS = {
  pendiente: 'Pendiente',
  aprobado: 'Aprobado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
  vencido: 'Vencido',
  completado: 'Completado',
  finalizado: 'Finalizado',
};

const PHASES = [
  { number: 1, label: 'Planeación', icon: 'document-text-outline', color: COLORS.info },
  { number: 2, label: 'Revisión y aprobación', icon: 'clipboard-outline', color: COLORS.secondary },
  { number: 3, label: 'Programación', icon: 'calendar-outline', color: COLORS.success },
  { number: 4, label: 'Ejecución', icon: 'play-circle-outline', color: COLORS.purple },
  { number: 5, label: 'Cierre e informe', icon: 'checkmark-done-outline', color: COLORS.grayText },
];

const StatusPill = ({ status }) => {
  const key = String(status || '').toLowerCase();
  const cfg = STATUS_CONFIG[key] || {
    label: key || 'Sin estado',
    fg: COLORS.grayText,
    bg: COLORS.grayLight,
    icon: 'help-circle-outline',
  };
  return (
    <View style={styles.statusPill} accessibilityLabel={`Estado: ${cfg.label}`}>
      <Ionicons name={cfg.icon} size={14} color={cfg.fg} />
      <Text style={styles.statusPillText}>{cfg.label}</Text>
    </View>
  );
};

const MetaChip = ({ icon, text, color = COLORS.primary }) => (
  <View style={styles.metaChip}>
    <Ionicons name={icon} size={15} color={color} />
    <Text style={styles.metaChipText} numberOfLines={2}>{text}</Text>
  </View>
);

const PhaseTimeline = ({ current }) => {
  const cur = Math.min(Math.max(Number(current) || 1, 1), PHASES.length);
  return (
    <View style={styles.timelineWrap}>
      {PHASES.map((ph, idx) => {
        const done = ph.number <= cur;
        const prevDone = idx > 0 ? PHASES[idx - 1].number <= cur : false;
        const nextDone = idx < PHASES.length - 1 ? PHASES[idx + 1].number <= cur : false;
        return (
          <View key={ph.number} style={styles.timelineStep}>
            <View style={styles.timelineTrack}>
              <View style={[styles.timelineLine, idx === 0 && styles.timelineLineHidden, prevDone && styles.timelineLineActive]} />
              <View style={[styles.timelineDot, done ? { backgroundColor: ph.color, borderColor: ph.color } : styles.timelineDotIdle]}>
                <Ionicons name={done ? ph.icon : 'ellipse-outline'} size={13} color={done ? COLORS.white : '#94A3B8'} />
              </View>
              <View style={[styles.timelineLine, idx === PHASES.length - 1 && styles.timelineLineHidden, (done && nextDone) && styles.timelineLineActive]} />
            </View>
            <Text style={[styles.timelineLabel, done && { color: ph.color, fontWeight: '700' }]} numberOfLines={2}>{ph.label}</Text>
          </View>
        );
      })}
    </View>
  );
};

const parseLocalDate = (dateString) => {
  if (!dateString) return null;
  if (dateString instanceof Date) return isNaN(dateString.getTime()) ? null : dateString;

  const s = String(dateString);
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) {
    const d = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
    return isNaN(d.getTime()) ? null : d;
  }

  if (s.includes('/')) {
    const parts = s.split('/');
    if (parts.length === 3) {
      const [day, month, year] = parts.map(Number);
      if (![day, month, year].some(isNaN)) {
        const d = new Date(year, month - 1, day);
        return isNaN(d.getTime()) ? null : d;
      }
    }
  }

  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
};

const formatDate = (dateString) => {
  if (!dateString) return 'No especificada';
  try {
    const date = parseLocalDate(dateString);
    if (!date) return dateString;
    return date.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch { return dateString; }
};

const formatTime = (timeString) => {
  if (!timeString) return 'No especificada';
  return timeString;
};

const getFaseResuelta = (event) => {
  if (!event) return { number: 1, label: 'Planeación' };
  const resolved = resolveCurrentPhase(event.status, event.idfase, null, event.fechaEventoRaw, event.horaevento);
  const phase = PHASES_TIMELINE.find(p => p.number === resolved.phase) || PHASES_TIMELINE[0];
  return { number: phase.number, label: phase.label };
};

const emptyEgresoRow = () => ({ descripcion: '', cantidad: '', precio_unitario: '', total: 0 });

const InformeEventoScreen = () => {
  const { eventId } = useLocalSearchParams();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [readOnly, setReadOnly] = useState(false);

  const [event, setEvent] = useState(null);
  const [esperado, setEsperado] = useState(null);

  const [segAlcanzado, setSegAlcanzado] = useState({
    estudiantes: '', docentes: '', publico_externo: '', influencers: '', otro_cual: '', otro_cantidad: '',
  });
  const [objAlcanzado, setObjAlcanzado] = useState({
    modelo_pedagogico: false, posicionamiento: false, internacionalizacion: false,
    rsu: false, fidelizacion: false, otro_cual: '',
  });
  const [participacionReal, setParticipacionReal] = useState('');
  const [satisfaccionReal, setSatisfaccionReal] = useState('');
  const [otrosResultadosReal, setOtrosResultadosReal] = useState('');
  const [egresosReales, setEgresosReales] = useState([emptyEgresoRow()]);
  const [ingresosReales, setIngresosReales] = useState([emptyEgresoRow()]);
  const [infoPrensa, setInfoPrensa] = useState('');
  const [analisisDesviaciones, setAnalisisDesviaciones] = useState('');
  const [leccionesAprendidas, setLeccionesAprendidas] = useState('');
  const [informeFinalizado, setInformeFinalizado] = useState(false);
  const [showInscritos, setShowInscritos] = useState(false);
  const [modoEdicionInforme, setModoEdicionInforme] = useState(false);
  const scrollRef = useRef(null);
  const formYRef = useRef(0);

  const canPrint = true;
  const canEditInforme = !informeFinalizado && !readOnly;
  const canFinalize = canEditInforme;
  const canBack = true;
  const hasActions = canPrint || canFinalize || canBack;
  const [inscritos, setInscritos] = useState([]);
  const [loadingInscritos, setLoadingInscritos] = useState(false);

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getTokenAsync();
      if (!token) {
        Alert.alert('Sesión Expirada', 'Por favor, inicia sesión de nuevo.');
        router.replace('/LoginAdmin');
        return;
      }

      const [eventRes, informeRes, userRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/eventos/${eventId}`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${API_BASE_URL}/eventos/${eventId}/informe`, { headers: { Authorization: `Bearer ${token}` } }),
        axios.get(`${API_BASE_URL}/auth/me`, { headers: { Authorization: `Bearer ${token}` } }),
      ]);

      const eventData = eventRes.data;
      const informe = informeRes.data?.informe || null;
      const transformedEvent = {
        id: eventData.idevento || null,
        title: eventData.nombreevento || 'Sin título',
        date: formatDate(eventData.fechaevento),
        time: formatTime(eventData.horaevento),
        fechaEventoRaw: eventData.fechaevento || null,
        horaevento: eventData.horaevento || null,
        location: eventData.lugarevento || 'Ubicación no especificada',
        modalidad: eventData.modalidad || eventData.Modalidad?.nombremodalidad || null,
        tipoEventoPrincipal: eventData.tipo_evento || eventData.TiposDeEvento?.[0]?.nombretipo || null,
        descripcion: eventData.descripcion || eventData.descripcionevento || null,
        objetivo: eventData.objetivo || null,
        publicoObjetivo: eventData.publico_objetivo || eventData.publicoobjetivo || null,
        status: (eventData.estado || 'pendiente').toLowerCase(),
        imageUrl: eventData.imagenUrl || null,
        idfase: eventData.idfase || 1,
        responsable: eventData.responsable_evento || eventData.responsable || null,
        actividadesPrevias: eventData.actividadesPrevias || [],
        actividadesDurante: eventData.actividadesDurante || [],
        actividadesPost: eventData.actividadesPost || [],
        serviciosContratados: eventData.serviciosContratados || [],
        layout: eventData.layout || null,
        creador: eventData.creador ? {
          nombre: `${eventData.creador.nombre || ''} ${eventData.creador.apellidopat || ''} ${eventData.creador.apellidomat || ''}`.trim(),
          email: eventData.creador.email,
          role: eventData.creador.role
        } : null,
        Clasificacion: eventData.Clasificacion || null,
        tiposEvento: eventData.TiposDeEvento || [],
        objetivosPDI: Array.isArray(eventData.ObjetivosPDI) ? eventData.ObjetivosPDI : [],
        resultados: (eventData.Resultados && eventData.Resultados.length > 0)
          ? eventData.Resultados[0]
          : { participacion_esperada: null, satisfaccion_esperada: null, otros_resultados: null },
        recursos: eventData.Recursos || [],
        comite: eventData.Comite || [],
        presupuesto: eventData.Presupuesto || null,
        egresos: eventData.Egresos || [],
        ingresos: eventData.Ingresos || [],
        informe: informe ? {
          conclusion: informe.conclusion || informe.analisis_desviaciones || null,
          recomendaciones: informe.recomendaciones || informe.lecciones_aprendidas || null,
          estado: informe.estado || null,
        } : null,
        conclusion: informe?.conclusion || informe?.analisis_desviaciones || null,
        recomendaciones: informe?.recomendaciones || informe?.lecciones_aprendidas || null,
      };

      setEvent(transformedEvent);
      const esperadoApi = informeRes.data.esperado || {};
      // se completar? m?s abajo con inferencia de segmento/objetivos esperados
      let esperadoMerge = { ...esperadoApi };
      const estadoInformeVal = informeRes.data.informe?.estado;
      const yaFinalizado = estadoInformeVal === 'finalizado';
      const sinPermisoRol = userRes.data.role !== 'admin' && userRes.data.role !== 'academico';
      setReadOnly(sinPermisoRol || yaFinalizado);
      setInformeFinalizado(yaFinalizado);

      const segEsp = eventData?.segmento_esperado || {};
      const objEsp = eventData?.objetivos_esperados || {};
      const tieneDatosReales = !!(informe && (informe.estado === 'finalizado' || informe.participacion_real || informe.indice_satisfaccion_real || informe.otros_resultados_real || informe.info_prensa || informe.analisis_desviaciones || informe.lecciones_aprendidas || (Array.isArray(informe.egresos_reales) && informe.egresos_reales.length) || (Array.isArray(informe.ingresos_reales) && informe.ingresos_reales.length)));
      const partEspBase = esperadoApi.participacionEsperada ?? eventData?.Resultados?.[0]?.participacion_esperada ?? '';
      const inferSegmentoEsperado = (raw) => {
        const t = String(raw || '').toLowerCase();
        const out = { estudiantes:'', docentes:'', publico_externo:'', influencers:'', otro_cual:'', otro_cantidad:'' };
        const hasAny = /estudiante|docente|publico|público|extern|influencer|comunidad|empresa|invitado/.test(t);
        if (hasAny) {
          if (t.includes('estudiante')) out.estudiantes = partEspBase || '1';
          if (t.includes('docente')) out.docentes = partEspBase || '1';
          if (t.includes('público externo') || t.includes('publico externo') || t.includes('extern') || t.includes('comunidad') || t.includes('empresa') || t.includes('invitado')) out.publico_externo = partEspBase || '1';
          if (t.includes('influencer')) out.influencers = partEspBase || '1';
          return out;
        }
        // Si hay participaci?n esperada pero no segmento expl?cito, asumir Estudiantes (caso com?n)
        if (String(partEspBase || '').trim() !== '') out.estudiantes = partEspBase;
        return out;
      };
      const segInfer = inferSegmentoEsperado(eventData?.publico_objetivo || eventData?.publicoobjetivo || eventData?.PublicoObjetivo?.nombre || '');
      const mergeSeg = (a,b) => ({
        estudiantes: a?.estudiantes ?? b?.estudiantes ?? '',
        docentes: a?.docentes ?? b?.docentes ?? '',
        publico_externo: a?.publico_externo ?? b?.publico_externo ?? '',
        influencers: a?.influencers ?? b?.influencers ?? '',
        otro_cual: a?.otro_cual || b?.otro_cual || '',
        otro_cantidad: a?.otro_cantidad ?? b?.otro_cantidad ?? '',
      });
      const segEspFinal = mergeSeg(segEsp, segInfer);
      const anySegEsp = [segEspFinal.estudiantes, segEspFinal.docentes, segEspFinal.publico_externo, segEspFinal.influencers, segEspFinal.otro_cantidad].some(v => String(v ?? '').trim() !== '' && Number(v) !== 0);
      if (!anySegEsp && String(partEspBase ?? '').trim() !== '') {
        segEspFinal.estudiantes = partEspBase; // fallback: participaci?n esperada => estudiantes
      }
      esperadoMerge = {
        ...esperadoMerge,
        segmento_esperado_estudiantes: (esperadoMerge.segmento_esperado_estudiantes ?? segEspFinal.estudiantes) || (String(partEspBase ?? '').trim() !== '' && !anySegEsp ? partEspBase : ''),
        segmento_esperado_docentes: esperadoMerge.segmento_esperado_docentes ?? segEspFinal.docentes,
        segmento_esperado_publico_externo: esperadoMerge.segmento_esperado_publico_externo ?? segEspFinal.publico_externo,
        segmento_esperado_influencers: esperadoMerge.segmento_esperado_influencers ?? segEspFinal.influencers,
        segmento_esperado_otro_cantidad: esperadoMerge.segmento_esperado_otro_cantidad ?? segEspFinal.otro_cantidad,
        segmento_esperado_otro_cual: esperadoMerge.segmento_esperado_otro_cual ?? segEspFinal.otro_cual,
      };

      const baseSeg = tieneDatosReales ? informe : {
        segmento_alcanzado_estudiantes: segEspFinal.estudiantes ?? '',
        segmento_alcanzado_docentes: segEspFinal.docentes ?? '',
        segmento_alcanzado_publico_externo: segEspFinal.publico_externo ?? '',
        segmento_alcanzado_influencers: segEspFinal.influencers ?? '',
        segmento_alcanzado_otro_cual: segEspFinal.otro_cual || '',
        segmento_alcanzado_otro_cantidad: segEspFinal.otro_cantidad ?? '',
      };
      setSegAlcanzado({
        estudiantes: String(baseSeg.segmento_alcanzado_estudiantes ?? ''),
        docentes: String(baseSeg.segmento_alcanzado_docentes ?? ''),
        publico_externo: String(baseSeg.segmento_alcanzado_publico_externo ?? ''),
        influencers: String(baseSeg.segmento_alcanzado_influencers ?? ''),
        otro_cual: baseSeg.segmento_alcanzado_otro_cual || '',
        otro_cantidad: String(baseSeg.segmento_alcanzado_otro_cantidad ?? ''),
      });

      const tipoNombre = String(eventData?.tipo_evento || eventData?.TiposDeEvento?.[0]?.nombretipo || '').toLowerCase();
      const objInfer = {
        modelo_pedagogico: /academ|clase|taller|curso|capacit|congreso|foro|seminario/.test(tipoNombre),
        posicionamiento: /marca|posicion|feria|expo|promoc|difusi/.test(tipoNombre),
        internacionalizacion: /internacional|intercambio|global/.test(tipoNombre),
        rsu: /social|rsu|comunidad|solidar|ambiental|benefic/.test(tipoNombre),
        fidelizacion: /fidel|anivers|encuentro|bienvenida|comunidad universitaria|estudiant/.test(tipoNombre),
        otro_cual: '',
      };
      const hasObjEsp = objEsp && Object.values(objEsp).some(v => !!v);
      const objEspFinal = hasObjEsp ? objEsp : objInfer;
      esperadoMerge = {
        ...esperadoMerge,
        objetivo_esperado_modelo_pedagogico: esperadoMerge.objetivo_esperado_modelo_pedagogico ?? !!objEspFinal.modelo_pedagogico,
        objetivo_esperado_posicionamiento: esperadoMerge.objetivo_esperado_posicionamiento ?? !!objEspFinal.posicionamiento,
        objetivo_esperado_internacionalizacion: esperadoMerge.objetivo_esperado_internacionalizacion ?? !!objEspFinal.internacionalizacion,
        objetivo_esperado_rsu: esperadoMerge.objetivo_esperado_rsu ?? !!objEspFinal.rsu,
        objetivo_esperado_fidelizacion: esperadoMerge.objetivo_esperado_fidelizacion ?? !!objEspFinal.fidelizacion,
        objetivo_esperado_otro_cual: esperadoMerge.objetivo_esperado_otro_cual ?? (objEspFinal.otro_cual || ''),
      };
      const baseObj = tieneDatosReales ? informe : {
        objetivo_alcanzado_modelo_pedagogico: !!objEspFinal.modelo_pedagogico,
        objetivo_alcanzado_posicionamiento: !!objEspFinal.posicionamiento,
        objetivo_alcanzado_internacionalizacion: !!objEspFinal.internacionalizacion,
        objetivo_alcanzado_rsu: !!objEspFinal.rsu,
        objetivo_alcanzado_fidelizacion: !!objEspFinal.fidelizacion,
        objetivo_alcanzado_otro_cual: objEspFinal.otro_cual || '',
      };
      setObjAlcanzado({
        modelo_pedagogico: !!baseObj.objetivo_alcanzado_modelo_pedagogico,
        posicionamiento: !!baseObj.objetivo_alcanzado_posicionamiento,
        internacionalizacion: !!baseObj.objetivo_alcanzado_internacionalizacion,
        rsu: !!baseObj.objetivo_alcanzado_rsu,
        fidelizacion: !!baseObj.objetivo_alcanzado_fidelizacion,
        otro_cual: baseObj.objetivo_alcanzado_otro_cual || '',
      });

      // Precarga "antes" (planificado) para contrastar con el "despues" real al llenar el informe
      setParticipacionReal(informe?.participacion_real || String(esperadoApi.participacionEsperada ?? eventData?.Resultados?.[0]?.participacion_esperada ?? ''));
      setSatisfaccionReal(informe?.indice_satisfaccion_real || String(esperadoApi.satisfaccionEsperada ?? eventData?.Resultados?.[0]?.satisfaccion_esperada ?? ''));
      setOtrosResultadosReal(informe?.otros_resultados_real || String(esperadoApi.otrosResultadosEsperados ?? eventData?.Resultados?.[0]?.otros_resultados ?? ''));

      const egresosBase = (Array.isArray(informe?.egresos_reales) && informe.egresos_reales.length > 0)
        ? informe.egresos_reales
        : ((Array.isArray(esperadoApi.egresosEsperados) && esperadoApi.egresosEsperados.length > 0) ? esperadoApi.egresosEsperados : (eventData?.Egresos || []));
      const ingresosBase = (Array.isArray(informe?.ingresos_reales) && informe.ingresos_reales.length > 0)
        ? informe.ingresos_reales
        : ((Array.isArray(esperadoApi.ingresosEsperados) && esperadoApi.ingresosEsperados.length > 0) ? esperadoApi.ingresosEsperados : (eventData?.Ingresos || []));

      setEgresosReales(egresosBase.length > 0
        ? egresosBase.map(e => ({ descripcion: e.descripcion || '', cantidad: String(e.cantidad ?? ''), precio_unitario: String(e.precio_unitario ?? ''), total: Number(e.total) || 0 }))
        : [emptyEgresoRow()]);
      setIngresosReales(ingresosBase.length > 0
        ? ingresosBase.map(i => ({ descripcion: i.descripcion || '', cantidad: String(i.cantidad ?? ''), precio_unitario: String(i.precio_unitario ?? ''), total: Number(i.total) || 0 }))
        : [emptyIngresoRow()]);

      setInfoPrensa(informe?.info_prensa || '');
      setAnalisisDesviaciones(informe?.analisis_desviaciones || '');
      setLeccionesAprendidas(informe?.lecciones_aprendidas || '');
      setEsperado(esperadoMerge);
    } catch (err) {
      setError('Error al cargar los datos: ' + (err.response?.data?.message || err.message));
    } finally {
      setLoading(false);
    }
  }, [eventId, router]);

  useEffect(() => {
    if (eventId) fetchAllData();
    else { setError('No se proporcionó un ID de evento.'); setLoading(false); }
  }, [fetchAllData, eventId]);

  const updateRow = (setter, rows, index, field, value) => {
    if (!Array.isArray(rows)) return;
    const updated = [...rows];
    updated[index] = { ...updated[index], [field]: value };
    if (field === 'cantidad' || field === 'precio_unitario') {
      const cantidad = parseFloat(updated[index].cantidad) || 0;
      const precio = parseFloat(updated[index].precio_unitario) || 0;
      updated[index].total = cantidad * precio;
    }
    setter(updated);
  };

  const handleFinalizarInforme = () => {
    const confirmarYFinalizar = () => handleGuardar('finalizado');

    if (Platform.OS === 'web') {
      const confirmado = window.confirm(
        '¿Estás seguro de finalizar este informe? El evento pasará a Fase 5 (Cierre e informe) y no podrá ser modificado.'
      );
      if (confirmado) confirmarYFinalizar();
    } else {
      Alert.alert(
        'Finalizar Informe',
        '¿Estás seguro de finalizar este informe? El evento pasará a Fase 5 (Cierre e informe) y no podrá ser modificado.',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Sí, finalizar', style: 'destructive', onPress: confirmarYFinalizar }
        ]
      );
    }
  };

  const addRow = (setter, rows) => {
    if (!Array.isArray(rows)) return;
    setter([...rows, emptyEgresoRow()]);
  };
  
  const removeRow = (setter, rows, index) => {
    if (!Array.isArray(rows)) return;
    setter(rows.filter((_, i) => i !== index));
  };

  // CORRECCIÓN 2: Blindar el .reduce para que nunca falle si el estado no es un array
  const totalEgresosReal = Array.isArray(egresosReales) ? egresosReales.reduce((sum, e) => sum + (Number(e.total) || 0), 0) : 0;
  const totalIngresosReal = Array.isArray(ingresosReales) ? ingresosReales.reduce((sum, i) => sum + (Number(i.total) || 0), 0) : 0;
  const balanceReal = totalIngresosReal - totalEgresosReal;

  const totalEgresosEsperado = event?.presupuesto?.total_egresos || 0;
  const totalIngresosEsperado = event?.presupuesto?.total_ingresos || 0;
  const balanceEsperado = event?.presupuesto?.balance || 0;
  const esperadoCalc = {
    segmento_esperado_estudiantes: esperado?.segmento_esperado_estudiantes ?? event?.segmento_esperado?.estudiantes,
    segmento_esperado_docentes: esperado?.segmento_esperado_docentes ?? event?.segmento_esperado?.docentes,
    segmento_esperado_publico_externo: esperado?.segmento_esperado_publico_externo ?? event?.segmento_esperado?.publico_externo,
    segmento_esperado_influencers: esperado?.segmento_esperado_influencers ?? event?.segmento_esperado?.influencers,
    segmento_esperado_otro_cantidad: esperado?.segmento_esperado_otro_cantidad ?? event?.segmento_esperado?.otro_cantidad,
    objetivo_esperado_modelo_pedagogico: esperado?.objetivo_esperado_modelo_pedagogico ?? event?.objetivos_esperados?.modelo_pedagogico,
    objetivo_esperado_posicionamiento: esperado?.objetivo_esperado_posicionamiento ?? event?.objetivos_esperados?.posicionamiento,
    objetivo_esperado_internacionalizacion: esperado?.objetivo_esperado_internacionalizacion ?? event?.objetivos_esperados?.internacionalizacion,
    objetivo_esperado_rsu: esperado?.objetivo_esperado_rsu ?? event?.objetivos_esperados?.rsu,
    objetivo_esperado_fidelizacion: esperado?.objetivo_esperado_fidelizacion ?? event?.objetivos_esperados?.fidelizacion,
    participacionEsperada: esperado?.participacionEsperada ?? event?.resultados?.participacion_esperada,
    satisfaccionEsperada: esperado?.satisfaccionEsperada ?? event?.resultados?.satisfaccion_esperada,
  };

  const handleGuardar = async (estadoFinal) => {
    console.log('🔵 [handleGuardar] Iniciando guardado. Estado:', estadoFinal);
    setSaving(true);
    try {
      const token = await getTokenAsync();
      if (!token) throw new Error('Token inválido');
      
      console.log(' Egresos reales antes de filtrar:', egresosReales);
      console.log('📊 Ingresos reales antes de filtrar:', ingresosReales);

      const payload = {
        segmento_alcanzado_estudiantes: Number(segAlcanzado.estudiantes) || 0,
        segmento_alcanzado_docentes: Number(segAlcanzado.docentes) || 0,
        segmento_alcanzado_publico_externo: Number(segAlcanzado.publico_externo) || 0,
        segmento_alcanzado_influencers: Number(segAlcanzado.influencers) || 0,
        segmento_alcanzado_otro_cual: segAlcanzado.otro_cual,
        segmento_alcanzado_otro_cantidad: Number(segAlcanzado.otro_cantidad) || 0,
        objetivo_alcanzado_modelo_pedagogico: objAlcanzado.modelo_pedagogico,
        objetivo_alcanzado_posicionamiento: objAlcanzado.posicionamiento,
        objetivo_alcanzado_internacionalizacion: objAlcanzado.internacionalizacion,
        objetivo_alcanzado_rsu: objAlcanzado.rsu,
        objetivo_alcanzado_fidelizacion: objAlcanzado.fidelizacion,
        objetivo_alcanzado_otro_cual: objAlcanzado.otro_cual,
        participacion_real: participacionReal,
        indice_satisfaccion_real: satisfaccionReal,
        otros_resultados_real: otrosResultadosReal,
        // CORRECCIÓN 3: Blindar el .filter
        egresos_reales: Array.isArray(egresosReales) ? egresosReales.filter(e => e.descripcion || e.cantidad || e.precio_unitario) : [],
        ingresos_reales: Array.isArray(ingresosReales) ? ingresosReales.filter(i => i.descripcion || i.cantidad || i.precio_unitario) : [],
        info_prensa: infoPrensa,
        analisis_desviaciones: analisisDesviaciones,
        lecciones_aprendidas: leccionesAprendidas,
        estado: estadoFinal,
      };
      console.log('📤 Payload final a enviar:', JSON.stringify(payload, null, 2));

      const url = `${API_BASE_URL}/eventos/${eventId}/informe`;
      console.log('🔵 [handleGuardar] Enviando petición a:', url);

      const response = await axios.post(url, payload, {
        headers: { Authorization: `Bearer ${token}` },
      });
      
      console.log('🟢 [handleGuardar] ÉXITO DEL SERVIDOR:', response.data);
      
      await fetchAllData();
      if (estadoFinal === 'finalizado') {
        setReadOnly(true);
        setModoEdicionInforme(false);
      } else {
        setModoEdicionInforme(true);
      }
      
      Alert.alert(
        'Éxito',
        estadoFinal === 'finalizado'
          ? 'El informe ha sido finalizado y guardado correctamente.'
          : 'El borrador se ha guardado correctamente.'
      );
      
    } catch (err) {
      console.error('[handleGuardar] ERROR:', err.response?.data || err.message);
      Alert.alert('Error', 'No se pudo guardar el informe: ' + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const buildInformeHtml = () => {
    const esc = (value) => String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    const formatDateHtml = (dateString) => {
      if (!dateString) return 'No especificada';
      try {
        const date = parseLocalDate(dateString);
        if (!date) return dateString;
        return date.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' });
      } catch { return dateString; }
    };

    const actividadesBloque = (titulo, lista) => {
      if (!Array.isArray(lista) || lista.length === 0) return '';
      return `
        <div class="section">
          <div class="section-title">${esc(titulo)}</div>
          <table class="main-table">
            ${lista.map((a) => `
              <tr>
                <td class="t-label">${esc(a?.nombre || 'Actividad')}</td>
                <td>
                  <strong>Responsable:</strong> ${esc(a?.responsable || 'No especificado')}<br/>
                  <strong>Inicio:</strong> ${esc(formatDateHtml(a?.fecha_inicio))} &nbsp;|&nbsp;
                  <strong>Fin:</strong> ${esc(formatDateHtml(a?.fecha_fin))}
                </td>
              </tr>
            `).join('')}
          </table>
        </div>`;
    };

    const estadoLabel = STATUS_LABELS[String(event?.status || '').toLowerCase()] || event?.status || 'Sin estado';
    const generadoEn = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    const fasesRow = Array.isArray(event?.fases) && event.fases.length > 0
      ? (event.fases.map((f) => (f?.nrofase ? `Fase ${f.nrofase}` : null)).filter(Boolean).join(' - ') || `Fase ${event?.idfase || 1}`)
      : `Fase ${event?.idfase || 1}`;
    const layoutImgUri = event?.layout?.url_imagen ? `${API_BASE_URL}/uploads/${event.layout.url_imagen}` : null;

    const objetivosPDIHtml = Array.isArray(event?.objetivosPDI) && event.objetivosPDI.length > 0
      ? `<ul>${event.objetivosPDI.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`
      : '<span class="muted">No registrados.</span>';

    const tiposEventoHtml = Array.isArray(event?.tiposEvento) && event.tiposEvento.length > 0
      ? `<ul>${event.tiposEvento.map((t) => `<li>${esc(t?.nombretipo || 'Tipo')}</li>`).join('')}</ul>`
      : '<span class="muted">No registrados.</span>';

    const comiteHtml = Array.isArray(event?.comite) && event.comite.length > 0
      ? `<table class="main-table">${event.comite.map((m) => {
          const nombre = [m?.nombre, m?.apellidopat, m?.apellidomat].filter(Boolean).join(' ') || 'Miembro';
          const rol = m?.role === 'academico' ? 'Académico' : (m?.role || 'Miembro');
          return `<tr><td class="t-label">${esc(nombre)}</td><td>${esc(rol)} · ${esc(m?.email || 'Sin correo')}</td></tr>`;
        }).join('')}</table>`
      : '<span class="muted">No registrado.</span>';

    const recursosHtml = Array.isArray(event?.recursos) && event.recursos.length > 0
      ? (() => {
          const labels = { tecnologico: 'Tecnológicos', mobiliario: 'Mobiliario', vajilla: 'Vajilla' };
          const blocks = ['tecnologico', 'mobiliario', 'vajilla'].map((tipo) => {
            const items = event.recursos.filter((r) => r?.recurso_tipo === tipo);
            if (items.length === 0) return '';
            return `<div class="detail-row"><span class="label">${labels[tipo]}:</span> ${esc(items.map((r) => `${r?.cantidad || 1} x ${r?.nombre_recurso || 'Recurso'}`).join(', '))}</div>`;
          }).filter(Boolean).join('');
          return blocks || '<span class="muted">No registrados.</span>';
        })()
      : '<span class="muted">No registrados.</span>';

    const serviciosHtml = Array.isArray(event?.serviciosContratados) && event.serviciosContratados.length > 0
      ? `<table class="main-table">${event.serviciosContratados.map((s) => `
          <tr>
            <td class="t-label">${esc(s?.nombreservicio || 'Servicio')}</td>
            <td>
              ${s?.caracteristicas ? `<strong>Características:</strong> ${esc(s.caracteristicas)}<br/>` : ''}
              <strong>Fecha entrega:</strong> ${esc(formatDateHtml(s?.fechadeentrega))}
              ${s?.observaciones ? `<br/><strong>Obs:</strong> ${esc(s.observaciones)}` : ''}
            </td>
          </tr>`).join('')}</table>`
      : '<span class="muted">No registrados.</span>';

    const moneyTable = (rows) => {
      if (!Array.isArray(rows) || rows.length === 0) return '<div class="muted">Sin registros.</div>';
      return `
        <table class="money-table">
          <thead><tr><th>Descripción</th><th>Cant.</th><th>Precio</th><th>Total</th></tr></thead>
          <tbody>
            ${rows.map((item) => `
              <tr>
                <td>${esc(item?.descripcion || '-')}</td>
                <td class="num" style="text-align:center">${item?.cantidad ?? 0}</td>
                <td class="num" style="text-align:right">Bs ${(Number(item?.precio_unitario) || 0).toFixed(2)}</td>
                <td class="num strong" style="text-align:right">Bs ${(Number(item?.total) || 0).toFixed(2)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>`;
    };

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Informe del Evento - ${esc(event?.title || 'Evento')}</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 11pt; color: #1a1a1a; background: #fff; }
    .cover { width: 210mm; min-height: 297mm; padding: 28mm 24mm 24mm 24mm; display: flex; flex-direction: column; justify-content: space-between; page-break-after: always; }
    .cover-brand { font-size: 10pt; font-weight: 700; letter-spacing: 2px; text-transform: uppercase; color: #6A0D0D; border-bottom: 2px solid #C4421A; padding-bottom: 10px; margin-bottom: 28mm; }
    .cover-eyebrow { font-size: 9pt; letter-spacing: 3px; text-transform: uppercase; color: #666; margin-bottom: 10px; }
    .cover-title { font-size: 26pt; font-weight: 700; color: #111; line-height: 1.2; margin-bottom: 10px; }
    .cover-sub { font-size: 13pt; color: #444; margin-bottom: 18mm; }
    .cover-meta { border-top: 1px solid #ddd; padding-top: 10px; display: flex; gap: 24px; flex-wrap: wrap; }
    .cover-meta-item { font-size: 9pt; color: #444; } .cover-meta-item strong { display: block; font-size: 8pt; text-transform: uppercase; letter-spacing: 1px; color: #888; margin-bottom: 2px; }
    .cover-footer { font-size: 8pt; color: #888; border-top: 1px solid #eee; padding-top: 10px; display: flex; justify-content: space-between; }
    .content { padding: 16mm 18mm 18mm 18mm; }
    .doc-header { border-bottom: 2px solid #C4421A; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; gap: 12px; align-items: flex-end; }
    .doc-header h1 { font-size: 15pt; color: #111; } .doc-header p { font-size: 9pt; color: #666; margin-top: 4px; }
    .doc-header .status { font-size: 9pt; font-weight: 700; color: #6A0D0D; text-transform: uppercase; }
    .section { margin-bottom: 14px; page-break-inside: avoid; }
    .section-title { font-size: 10pt; font-weight: 700; color: #6A0D0D; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 1px solid #e5e5e5; padding-bottom: 4px; margin-bottom: 8px; }
    .detail-row { font-size: 10pt; color: #333; margin-bottom: 5px; line-height: 1.5; }
    .label { font-weight: 700; color: #111; }
    .muted { color: #777; font-style: italic; }
    ul { margin: 4px 0 0 18px; } li { margin-bottom: 3px; font-size: 10pt; color: #333; }
    .main-table, .money-table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 9.5pt; }
    .main-table td, .money-table td, .money-table th { border: 1px solid #ddd; padding: 6px 8px; vertical-align: top; }
    .money-table th { background: #f7f7f7; font-size: 9pt; text-align: left; }
    .t-label { width: 28%; font-weight: 700; background: #fafafa; }
    .num { white-space: nowrap; }
    .strong { font-weight: 700; }
    .positive { color: #1e8e3e; font-weight: 700; }
    .negative { color: #c0392b; font-weight: 700; }
    .balance { margin-top: 8px; font-weight: 700; font-size: 10pt; }
    @media screen {
      body { background: #eef2f6; padding: 16px; }
      .cover, .content { background: #fff; margin: 0 auto 16px auto; box-shadow: 0 2px 12px rgba(0,0,0,.12); max-width: 210mm; width: 100%; }
      .cover { min-height: auto; padding: 24mm 20mm; }
      .content { padding: 16mm 20mm; }
    }
    @media print {
      body { background: #fff; padding: 0; }
      .cover, .content { box-shadow: none; margin: 0; width: 210mm; max-width: none; }
      .cover { min-height: 297mm; padding: 28mm 24mm 24mm 24mm; }
      .content { padding: 16mm 18mm 18mm 18mm; }
    }
  </style>
</head>
<body>
  <div class="cover">
    <div>
      <div class="cover-brand">UNIFRANZ · Dirección de Asuntos Estudiantiles</div>
      <div class="cover-eyebrow">Documento oficial</div>
      <div class="cover-title">Informe del Evento</div>
      <div class="cover-sub">${esc(event?.title || 'Sin título')}</div>
      <div class="cover-meta">
        <div class="cover-meta-item"><strong>Fecha</strong>${esc(event?.date || 'No definida')}</div>
        <div class="cover-meta-item"><strong>Ubicación</strong>${esc(event?.location || 'No definida')}</div>
        <div class="cover-meta-item"><strong>Estado</strong>${esc(estadoLabel)}</div>
        <div class="cover-meta-item"><strong>Fase</strong>${esc(fasesRow)}</div>
      </div>
    </div>
    <div class="cover-footer"><span>Generado el ${esc(generadoEn)}</span><span>Uso interno</span></div>
  </div>

  <div class="content">
    <div class="doc-header">
      <div>
        <h1>${esc(event?.title || 'Informe del evento')}</h1>
        <p>${esc(event?.date || 'Sin fecha')} · ${esc(event?.time || 'Sin hora')} · ${esc(event?.location || 'Sin ubicación')}</p>
      </div>
      <div class="status">${esc(estadoLabel)}</div>
    </div>

    <div class="section">
      <div class="section-title">Información General</div>
      <div class="detail-row"><span class="label">Modalidad:</span> ${esc(event?.modalidad || 'No especificada')}</div>
      <div class="detail-row"><span class="label">Tipo de evento:</span> ${esc(event?.tipoEventoPrincipal || 'No especificado')}</div>
      <div class="detail-row"><span class="label">Responsable:</span> ${esc(event?.responsable || 'No asignado')}</div>
      <div class="detail-row"><span class="label">Descripción:</span> ${esc(event?.descripcion || 'Sin descripción')}</div>
      <div class="detail-row"><span class="label">Objetivo:</span> ${esc(event?.objetivo || 'No definido')}</div>
      <div class="detail-row"><span class="label">Público objetivo:</span> ${esc(event?.publicoObjetivo || 'No definido')}</div>
    </div>

    <div class="section"><div class="section-title">Objetivos del PDI Institucional</div>${objetivosPDIHtml}</div>
    <div class="section"><div class="section-title">Tipos de Evento</div>${tiposEventoHtml}</div>
    <div class="section"><div class="section-title">Comité del Evento</div>${comiteHtml}</div>
    ${actividadesBloque('Actividades Previas', event?.actividadesPrevias)}
    ${actividadesBloque('Actividades Durante el Evento', event?.actividadesDurante)}
    ${actividadesBloque('Actividades Después del Evento', event?.actividadesPost)}
    <div class="section"><div class="section-title">Servicios Contratados</div>${serviciosHtml}</div>
    <div class="section"><div class="section-title">Recursos Solicitados</div>${recursosHtml}</div>
    ${event?.layout ? `<div class="section"><div class="section-title">Layout / Mapa</div>${layoutImgUri ? `<img src="${esc(layoutImgUri)}" style="width:100%;max-width:520px;border:1px solid #ddd;border-radius:6px;margin-bottom:6px;" />` : ''}<div class="detail-row">${esc(event.layout?.nombre || 'Layout')}</div></div>` : ''}

    ${event?.presupuesto ? `
    <div class="section">
      <div class="section-title">Presupuesto del Evento</div>
      <h3 style="font-size:10pt;margin:6px 0;">Egresos</h3>
      ${moneyTable(event?.egresos)}
      <div class="detail-row"><span class="label">Total egresos:</span> <span class="negative">Bs ${(Number(event?.presupuesto?.total_egresos) || 0).toFixed(2)}</span></div>
      <h3 style="font-size:10pt;margin:10px 0 6px;">Ingresos</h3>
      ${moneyTable(event?.ingresos)}
      <div class="detail-row"><span class="label">Total ingresos:</span> <span class="positive">Bs ${(Number(event?.presupuesto?.total_ingresos) || 0).toFixed(2)}</span></div>
      <div class="balance">Balance económico: Bs ${(Number(event?.presupuesto?.balance) || 0).toFixed(2)}</div>
    </div>` : ''}

    ${event?.resultados ? `
    <div class="section">
      <div class="section-title">Resultados Esperados</div>
      ${event.resultados?.participacion_esperada ? `<div class="detail-row"><span class="label">Participación:</span> ${esc(event.resultados.participacion_esperada)}</div>` : ''}
      ${event.resultados?.satisfaccion_esperada ? `<div class="detail-row"><span class="label">Satisfacción:</span> ${esc(event.resultados.satisfaccion_esperada)}</div>` : ''}
      ${event.resultados?.otros_resultados ? `<div class="detail-row"><span class="label">Otros:</span> ${esc(event.resultados.otros_resultados)}</div>` : ''}
    </div>` : ''}

    <div class="section">
      <div class="section-title">Conclusiones y Recomendaciones</div>
      <div class="detail-row"><span class="label">Conclusiones:</span><br/>${esc(event?.informe?.conclusion || event?.conclusion || 'Sin conclusiones registradas.')}</div>
      <div class="detail-row" style="margin-top:8px;"><span class="label">Recomendaciones:</span><br/>${esc(event?.informe?.recomendaciones || event?.recomendaciones || 'Sin recomendaciones registradas.')}</div>
    </div>
  </div>
</body>
</html>`;
  };

  const generarPDF = async () => {
    const html = buildInformeHtml();
    if (Platform.OS === 'web') {
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        Alert.alert('Error', 'Permite ventanas emergentes para ver el PDF.');
        return;
      }
      const toolbar = `
        <style>
          .pdf-toolbar{position:fixed;top:12px;right:12px;z-index:9999;display:flex;align-items:center;gap:8px;padding:8px 10px;background:#fff;border:1px solid #E6E9EF;border-radius:10px;box-shadow:0 6px 20px rgba(0,0,0,.14);font-family:'Segoe UI',Arial,sans-serif;font-size:12px;color:#475569}
          .pdf-toolbar button{padding:7px 13px;border:0;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700}
          .pdf-toolbar .print{background:#C44200;color:#fff}
          .pdf-toolbar .close{background:#F1F5F9;color:#334155}
          @media print{.pdf-toolbar{display:none!important}}
        </style>
        <div class="pdf-toolbar">
          <span>Vista previa del PDF</span>
          <button class="print" onclick="window.print()">Imprimir PDF</button>
          <button class="close" onclick="window.close()">Cerrar</button>
        </div>
        <script>window.focus();</script>`;
      printWindow.document.title = 'Vista previa PDF - Informe';
      printWindow.document.write(html.replace('</body>', `${toolbar}</body>`));
      printWindow.document.close();
      return;
    }
    try {
      const result = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, { UTI: '.pdf', mimeType: 'application/pdf', dialogTitle: 'Compartir Informe del Evento' });
      }
    } catch (err) {
      Alert.alert('Error', 'No se pudo generar el PDF: ' + err.message);
    }
  };

  const buildRegistroParticipantesHtml = () => {
    const filasEstudiantes = (Array.isArray(inscritos) ? inscritos : []).map((est, i) => `
      <tr>
        <td class="num">${i + 1}</td>
        <td class="nombre">${est.nombre || ''}</td>
        <td></td>
        <td></td>
        <td>${est.codigoestudiante || ''}</td>
        <td>${est.carrera || ''}</td>
        <td>${est.semestre || ''}</td>
        <td class="correo">${est.email || ''}</td>
        <td>${est.telefono || ''}</td>
      </tr>`).join('');

    const filasVacias = Array.from({ length: 15 }).map((_, i) => `
      <tr>
        <td class="num">${(Array.isArray(inscritos) ? inscritos.length : 0) + i + 1}</td>
        <td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td>
      </tr>`).join('');

    return `<html><head><meta charset="UTF-8"><style>
      @page { margin: 1cm; }
      body { font-family: Arial, sans-serif; color: #1e293b; }
      .header { display: flex; align-items: center; justify-content: space-between; border: 1px solid #333; }
      .header .logo { padding: 10px 16px; font-weight: bold; font-size: 15px; border-right: 1px solid #333; }
      .header .logo small { display: block; font-weight: normal; font-size: 10px; font-style: italic; }
      .header .title { flex: 1; text-align: center; font-weight: bold; font-size: 16px; }
      .header .code { padding: 10px; font-size: 10px; border-left: 1px solid #333; text-align: right; }
      .infoTable { width: 100%; border-collapse: collapse; margin-top: 4px; }
      .infoTable td { border: 1px solid #333; padding: 5px 8px; font-size: 12px; }
      .infoTable td.label { width: 25%; font-weight: bold; background: #f1f1f1; }
      .mainTable { width: 100%; border-collapse: collapse; margin-top: 10px; }
      .mainTable th, .mainTable td { border: 1px solid #333; padding: 4px 6px; font-size: 10px; text-align: center; }
      .mainTable thead .groupRow th { background: #94a3b8; color: #fff; font-size: 11px; }
      .mainTable thead .colRow th { background: #e2e8f0; font-size: 10px; }
      .mainTable td.num { width: 3%; }
      .mainTable td.nombre, .mainTable td.correo { text-align: left; }
      .mainTable tr { height: 22px; }
    </style></head><body>
      <div class="header">
        <div class="logo">UNIFRANZ<small>Internacionalízate</small></div>
        <div class="title">REGISTRO DE PARTICIPANTES</div>
        <div class="code">RG-CI-M<br/>V1.0</div>
      </div>
      <table class="infoTable">
        <tr><td class="label">Nombre del Evento</td><td>${event?.title || ''}</td></tr>
        <tr><td class="label">Lugar del Evento</td><td>${event?.location || ''}</td></tr>
        <tr><td class="label">Fecha de Realización</td><td>${event?.date || ''}</td></tr>
        <tr><td class="label">Hora del Evento</td><td>${event?.time || ''}</td></tr>
        <tr><td class="label">Responsable del Evento</td><td>${event?.responsable || ''}</td></tr>
      </table>
      <table class="mainTable">
        <thead>
          <tr class="groupRow">
            <th rowspan="2">N°</th>
            <th rowspan="2">Nombre</th>
            <th colspan="2">Público externo / colaboradores</th>
            <th colspan="5">Estudiantes</th>
          </tr>
          <tr class="colRow">
            <th>CI</th>
            <th>Institución</th>
            <th>Código estudiante</th>
            <th>Carrera</th>
            <th>Semestre</th>
            <th>Correo electrónico</th>
            <th>Teléfono</th>
          </tr>
        </thead>
        <tbody>
          ${filasEstudiantes}
          ${filasVacias}
        </tbody>
      </table>
    </body></html>`;
  };

  const generarPDFRegistro = async () => {
    const html = buildRegistroParticipantesHtml();
    if (Platform.OS === 'web') {
      const printWindow = window.open('', '_blank');
      printWindow.document.write(`${html}<script>setTimeout(() => { window.print(); window.close(); }, 500);</script>`);
      printWindow.document.close();
      return;
    }
    try {
      const result = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, { UTI: '.pdf', mimeType: 'application/pdf', dialogTitle: 'Compartir Registro de Participantes' });
      }
    } catch (err) {
      Alert.alert('Error', 'No se pudo generar el PDF: ' + err.message);
    }
  };

  const verInscritos = async () => {
    setShowInscritos(true);
    setLoadingInscritos(true);
    try {
      const token = await getTokenAsync();
      const res = await axios.get(`${API_BASE_URL}/estudiantes/estudiantes-inscritos-evento/${eventId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setInscritos(Array.isArray(res.data.estudiantes) ? res.data.estudiantes : []);
    } catch (err) {
      Alert.alert('Error', 'No se pudo cargar la lista de inscritos: ' + (err.response?.data?.message || err.message));
    } finally {
      setLoadingInscritos(false);
    }
  };

  if (loading) {
    return <View style={styles.centered}><ActivityIndicator size="large" color={COLORS.primary} /><Text style={styles.loadingText}>Cargando...</Text></View>;
  }
  if (error) {
    return <View style={styles.centered}><Ionicons name="alert-circle-outline" size={50} color={COLORS.accent} /><Text style={styles.errorText}>{error}</Text></View>;
  }

  return (
    <View style={styles.screenContainer}>
      <ScrollView ref={scrollRef} style={styles.container} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
      {/* HERO CARD */}
      <View style={styles.heroCard}>
        {event.imageUrl ? (
          <View style={styles.heroImageWrap}>
            <Image source={{ uri: event.imageUrl }} style={styles.heroImage} resizeMode="cover" />
            <View style={styles.heroFade} />
          </View>
        ) : (
          <View style={styles.heroImagePlaceholder}>
            <Ionicons name="calendar-clear-outline" size={42} color="rgba(255,255,255,0.85)" />
            <Text style={styles.heroPlaceholderText}>Evento académico</Text>
          </View>
        )}
        <View style={styles.heroBody}>
          <View style={styles.heroTopRow}>
            <Text style={styles.eventTitle} numberOfLines={2}>{event.title}</Text>
            <StatusPill status={event.status} />
          </View>
          <Text style={styles.heroSub} numberOfLines={2}>
            {[event.date, event.time, event.location].filter(Boolean).join(' · ') || 'Sin fecha y ubicación especificadas'}
          </Text>
          <PhaseTimeline current={event.idfase} />
        </View>
      </View>

      {/* DATOS GENERALES - META CHIP GRID */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Datos Generales</Text>
        <View style={styles.metaGrid}>
          <MetaChip icon="calendar-outline" text={`Fecha: ${event.date}`} color={COLORS.primary} />
          <MetaChip icon="time-outline" text={`Hora: ${event.time}`} color={COLORS.secondary} />
          <MetaChip icon="location-outline" text={`Lugar: ${event.location}`} color={COLORS.primary} />
        </View>
      </View>

      {/* ASISTENCIA */}
      {event?.id && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Asistencia</Text>
          <Text style={styles.detailText}>Escanea el pase QR del estudiante para registrar su asistencia al evento.</Text>
          <TouchableOpacity
            style={styles.scanButton}
            onPress={() => router.push(`/admin/EscanearAsistencia?eventId=${event.id}`)}
            accessibilityRole="button"
            accessibilityLabel="Escanear asistencia"
          >
            <Ionicons name="qr-code-outline" size={20} color={COLORS.white} />
            <Text style={styles.inscritosButtonText}>Escanear asistencia</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* RESPONSABLE */}
      {event.idfase >= 2 && event.responsable && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Responsable del Evento</Text>
          <View style={styles.detailRow}>
            <Ionicons name="person-outline" size={20} color={COLORS.primary} style={styles.detailIcon} />
            <Text style={styles.detailText}>{event.responsable}</Text>
          </View>
        </View>
      )}

      {/* ACTIVIDADES PREVIAS */}
      {event.idfase >= 2 && event.actividadesPrevias && event.actividadesPrevias.length > 0 && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Actividades Previas</Text>
          {event.actividadesPrevias.map((act, index) => (
            <View key={index} style={styles.activityItem}>
              <View style={styles.activityHeader}>
                <Ionicons name="list-circle-outline" size={20} color={COLORS.primary} />
                <Text style={styles.activityTitle}>{act.nombre || `Actividad ${index + 1}`}</Text>
              </View>
              <View style={styles.activityDetails}>
                <View style={styles.activityDetailRow}>
                  <Ionicons name="person-outline" size={16} color={COLORS.grayText} />
                  <Text style={styles.activityDetailText}>Responsable: {act.responsable || 'No especificado'}</Text>
                </View>
                <View style={styles.activityDetailRow}>
                  <Ionicons name="calendar-outline" size={16} color={COLORS.grayText} />
                  <Text style={styles.activityDetailText}>Inicio: {formatDate(act.fecha_inicio)}</Text>
                </View>
                <View style={styles.activityDetailRow}>
                  <Ionicons name="calendar-outline" size={16} color={COLORS.grayText} />
                  <Text style={styles.activityDetailText}>Fin: {formatDate(act.fecha_fin)}</Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* ACTIVIDADES DURANTE */}
      {event.idfase >= 2 && event.actividadesDurante && event.actividadesDurante.length > 0 && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Actividades Durante el Evento</Text>
          {event.actividadesDurante.map((act, index) => (
            <View key={index} style={styles.activityItem}>
              <View style={styles.activityHeader}>
                <Ionicons name="play-circle-outline" size={20} color={COLORS.success} />
                <Text style={styles.activityTitle}>{act.nombre || `Actividad ${index + 1}`}</Text>
              </View>
              <View style={styles.activityDetails}>
                <View style={styles.activityDetailRow}>
                  <Ionicons name="person-outline" size={16} color={COLORS.grayText} />
                  <Text style={styles.activityDetailText}>Responsable: {act.responsable || 'No especificado'}</Text>
                </View>
                <View style={styles.activityDetailRow}>
                  <Ionicons name="calendar-outline" size={16} color={COLORS.grayText} />
                  <Text style={styles.activityDetailText}>Inicio: {formatDate(act.fecha_inicio)}</Text>
                </View>
                <View style={styles.activityDetailRow}>
                  <Ionicons name="calendar-outline" size={16} color={COLORS.grayText} />
                  <Text style={styles.activityDetailText}>Fin: {formatDate(act.fecha_fin)}</Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* ACTIVIDADES POST */}
      {event.idfase >= 2 && event.actividadesPost && event.actividadesPost.length > 0 && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Actividades Después del Evento</Text>
          {event.actividadesPost.map((act, index) => (
            <View key={index} style={styles.activityItem}>
              <View style={styles.activityHeader}>
                <Ionicons name="checkmark-done-outline" size={20} color={COLORS.info} />
                <Text style={styles.activityTitle}>{act.nombre || `Actividad ${index + 1}`}</Text>
              </View>
              <View style={styles.activityDetails}>
                <View style={styles.activityDetailRow}>
                  <Ionicons name="person-outline" size={16} color={COLORS.grayText} />
                  <Text style={styles.activityDetailText}>Responsable: {act.responsable || 'No especificado'}</Text>
                </View>
                <View style={styles.activityDetailRow}>
                  <Ionicons name="calendar-outline" size={16} color={COLORS.grayText} />
                  <Text style={styles.activityDetailText}>Inicio: {formatDate(act.fecha_inicio)}</Text>
                </View>
                <View style={styles.activityDetailRow}>
                  <Ionicons name="calendar-outline" size={16} color={COLORS.grayText} />
                  <Text style={styles.activityDetailText}>Fin: {formatDate(act.fecha_fin)}</Text>
                </View>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* SERVICIOS CONTRATADOS */}
      {event.serviciosContratados && event.serviciosContratados.length > 0 && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Servicios Contratados</Text>
          {event.serviciosContratados.map((serv, index) => (
            <View key={index} style={styles.serviceItem}>
              <View style={styles.serviceHeader}>
                <Ionicons name="build-outline" size={20} color={COLORS.purple} />
                <Text style={styles.serviceTitle}>{serv.nombreservicio || `Servicio ${index + 1}`}</Text>
              </View>
              <View style={styles.serviceDetails}>
                {serv.caracteristicas && <View style={styles.serviceDetailRow}><Ionicons name="list-outline" size={16} color={COLORS.grayText} /><Text style={styles.serviceDetailText}>Características: {serv.caracteristicas}</Text></View>}
                <View style={styles.serviceDetailRow}>
                  <Ionicons name="calendar-outline" size={16} color={COLORS.grayText} />
                  <Text style={styles.serviceDetailText}>Fecha Entrega: {formatDate(serv.fechadeentrega)}</Text>
                </View>
                {serv.observaciones && <View style={styles.serviceDetailRow}><Ionicons name="document-text-outline" size={16} color={COLORS.grayText} /><Text style={styles.serviceDetailText}>Obs: {serv.observaciones}</Text></View>}
              </View>
            </View>
          ))}
        </View>
      )}

      {/* LAYOUT */}
      {event.layout && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Layout del Evento</Text>
          {event.layout.url_imagen ? (
            <Image source={{ uri: `https://unibackend-production-8e63e137.up.railway.app/uploads/${event.layout.url_imagen}` }} style={styles.layoutImage} resizeMode="contain" />
          ) : (
            <View style={styles.layoutPlaceholder}>
              <Ionicons name="image-outline" size={50} color={COLORS.grayText} />
              <Text style={styles.layoutPlaceholderText}>{event.layout.nombre || `Layout ID: ${event.layout.idlayout}`}</Text>
            </View>
          )}
          {event.layout.nombre && <Text style={styles.layoutName}>{event.layout.nombre}</Text>}
        </View>
      )}

      {/* CREATOR */}
      {event.creador && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Propuesto por</Text>
          <Text style={styles.creatorName}>{event.creador.nombre}</Text>
          <Text style={styles.creatorRole}>Rol: {event.creador.role}</Text>
          <Text style={styles.creatorEmail}>Email: {event.creador.email}</Text>
        </View>
      )}

      {/* CLASIFICACIÓN */}
      {event.Clasificacion && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Clasificación Estratégica</Text>
          <Text style={styles.detailText}>• {event.Clasificacion.nombreClasificacion} - {event.Clasificacion.nombresubcategoria}</Text>
        </View>
      )}

      {/* TIPOS DE EVENTO */}
      {event.tiposEvento && event.tiposEvento.length > 0 && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Tipos de Evento</Text>
          {event.tiposEvento.map((tipo, index) => (
            <View key={index} style={styles.listItem}>
              <Ionicons name="pricetag-outline" size={16} color={COLORS.grayText} style={styles.listIcon} />
              <Text style={styles.listText}>{tipo.nombretipo || `Tipo ID ${tipo.idtipoevento}`}</Text>
            </View>
          ))}
        </View>
      )}

      {/* SEGMENTOS OBJETIVO */}
      {event.objetivosPDI && event.objetivosPDI.length > 0 && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Objetivos del PDI Institucional</Text>
          {event.objetivosPDI.map((pdi, index) => (
            <View key={index} style={styles.listItem}>
              <Text style={[styles.listText, { fontWeight: 'bold', color: COLORS.primary, marginRight: 8 }]}>{index + 1}.</Text>
              <Text style={styles.listText}>{pdi}</Text>
            </View>
          ))}
        </View>
      )}

      {/* RESULTADOS ESPERADOS */}
      {event?.resultados && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>🎯 Resultados Esperados</Text>
          {event.resultados.participacion_esperada && (
            <View style={styles.listItem}><Ionicons name="people-circle-outline" size={16} color={COLORS.grayText} style={styles.listIcon} /><Text style={styles.listText}>Participación: {event.resultados.participacion_esperada}</Text></View>
          )}
          {event.resultados.satisfaccion_esperada && (
            <View style={styles.listItem}>
              <Ionicons name="happy-outline" size={16} color={COLORS.grayText} style={styles.listIcon} />
              <Text style={styles.listText}>Satisfacción: {event.resultados.satisfaccion_esperada}</Text>
            </View>
          )}
          </View>
      )}
      {event.resultados.otros_resultados && (
            <View style={styles.listItem}>
              <Ionicons name="document-text-outline" size={16} color={COLORS.grayText} style={styles.listIcon} />
              <Text style={styles.listText}>Otros: {event.resultados.otros_resultados}</Text>
                </View>
      )}

      {/* RECURSOS SOLICITADOS */}
      {event?.recursos && event?.recursos.length > 0 && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Recursos Solicitados</Text>
          {['tecnologico', 'mobiliario', 'vajilla'].map(tipo => {
            const items = event.recursos.filter(r => r.recurso_tipo === tipo);
            if (items.length === 0) return null;
            const iconMap = { tecnologico: 'hardware-chip-outline', mobiliario: 'home-outline', vajilla: 'restaurant-outline' };
            const labelMap = { tecnologico: 'Tecnológicos', mobiliario: 'Mobiliario', vajilla: 'Vajilla' };
            return (
              <View key={tipo} style={styles.resourceCategory}>
                <Text style={styles.resourceCategoryTitle}>{labelMap[tipo]}</Text>
                {items.map((r, i) => (
                  <View key={i} style={styles.listItem}>
                    <Ionicons name={iconMap[tipo]} size={16} color={COLORS.grayText} style={styles.listIcon} />
                    <Text style={styles.listText}>{r.cantidad || 1} x {r.nombre_recurso}</Text>
                  </View>
                ))}
              </View>
            );
          })}
        </View>
      )}

      {/* PRESUPUESTO */}
      {event?.presupuesto && (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Presupuesto del Evento</Text>

          {event.egresos && event.egresos.length > 0 && (
            <View style={styles.budgetSubsection}>
              <View style={styles.budgetHeader}>
                <Ionicons name="arrow-down-circle" size={20} color={COLORS.logout} />
                <Text style={styles.budgetSubtitle}>Egresos</Text>
              </View>
              

              <View style={styles.budgetTableWrap}>
                <View style={styles.budgetTableHeader}>
                  <Text style={[styles.budgetCell, styles.budgetCellDesc]}>Descripción</Text>
                  <Text style={[styles.budgetCell, styles.budgetCellNum]}>Cant.</Text>
                  <Text style={[styles.budgetCell, styles.budgetCellNum]}>Precio</Text>
                  <Text style={[styles.budgetCell, styles.budgetCellNum]}>Total</Text>
                </View>

                {event.egresos.map((egreso, index) => (
                  <View key={egreso.idegreso || index} style={styles.budgetTableRow}>
                    <Text style={[styles.budgetCell, styles.budgetCellDesc]} numberOfLines={3}>{egreso.descripcion}</Text>
                    <Text style={[styles.budgetCell, styles.budgetCellNum]}>{egreso.cantidad}</Text>
                    <Text style={[styles.budgetCell, styles.budgetCellNum]}>Bs {parseFloat(egreso.precio_unitario).toFixed(2)}</Text>
                    <Text style={[styles.budgetCell, styles.budgetCellNum, styles.budgetCellTotal]}>Bs {parseFloat(egreso.total).toFixed(2)}</Text>
                  </View>
                ))}

                <View style={styles.budgetTotalRow}>
                  <Text style={[styles.budgetTotalLabel, { flex: 3 }]}>TOTAL EGRESOS:</Text>
                  <Text style={styles.budgetTotalValue}>Bs {(event.presupuesto.total_egresos || 0).toFixed(2)}</Text>
                </View>
              </View>
            </View>
          )}

          {event.ingresos && event.ingresos.length > 0 && (
            <View style={styles.budgetSubsection}>
              <View style={styles.budgetHeader}>
                <Ionicons name="arrow-up-circle" size={20} color={COLORS.success} />
                <Text style={styles.budgetSubtitle}>Ingresos</Text>
              </View>

              <View style={styles.budgetTableWrap}>
                <View style={styles.budgetTableHeader}>
                  <Text style={[styles.budgetCell, styles.budgetCellDesc]}>Descripción</Text>
                  <Text style={[styles.budgetCell, styles.budgetCellNum]}>Cant.</Text>
                  <Text style={[styles.budgetCell, styles.budgetCellNum]}>Precio</Text>
                  <Text style={[styles.budgetCell, styles.budgetCellNum]}>Total</Text>
                </View>

                {event.ingresos.map((ingreso, index) => (
                  <View key={ingreso.idingreso || index} style={styles.budgetTableRow}>
                    <Text style={[styles.budgetCell, styles.budgetCellDesc]} numberOfLines={3}>{ingreso.descripcion}</Text>
                    <Text style={[styles.budgetCell, styles.budgetCellNum]}>{ingreso.cantidad}</Text>
                    <Text style={[styles.budgetCell, styles.budgetCellNum]}>Bs {parseFloat(ingreso.precio_unitario).toFixed(2)}</Text>
                    <Text style={[styles.budgetCell, styles.budgetCellNum, styles.budgetCellTotal]}>Bs {parseFloat(ingreso.total).toFixed(2)}</Text>
                  </View>
                ))}
                </View>

                <View style={styles.budgetTotalRow}>
                  <Text style={[styles.budgetTotalLabel, { flex: 3 }]}>TOTAL INGRESOS:</Text>
                  <Text style={[styles.budgetTotalValue, { color: COLORS.success }]}>Bs {(event.presupuesto.total_ingresos || 0).toFixed(2)}</Text>
                </View>
              </View>
          )}

          <View style={styles.balanceFinal}>
            <Text style={styles.balanceFinalLabel}>BALANCE ECONÓMICO:</Text>
            <Text style={[
              styles.balanceFinalValue,
              { color: (event.presupuesto.balance || 0) >= 0 ? COLORS.success : COLORS.logout }
            ]}>Bs {(event.presupuesto.balance || 0).toFixed(2)}</Text>
          </View>
        </View>
      )}

      {/* FORMULARIO / RESUMEN INFORME */}
      <View style={styles.sectionCard} onLayout={(e) => { formYRef.current = e.nativeEvent.layout.y; }}>
        <View style={styles.formHeaderRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Informe del Evento</Text>
            <Text style={styles.formSubtitle}>
              {informeFinalizado ? 'Informe finalizado. Revise el resumen o descargue el PDF.' : 'Complete el informe según el formato oficial. Presione "Finalizar informe" para llenar los datos.'}
            </Text>
          </View>
          <View style={[styles.formStatusPill, informeFinalizado ? styles.formStatusPillDone : (modoEdicionInforme ? styles.formStatusPillEdit : styles.formStatusPillWarn)]}>
            <Ionicons name={informeFinalizado ? 'lock-closed-outline' : (modoEdicionInforme ? 'create-outline' : 'document-text-outline')} size={13} color={informeFinalizado ? COLORS.success : (modoEdicionInforme ? COLORS.primary : COLORS.warning)} />
            <Text style={[styles.formStatusPillText, { color: informeFinalizado ? COLORS.success : (modoEdicionInforme ? COLORS.primary : COLORS.warning) }]}>
              {informeFinalizado ? 'Finalizado' : (modoEdicionInforme ? 'Editando' : 'Pendiente')}
            </Text>
          </View>
        </View>

        {!informeFinalizado && !modoEdicionInforme ? (
          <View style={styles.formNotice}>
            <Ionicons name="information-circle-outline" size={18} color={canEditInforme ? COLORS.primary : COLORS.warning} />
            <Text style={styles.formNoticeText}>
              {canEditInforme
                ? 'El formulario se abrirá al presionar "Finalizar informe". Al finalizar se guardará y se mostrará el informe completo.'
                : 'Este informe aún no está finalizado. Solo el responsable o un admin puede completarlo.'}
            </Text>
          </View>
        ) : null}

        <Text style={styles.formSectionLabel}>I. Datos generales</Text>
        <View style={styles.summaryGrid}>
          <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Nombre del evento</Text><Text style={styles.summaryValue}>{event?.title || '—'}</Text></View>
          <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Lugar del evento</Text><Text style={styles.summaryValue}>{event?.location || '—'}</Text></View>
          <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Fecha de realización</Text><Text style={styles.summaryValue}>{event?.date || '—'}</Text></View>
          <View style={styles.summaryItem}><Text style={styles.summaryLabel}>Hora del evento</Text><Text style={styles.summaryValue}>{event?.time || '—'}</Text></View>
          <View style={[styles.summaryItem, { minWidth: '100%' }]}><Text style={styles.summaryLabel}>Responsable del evento</Text><Text style={styles.summaryValue}>{event?.responsable || event?.creador?.nombre || '—'}</Text></View>
        </View>

        <Text style={styles.formSectionLabel}>II. Resultados del evento</Text>
        <Text style={styles.inputLabel}>Segmento objetivo (esperado / alcanzado)</Text>
        {(() => {
          const rows = [
            ['Estudiantes', 'estudiantes', esperadoCalc?.segmento_esperado_estudiantes],
            ['Docentes', 'docentes', esperadoCalc?.segmento_esperado_docentes],
            ['P?blico externo', 'publico_externo', esperadoCalc?.segmento_esperado_publico_externo],
            ['Influencers', 'influencers', esperadoCalc?.segmento_esperado_influencers],
            ['Otro (cantidad)', 'otro_cantidad', esperadoCalc?.segmento_esperado_otro_cantidad],
          ];
          const hasEsp = (v) => v !== null && v !== undefined && String(v).trim() !== '' && !(Number(v) === 0);
          const hasReal = (k) => String(segAlcanzado?.[k] ?? '').trim() !== '' && !(Number(segAlcanzado?.[k]) === 0);
          const selected = rows.filter(([_, key, esp]) => hasEsp(esp) || (informeFinalizado && hasReal(key)) || (modoEdicionInforme && hasReal(key)));
          const visible = selected.length > 0 ? selected : rows.filter(([_, key, esp]) => hasEsp(esp) || hasReal(key));
          const finalRows = visible.length > 0 ? visible : rows.slice(0,1);
          return finalRows.map(([label, key, esp]) => (
            <View key={key} style={styles.compareRow}>
              <Text style={[styles.compareLabel, { flex: 1.2 }]}>{label}</Text>
              <View style={[styles.compareBox, { flex: 1 }]}><Text style={styles.compareBoxLabel}>Esperado</Text><Text style={styles.compareBoxValue}>{(esp ?? '') !== '' && esp !== null && esp !== undefined ? String(esp) : '?'}</Text></View>
              {modoEdicionInforme && canEditInforme ? (
                <TextInput style={[styles.numberInput, { flex: 1 }]} value={segAlcanzado[key]} onChangeText={(v) => setSegAlcanzado(prev => ({ ...prev, [key]: v }))} keyboardType="numeric" editable={!readOnly} placeholder="0" placeholderTextColor={COLORS.grayText} />
              ) : (
                <View style={[styles.compareBox, { flex: 1, backgroundColor: '#FFF7ED' }]}><Text style={styles.compareBoxLabel}>Alcanzado</Text><Text style={styles.compareBoxValue}>{segAlcanzado[key] || (informeFinalizado ? '0' : '?')}</Text></View>
              )}
            </View>
          ));
        })()}
        <View style={{ marginTop: 6 }}>
          <Text style={styles.inputLabel}>Otro (¿cuál?)</Text>
          {modoEdicionInforme && canEditInforme ? (
            <TextInput style={[styles.inputBase, readOnly && styles.inputDisabled]} value={segAlcanzado.otro_cual} onChangeText={(v) => setSegAlcanzado(prev => ({ ...prev, otro_cual: v }))} editable={!readOnly} placeholder="Especifique otro segmento" placeholderTextColor={COLORS.grayText} />
          ) : (
            <Text style={styles.summaryValue}>{segAlcanzado.otro_cual ? `${segAlcanzado.otro_cual} (${segAlcanzado.otro_cantidad || 0})` : '—'}</Text>
          )}
        </View>

        <Text style={[styles.inputLabel, { marginTop: 12 }]}>Objetivos (esperados / alcanzados)</Text>
        {(() => {
          const rows = [
            ['Modelo pedag?gico', 'modelo_pedagogico', esperadoCalc?.objetivo_esperado_modelo_pedagogico],
            ['Posicionamiento', 'posicionamiento', esperadoCalc?.objetivo_esperado_posicionamiento],
            ['Internacionalizaci?n', 'internacionalizacion', esperadoCalc?.objetivo_esperado_internacionalizacion],
            ['RSU', 'rsu', esperadoCalc?.objetivo_esperado_rsu],
            ['Fidelizaci?n', 'fidelizacion', esperadoCalc?.objetivo_esperado_fidelizacion],
          ];
          const selected = rows.filter(([_, key, esp]) => !!esp || !!objAlcanzado?.[key]);
          let showRows = selected.length > 0 ? selected : rows.filter(([_, key]) => !!objAlcanzado?.[key]);
          // Si no hay ninguno marcado/esperado, mostrar todos solo en edici?n para poder elegir; si no, ocultar.
          if (showRows.length === 0 && modoEdicionInforme && canEditInforme) showRows = rows;
          if (showRows.length === 0 && !objAlcanzado?.otro_cual) {
            return <Text style={styles.summaryValue}>?</Text>;
          }
          return showRows.map(([label, key, esp]) => {
            const checked = !!objAlcanzado[key];
            return (
              <View key={key} style={styles.compareRow}>
                <Text style={[styles.compareLabel, { flex: 1.2 }]}>{label}</Text>
                <View style={[styles.compareBox, { flex: 1 }]}><Text style={styles.compareBoxLabel}>Esperado</Text><Text style={styles.compareBoxValue}>{esp ? 'S?' : 'No'}</Text></View>
                {modoEdicionInforme && canEditInforme ? (
                  <TouchableOpacity style={[styles.checkItem, checked && styles.checkItemActive, { flex: 1, minWidth: 0, marginBottom: 0 }]} onPress={() => !readOnly && setObjAlcanzado(prev => ({ ...prev, [key]: !prev[key] }))} disabled={readOnly}>
                    <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={checked ? COLORS.primary : COLORS.grayText} />
                    <Text style={[styles.checkItemText, checked && styles.checkItemTextActive]}>{checked ? 'S?' : 'No'}</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={[styles.compareBox, { flex: 1, backgroundColor: '#FFF7ED' }]}><Text style={styles.compareBoxLabel}>Alcanzado</Text><Text style={styles.compareBoxValue}>{checked ? 'S?' : (informeFinalizado ? 'No' : '?')}</Text></View>
                )}
              </View>
            );
          });
        })()}
        <View style={{ marginTop: 6 }}>
          <Text style={styles.inputLabel}>Otro objetivo (¿cuál?)</Text>
          {modoEdicionInforme && canEditInforme ? (
            <TextInput style={[styles.inputBase, readOnly && styles.inputDisabled]} value={objAlcanzado.otro_cual} onChangeText={(v) => setObjAlcanzado(prev => ({ ...prev, otro_cual: v }))} editable={!readOnly} placeholder="Especifique otro objetivo" placeholderTextColor={COLORS.grayText} />
          ) : (
            <Text style={styles.summaryValue}>{objAlcanzado.otro_cual || '—'}</Text>
          )}
        </View>

        <View style={[styles.formGrid, { marginTop: 12 }]}>
          <View style={styles.formFieldHalf}>
            <Text style={styles.inputLabel}>Participación efectiva</Text>
            {modoEdicionInforme && canEditInforme ? (
              <TextInput style={[styles.inputBase, readOnly && styles.inputDisabled]} value={participacionReal} onChangeText={setParticipacionReal} editable={!readOnly} placeholder="Ej: 120 asistentes" placeholderTextColor={COLORS.grayText} />
            ) : <Text style={styles.summaryValue}>{participacionReal || '—'}</Text>}
            <Text style={[styles.inputLabel, { marginTop: 4, color: COLORS.grayText }]}>Esperado: {esperadoCalc?.participacionEsperada || event?.resultados?.participacion_esperada || '—'}</Text>
          </View>
          <View style={styles.formFieldHalf}>
            <Text style={styles.inputLabel}>Índice de satisfacción</Text>
            {modoEdicionInforme && canEditInforme ? (
              <TextInput style={[styles.inputBase, readOnly && styles.inputDisabled]} value={satisfaccionReal} onChangeText={setSatisfaccionReal} editable={!readOnly} placeholder="Ej: 95%" placeholderTextColor={COLORS.grayText} />
            ) : <Text style={styles.summaryValue}>{satisfaccionReal || '—'}</Text>}
            <Text style={[styles.inputLabel, { marginTop: 4, color: COLORS.grayText }]}>Esperado: {esperadoCalc?.satisfaccionEsperada || event?.resultados?.satisfaccion_esperada || '—'}</Text>
          </View>
        </View>
        <Text style={styles.inputLabel}>Otro</Text>
        {modoEdicionInforme && canEditInforme ? (
          <TextInput style={[styles.inputBase, styles.inputMultiline, readOnly && styles.inputDisabled]} multiline value={otrosResultadosReal} onChangeText={setOtrosResultadosReal} editable={!readOnly} placeholder="Describa otros resultados" placeholderTextColor={COLORS.grayText} />
        ) : <Text style={styles.summaryValue}>{otrosResultadosReal || '—'}</Text>}

        <Text style={styles.formSectionLabel}>III. Balance económico</Text>
        <Text style={styles.inputLabel}>Egresos</Text>
        {(egresosReales || []).map((row, idx) => (
          <View key={`er-${idx}`} style={styles.moneyRowCard}>
            <View style={styles.moneyRowHeader}>
              <Text style={styles.moneyRowTitle}>Egreso {idx + 1}</Text>
              {modoEdicionInforme && canEditInforme && egresosReales.length > 1 && (
                <TouchableOpacity onPress={() => removeRow(setEgresosReales, egresosReales, idx)} style={styles.removeBtn}><Ionicons name="trash-outline" size={15} color={COLORS.logout} /><Text style={styles.removeBtnText}>Quitar</Text></TouchableOpacity>
              )}
            </View>
            {modoEdicionInforme && canEditInforme ? (
              <>
                <Text style={styles.inputLabel}>Descripción</Text>
                <TextInput style={[styles.inputBase, readOnly && styles.inputDisabled]} value={row.descripcion} onChangeText={(v) => updateRow(setEgresosReales, egresosReales, idx, 'descripcion', v)} editable={!readOnly} placeholder="Descripción del egreso" placeholderTextColor={COLORS.grayText} />
                <View style={styles.moneyInputsRow}>
                  <View style={{ flex: 1 }}><Text style={styles.inputLabel}>Cantidad</Text><TextInput style={[styles.inputBase, readOnly && styles.inputDisabled]} value={String(row.cantidad ?? '')} onChangeText={(v) => updateRow(setEgresosReales, egresosReales, idx, 'cantidad', v)} editable={!readOnly} keyboardType="numeric" placeholder="0" placeholderTextColor={COLORS.grayText} /></View>
                  <View style={{ flex: 1 }}><Text style={styles.inputLabel}>Precio</Text><TextInput style={[styles.inputBase, readOnly && styles.inputDisabled]} value={String(row.precio_unitario ?? '')} onChangeText={(v) => updateRow(setEgresosReales, egresosReales, idx, 'precio_unitario', v)} editable={!readOnly} keyboardType="numeric" placeholder="0.00" placeholderTextColor={COLORS.grayText} /></View>
                  <View style={{ flex: 1 }}><Text style={styles.inputLabel}>Total</Text><View style={[styles.inputBase, styles.totalBox]}><Text style={styles.totalBoxText}>Bs {(Number(row.total) || 0).toFixed(2)}</Text></View></View>
                </View>
              </>
            ) : (
              <Text style={styles.summaryValue}>{row.descripcion || '—'} | Cant: {row.cantidad || 0} | Precio: Bs {Number(row.precio_unitario||0).toFixed(2)} | Total: Bs {Number(row.total||0).toFixed(2)}</Text>
            )}
          </View>
        ))}
        {modoEdicionInforme && canEditInforme && (<TouchableOpacity style={styles.addRowButton} onPress={() => addRow(setEgresosReales, egresosReales)}><Ionicons name="add-circle-outline" size={18} color={COLORS.primary} /><Text style={styles.addRowText}>Agregar egreso</Text></TouchableOpacity>)}
        <View style={styles.totalSummaryRow}><Text style={styles.totalSummaryLabel}>Total egresos (esperado / real)</Text><Text style={styles.totalSummaryValue}>Bs {Number(totalEgresosEsperado||0).toFixed(2)} / Bs {totalEgresosReal.toFixed(2)}</Text></View>

        <Text style={[styles.inputLabel, { marginTop: 14 }]}>Ingresos</Text>
        {(ingresosReales || []).map((row, idx) => (
          <View key={`ir-${idx}`} style={styles.moneyRowCard}>
            <View style={styles.moneyRowHeader}>
              <Text style={styles.moneyRowTitle}>Ingreso {idx + 1}</Text>
              {modoEdicionInforme && canEditInforme && ingresosReales.length > 1 && (
                <TouchableOpacity onPress={() => removeRow(setIngresosReales, ingresosReales, idx)} style={styles.removeBtn}><Ionicons name="trash-outline" size={15} color={COLORS.logout} /><Text style={styles.removeBtnText}>Quitar</Text></TouchableOpacity>
              )}
            </View>
            {modoEdicionInforme && canEditInforme ? (
              <>
                <Text style={styles.inputLabel}>Descripción</Text>
                <TextInput style={[styles.inputBase, readOnly && styles.inputDisabled]} value={row.descripcion} onChangeText={(v) => updateRow(setIngresosReales, ingresosReales, idx, 'descripcion', v)} editable={!readOnly} placeholder="Descripción del ingreso" placeholderTextColor={COLORS.grayText} />
                <View style={styles.moneyInputsRow}>
                  <View style={{ flex: 1 }}><Text style={styles.inputLabel}>Cantidad</Text><TextInput style={[styles.inputBase, readOnly && styles.inputDisabled]} value={String(row.cantidad ?? '')} onChangeText={(v) => updateRow(setIngresosReales, ingresosReales, idx, 'cantidad', v)} editable={!readOnly} keyboardType="numeric" placeholder="0" placeholderTextColor={COLORS.grayText} /></View>
                  <View style={{ flex: 1 }}><Text style={styles.inputLabel}>Precio</Text><TextInput style={[styles.inputBase, readOnly && styles.inputDisabled]} value={String(row.precio_unitario ?? '')} onChangeText={(v) => updateRow(setIngresosReales, ingresosReales, idx, 'precio_unitario', v)} editable={!readOnly} keyboardType="numeric" placeholder="0.00" placeholderTextColor={COLORS.grayText} /></View>
                  <View style={{ flex: 1 }}><Text style={styles.inputLabel}>Total</Text><View style={[styles.inputBase, styles.totalBox]}><Text style={styles.totalBoxText}>Bs {(Number(row.total) || 0).toFixed(2)}</Text></View></View>
                </View>
              </>
            ) : (
              <Text style={styles.summaryValue}>{row.descripcion || '—'} | Cant: {row.cantidad || 0} | Precio: Bs {Number(row.precio_unitario||0).toFixed(2)} | Total: Bs {Number(row.total||0).toFixed(2)}</Text>
            )}
          </View>
        ))}
        {modoEdicionInforme && canEditInforme && (<TouchableOpacity style={styles.addRowButton} onPress={() => addRow(setIngresosReales, ingresosReales)}><Ionicons name="add-circle-outline" size={18} color={COLORS.primary} /><Text style={styles.addRowText}>Agregar ingreso</Text></TouchableOpacity>)}
        <View style={styles.totalSummaryRow}><Text style={styles.totalSummaryLabel}>Total ingresos (esperado / real)</Text><Text style={[styles.totalSummaryValue, { color: COLORS.success }]}>Bs {Number(totalIngresosEsperado||0).toFixed(2)} / Bs {totalIngresosReal.toFixed(2)}</Text></View>
        <View style={[styles.totalSummaryRow, styles.balanceSummaryRow]}><Text style={styles.totalSummaryLabel}>Balance económico (esperado / real)</Text><Text style={[styles.totalSummaryValue, { color: balanceReal >= 0 ? COLORS.success : COLORS.logout }]}>Bs {Number(balanceEsperado||0).toFixed(2)} / Bs {balanceReal.toFixed(2)}</Text></View>

        <Text style={styles.formSectionLabel}>IV. Información para la nota de prensa</Text>
        <Text style={styles.formSubtitle}>Indique por qué el evento fue importante para la institución y los aspectos más importantes (qué se hizo, quiénes hicieron, por qué/para qué, quiénes asistieron, cuándo se hizo).</Text>
        {modoEdicionInforme && canEditInforme ? (
          <TextInput style={[styles.inputBase, styles.inputMultiline, { minHeight: 100 }, readOnly && styles.inputDisabled]} multiline value={infoPrensa} onChangeText={setInfoPrensa} editable={!readOnly} placeholder="Redacte la nota de prensa..." placeholderTextColor={COLORS.grayText} />
        ) : <Text style={styles.summaryValue}>{infoPrensa || '—'}</Text>}

        <Text style={styles.formSectionLabel}>V. Análisis de desviaciones críticas/significativas</Text>
        <Text style={styles.formSubtitle}>Análisis de causas de las desviaciones críticas y/o significativas detectadas anteriormente.</Text>
        {modoEdicionInforme && canEditInforme ? (
          <TextInput style={[styles.inputBase, styles.inputMultiline, { minHeight: 100 }, readOnly && styles.inputDisabled]} multiline value={analisisDesviaciones} onChangeText={setAnalisisDesviaciones} editable={!readOnly} placeholder="Describa las desviaciones y sus causas..." placeholderTextColor={COLORS.grayText} />
        ) : <Text style={styles.summaryValue}>{analisisDesviaciones || '—'}</Text>}

        <Text style={styles.formSectionLabel}>VI. Lecciones aprendidas</Text>
        {modoEdicionInforme && canEditInforme ? (
          <TextInput style={[styles.inputBase, styles.inputMultiline, { minHeight: 100 }, readOnly && styles.inputDisabled]} multiline value={leccionesAprendidas} onChangeText={setLeccionesAprendidas} editable={!readOnly} placeholder="Lecciones aprendidas y recomendaciones..." placeholderTextColor={COLORS.grayText} />
        ) : <Text style={styles.summaryValue}>{leccionesAprendidas || '—'}</Text>}
      </View>      </ScrollView>
      {hasActions && (
        <View style={styles.actionBar}>
          {canPrint && (
            <TouchableOpacity style={styles.actionButton} onPress={generarPDF} accessibilityRole="button" accessibilityLabel="Ver PDF">
              <Ionicons name="print-outline" size={20} color={COLORS.primary} />
              <Text style={styles.actionButtonText}>Ver PDF</Text>
            </TouchableOpacity>
          )}
          {canEditInforme && !modoEdicionInforme && !informeFinalizado && (
            <TouchableOpacity style={[styles.actionButton, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]} onPress={() => { setModoEdicionInforme(true); setTimeout(() => { scrollRef.current?.scrollTo({ y: Math.max(0, formYRef.current - 20), animated: true }); }, 120); }} accessibilityRole="button" accessibilityLabel="Finalizar informe">
              <Ionicons name="create-outline" size={20} color={COLORS.success} />
              <Text style={[styles.actionButtonText, { color: COLORS.success }]}>Finalizar informe</Text>
            </TouchableOpacity>
          )}
          {canEditInforme && modoEdicionInforme && (
            <TouchableOpacity style={styles.actionButton} onPress={() => handleGuardar('borrador')} disabled={saving} accessibilityRole="button" accessibilityLabel="Guardar borrador">
              <Ionicons name="save-outline" size={20} color={COLORS.primary} />
              <Text style={styles.actionButtonText}>{saving ? 'Guardando...' : 'Borrador'}</Text>
            </TouchableOpacity>
          )}
          {canEditInforme && modoEdicionInforme && (
            <TouchableOpacity style={[styles.actionButton, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]} onPress={handleFinalizarInforme} disabled={saving} accessibilityRole="button" accessibilityLabel="Finalizar informe">
              <Ionicons name="checkmark-done-outline" size={20} color={COLORS.success} />
              <Text style={[styles.actionButtonText, { color: COLORS.success }]}>Finalizar</Text>
            </TouchableOpacity>
          )}
          {canBack && (
            <TouchableOpacity style={styles.actionButton} onPress={() => router.push('/admin/EventosCompletados')} accessibilityRole="button" accessibilityLabel="Volver a eventos">
              <Ionicons name="arrow-back-circle-outline" size={20} color={COLORS.grayText} />
              <Text style={styles.actionButtonText}>Volver</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
  };
  
  InformeEventoScreen.options = { headerShown: false };
  
  const styles = StyleSheet.create({
  screenContainer: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1 },
  contentContainer: { padding: 20, paddingBottom: 100 },
  header: { backgroundColor: COLORS.primary, paddingTop: Platform.OS === 'ios' ? 55 : Platform.OS === 'web' ? 22 : 26, paddingBottom: 16, paddingHorizontal: 16 },
  headerBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitles: { flex: 1 },
  headerTitle: { color: COLORS.white, fontSize: 18, fontWeight: 'bold' },
  headerSubtitle: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 3 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  loadingText: { marginTop: 15, fontSize: 16, color: COLORS.grayText },
  errorText: { marginTop: 15, fontSize: 16, color: COLORS.accent, textAlign: 'center', marginHorizontal: 20 },
  heroCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 16,
    ...Platform.select({
      ios: { shadowColor: COLORS.cardShadow, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.15, shadowRadius: 14 },
      android: { elevation: 10 },
    }),
  },
  heroImageWrap: { width: '100%', height: 190, position: 'relative' },
  heroImage: { width: '100%', height: '100%' },
  heroFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 70, backgroundColor: 'rgba(15, 23, 42, 0.35)' },
  heroImagePlaceholder: { width: '100%', height: 90, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  heroPlaceholderText: { color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: '600', marginTop: 6 },
  heroBody: { padding: 20 },
  heroTopRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  heroSub: { fontSize: 13, color: COLORS.grayText, marginBottom: 16, lineHeight: 19 },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 },

  blockHeader: { backgroundColor: COLORS.primary, flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, marginBottom: 20, gap: 10 },
  blockHeaderText: { color: COLORS.white, fontSize: 16, fontWeight: 'bold' },

  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 20,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...Platform.select({ ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 }, android: { elevation: 2 } }),
  },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: COLORS.darkText, marginBottom: 12 },
  eventTitle: { fontSize: 24, fontWeight: 'bold', color: COLORS.darkText, marginBottom: 10 },
  badgesRow: { flexDirection: 'row', gap: 8, marginTop: 5 },
  phaseBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, alignSelf: 'flex-start' },
  phaseBadgeText: { color: COLORS.white, fontSize: 13, fontWeight: '600', marginLeft: 5 },

  detailRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  detailIcon: { marginRight: 10 },
  detailText: { fontSize: 16, color: COLORS.darkText, flex: 1 },

  listItem: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  listIcon: { marginRight: 12, marginTop: 4 },
  listText: { fontSize: 15, color: COLORS.darkText, flex: 1, lineHeight: 20 },

  creatorName: { fontSize: 16, color: COLORS.darkText, fontWeight: '500', marginBottom: 3 },
  creatorRole: { fontSize: 14, color: COLORS.grayText, marginBottom: 3 },
  creatorEmail: { fontSize: 14, color: COLORS.grayText, fontStyle: 'italic' },

  activityItem: { backgroundColor: COLORS.grayLight, borderRadius: 12, padding: 15, marginBottom: 12 },
  activityHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  activityTitle: { fontSize: 16, fontWeight: '600', color: COLORS.darkText, marginLeft: 10, flex: 1 },
  activityDetails: { paddingLeft: 5 },
  activityDetailRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  activityDetailText: { fontSize: 14, color: COLORS.grayText, marginLeft: 8, flex: 1 },

  serviceItem: { backgroundColor: COLORS.grayLight, borderRadius: 12, padding: 15, marginBottom: 12 },
  serviceHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  serviceTitle: { fontSize: 16, fontWeight: '600', color: COLORS.darkText, marginLeft: 10, flex: 1 },
  serviceDetails: { paddingLeft: 5 },
  serviceDetailRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 6 },
  serviceDetailText: { fontSize: 14, color: COLORS.grayText, marginLeft: 8, flex: 1 },

  layoutImage: { width: '100%', height: 250, borderRadius: 12, backgroundColor: COLORS.grayLight, marginBottom: 10 },
  layoutName: { fontSize: 15, fontWeight: '600', color: COLORS.darkText, textAlign: 'center' },
  layoutPlaceholder: { alignItems: 'center', justifyContent: 'center', paddingVertical: 30, backgroundColor: COLORS.grayLight, borderRadius: 12, marginBottom: 10 },
  layoutPlaceholderText: { fontSize: 14, color: COLORS.grayText, marginTop: 10, textAlign: 'center' },

  committeeMember: { padding: 12, backgroundColor: COLORS.grayLight, borderRadius: 12, marginBottom: 12 },
  committeeName: { fontSize: 15, fontWeight: '600', color: COLORS.darkText, marginBottom: 4 },
  committeeRole: { fontSize: 14, color: COLORS.grayText, marginBottom: 4 },
  committeeEmail: { fontSize: 14, color: COLORS.grayText, fontStyle: 'italic' },

  resourceCategory: { marginBottom: 12 },
  resourceCategoryTitle: { fontSize: 14, fontWeight: '600', color: COLORS.primary, marginBottom: 8, marginLeft: 28 },

  eventImage: { width: '100%', height: 200, resizeMode: 'cover', marginBottom: 16, borderRadius: 12 },

  numberInput: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, padding: 8, textAlign: 'right', backgroundColor: COLORS.background },
  textInput: { flex: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, padding: 10, backgroundColor: COLORS.background, marginBottom: 8 },

  compareBlock: { marginBottom: 16, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: COLORS.grayLight },
  compareRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 8 },
  compareLabel: { fontSize: 15, fontWeight: '600', color: COLORS.darkText },
  compareValues: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  compareBox: { flex: 1, backgroundColor: COLORS.grayLight, borderRadius: 10, padding: 10 },
  compareBoxLabel: { fontSize: 11, fontWeight: 'bold', color: COLORS.grayText, marginBottom: 4 },
  compareBoxValue: { fontSize: 14, color: COLORS.darkText, fontWeight: '500' },
  compareBoxInput: { fontSize: 14, color: COLORS.darkText, fontWeight: '500', minHeight: 20 },
  multilineCompare: { minHeight: 60, textAlignVertical: 'top' },
  editableInput: { borderWidth: 1, borderColor: COLORS.primary, borderRadius: 6, padding: 6, backgroundColor: COLORS.white },

  balanceComparison: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: COLORS.grayLight, padding: 15, borderRadius: 12, marginBottom: 20 },
  balanceCompareBox: { flex: 1, alignItems: 'center' },
  balanceCompareLabel: { fontSize: 12, fontWeight: 'bold', color: COLORS.grayText, marginBottom: 4 },
  balanceCompareValue: { fontSize: 18, fontWeight: 'bold' },

  budgetSubsection: { marginBottom: 20, paddingBottom: 15, borderBottomWidth: 1, borderBottomColor: COLORS.grayLight },
  budgetHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, paddingBottom: 8, borderBottomWidth: 2, borderBottomColor: COLORS.primary },
  budgetSubtitle: { fontSize: 16, fontWeight: 'bold', color: COLORS.darkText, marginLeft: 8 },
  budgetTableWrap: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, overflow: 'hidden', marginBottom: 8 },
  budgetTableHeader: { flexDirection: 'row', backgroundColor: COLORS.grayLight, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 8, marginBottom: 8, gap: 8 },
  budgetTableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: COLORS.grayLight, gap: 8 },
  budgetCell: { fontSize: 14, color: COLORS.darkText },
  budgetCellDesc: { flex: 3, fontWeight: '500' },
  budgetCellNum: { flex: 1, textAlign: 'right' },
  budgetCellTotal: { fontWeight: '600', color: COLORS.primary },
  budgetTotalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTopWidth: 2, borderTopColor: COLORS.primary },
  budgetTotalLabel: { fontSize: 14, fontWeight: 'bold', color: COLORS.darkText },
  budgetTotalValue: { fontSize: 16, fontWeight: 'bold' },
  balanceFinal: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: COLORS.grayLight, padding: 15, borderRadius: 12, marginTop: 10 },
  balanceFinalLabel: { fontSize: 16, fontWeight: 'bold', color: COLORS.darkText },
  balanceFinalValue: { fontSize: 18, fontWeight: 'bold' },

  actionBar: {
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.grayLight,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  actionButtonText: {
    color: COLORS.darkText,
    fontSize: 13,
    fontWeight: '700',
  },

  inputCell: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 6, padding: 6, backgroundColor: COLORS.background, fontSize: 14, color: COLORS.darkText },
  inputCellDesc: { textAlign: 'left' },
  inputCellNum: { textAlign: 'right' },

  addRowButton: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, padding: 8 },
  addRowText: { color: COLORS.primary, fontWeight: '600', fontSize: 14 },
  formHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10 },
  formSubtitle: { fontSize: 13, color: COLORS.grayText, lineHeight: 18, marginTop: -4 },
  formStatusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  formStatusPillEdit: { backgroundColor: '#FFF7ED', borderColor: '#FED7AA' },
  formStatusPillDone: { backgroundColor: '#ECFDF5', borderColor: '#BBF7D0' },
  formStatusPillWarn: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  formStatusPillText: { fontSize: 11, fontWeight: '700' },
  formNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', padding: 12, borderRadius: 10, marginBottom: 10 },
  formNoticeText: { flex: 1, fontSize: 13, color: '#1E40AF', lineHeight: 18 },
  formSectionLabel: { fontSize: 14, fontWeight: '800', color: COLORS.darkText, marginTop: 14, marginBottom: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.grayLight },
  formGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  formFieldHalf: { width: '48%', minWidth: 140, flexGrow: 1 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6 },
  inputBase: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#F8FAFC', color: COLORS.darkText, fontSize: 14, marginBottom: 8 },
  inputDisabled: { backgroundColor: '#F1F5F9', color: '#64748B' },
  inputMultiline: { minHeight: 84, textAlignVertical: 'top' },
  checkGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  checkItem: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, backgroundColor: '#F8FAFC', minWidth: '48%', flexGrow: 1 },
  checkItemActive: { backgroundColor: '#FFF7ED', borderColor: '#FDBA74' },
  checkItemText: { fontSize: 13, color: COLORS.darkText, flex: 1 },
  checkItemTextActive: { color: '#9A3412', fontWeight: '600' },
  moneyRowCard: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, padding: 12, backgroundColor: '#FAFAFA', marginBottom: 10 },
  moneyRowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  moneyRowTitle: { fontSize: 13, fontWeight: '800', color: COLORS.darkText },
  removeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4 },
  removeBtnText: { color: COLORS.logout, fontWeight: '600', fontSize: 12 },
  moneyInputsRow: { flexDirection: 'row', gap: 8 },
  totalBox: { justifyContent: 'center', minHeight: 44 },
  totalBoxText: { color: COLORS.darkText, fontWeight: '700', fontSize: 13 },
  totalSummaryRow: { marginTop: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: COLORS.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalSummaryLabel: { fontSize: 13, fontWeight: '700', color: COLORS.darkText },
  totalSummaryValue: { fontSize: 14, fontWeight: '800', color: COLORS.darkText },
  balanceSummaryRow: { backgroundColor: '#FFF7ED', borderColor: '#FED7AA' },
  summaryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  summaryItem: { flexGrow: 1, minWidth: 140, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, padding: 12 },
  summaryLabel: { fontSize: 11, color: COLORS.grayText, fontWeight: '700', marginBottom: 4, textTransform: 'uppercase' },
  summaryValue: { fontSize: 14, color: COLORS.darkText, fontWeight: '600', lineHeight: 20 },

  actionButtonsContainer: { flexDirection: 'row', gap: 12, marginTop: 8, marginBottom: 12 },
  draftButton: { flex: 1, borderWidth: 1, borderColor: COLORS.primary, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  draftButtonText: { color: COLORS.primary, fontWeight: 'bold' },
  finalButton: { flex: 1, backgroundColor: COLORS.success, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  finalButtonText: { color: COLORS.white, fontWeight: 'bold' },
  pdfButton: { flexDirection: 'row', backgroundColor: COLORS.accent, paddingVertical: 14, borderRadius: 12, justifyContent: 'center', alignItems: 'center', gap: 8, marginBottom: 20 },
  pdfButtonText: { color: COLORS.white, fontSize: 16, fontWeight: 'bold' },
  inscritosButton: { flexDirection: 'row', backgroundColor: COLORS.secondary, paddingVertical: 12, borderRadius: 12, justifyContent: 'center', alignItems: 'center', gap: 8, marginBottom: 16 },
  inscritosButtonText: { color: COLORS.white, fontSize: 15, fontWeight: 'bold' },
  scanButton: { flexDirection: 'row', backgroundColor: COLORS.success, paddingVertical: 12, borderRadius: 12, justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 12 },

  eventInfoCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  eventInfoTitle: { fontSize: 19, fontWeight: 'bold', color: COLORS.darkText, marginBottom: 8 },
  eventInfoDivider: { height: 1, backgroundColor: COLORS.grayLight, marginVertical: 14 },
  eventInfoText: { fontSize: 14, color: COLORS.darkText, flex: 1 },
  inscritosCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
  },
  inscritosCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.grayLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  inscritoCountText: { fontSize: 12, fontWeight: '600', color: COLORS.primary },
  pdfRegistroButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  pdfRegistroButtonText: { fontSize: 12, fontWeight: '600', color: COLORS.white },

  // Nuevos estilos para parecer EventoDetalleImp
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F6F7F9',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    maxWidth: '48%',
    flexGrow: 1,
  },
  metaChipText: {
    fontSize: 13,
    color: COLORS.darkText,
    flexShrink: 1,
  },
  timelineWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  timelineStep: {
    flex: 1,
    alignItems: 'center',
  },
  timelineTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    marginBottom: 6,
  },
  timelineLine: {
    flex: 1,
    height: 3,
    backgroundColor: '#E2E8F0',
  },
  timelineLineActive: {
    backgroundColor: COLORS.primary,
  },
  timelineLineHidden: {
    backgroundColor: 'transparent',
  },
  timelineDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.surface,
  },
  timelineDotIdle: {
    backgroundColor: '#F1F5F9',
    borderWidth: 2,
    borderColor: '#CBD5E1',
  },
  timelineLabel: {
    fontSize: 9,
    color: COLORS.grayText,
    textAlign: 'center',
    lineHeight: 12,
    paddingHorizontal: 2,
  },
});
export default InformeEventoScreen;
