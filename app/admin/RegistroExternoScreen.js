import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'https://unibackend-production-8e63e137.up.railway.app';

const COLORS = {
  primary: '#C44200',
  primarySoft: '#FFF0E8',
  bg: '#F6F7F9',
  surface: '#FFFFFF',
  line: '#E5E9EF',
  text: '#0F172A',
  textMid: '#64748B',
};

export default function RegistroExternoScreen() {
  const router = useRouter();
  const { eventId } = useLocalSearchParams();
  const [form, setForm] = useState({
    nombre: '',
    apellidopat: '',
    apellidomat: '',
    email: '',
    contrasenia: '',
  });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const update = (field, value) => setForm((prev) => ({ ...prev, [field]: value }));

  const validate = () => {
    if (!form.nombre.trim() || !form.apellidopat.trim() || !form.email.trim() || !form.contrasenia) {
      const msg = 'Completa nombre, apellido paterno, correo y contraseña.';
      setErrorMsg(msg);
      Alert.alert('Campos requeridos', msg);
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      const msg = 'Revisa el formato de tu correo electrónico.';
      setErrorMsg(msg);
      Alert.alert('Correo inválido', msg);
      return false;
    }
    if (form.contrasenia.length < 6) {
      const msg = 'La contraseña debe tener al menos 6 caracteres.';
      setErrorMsg(msg);
      Alert.alert('Contraseña corta', msg);
      return false;
    }
    return true;
  };

  const irAlEvento = () => {
    if (eventId) router.replace(`/admin/ItemDetail/${eventId}`);
    else router.replace('/(tabs)/Home');
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    console.log('[RegistroExterno] handleSubmit', form);
    if (!validate()) return;
    setLoading(true);
    try {
      const base = (form.email.split('@')[0] || 'externo')
        .replace(/[^a-zA-Z0-9._-]/g, '')
        .slice(0, 20) || 'externo';
      const username = `${base}_${Math.random().toString(36).slice(2, 8)}`;
      const response = await axios.post(`${API_BASE_URL}/auth/register`, {
        username,
        nombre: form.nombre.trim(),
        apellidopat: form.apellidopat.trim(),
        apellidomat: form.apellidomat.trim(),
        email: form.email.trim(),
        contrasenia: form.contrasenia,
        role: 'externo',
        habilitado: true,
      });

      const { token, user } = response.data;
      if (!token || !user) throw new Error('El servidor no devolvió la sesión.');

      const sessionUser = JSON.stringify({
        id: user.id,
        nombre: user.nombre || user.username,
        role: user.role || 'externo',
      });
      if (Platform.OS === 'web') {
        sessionStorage.setItem('usuario', sessionUser);
        sessionStorage.setItem('studentAuthToken', token);
        sessionStorage.setItem('studentUserData', JSON.stringify(user));
      } else {
        await AsyncStorage.setItem('usuario', sessionUser);
        await SecureStore.setItemAsync('studentAuthToken', token);
        await SecureStore.setItemAsync('studentUserData', JSON.stringify(user));
      }

      if (eventId) {
        await axios.post(
          `${API_BASE_URL}/estudiantes/${eventId}/registrar`,
          {},
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }

      setSuccessMsg('Registro e inscripción listos. Volviendo al evento…');
      setTimeout(irAlEvento, 900);
    } catch (err) {
      console.error('[RegistroExterno] error', err.response?.data || err.message);
      if (err.response?.status === 409) {
        setSuccessMsg('Ya estás inscrito en este evento. Volviendo…');
        setTimeout(irAlEvento, 900);
      } else {
        const msg =
          err.response?.data?.message ||
          err.response?.data?.error ||
          err.message ||
          'No se pudo completar el registro.';
        setErrorMsg(msg);
        Alert.alert('Error', msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={styles.backBtn} accessibilityRole="button">
            <Ionicons name="arrow-back" size={22} color={COLORS.text} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Registro de público externo</Text>
            <Text style={styles.headerSub}>Crea tu cuenta para inscribirte al evento</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.infoBox}>
            <Ionicons name="information-circle-outline" size={18} color={COLORS.primary} />
            <Text style={styles.infoText}>
              Tu cuenta de público externo te permite inscribirte a eventos abiertos a la comunidad.
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Nombre externo</Text>
            <View style={[styles.inputWrap, styles.readOnlyWrap]}>
              <Ionicons name="people-outline" size={18} color={COLORS.textMid} />
              <Text style={styles.readOnlyText}>Externo</Text>
            </View>
          </View>

          {[
            { key: 'nombre', label: 'Nombre', icon: 'person-outline' },
            { key: 'apellidopat', label: 'Apellido paterno', icon: 'person-outline' },
            { key: 'apellidomat', label: 'Apellido materno (opcional)', icon: 'person-outline' },
            { key: 'email', label: 'Correo electrónico', icon: 'mail-outline', autoCapitalize: 'none', keyboardType: 'email-address' },
            { key: 'contrasenia', label: 'Contraseña', icon: 'lock-closed-outline', secureTextEntry: true },
          ].map((field) => (
            <View key={field.key} style={styles.field}>
              <Text style={styles.label}>{field.label}</Text>
              <View style={styles.inputWrap}>
                <Ionicons name={field.icon} size={18} color={COLORS.textMid} />
                <TextInput
                  value={form[field.key]}
                  onChangeText={(value) => update(field.key, value)}
                  style={styles.input}
                  placeholder={field.label}
                  placeholderTextColor="#94A3B8"
                  autoCapitalize={field.autoCapitalize || 'sentences'}
                  keyboardType={field.keyboardType || 'default'}
                  secureTextEntry={!!field.secureTextEntry}
                />
              </View>
            </View>
          ))}

          <Pressable
            style={({ pressed }) => [styles.submitBtn, pressed && styles.pressed]}
            onPress={handleSubmit}
            disabled={loading}
            accessibilityRole="button"
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="checkmark-circle-outline" size={19} color="#fff" />
                <Text style={styles.submitText}>Registrarme e inscribirme</Text>
              </>
            )}
          </Pressable>

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
          {successMsg ? <Text style={styles.successText}>{successMsg}</Text> : null}

          <Pressable onPress={() => router.back()} style={styles.cancelBtn} accessibilityRole="button">
            <Text style={styles.cancelText}>Cancelar</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 20, paddingVertical: 14,
    backgroundColor: COLORS.surface, borderBottomWidth: 1, borderBottomColor: COLORS.line,
  },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primarySoft },
  headerTitle: { color: COLORS.text, fontSize: 17, fontWeight: '800' },
  headerSub: { color: COLORS.textMid, fontSize: 12, marginTop: 2 },
  content: { padding: 20, paddingBottom: 40 },
  infoBox: {
    flexDirection: 'row', gap: 10, alignItems: 'flex-start',
    backgroundColor: COLORS.primarySoft, borderRadius: 14, padding: 14, marginBottom: 20,
  },
  infoText: { flex: 1, color: COLORS.textMid, fontSize: 12, lineHeight: 18 },
  field: { marginBottom: 14 },
  label: { color: COLORS.text, fontSize: 12, fontWeight: '700', marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.line,
    borderRadius: 12, paddingHorizontal: 14, minHeight: 48,
  },
  input: { flex: 1, color: COLORS.text, fontSize: 14, paddingVertical: 0 },
  readOnlyWrap: { backgroundColor: COLORS.primarySoft, borderColor: COLORS.primarySoft },
  readOnlyText: { flex: 1, color: COLORS.primary, fontSize: 14, fontWeight: '700' },
  submitBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: COLORS.primary, borderRadius: 24, minHeight: 48, marginTop: 8,
  },
  submitText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  errorText: { color: '#B42318', fontSize: 12, lineHeight: 18, marginTop: 12, textAlign: 'center' },
  successText: { color: '#067647', fontSize: 12, lineHeight: 18, marginTop: 12, textAlign: 'center' },
  cancelBtn: { alignItems: 'center', paddingVertical: 16 },
  cancelText: { color: COLORS.textMid, fontSize: 13, fontWeight: '700' },
  pressed: { opacity: 0.75 },
});
