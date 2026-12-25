import React from 'react';
import { Platform, Text as T, TextInput as I } from 'react-native';

// A letra do AEL (Inter), dentro do app: não muda com a fonte escolhida no celular.
export const LETRA = Platform.OS === 'web' ? 'Inter, system-ui, sans-serif' : 'Ael';
const base = { fontFamily: LETRA };
export const Text = ({ style, ...p }) => <T {...p} style={[base, style]} />;
export const TextInput = ({ style, ...p }) => <I {...p} style={[base, style]} />;
