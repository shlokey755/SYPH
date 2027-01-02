/**
 * MotionInput.tsx
 * The text box that moves when it is tapped (the keyboard opening). A `Shaped` box with the `focus` prop (components/shapes/Shaped.tsx)
 * grows a little while the text box inside it has the keyboard, or lights up with a quick fade, depending on the animation style
 * chosen in the Me tab (utils/motionSettings.ts, focusSpec). Use `MotionInput` in place of TextInput for the one inside such a box:
 * it is a plain TextInput that also tells the box when it gains and loses the keyboard. Outside a box with `focus` it is exactly
 * a TextInput. In a browser nothing moves (useMotion.web.ts plays nothing).
 */

import React, { createContext, forwardRef, useContext, useMemo, useRef } from 'react';
import { Animated, Easing, TextInput, TextInputProps } from 'react-native';
import { useMotionStyle } from '../hooks/useMotion';
import { FOCUS_FLASH_FROM, FOCUS_MS, focusSpec } from '../utils/motionSettings';

/** What the box inside a `Shaped focus` is told. */
export interface FocusSignal {
  set: (focused: boolean) => void;
}

export const FocusContext = createContext<FocusSignal | null>(null);

/**
 * The animated style of a box and the signal that drives it. `held` goes 0 to 1 while the text box has the keyboard (the growth
 * follows it); `lit` goes 0 to 1 each time it is tapped (the quick fade follows it).
 */
export function useFocusMotion() {
  const style = useMotionStyle();
  const spec = focusSpec(style);
  const held = useRef(new Animated.Value(0)).current;
  const lit = useRef(new Animated.Value(1)).current;

  const signal = useMemo<FocusSignal>(
    () => ({
      set: (focused) => {
        Animated.timing(held, {
          toValue: focused ? 1 : 0,
          duration: FOCUS_MS,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start();
        if (focused) {
          lit.setValue(0);
          Animated.timing(lit, { toValue: 1, duration: FOCUS_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
        }
      },
    }),
    [held, lit]
  );

  const animatedStyle =
    spec.scale === 1 && !spec.flash
      ? null
      : {
          ...(spec.flash ? { opacity: lit.interpolate({ inputRange: [0, 1], outputRange: [FOCUS_FLASH_FROM, 1] }) } : null),
          ...(spec.scale !== 1 ? { transform: [{ scale: held.interpolate({ inputRange: [0, 1], outputRange: [1, spec.scale] }) }] } : null),
        };

  return { animatedStyle, signal };
}

export const MotionInput = forwardRef<TextInput, TextInputProps>(function MotionInput({ onFocus, onBlur, ...rest }, ref) {
  const signal = useContext(FocusContext);
  return (
    <TextInput
      ref={ref}
      {...rest}
      onFocus={(event) => {
        signal?.set(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        signal?.set(false);
        onBlur?.(event);
      }}
    />
  );
});
