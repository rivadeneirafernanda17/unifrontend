import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, ActivityIndicator,
  StatusBar, Platform, TouchableOpacity, RefreshControl, Modal,
} from 'react-native';
import { Stack, useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import axios from 'axios';
import QRCode from 'react-qr-code';

const COLORS = {
  primary: '#C44B0A',
  primaryLight: '#FFEDD5',
  primaryDark: '#C94A0A',
  secondary: '#4B5563',
  accent: '#EF4444',
  success: '#047857',
  successLight: '#D1FAE5',
  warning: '#F59E0B',
  info: '#3B82F6',
  background: '#F9FAFB',
  surface: '#FFFFFF',
  card: '#FFFFFF',
  textPrimary: '#111827',
  textSecondary: '#6B7280',
  textMuted: '#9CA3AF',
  border: '#E5E7EB',
  divider: '#F3F4F6',
  white: '#FFFFFF',
  black: '#000000',
};

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://unibackend-production-8e63e137.up.railway.app';
const TOKEN_KEY = 'studentAuthToken';

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

const getToken = async () => {
  try {
    const token = Platform.OS === 'web'
      ? sessionStorage.getItem(TOKEN_KEY)
      : await SecureStore.getItemAsync(TOKEN_KEY);
    console.log('🔑 Token obtenido:', token ? 'EXISTS' : 'NULL');
    return token;
  } catch (error) {
    console.error('❌ Error al obtener token:', error);
    return null;
  }
};

const InscripcionCard = ({ evento, isNext, isPast, onPress, onVerQR }) => {
  const fecha = evento.fechaevento ? new Date(evento.fechaevento) : null;
  const diaSemana = fecha ? DIAS_SEMANA[fecha.getDay()] : '';
  const hora = evento.horaevento || 'Hora no especificada';

  return (
    <TouchableOpacity 
      style={[
        styles.card,
        isNext && styles.cardNext,
        isPast && styles.cardPast,
      ]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={[styles.dateBox, isNext && styles.dateBoxNext]}>
        <Text style={[styles.dateDayName, isNext && styles.dateDayNameNext]}>
          {diaSemana}
        </Text>
        <Text style={[styles.dateDay, isNext && styles.dateDayNext]}>
          {fecha ? fecha.getDate() : '--'}
        </Text>
        <Text style={[styles.dateMonth, isNext && styles.dateMonthNext]}>
          {fecha ? MESES[fecha.getMonth()] : '--'}
        </Text>
      </View>

      <View style={[styles.cardDivider, isNext && styles.cardDividerNext]} />

      <View style={styles.cardContent}>
        {isNext && !isPast && (
          <View style={styles.nextBadge}>
            <Ionicons name="time" size={10} color={COLORS.white} />
            <Text style={styles.nextBadgeText}>Próximo</Text>
          </View>
        )}
        
        <Text style={[styles.cardTitle, isPast && styles.cardTitlePast]} numberOfLines={2}>
          {evento.nombreevento}
        </Text>
        
        <View style={styles.cardMeta}>
          <View style={styles.metaItem}>
            <Ionicons name="location-outline" size={14} color={isNext ? COLORS.primary : COLORS.textSecondary} />
            <Text style={[styles.cardText, isNext && styles.cardTextNext]} numberOfLines={1}>
              {evento.lugarevento || 'Ubicación no especificada'}
            </Text>
          </View>
          
          {hora && hora !== 'Hora no especificada' && (
            <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={14} color={isNext ? COLORS.primary : COLORS.textSecondary} />
              <Text style={[styles.cardText, isNext && styles.cardTextNext]}>
                {hora}
              </Text>
            </View>
          )}
        </View>

        <TouchableOpacity style={styles.qrBtn} onPress={(e) => { e?.stopPropagation?.(); onVerQR(evento); }} accessibilityRole="button" accessibilityLabel="Ver pase QR">
          <Ionicons name="qr-code-outline" size={16} color={COLORS.primary} />
          <Text style={styles.qrBtnText}>Ver pase QR</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.statusIcon}>
        {isPast ? (
          <View style={styles.pastBadge}>
            <Text style={styles.pastBadgeText}>Finalizado</Text>
          </View>
        ) : (
          <View style={[styles.checkIcon, isNext && styles.checkIconNext]}>
            <Ionicons name="checkmark-circle" size={24} color={isNext ? COLORS.primary : COLORS.success} />
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
};

const EmptyState = () => (
  <View style={styles.emptyContainer}>
    <View style={styles.emptyIcon}>
      <Ionicons name="calendar-outline" size={64} color={COLORS.primary} />
    </View>
    <Text style={styles.emptyTitle}>Sin inscripciones</Text>
    <Text style={styles.emptySubtitle}>
      Aún no estás inscrito en ningún evento.{'\n'}
      Explora los eventos disponibles y únete.
    </Text>
  </View>
);

const ErrorState = ({ error, onRetry }) => (
  <View style={styles.errorContainer}>
    <View style={styles.errorIcon}>
      <Ionicons name="alert-circle-outline" size={64} color={COLORS.accent} />
    </View>
    <Text style={styles.errorTitle}>Oops, algo salió mal</Text>
    <Text style={styles.errorSubtitle}>{error}</Text>
    <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
      <Ionicons name="refresh-outline" size={20} color={COLORS.white} />
      <Text style={styles.retryButtonText}>Reintentar</Text>
    </TouchableOpacity>
  </View>
);

const LoadingState = () => (
  <View style={styles.loadingContainer}>
    <ActivityIndicator size="large" color={COLORS.primary} />
    <Text style={styles.loadingText}>Cargando tus inscripciones...</Text>
  </View>
);

const InscripcionScreen = () => {
  const router = useRouter();
  const [eventos, setEventos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [qrEvento, setQrEvento] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [ticketError, setTicketError] = useState(null);

  const fetchMisInscripciones = useCallback(async () => {
    console.log('🔄 [FETCH] Iniciando carga de inscripciones...');
    setError(null);
    setLoading(true);
    
    try {
      const token = await getToken();
      console.log(' [FETCH] Token:', token ? 'OBTENIDO' : 'NO EXISTE');
      
      if (!token) {
        console.error('❌ [FETCH] No hay token, redirigiendo...');
        setError('Sesión expirada. Inicia sesión nuevamente.');
        setLoading(false); // ← IMPORTANTE: Detener loading
        return;
      }

      console.log('📡 [FETCH] Llamando a API...');
      const res = await axios.get(`${API_BASE_URL}/estudiantes/mis-inscripciones`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 10000,
      });

      console.log('✅ [FETCH] Respuesta recibida:', res.data);
      const raw = Array.isArray(res.data.eventos) ? res.data.eventos : [];
      console.log('📦 [FETCH] Eventos raw:', raw.length);
      
      const mapped = raw.map(ev => ({ ...ev, id: ev.idevento }));
      mapped.sort((a, b) => new Date(a.fechaevento) - new Date(b.fechaevento));

      console.log('✅ [FETCH] Eventos mapeados:', mapped.length);
      setEventos(mapped);
      
    } catch (err) {
      console.error('❌ [FETCH] Error completo:', err);
      console.error('❌ [FETCH] Error response:', err.response);
      console.error('❌ [FETCH] Error message:', err.message);
      
      if (err.response?.status === 404) {
        setError('No se encontró el endpoint de inscripciones.');
      } else if (err.response?.status === 401) {
        setError('Sesión inválida. Por favor inicia sesión nuevamente.');
      } else if (err.code === 'ECONNABORTED') {
        setError('La conexión tardó demasiado. Verifica tu internet.');
      } else if (err.code === 'ERR_NETWORK') {
        setError('Error de conexión. Verifica tu internet.');
      } else {
        setError(err.response?.data?.message || 'No se pudieron cargar tus eventos.');
      }
    } finally {
      console.log('⏹️ [FETCH] Terminando carga, loading = false');
      setLoading(false); // ← SIEMPRE se ejecuta
    }
  }, []);

  const onRefresh = useCallback(async () => {
    console.log('🔄 [REFRESH] Iniciando refresh...');
    setRefreshing(true);
    await fetchMisInscripciones();
    setRefreshing(false);
  }, [fetchMisInscripciones]);

  useFocusEffect(useCallback(() => {
    console.log('🎯 [FOCUS] Pantalla enfocada, cargando datos...');
    fetchMisInscripciones();
  }, [fetchMisInscripciones]));

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const nextEventId = eventos.find(ev => ev.fechaevento && new Date(ev.fechaevento) >= hoy)?.id;
  const proximosCount = eventos.filter(ev => ev.fechaevento && new Date(ev.fechaevento) >= hoy).length;
  const pasadosCount = eventos.length - proximosCount;

  const handleCardPress = (evento) => {
    router.push(`/estudiante/eventos/${evento.id}`);
  };

  const abrirTicketQR = async (evento) => {
    setQrEvento(evento);
    setQrModalVisible(true);
    setTicket(null);
    setTicketError(null);
    setTicketLoading(true);
    try {
      const token = await getToken();
      if (!token) throw new Error('Sesión expirada. Inicia sesión nuevamente.');
      const res = await axios.get(`${API_BASE_URL}/eventos/${evento.id}/mi-ticket`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 10000,
      });
      setTicket(res.data);
    } catch (err) {
      const status = err?.response?.status;
      const serverMsg = err?.response?.data?.message;
      const serverErr = err?.response?.data?.error;
      if (status === 404) {
        setTicketError(serverMsg || 'Aún no hay un pase QR disponible para este evento.');
      } else if (status === 403) {
        setTicketError(serverMsg || 'No estás inscrito en este evento.');
      } else {
        const detail = [serverMsg, serverErr].filter(Boolean).join(': ');
        setTicketError(detail || err?.message || 'No se pudo cargar el pase QR.');
      }
    } finally {
      setTicketLoading(false);
    }
  };

  console.log(' [RENDER] loading:', loading, 'error:', error, 'eventos:', eventos.length);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />
      <Stack.Screen 
        options={{ 
          title: 'Mis Inscripciones', 
          headerShown: true,
          headerBackTitle: 'Volver',
        }} 
      />

      <FlatList
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={COLORS.primary}
            colors={[COLORS.primary]}
          />
        }
        data={eventos}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <InscripcionCard
            evento={item}
            isNext={item.id === nextEventId}
            isPast={item.fechaevento && new Date(item.fechaevento) < hoy}
            onPress={() => handleCardPress(item)}
            onVerQR={abrirTicketQR}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        ListHeaderComponent={
          !loading && !error && eventos.length > 0 ? (
            <View style={styles.statsHeader}>
              <View style={styles.statItem}>
                <Text style={styles.statNumber}>{eventos.length}</Text>
                <Text style={styles.statLabel}>
                  {eventos.length === 1 ? 'evento' : 'eventos'}
                </Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statItem}>
                <Text style={[styles.statNumber, { color: COLORS.success }]}>
                  {proximosCount}
                </Text>
                <Text style={styles.statLabel}>
                  {proximosCount === 1 ? 'próximo' : 'próximos'}
                </Text>
              </View>
              {pasadosCount > 0 && (
                <>
                  <View style={styles.statDivider} />
                  <View style={styles.statItem}>
                    <Text style={[styles.statNumber, { color: COLORS.textMuted }]}>
                      {pasadosCount}
                    </Text>
                    <Text style={styles.statLabel}>
                      {pasadosCount === 1 ? 'finalizado' : 'finalizados'}
                    </Text>
                  </View>
                </>
              )}
            </View>
          ) : null
        }
        ListEmptyComponent={
          loading ? (
            <LoadingState />
          ) : error ? (
            <ErrorState error={error} onRetry={fetchMisInscripciones} />
          ) : (
            <EmptyState />
          )
        }
      />

      <Modal visible={qrModalVisible} transparent animationType="fade" onRequestClose={() => setQrModalVisible(false)} accessibilityViewIsModal={true}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Mi pase de asistencia</Text>
                <Text style={styles.modalSubtitle} numberOfLines={2}>{qrEvento?.nombreevento || 'Evento'}</Text>
              </View>
              <TouchableOpacity onPress={() => setQrModalVisible(false)} style={styles.modalClose} accessibilityRole="button" accessibilityLabel="Cerrar">
                <Ionicons name="close" size={22} color={COLORS.textSecondary} />
              </TouchableOpacity>
            </View>

            {ticketLoading ? (
              <View style={styles.ticketState}>
                <ActivityIndicator size="large" color={COLORS.primary} />
                <Text style={styles.ticketStateText}>Cargando tu pase QR...</Text>
              </View>
            ) : ticketError ? (
              <View style={styles.ticketState}>
                <Ionicons name="alert-circle-outline" size={40} color={COLORS.accent} />
                <Text style={styles.ticketStateText}>{ticketError}</Text>
              </View>
            ) : ticket?.token ? (
              <View style={styles.ticketBody}>
                <Text style={styles.ticketHint}>Presenta este código QR el día del evento para registrar tu asistencia.</Text>
                <View style={styles.qrWrapper}>
                  <QRCode value={ticket.token} size={210} bgColor="#FFFFFF" fgColor="#111827" />
                </View>
                {ticket.codigoestudiante ? <Text style={styles.ticketCode}>Código: {ticket.codigoestudiante}</Text> : null}
                {ticket.checkin_at ? (
                  <View style={styles.checkedBadge}><Ionicons name="checkmark-circle" size={16} color={COLORS.success} /><Text style={styles.checkedBadgeText}>Asistencia registrada</Text></View>
                ) : (
                  <Text style={styles.ticketPending}>Aún sin registrar asistencia</Text>
                )}
              </View>
            ) : (
              <View style={styles.ticketState}>
                <Ionicons name="qr-code-outline" size={40} color={COLORS.textMuted} />
                <Text style={styles.ticketStateText}>No se encontró un código QR para este evento.</Text>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: COLORS.background 
  },
  scrollContent: { 
    padding: 20,
    paddingBottom: 40,
  },
  statsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  statItem: {
    alignItems: 'center',
    flex: 1,
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.primary,
  },
  statLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 40,
    backgroundColor: COLORS.divider,
    marginHorizontal: 12,
  },
  cardsContainer: {
    gap: 14,
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  cardNext: {
    borderWidth: 2,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 4,
  },
  cardPast: {
    opacity: 0.65,
  },
  dateBox: {
    width: 56,
    alignItems: 'center',
    paddingVertical: 8,
  },
  dateBoxNext: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
  },
  dateDayName: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  dateDayNameNext: {
    color: COLORS.primary,
  },
  dateDay: {
    fontSize: 28,
    fontWeight: '800',
    color: COLORS.textPrimary,
    lineHeight: 32,
  },
  dateDayNext: {
    color: COLORS.primary,
  },
  dateMonth: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  dateMonthNext: {
    color: COLORS.primary,
  },
  cardDivider: {
    width: 1,
    height: '80%',
    backgroundColor: COLORS.divider,
  },
  cardDividerNext: {
    backgroundColor: COLORS.primary + '30',
  },
  cardContent: {
    flex: 1,
    gap: 6,
  },
  nextBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primary,
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 4,
    marginBottom: 2,
  },
  nextBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.white,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    lineHeight: 22,
  },
  cardTitlePast: {
    textDecorationLine: 'line-through',
  },
  cardMeta: {
    gap: 4,
    marginTop: 2,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    flex: 1,
  },
  cardTextNext: {
    color: COLORS.textPrimary,
    fontWeight: '500',
  },
  statusIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkIcon: {
    opacity: 0.6,
  },
  checkIconNext: {
    opacity: 1,
  },
  pastBadge: {
    backgroundColor: COLORS.textMuted + '20',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pastBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
    textTransform: 'uppercase',
  },
  qrBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: '#FED7AA',
  },
  qrBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: COLORS.white, borderRadius: 18, padding: 18, maxWidth: 420, width: '100%', alignSelf: 'center' },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 12 },
  modalTitle: { fontSize: 20, fontWeight: '800', color: COLORS.textPrimary },
  modalSubtitle: { fontSize: 13, color: COLORS.textSecondary, marginTop: 4 },
  modalClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.background, alignItems: 'center', justifyContent: 'center' },
  ticketBody: { alignItems: 'center' },
  ticketHint: { fontSize: 13, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 19, marginBottom: 14 },
  qrWrapper: { padding: 14, backgroundColor: COLORS.white, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },
  ticketCode: { fontSize: 13, fontWeight: '600', color: COLORS.textPrimary, marginBottom: 8 },
  ticketPending: { fontSize: 13, color: COLORS.warning, fontWeight: '600' },
  checkedBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.successLight, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  checkedBadgeText: { fontSize: 13, fontWeight: '700', color: COLORS.success },
  ticketState: { alignItems: 'center', paddingVertical: 28, gap: 10 },
  ticketStateText: { fontSize: 14, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 20 },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: COLORS.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  errorContainer: {
    alignItems: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  errorIcon: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: COLORS.accent + '15',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  errorSubtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
    maxWidth: 280,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 24,
  },
  retryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.white,
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 14,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
});

export default InscripcionScreen;