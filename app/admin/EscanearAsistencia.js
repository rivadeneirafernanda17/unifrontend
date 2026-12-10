import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  TextInput,
  ScrollView,
  StatusBar,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import * as SecureStore from 'expo-secure-store';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://unibackend-production-8e63e137.up.railway.app';
const TOKEN_KEY = 'adminAuthToken';

const COLORS = {
  primary: '#C44200',
  primaryLight: '#FFEDD5',
  secondary: '#0F172A',
  background: '#F6F7F9',
  surface: '#FFFFFF',
  success: '#047857',
  successLight: '#D1FAE5',
  danger: '#EF4444',
  dangerLight: '#FEE2E2',
  warning: '#F59E0B',
  grayText: '#64748B',
  darkText: '#1E293B',
  border: '#E2E8F0',
  white: '#FFFFFF',
};

const getTokenAsync = async () => {
  if (Platform.OS === 'web') {
    try { return sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
  }
  try { return await SecureStore.getItemAsync(TOKEN_KEY); } catch { return null; }
};

const EscanearAsistencia = () => {
  const { eventId } = useLocalSearchParams();
  const router = useRouter();
  const videoContainerRef = useRef(null);
  const processingRef = useRef(false);

  const [token, setToken] = useState(null);
  const [evento, setEvento] = useState(null);
  const [asistencia, setAsistencia] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [manualToken, setManualToken] = useState('');
  const [resultado, setResultado] = useState(null);
  const [procesando, setProcesando] = useState(false);
  const [refrescando, setRefrescando] = useState(false);

  const cargarAsistencia = useCallback(async (tk) => {
    const res = await axios.get(`${API_BASE_URL}/eventos/${eventId}/asistencia`, {
      headers: { Authorization: `Bearer ${tk}` },
    });
    setAsistencia(res.data);
    return res.data;
  }, [eventId]);

  const cargarTodo = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tk = await getTokenAsync();
      if (!tk) {
        router.replace('/LoginAdmin');
        return;
      }
      setToken(tk);
      const [eventoRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/eventos/${eventId}`, { headers: { Authorization: `Bearer ${tk}` } }),
        cargarAsistencia(tk),
      ]);
      setEvento(eventoRes.data);
    } catch (e) {
      setError(e.response?.data?.message || 'No se pudo cargar la información del evento.');
    } finally {
      setLoading(false);
    }
  }, [eventId, router, cargarAsistencia]);

  useEffect(() => {
    cargarTodo();
  }, [cargarTodo]);

  const refrescar = async () => {
    setRefrescando(true);
    try {
      const tk = token || (await getTokenAsync());
      if (tk) await cargarAsistencia(tk);
    } catch (e) {
      setResultado({ tipo: 'error', mensaje: 'No se pudo actualizar la asistencia.' });
    } finally {
      setRefrescando(false);
    }
  };

  const registrarAsistencia = useCallback(async (payload) => {
    if (processingRef.current) return;
    processingRef.current = true;
    setProcesando(true);
    try {
      const tk = token || (await getTokenAsync());
      const res = await axios.post(`${API_BASE_URL}/eventos/${eventId}/checkin`, payload, {
        headers: { Authorization: `Bearer ${tk}` },
      });
      setResultado({ tipo: 'ok', mensaje: res.data.mensaje });
      setScanning(false);
      setManualToken('');
      await cargarAsistencia(tk);
    } catch (e) {
      setResultado({
        tipo: 'error',
        mensaje: e.response?.data?.message || 'No se pudo registrar la asistencia.',
      });
    } finally {
      setProcesando(false);
      setTimeout(() => { processingRef.current = false; }, 1200);
    }
  }, [token, eventId, cargarAsistencia]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !scanning) return undefined;

    const container = videoContainerRef.current;
    if (!container) return undefined;

    let stream = null;
    let timer = null;
    let cancelled = false;

    const video = document.createElement('video');
    video.setAttribute('autoplay', '');
    video.setAttribute('playsinline', '');
    video.muted = true;
    video.style.width = '100%';
    video.style.height = '100%';
    video.style.objectFit = 'cover';
    container.appendChild(video);

    const iniciar = async () => {
      if (typeof window === 'undefined' || !('BarcodeDetector' in window)) {
        setCameraError('Este navegador no permite escaneo automático. Usa Chrome/Edge, pega el código o registra de forma manual.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        video.srcObject = stream;
        await video.play();
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        let ultimoValor = null;
        let ultimoIntento = 0;

        const tick = async () => {
          if (cancelled) return;
          try {
            const codes = await detector.detect(video);
            const valor = codes && codes.length > 0 ? codes[0].rawValue : null;
            if (valor && (valor !== ultimoValor || Date.now() - ultimoIntento > 4000)) {
              ultimoValor = valor;
              ultimoIntento = Date.now();
              await registrarAsistencia({ token: valor });
            }
          } catch (e) {
            // ignorar fallos de un frame y seguir intentando
          }
          if (!cancelled) timer = setTimeout(tick, 600);
        };
        tick();
      } catch (e) {
        setCameraError('No se pudo acceder a la cámara. Revisa los permisos del navegador o usa el registro manual.');
      }
    };

    iniciar();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (video.parentNode) video.parentNode.removeChild(video);
    };
  }, [scanning, registrarAsistencia]);

  const enviarManual = () => {
    const limpio = manualToken.trim();
    if (!limpio) {
      setResultado({ tipo: 'error', mensaje: 'Pega el código del ticket para registrarlo.' });
      return;
    }
    registrarAsistencia({ token: limpio });
  };

  const totalInscritos = asistencia?.total_inscritos ?? 0;
  const totalAsistentes = asistencia?.total_asistentes ?? 0;
  const porcentaje = asistencia?.porcentaje_asistencia ?? 0;
  const estudiantes = Array.isArray(asistencia?.estudiantes) ? asistencia.estudiantes : [];

  const Header = () => (
    <View style={styles.header}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.primary} />
      <View style={styles.headerTopRow}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={COLORS.white} />
        </TouchableOpacity>
        <View style={styles.headerTitles}>
          <Text style={styles.headerTitle}>Escanear asistencia</Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {evento?.nombreevento || `Evento #${eventId}`}
          </Text>
        </View>
        <TouchableOpacity style={styles.backBtn} onPress={refrescar}>
          {refrescando ? (
            <ActivityIndicator color={COLORS.white} size="small" />
          ) : (
            <Ionicons name="refresh" size={22} color={COLORS.white} />
          )}
        </TouchableOpacity>
      </View>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ headerShown: false }} />
        <Header />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Cargando asistencia...</Text>
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ headerShown: false }} />
        <Header />
        <View style={styles.centered}>
          <Ionicons name="alert-circle-outline" size={60} color={COLORS.danger} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={cargarTodo}>
            <Text style={styles.primaryButtonText}>Reintentar</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <Header />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.summaryCard}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryNumber}>{totalInscritos}</Text>
            <Text style={styles.summaryLabel}>Inscritos</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryNumber, { color: COLORS.success }]}>{totalAsistentes}</Text>
            <Text style={styles.summaryLabel}>Asistentes</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryNumber, { color: COLORS.primary }]}>{porcentaje}%</Text>
            <Text style={styles.summaryLabel}>Asistencia</Text>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.min(porcentaje, 100)}%` }]} />
        </View>

        {resultado && (
          <TouchableOpacity
            style={[
              styles.resultBanner,
              { backgroundColor: resultado.tipo === 'ok' ? COLORS.successLight : COLORS.dangerLight },
            ]}
            onPress={() => setResultado(null)}
            activeOpacity={0.8}
          >
            <Ionicons
              name={resultado.tipo === 'ok' ? 'checkmark-circle' : 'alert-circle'}
              size={20}
              color={resultado.tipo === 'ok' ? COLORS.success : COLORS.danger}
            />
            <Text
              style={[
                styles.resultText,
                { color: resultado.tipo === 'ok' ? COLORS.success : COLORS.danger },
              ]}
            >
              {resultado.mensaje}
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Escanear ticket QR</Text>
          <View style={styles.scanCard}>
            <View ref={videoContainerRef} style={styles.videoBox}>
              {!scanning && (
                <View style={styles.videoPlaceholder}>
                  <Ionicons name="qr-code-outline" size={54} color={COLORS.grayText} />
                  <Text style={styles.videoPlaceholderText}>Cámara apagada</Text>
                </View>
              )}
            </View>

            {cameraError ? <Text style={styles.cameraError}>{cameraError}</Text> : null}

            <TouchableOpacity
              style={[styles.primaryButton, scanning && styles.stopButton]}
              onPress={() => {
                if (Platform.OS !== 'web') {
                  setCameraError('El escaneo con cámara está disponible en la versión web (Chrome/Edge). Usa el registro manual.');
                  return;
                }
                setCameraError(null);
                setScanning((prev) => !prev);
              }}
              disabled={procesando}
            >
              <Ionicons name={scanning ? 'stop-circle-outline' : 'camera-outline'} size={20} color={COLORS.white} />
              <Text style={styles.primaryButtonText}>
                {scanning ? 'Detener cámara' : 'Iniciar cámara'}
              </Text>
            </TouchableOpacity>

            <Text style={styles.orText}>o pega el código del ticket</Text>
            <TextInput
              style={styles.input}
              value={manualToken}
              onChangeText={setManualToken}
              placeholder="Pega aquí el contenido del QR"
              placeholderTextColor={COLORS.grayText}
              autoCapitalize="none"
              autoCorrect={false}
              multiline
            />
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={enviarManual}
              disabled={procesando}
            >
              {procesando ? (
                <ActivityIndicator color={COLORS.primary} size="small" />
              ) : (
                <>
                  <Ionicons name="checkmark-done-outline" size={20} color={COLORS.primary} />
                  <Text style={styles.secondaryButtonText}>Registrar código</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Registro manual</Text>
          <Text style={styles.sectionHint}>
            Si el estudiante no tiene su QR, puedes marcar su asistencia desde la lista.
          </Text>
          {estudiantes.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="people-outline" size={40} color={COLORS.grayText} />
              <Text style={styles.emptyText}>Aún no hay estudiantes inscritos en este evento.</Text>
            </View>
          ) : (
            estudiantes.map((est) => (
              <View key={est.idestudiante} style={styles.studentRow}>
                <View style={styles.studentInfo}>
                  <Text style={styles.studentName}>{est.nombre}</Text>
                  <Text style={styles.studentMeta}>
                    {est.codigoestudiante ? `Código: ${est.codigoestudiante}` : 'Sin código'}
                    {est.carrera ? ` · ${est.carrera}` : ''}
                  </Text>
                </View>
                {est.asistio ? (
                  <View style={styles.attendedPill}>
                    <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
                    <Text style={styles.attendedPillText}>Asistió</Text>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.markButton}
                    onPress={() => registrarAsistencia({ idestudiante: est.idestudiante })}
                    disabled={procesando}
                  >
                    <Text style={styles.markButtonText}>Marcar</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))
          )}
        </View>

        <View style={styles.bottomPadding} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 20, paddingBottom: 40 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  loadingText: { marginTop: 14, fontSize: 15, color: COLORS.grayText },
  errorText: {
    marginTop: 14,
    marginBottom: 20,
    fontSize: 15,
    color: COLORS.danger,
    textAlign: 'center',
  },

  header: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingTop: (StatusBar.currentHeight || 20) + 16,
    paddingBottom: 20,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitles: { flex: 1 },
  headerTitle: { fontSize: 18, fontWeight: '800', color: COLORS.white },
  headerSubtitle: { fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2 },

  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  summaryItem: { flex: 1, alignItems: 'center' },
  summaryNumber: { fontSize: 26, fontWeight: '800', color: COLORS.darkText },
  summaryLabel: { fontSize: 12, color: COLORS.grayText, marginTop: 2, fontWeight: '600' },
  summaryDivider: { width: 1, height: 40, backgroundColor: COLORS.border },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.border,
    overflow: 'hidden',
    marginTop: 12,
    marginBottom: 20,
  },
  progressFill: { height: '100%', backgroundColor: COLORS.success, borderRadius: 4 },

  resultBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    padding: 12,
    marginBottom: 18,
  },
  resultText: { flex: 1, fontSize: 14, fontWeight: '600' },

  section: { marginBottom: 24 },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.darkText,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  sectionHint: { fontSize: 13, color: COLORS.grayText, marginBottom: 12, lineHeight: 19 },

  scanCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  videoBox: {
    height: 240,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: COLORS.secondary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  videoPlaceholder: { alignItems: 'center', gap: 8 },
  videoPlaceholderText: { color: 'rgba(255,255,255,0.8)', fontSize: 13 },
  cameraError: { color: COLORS.danger, fontSize: 13, marginBottom: 12, textAlign: 'center' },

  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  stopButton: { backgroundColor: COLORS.secondary },
  primaryButtonText: { color: COLORS.white, fontSize: 15, fontWeight: '700' },

  orText: { textAlign: 'center', color: COLORS.grayText, fontSize: 12, marginVertical: 14 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    minHeight: 64,
    fontSize: 13,
    color: COLORS.darkText,
    backgroundColor: COLORS.background,
    textAlignVertical: 'top',
    marginBottom: 10,
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 12,
  },
  secondaryButtonText: { color: COLORS.primary, fontSize: 14, fontWeight: '700' },

  emptyCard: {
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyText: { color: COLORS.grayText, fontSize: 13, textAlign: 'center' },

  studentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
  },
  studentInfo: { flex: 1 },
  studentName: { fontSize: 14, fontWeight: '700', color: COLORS.darkText },
  studentMeta: { fontSize: 12, color: COLORS.grayText, marginTop: 3 },
  attendedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.successLight,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  attendedPillText: { color: COLORS.success, fontSize: 12, fontWeight: '700' },
  markButton: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  markButtonText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },

  bottomPadding: { height: 24 },
});

export default EscanearAsistencia;
