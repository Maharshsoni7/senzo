import { Platform, type TextStyle } from 'react-native';
import tokens from '../../../design/tokens.json';

/** Names registered by @expo-google-fonts in the apps' root layout. */
export const fonts = {
  regular: 'Archivo_400Regular',
  medium: 'Archivo_500Medium',
  semibold: 'Archivo_600SemiBold',
  bold: 'Archivo_700Bold',
  extrabold: 'Archivo_800ExtraBold',
  mono: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
  monoSemibold: 'IBMPlexMono_600SemiBold',
} as const;

export const theme = {
  brand: { ink: tokens.brand.ink, paper: tokens.brand.paper, flame: tokens.brand.flame },
  color: tokens.color,
  fonts,
  fontSize: tokens.fontSize,
  radius: tokens.radius,
  spacing: tokens.spacing,
  size: tokens.size,
} as const;

export type Theme = typeof theme;

/** Removes react-native-web's browser focus ring on inputs whose border already shows focus. */
export const noWebOutline = (Platform.OS === 'web' ? { outlineStyle: 'none' } : {}) as TextStyle;
