import React from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { COLORS, FONTS, RADII } from '../theme';
import { addDays, formatDateISO } from '../utils/schedule';

interface DateTimeInputProps {
  mode: 'date' | 'time';
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  showDateShortcuts?: boolean;
}

function getNextMondayISO(): string {
  const today = new Date();
  const day = today.getDay(); // 0=Sun..6=Sat
  const daysUntilMon = day === 0 ? 1 : 8 - day;
  return addDays(formatDateISO(today), daysUntilMon);
}

/**
 * Native-grade Date & Time picker:
 * - On Web/PWA: renders native <input type="date"> / <input type="time"> so iOS
 *   shows native scroll wheels and Android shows native calendar/clock pickers.
 * - Optional 1-tap quick date chips (Today, Tomorrow, Next Mon).
 */
export const DateTimeInput: React.FC<DateTimeInputProps> = ({
  mode,
  value,
  onChange,
  placeholder,
  showDateShortcuts = false,
}) => {
  const todayISO = formatDateISO(new Date());
  const tomorrowISO = addDays(todayISO, 1);
  const nextMonISO = getNextMondayISO();

  const shortcuts =
    mode === 'date' && showDateShortcuts
      ? [
          { label: 'Today', iso: todayISO },
          { label: 'Tomorrow', iso: tomorrowISO },
          { label: 'Next Mon', iso: nextMonISO },
        ]
      : [];

  return (
    <View style={{ gap: 6, width: '100%', minWidth: 0, maxWidth: '100%' }}>
      {Platform.OS === 'web' ? (
        <input
          type={mode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          style={{
            display: 'block',
            width: '100%',
            minWidth: 0,
            maxWidth: '100%',
            height: 38,
            margin: 0,
            boxSizing: 'border-box',
            WebkitAppearance: 'none',
            appearance: 'none',
            border: `1px solid ${COLORS.borderStrong}`,
            backgroundColor: COLORS.canvas,
            borderRadius: RADII.control,
            padding: '0 10px',
            fontSize: 15,
            lineHeight: '36px',
            textAlign: 'left',
            fontFamily: "'Instrument Sans', -apple-system, BlinkMacSystemFont, sans-serif",
            color: COLORS.inkPrimary,
            outline: 'none',
          }}
        />
      ) : (
        <TextInput
          style={styles.nativeInput}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder || (mode === 'date' ? 'YYYY-MM-DD' : 'HH:MM')}
          maxLength={mode === 'date' ? 10 : 5}
        />
      )}

      {shortcuts.length > 0 && (
        <View style={styles.shortcutRow}>
          {shortcuts.map((s) => {
            const active = value === s.iso;
            return (
              <Pressable
                key={s.label}
                style={[styles.shortcutChip, active && styles.shortcutChipActive]}
                onPress={() => onChange(s.iso)}
              >
                <Text style={[styles.shortcutText, active && styles.shortcutTextActive]}>
                  {s.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  nativeInput: {
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.canvas,
    borderRadius: RADII.control,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontFamily: FONTS.body,
    fontSize: 13.5,
    color: COLORS.inkPrimary,
  },
  shortcutRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  shortcutChip: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
  },
  shortcutChipActive: {
    backgroundColor: COLORS.surfaceLow,
    borderColor: COLORS.primary,
  },
  shortcutText: {
    fontFamily: FONTS.body,
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  shortcutTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
});
